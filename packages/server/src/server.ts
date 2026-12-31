import { createHash, randomInt } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { RuleError, type GameDefinition, type PlayerId } from "@bored/engine";
import type {
  ClientToServerEvents,
  NoRoomReason,
  Request,
  Response,
  ServerToClientEvents,
} from "@bored/protocol";
import { Server, type Socket } from "socket.io";
import { RequestError } from "./errors.js";
import { requestIdSchema, requestSchema, tokenSchema } from "./requests.js";
import { gameInfo, Room } from "./room.js";

export interface GameServerOptions {
  games: GameDefinition[];
  /** Sites allowed to connect, such as "https://example.github.io". "*" allows any. */
  origins: string[] | "*";
  logError?: (message: string, error: unknown) => void;
  /** A connection is dropped after pingInterval + pingTimeout of silence, on both ends. */
  pingIntervalMs?: number;
  pingTimeoutMs?: number;
  /** How long a disconnected leader keeps the role. */
  leaderTimeoutMs?: number;
  /** How long a room survives with nobody connected. */
  emptyRoomMs?: number;
  maxRooms?: number;
}

export interface GameServer {
  http: HttpServer;
  /** Returns the port, which is useful when asking for port 0. */
  listen(port: number): Promise<number>;
  close(): Promise<void>;
}

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, { playerId: PlayerId }>;

interface Player {
  id: PlayerId;
  socket: GameSocket | null;
  room: Room | null;
  /** Last snapshot sent on this socket, so unchanged ones can be skipped. */
  lastSent: string;
  /** Replies to recent requests, for when one is sent again because its reply got lost. */
  replies: Map<string, Response>;
}

const REMEMBERED_REPLIES = 100;
/** No vowels, so codes never spell words, and no letters that are easily confused. */
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const CODE_LENGTH = 4;

