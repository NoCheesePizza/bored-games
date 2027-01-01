import { randomInt } from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo, Socket as TcpSocket } from "node:net";
import { RuleError, type GameDefinition, type PlayerId } from "@bored/engine";
import { OUTDATED } from "@bored/protocol";
import type {
  ClientToServerEvents,
  Gesture,
  NoRoomReason,
  Request,
  Response,
  RoomSave,
  ServerToClientEvents,
} from "@bored/protocol";
import { Server, type Socket } from "socket.io";
import { RequestError } from "./errors.js";
import { requestIdSchema, requestSchema, playerIdSchema } from "./requests.js";
import { gameInfo, Room } from "./room.js";

export interface GameServerOptions {
  games: GameDefinition[];
  /** Sites allowed to connect, such as "https://example.github.io". "*" allows any. */
  origins: string[] | "*";
  logError?: (message: string, error: unknown) => void;
  /** A connection is dropped after pingInterval + pingTimeout of silence, on both ends. */
  pingIntervalMs?: number;
  pingTimeoutMs?: number;
  /** How long a disconnected host keeps the role. */
  hostTimeoutMs?: number;
  /** How long a disconnected player's seat is kept before someone else may take it. */
  seatHoldMs?: number;
  /** Bots take at least this long over each move, so that people can follow. */
  botPauseMs?: number;
  /** Identifies the code this was built from. Websites built from anything else have to wait or reload. */
  version?: string;
  /** How long a room survives with nobody connected. */
  emptyRoomMs?: number;
  maxRooms?: number;
  /** Send saves at most this often per room, so rapid changes do not use much bandwidth. */
  saveIntervalMs?: number;
}

export interface GameServer {
  http: HttpServer;
  /** Returns the port, which is useful when asking for port 0. */
  listen(port: number): Promise<number>;
  /** Sends everyone a final save first, so call this when the hosting provider asks the server to stop. */
  close(): Promise<void>;
}

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, { playerId: PlayerId }>;

interface Player {
  id: PlayerId;
  socket: GameSocket | null;
  room: Room | null;
  /** Last snapshot sent on this socket, so unchanged ones can be skipped. */
  lastSent: string;
  lastSave: string;
  lastRooms: string;
  /** Replies to recent requests, for when one is sent again because its reply got lost. */
  replies: Map<string, Response>;
}

/** Enough for the final saves to go out. */
const SHUTDOWN_MS = 1000;
const REMEMBERED_REPLIES = 100;
const REMEMBERED_REASONS = 1000;
const ROOMS_DELAY_MS = 50;
/** No vowels, so codes never spell words, and no letters that are easily confused. */
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const CODE_LENGTH = 4;