export function createGameServer(options: GameServerOptions): GameServer {
  const {
    origins,
    logError = (message, error) => console.error(message, error),
    pingIntervalMs = 3000,
    pingTimeoutMs = 4000,
    leaderTimeoutMs = 60_000,
    emptyRoomMs = 10 * 60_000,
    maxRooms = 500,
  } = options;

  const games = new Map(options.games.map((game) => [game.id, game]));
  if (games.size !== options.games.length) throw new Error("Two games have the same id");

  const players = new Map<PlayerId, Player>();
  const rooms = new Map<string, Room>();
  const emptyTimers = new Map<Room, ReturnType<typeof setTimeout>>();

  const http = createServer((req, res) => {
    const path = req.url?.split("?")[0];
    const origin = req.headers.origin;
    if (origins === "*") res.setHeader("Access-Control-Allow-Origin", "*");
    else {
      res.setHeader("Vary", "Origin");
      if (origin && origins.includes(origin)) res.setHeader("Access-Control-Allow-Origin", origin);
    }

    if (req.method === "GET" && path === "/health") {
      res.end("ok");
    } else if (req.method === "GET" && path === "/games") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify([...games.values()].map(gameInfo)));
    } else {
      res.statusCode = 404;
      res.end();
    }
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, { playerId: PlayerId }>(
    http,
    {
      cors: { origin: origins },
      // CORS does not cover WebSockets, so check those here.
      allowRequest: (req, callback) => {
        const origin = req.headers.origin;
        callback(null, origins === "*" || !origin || origins.includes(origin));
      },
      pingInterval: pingIntervalMs,
      pingTimeout: pingTimeoutMs,
      maxHttpBufferSize: 64 * 1024,
      serveClient: false,
    },
  );

  function sendRoom(player: Player, reason?: NoRoomReason): void {
    if (!player.socket) return;
    const room = player.room?.snapshot(player.id) ?? null;
    const json = JSON.stringify(room);
    if (json === player.lastSent) return;
    player.lastSent = json;
    player.socket.emit("room", { you: player.id, serverNow: Date.now(), room, ...(reason && { reason }) });
  }

  function createRoom(definition: GameDefinition): Room {
    if (rooms.size >= maxRooms) throw new RequestError("server_full", "The server is full, try again later");
    let code: string;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    } while (rooms.has(code));

    const room: Room = new Room(
      code,
      definition,
      {
        onChange: () => {
          for (const id of room.memberIds) {
            const member = players.get(id);
            if (member) sendRoom(member);
          }
        },
        logError,
      },
      leaderTimeoutMs,
    );
    rooms.set(code, room);
    return room;
  }

  function closeRoom(room: Room): void {
    clearTimeout(emptyTimers.get(room));
    emptyTimers.delete(room);
    rooms.delete(room.code);
    room.dispose();
    for (const id of room.memberIds) {
      const player = players.get(id);
      if (!player) continue;
      player.room = null;
      sendRoom(player, "closed");
      forgetIfGone(player);
    }
  }

  /** Close rooms that everyone has left, but give disconnected people time to come back. */
  function checkEmpty(room: Room): void {
    clearTimeout(emptyTimers.get(room));
    emptyTimers.delete(room);
    if (room.memberIds.length === 0) closeRoom(room);
    else if (!room.hasConnectedMembers) emptyTimers.set(room, setTimeout(() => closeRoom(room), emptyRoomMs));
  }

  function forgetIfGone(player: Player): void {
    if (!player.socket && !player.room) players.delete(player.id);
  }

  function enterRoom(player: Player, room: Room, name: string): void {
    exitRoom(player, "left");
    player.room = room;
    room.add(player.id, name);
  }

  function exitRoom(player: Player, reason: NoRoomReason): void {
    const room = player.room;
    if (!room) return;
    player.room = null;
    room.remove(player.id);
    sendRoom(player, reason);
    checkEmpty(room);
    forgetIfGone(player);
  }

  function requireGame(id: string): GameDefinition {
    const game = games.get(id);
    if (!game) throw new RequestError("game_not_found", "That game is not available");
    return game;
  }

  function handle(player: Player, request: Request): void {
    switch (request.type) {
      case "createRoom":
        return enterRoom(player, createRoom(requireGame(request.gameId)), request.name);
      case "joinRoom": {
        const room = rooms.get(request.code);
        if (!room) throw new RequestError("room_not_found", "There is no room with that code");
        if (room === player.room) return;
        return enterRoom(player, room, request.name);
      }
      case "leaveRoom":
        return exitRoom(player, "left");
    }

    const room = player.room;
    if (!room) throw new RequestError("not_allowed", "You are not in a room");
    switch (request.type) {
      case "rename":
        return room.rename(player.id, request.name);
      case "setSpectating":
        return room.setSpectating(player.id, request.spectating);
      case "act":
        return room.act(player.id, request.action, request.stamp);
      case "setGame":
        return room.setGame(player.id, requireGame(request.gameId));
      case "setConfig":
        return room.setConfig(player.id, request.config);
      case "start":
        return room.start(player.id);
      case "backToLobby":
        return room.backToLobby(player.id);
      case "makeLeader":
        return room.makeLeader(player.id, request.playerId);
      case "kick": {
        room.kick(player.id, request.playerId);
        const kicked = players.get(request.playerId);
        if (kicked) {
          kicked.room = null;
          sendRoom(kicked, "kicked");
          forgetIfGone(kicked);
        }
        return;
      }
    }
  }

  function respond(player: Player, input: unknown): Response {
    const parsed = requestSchema.safeParse(input);
    if (!parsed.success) return { ok: false, code: "bad_request", message: "That request is not valid" };
    try {
      handle(player, parsed.data);
      return { ok: true };
    } catch (error) {
      if (error instanceof RequestError) return { ok: false, code: error.code, message: error.message };
      if (error instanceof RuleError) return { ok: false, code: "rule", message: error.message };
      logError(`Request "${parsed.data.type}" failed`, error);
      return { ok: false, code: "internal", message: "Something went wrong" };
    }
  }

  io.use((socket, next) => {
    const token = tokenSchema.safeParse(socket.handshake.auth.token);
    if (!token.success) return next(new Error("invalid token"));
    // The public id is derived from the secret token, so it can be shown to everyone but not used
    // to impersonate the player, and it stays the same after a server restart.
    socket.data.playerId = createHash("sha256").update(token.data).digest("base64url").slice(0, 16);
    next();
  });

  io.on("connection", (socket) => {
    const id = socket.data.playerId;
    let player = players.get(id);
    if (!player) {
      player = { id, socket: null, room: null, lastSent: "", replies: new Map() };
      players.set(id, player);
    }
    const self = player;

    // Either a second tab, or an old connection the server has not noticed is dead.
    const old = self.socket;
    self.socket = socket;
    self.lastSent = "";
    if (old) {
      old.emit("replaced");
      old.disconnect(true);
    }

    socket.on("request", (requestId, request, reply) => {
      if (self.socket !== socket || typeof reply !== "function") return;
      if (!requestIdSchema.safeParse(requestId).success) {
        return reply({ ok: false, code: "bad_request", message: "That request is not valid" });
      }
      let response = self.replies.get(requestId);
      if (!response) {
        response = respond(self, request);
        self.replies.set(requestId, response);
        if (self.replies.size > REMEMBERED_REPLIES) self.replies.delete(self.replies.keys().next().value!);
      }
      reply(response);
    });

    socket.on("probe", (reply) => {
      if (typeof reply === "function") reply();
    });

    socket.on("disconnect", () => {
      // A newer connection has taken over, so the player is not actually gone.
      if (self.socket !== socket) return;
      self.socket = null;
      const room = self.room;
      if (room) {
        room.setConnected(id, false);
        checkEmpty(room);
      }
      forgetIfGone(self);
    });

    if (self.room) {
      self.room.setConnected(id, true);
      checkEmpty(self.room);
    }
    sendRoom(self, self.room ? undefined : "none");
  });

  return {
    http,
    listen: (port) =>
      new Promise((resolve, reject) => {
        http.once("error", reject);
        http.listen(port, () => {
          http.off("error", reject);
          resolve((http.address() as AddressInfo).port);
        });
      }),
    close: async () => {
      for (const room of rooms.values()) room.dispose();
      for (const timer of emptyTimers.values()) clearTimeout(timer);
      rooms.clear();
      emptyTimers.clear();
      players.clear();
      await io.close();
    },
  };
}