export function createGameServer(options: GameServerOptions): GameServer {
  const {
    origins,
    logError = (message, error) => console.error(message, error),
    pingIntervalMs = 3000,
    pingTimeoutMs = 4000,
    hostTimeoutMs = 60_000,
    seatHoldMs = 60_000,
    botPauseMs = 1500,
    version,
    emptyRoomMs = 10 * 60_000,
    maxRooms = 500,
    saveIntervalMs = 1000,
  } = options;

  const games = new Map(options.games.map((game) => [game.id, game]));
  if (games.size !== options.games.length) throw new Error("Two games have the same id");

  const players = new Map<PlayerId, Player>();
  const rooms = new Map<string, Room>();
  /** Why people lost their room while they were not connected, to tell them when they come back. */
  const missed = new Map<PlayerId, NoRoomReason>();
  const emptyTimers = new Map<Room, ReturnType<typeof setTimeout>>();
  /** Rooms that sent a save recently. The next one waits for the timer. */
  const saveTimers = new Map<Room, ReturnType<typeof setTimeout>>();

  let roomsTimer: ReturnType<typeof setTimeout> | undefined;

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

  const connections = new Set<TcpSocket>();
  http.on("connection", (connection) => {
    connections.add(connection);
    connection.on("close", () => connections.delete(connection));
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
      maxHttpBufferSize: 5 * 1024 * 1024, // saves can be large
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

  function tellGone(player: Player, reason: NoRoomReason): void {
    if (player.socket) return sendRoom(player, reason);
    missed.set(player.id, reason);
    if (missed.size > REMEMBERED_REASONS) missed.delete(missed.keys().next().value!);
  }

  /** Tells everyone outside a room which ones there are. Several changes at once are sent together. */
  function scheduleRooms(): void {
    roomsTimer ??= setTimeout(() => {
      roomsTimer = undefined;
      const list = [...rooms.values()].reverse().map((room) => room.listing);
      const json = JSON.stringify(list);
      for (const player of players.values()) {
        if (!player.socket || player.room || player.lastRooms === json) continue;
        player.lastRooms = json;
        player.socket.emit("rooms", list);
      }
    }, ROOMS_DELAY_MS);
  }

  function sendSaves(room: Room): void {
    const key = `${room.uid}.${room.saveKey}`;
    const waiting = room.peopleIds
      .map((id) => players.get(id))
      .filter((player) => player?.socket && player.room === room && player.lastSave !== key) as Player[];
    if (waiting.length === 0) return;
    const update = room.save();
    for (const player of waiting) {
      player.lastSave = key;
      player.socket!.emit("save", update);
    }
  }

  function scheduleSaves(room: Room): void {
    if (saveTimers.has(room)) return;
    sendSaves(room);
    const timer = setTimeout(() => {
      saveTimers.delete(room);
      if (rooms.get(room.code) === room) sendSaves(room);
    }, saveIntervalMs);
    saveTimers.set(room, timer);
  }

  function createRoom(definition: GameDefinition): Room {
    if (rooms.size >= maxRooms) throw new RequestError("server_full", "The server is full, try again later");
    let code = "";
    while (!code || rooms.has(code)) {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    }

    const room: Room = new Room(
      code,
      definition,
      {
        onChange: () => {
          for (const id of room.peopleIds) {
            const member = players.get(id);
            if (member?.room === room) sendRoom(member);
          }
          scheduleSaves(room);
          scheduleRooms();
        },
        logError,
      },
      hostTimeoutMs,
      seatHoldMs,
      botPauseMs,
    );
    rooms.set(code, room);
    return room;
  }

  function closeRoom(room: Room): void {
    clearTimeout(emptyTimers.get(room));
    emptyTimers.delete(room);
    clearTimeout(saveTimers.get(room));
    saveTimers.delete(room);
    sendSaves(room);
    rooms.delete(room.code);
    room.dispose();
    scheduleRooms();
    for (const player of [...players.values()]) {
      if (player.room !== room) continue;
      player.room = null;
      tellGone(player, "closed");
      forgetIfGone(player);
    }
  }

  /** Shows people who are watching what a player is doing. */
  function passOn(room: Room, from: PlayerId, gesture: Gesture | null): void {
    for (const id of room.peopleIds) {
      const watcher = players.get(id);
      if (watcher?.room === room && room.canWatch(id, from)) watcher.socket?.emit("gesture", from, gesture);
    }
  }

  /** Close rooms that everyone has left, but give disconnected people time to come back. */
  function checkEmpty(room: Room): void {
    clearTimeout(emptyTimers.get(room));
    emptyTimers.delete(room);
    if (room.peopleIds.length === 0) closeRoom(room);
    else if (!room.hasConnectedPeople) emptyTimers.set(room, setTimeout(() => closeRoom(room), emptyRoomMs));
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
    sendSaves(room);
    player.room = null;
    room.remove(player.id);
    sendRoom(player, reason);
    scheduleRooms();
    checkEmpty(room);
    forgetIfGone(player);
  }

  function loadSave(player: Player, room: Room, save: RoomSave, stoppedAt: number): void {
    room.requireCanLoad(player.id);
    const other = [...rooms.values()].find((r) => r !== room && r.uid === save.uid);
    if (other?.hasConnectedPeople) {
      throw new RequestError("not_allowed", `That game is still going in room ${other.code}. Join it from the main menu.`);
    }
    loadInto(room, save, stoppedAt);
    if (other) closeRoom(other);
    bringBack(room);
  }

  function offerSave(player: Player, room: Room, save: RoomSave, stoppedAt: number): void {
    if (room.uid !== save.uid || !room.isMissing(save)) throw new RequestError("not_allowed", "That save is not needed");
    loadInto(room, save, stoppedAt);
    bringBack(room);
  }

  function loadInto(room: Room, save: RoomSave, stoppedAt: number): void {
    const definition = requireGame(save.gameId);
    if ((definition.saveVersion ?? 1) !== save.gameVersion) {
      throw new RequestError("bad_save", "This game has been updated, so the save no longer works");
    }
    try {
      room.load(save, definition, stoppedAt);
    } catch (error) {
      logError(`Could not load a save of ${save.gameId}`, error);
      throw new RequestError("bad_save", "That save could not be loaded");
    }
  }

  /** Brings a loaded game's players into the room if they are in the main menu, and holds seats for the rest. */
  function bringBack(room: Room): void {
    for (const id of room.peopleIds) {
      const member = getPlayer(id);
      if (member.room && member.room !== room) continue;
      member.room = room;
      if (member.socket) room.setConnected(id, true);
    }
    for (const id of room.peopleIds) {
      const member = players.get(id);
      if (member?.room === room) sendRoom(member);
    }
    checkEmpty(room);
    scheduleSaves(room);
    scheduleRooms();
  }

  function requireGame(id: string): GameDefinition {
    const game = games.get(id);
    if (!game) throw new RequestError("game_not_found", "That game is not available");
    return game;
  }

  function handle(player: Player, request: Request): void {
    switch (request.type) {
      case "createRoom":
        // Only the main menu asks for this, so a friend has just brought them back into a loaded game.
        // Leaving it for a new room would end it for everyone.
        if (player.room) return;
        return enterRoom(player, createRoom(requireGame(request.gameId)), request.name);
      case "joinRoom": {
        const room = rooms.get(request.code);
        if (!room) throw new RequestError("room_not_found", "There is no room with that code");
        if (room === player.room) return;
        return enterRoom(player, room, request.name);
      }
      case "leaveRoom":
        return exitRoom(player, "left");
      case "closeRoom": {
        const room = rooms.get(request.code);
        // Someone else may have closed it a moment ago.
        if (room) closeRoom(room);
        return;
      }
    }

    const room = player.room;
    if (!room) throw new RequestError("not_allowed", "You are not in a room");
    switch (request.type) {
      case "loadSave":
        return loadSave(player, room, request.save, request.stoppedAt);
      case "offerSave":
        return offerSave(player, room, request.save, request.stoppedAt);
      case "takeSeat":
        return room.takeSeat(player.id, request.playerId);
      case "rename":
        return room.rename(player.id, request.name);
      case "shareSteps":
        return room.shareSteps(player.id, request.chapter, request.steps);
      case "setSpectating":
        return room.setSpectating(player.id, request.spectating);
      case "setTeam":
        return room.setTeam(player.id, request.playerId, request.team);
      case "act":
        return room.act(player.id, request.action, request.stamp);
      case "setPaused":
        return room.setPaused(request.paused);
      case "continueGame":
        return room.continueGame();
      case "shareRemembered":
        return room.addRemembered(request.remembered);
      case "setGame":
        return room.setGame(player.id, requireGame(request.gameId));
      case "setConfig":
        return room.setConfig(player.id, request.config);
      case "start": {
        room.start(player.id);
        const { remembered } = room;
        if (!remembered) return;
        for (const id of room.peopleIds) {
          const member = players.get(id);
          if (member?.room === room) member.socket?.emit("remembered", remembered);
        }
        return;
      }
      case "startWalkthrough":
        return room.startWalkthrough(player.id);
      case "endWalkthrough":
        return room.endWalkthrough(player.id);
      case "finishChapter":
        return room.finishChapter(player.id, request);
      case "skipWalkthrough":
        return room.skipWalkthrough(player.id, request.skip);
      case "backToLobby":
        return room.backToLobby(player.id);
      case "resetTotals":
        return room.resetTotals(player.id);
      case "skipTurn":
        return room.skipTurn(player.id, request.playerId);
      case "makeHost":
        return room.makeHost(player.id, request.playerId);
      case "addBot":
        return room.addBot(player.id, request.level);
      case "setBotLevel":
        return room.setBotLevel(player.id, request.playerId, request.level);
      case "kick": {
        room.kick(player.id, request.playerId);
        const kicked = players.get(request.playerId);
        if (kicked?.room === room) {
          kicked.room = null;
          tellGone(kicked, "kicked");
          forgetIfGone(kicked);
          scheduleRooms();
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

  function getPlayer(id: PlayerId): Player {
    let player = players.get(id);
    if (!player) {
      player = { id, socket: null, room: null, lastSent: "", lastSave: "", lastRooms: "", replies: new Map() };
      players.set(id, player);
    }
    return player;
  }

  io.use((socket, next) => {
    // Players choose their own id and are trusted with it. That lets them keep it after a server
    // restart, and take over their old seat from another device.
    const id = playerIdSchema.safeParse(socket.handshake.auth.playerId);
    if (!id.success) return next(new Error("invalid player id"));
    const theirs: unknown = socket.handshake.auth.version;
    if (version !== undefined && theirs !== undefined && theirs !== version) return next(new Error(OUTDATED));
    socket.data.playerId = id.data;
    next();
  });

  io.on("connection", (socket) => {
    const id = socket.data.playerId;
    const self = getPlayer(id);

    // Either a second tab, or an old connection the server has not noticed is dead.
    const old = self.socket;
    self.socket = socket;
    self.lastSent = "";
    self.lastSave = "";
    self.lastRooms = "";
    if (old) {
      old.emit("replaced");
      old.disconnect(true);
    }

    socket.emit("games", [...games.values()].map(gameInfo), version);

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

    socket.on("gesture", (gesture) => {
      if (self.socket === socket && self.room) passOn(self.room, id, gesture);
    });

    socket.on("disconnect", () => {
      // A newer connection has taken over, so the player is not actually gone.
      if (self.socket !== socket) return;
      self.socket = null;
      const room = self.room;
      if (room) {
        passOn(room, id, null);
        room.setConnected(id, false);
        checkEmpty(room);
      }
      forgetIfGone(self);
    });

    if (self.room) {
      self.room.setConnected(id, true);
      checkEmpty(self.room);
    }
    sendRoom(self, self.room ? undefined : (missed.get(id) ?? "none"));
    missed.delete(id);
    if (self.room) scheduleSaves(self.room);
    else scheduleRooms();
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
      for (const room of rooms.values()) {
        sendSaves(room);
        room.dispose();
      }
      for (const timer of saveTimers.values()) clearTimeout(timer);
      saveTimers.clear();
      clearTimeout(roomsTimer);
      for (const timer of emptyTimers.values()) clearTimeout(timer);
      rooms.clear();
      emptyTimers.clear();
      players.clear();
      // A connection that died silently never confirms that it is closed, so do not wait for it.
      const force = setTimeout(() => {
        for (const connection of connections) connection.destroy();
      }, SHUTDOWN_MS);
      await io.close();
      clearTimeout(force);
    },
  };
}
