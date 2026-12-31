import type { PlayerId } from "@bored/engine";
import type {
  ClientToServerEvents,
  ErrorCode,
  GameInfo,
  GameRecord,
  NoRoomReason,
  Request,
  Response,
  RoomSave,
  RoomSnapshot,
  RoomUpdate,
  SaveUpdate,
  ServerToClientEvents,
} from "@bored/protocol";
import { io, type Socket } from "socket.io-client";
import { MemoryStore, RecordStore } from "./records.js";
import { nameIn, parseSave, safeStorage, SaveStore, type SaveStorage, type SaveSummary } from "./saves.js";

export type * from "@bored/protocol";
export type * from "@bored/engine";
export type { SaveStorage, SaveSummary } from "./saves.js";

/**
 * - `connecting`: first connection. This can take a minute if the server was asleep.
 * - `reconnecting`: the connection dropped and is being restored automatically.
 * - `replaced`: the same player opened another tab. Call `takeOver()` to play here instead.
 */
export type ConnectionStatus = "connecting" | "online" | "reconnecting" | "replaced" | "closed";

export interface ClientState<View = unknown, Config = unknown> {
  status: ConnectionStatus;
  playerId: PlayerId | null;
  /** Kept while reconnecting, so the screen does not have to change. */
  room: RoomSnapshot<View, Config> | null;
  /** Why the player is no longer in the room they were in. `none` usually means the server restarted. */
  leftBecause: NoRoomReason | null;
  /** Games the server is running, or null until it has answered. */
  games: GameInfo[] | null;
  /** Games kept on this device, newest first. Offer `restore(uid)` for these when `room` is null. */
  saves: SaveSummary[];
  /**
   * Results of finished games, newest first: everything played on this device, and everything known
   * to friends it has shared a room with.
   */
  records: GameRecord[];
}

/** The server refused a request. `message` can be shown to the player. */
export class GameError extends Error {
  override name = "GameError";
  constructor(
    readonly code: ErrorCode | "replaced" | "closed" | "not_found",
    message: string,
  ) {
    super(message);
  }
}

export interface GameClientOptions {
  url: string;
  /** Use different names to be several players in one browser while testing. */
  profile?: string;
  storage?: SaveStorage;
  /** When returning to the tab, how long the server has to answer before reconnecting. */
  probeTimeoutMs?: number;
  /** Give up on a connection attempt that gets no answer after this long, and try again. */
  connectTimeoutMs?: number;
}

interface Pending {
  id: string;
  request: Request;
  resolve(response: Response & { ok: true }): void;
  reject(error: GameError): void;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function randomId(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Keeps one player connected. Has no UI, and `subscribe`/`getState` fit React's useSyncExternalStore. */
export class GameClient<View = unknown, Action = unknown, Config = unknown> {
  readonly #socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  readonly #listeners = new Set<() => void>();
  readonly #pending = new Map<string, Pending>();
  readonly #probeTimeoutMs: number;
  readonly #storage: SaveStorage;
  readonly #idKey: string;
  readonly #saves: SaveStore;
  readonly #records: RecordStore;
  readonly #memory: MemoryStore;
  /** How far this device has read the room's list of results. A restored room starts a new list. */
  #recordsRead = { room: "", next: 0 };
  /** News may have been missed while disconnected. */
  #catchUp = false;
  #sharing = false;
  #shareAgain = false;
  #id: PlayerId;
  #clockOffset = 0;
  #probing = false;
  #roomUid: string | null = null;
  #state: ClientState<View, Config> = {
    status: "connecting",
    playerId: null,
    room: null,
    leftBecause: null,
    games: null,
    saves: [],
    records: [],
  };

  constructor({
    url,
    profile = "default",
    storage,
    probeTimeoutMs = 2500,
    connectTimeoutMs = 5000,
  }: GameClientOptions) {
    this.#probeTimeoutMs = probeTimeoutMs;
    this.#storage = safeStorage(storage);
    this.#idKey = `bored-games:player:${profile}`;
    const savedId = this.#storage.getItem(this.#idKey);
    this.#id = savedId && ID_PATTERN.test(savedId) ? savedId : randomId(12);
    this.#storage.setItem(this.#idKey, this.#id);
    this.#saves = new SaveStore(this.#storage, profile);
    this.#records = new RecordStore(this.#storage, profile);
    this.#memory = new MemoryStore(this.#storage, profile);
    this.#state = { ...this.#state, saves: this.#saves.list(), records: this.#records.list() };

    this.#socket = io(url, {
      auth: (send) => send({ playerId: this.#id }),
      // Connecting straight to WebSocket is faster. Polling is for networks that block it.
      transports: ["websocket", "polling"],
      tryAllTransports: true,
      reconnectionDelay: 250,
      reconnectionDelayMax: 5000,
      timeout: connectTimeoutMs,
      forceNew: true,
    });

    this.#socket.on("room", (update) => this.#onRoom(update));
    this.#socket.on("games", (games) => this.#set({ games }));
    this.#socket.on("save", (update) => this.#onSave(update));
    this.#socket.on("records", (count) => {
      if (count > this.#recordsRead.next) void this.#shareRecords();
    });
    this.#socket.on("remembered", (remembered) => this.#memory.add(remembered));
    this.#socket.on("replaced", () => {
      this.#set({ status: "replaced" });
      this.#rejectAll(new GameError("replaced", "You are playing in another tab"));
      this.#socket.disconnect();
    });
    this.#socket.on("disconnect", (reason) => {
      if (this.#state.status === "replaced" || this.#state.status === "closed") return;
      this.#noteStopped();
      this.#catchUp = true;
      this.#set({ status: "reconnecting" });
      // The library only reconnects by itself when the server did not close the connection.
      if (reason === "io server disconnect") this.#socket.connect();
    });

    if (typeof window !== "undefined") window.addEventListener("online", this.checkConnection);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", this.#onVisibility);
  }

  getState = (): ClientState<View, Config> => this.#state;

  /** Calls `listener` after every change. Returns a function that stops it. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  // Requests made while offline are sent once the connection is back, and are never applied twice.
  createRoom = (gameId: string, name: string) => this.#request({ type: "createRoom", gameId, name });
  joinRoom = (code: string, name: string) => this.#request({ type: "joinRoom", code, name });
  leaveRoom = () => this.#request({ type: "leaveRoom" });
  rename = (name: string) => this.#request({ type: "rename", name });
  setSpectating = (spectating: boolean) => this.#request({ type: "setSpectating", spectating });
  setGame = (gameId: string) => this.#request({ type: "setGame", gameId });
  setConfig = (config: Config) => this.#request({ type: "setConfig", config });
  start = () => this.#request({ type: "start" });
  /** Sets everyone's totals for the current game back to nothing. */
  resetTotals = () => this.#request({ type: "resetTotals" });
  backToLobby = () => this.#request({ type: "backToLobby" });
  kick = (playerId: PlayerId) => this.#request({ type: "kick", playerId });
  makeLeader = (playerId: PlayerId) => this.#request({ type: "makeLeader", playerId });

  /** Stop or restart the clock. Anyone can do this, for example to carry on without a missing player. */
  setPaused = (paused: boolean) => this.#request({ type: "setPaused", paused });
  /** Pick up a game that stopped early, when `room.canContinue` is true. */
  continueGame = () => this.#request({ type: "continueGame" });

  /**
   * Bring back a saved room, such as after the server restarted. Everyone else who was in it is
   * brought back too, now or whenever they reconnect. If the room still exists, this rejoins it.
   */
  restore = (uid: string): Promise<void> => {
    const stored = this.#saves.get(uid);
    if (!stored) return Promise.reject(new GameError("not_found", "That save no longer exists"));
    const { save, stoppedAt } = stored;
    return this.#request({ type: "restoreRoom", save, stoppedAt, name: nameIn(save, this.#id) });
  };

  deleteSave = (uid: string): void => {
    this.#saves.remove(uid);
    this.#set({ saves: this.#saves.list() });
  };

  /** Text to copy or download, for moving a save to another device. */
  exportSave = (uid: string): string | null => {
    const stored = this.#saves.get(uid);
    return stored && JSON.stringify(stored.save);
  };

  /** Adds an exported save to this device and returns its uid for `restore`. */
  importSave = (text: string): string => {
    const save = parseSave(text);
    if (!save) throw new GameError("bad_save", "That is not a saved game");
    this.#saves.put(save);
    this.#set({ saves: this.#saves.list() });
    return save.uid;
  };

  /**
   * Become a disconnected player in this room, for when someone comes back on another device or
   * with their browser data cleared. Join the room normally first.
   */
  claimSeat = async (playerId: PlayerId): Promise<void> => {
    const { room } = this.#state;
    const seat = room?.members.find((m) => m.id === playerId);
    if (!room || !seat) throw new GameError("not_found", "That player is not in this room");
    if (seat.connected) throw new GameError("not_allowed", "That player is still connected");
    if (room.status === "playing" && room.game?.players.includes(this.#id)) {
      throw new GameError("not_allowed", "You already have a seat in this game");
    }
    await this.leaveRoom();
    this.#id = playerId;
    this.#storage.setItem(this.#idKey, playerId);
    this.#socket.disconnect().connect();
  };

  /** Make a move. Rejects with a GameError if the rules do not allow it. */
  act = (action: Action) =>
    this.#request({ type: "act", action, stamp: this.#state.room?.game?.stamp ?? "" });

  /** Milliseconds left on a game timer, corrected for this device's clock, or null if it is not running. */
  timeLeft = (name: string): number | null => {
    const timer = this.#state.room?.game?.timers.find((t) => t.name === name);
    if (!timer) return null;
    return timer.pausedMsLeft ?? Math.max(0, timer.endsAt - (Date.now() + this.#clockOffset));
  };

  /** Play in this tab after another one took over. */
  takeOver = (): void => {
    if (this.#state.status !== "replaced") return;
    this.#set({ status: "reconnecting" });
    this.#socket.connect();
  };

  /** Check right now whether the connection still works, instead of waiting for it to time out. */
  checkConnection = (): void => {
    const { status } = this.#state;
    if (status === "replaced" || status === "closed" || this.#probing) return;
    if (!this.#socket.connected) {
      // Try again now instead of waiting for the next scheduled attempt.
      if (status === "reconnecting") this.#socket.disconnect().connect();
      return;
    }
    const engine = this.#socket.io.engine;
    this.#probing = true;
    this.#socket.timeout(this.#probeTimeoutMs).emit("probe", (error: Error | null) => {
      this.#probing = false;
      if (error && engine === this.#socket.io.engine) engine.close();
    });
  };

  close = (): void => {
    this.#set({ status: "closed" });
    this.#rejectAll(new GameError("closed", "The connection was closed"));
    if (typeof window !== "undefined") window.removeEventListener("online", this.checkConnection);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.#onVisibility);
    this.#socket.disconnect();
  };

  #onVisibility = (): void => {
    if (document.visibilityState === "visible") this.checkConnection();
  };

  #onRoom(update: RoomUpdate): void {
    const previous = this.#state;
    this.#clockOffset = update.serverNow - Date.now();
    // Someone who left on purpose does not need the save. After anything else, they might.
    const leftOnPurpose = update.reason === "left" || update.reason === "kicked";
    if (!update.room && leftOnPurpose && this.#roomUid) this.#saves.remove(this.#roomUid);
    if (!update.room) this.#roomUid = null;
    if (update.room?.record) this.#records.add([update.room.record]);
    this.#set({
      status: "online",
      playerId: update.you,
      room: update.room as RoomSnapshot<View, Config> | null,
      leftBecause: update.room ? null : previous.room ? (update.reason ?? "none") : previous.leftBecause,
      saves: this.#saves.list(),
      records: this.#records.list(),
    });
    // The server always sends the room first after connecting, so anything unanswered was lost.
    if (previous.status !== "online") for (const pending of this.#pending.values()) this.#emit(pending);
  }

  #onSave({ save, restoredFrom }: SaveUpdate): void {
    this.#roomUid = save.uid;
    // The first save after joining or reconnecting, or after the room was restored.
    const room = `${save.uid}.${save.epoch}`;
    if (this.#catchUp || room !== this.#recordsRead.room) {
      this.#catchUp = false;
      if (room !== this.#recordsRead.room) this.#recordsRead = { room, next: -1 };
      void this.#shareRecords();
    }
    const mine = this.#saves.get(save.uid)?.save;
    // Another player restored an older save than this one, and nobody has moved since.
    if (mine && restoredFrom && mine.epoch < save.epoch && isNewer(mine, restoredFrom)) {
      this.restore(save.uid).catch(() => this.#keep(save));
      return;
    }
    this.#keep(save);
  }

  /** Tells the room about this device's results the first time, and picks up any that are new here. */
  async #shareRecords(): Promise<void> {
    if (this.#sharing) {
      this.#shareAgain = true;
      return;
    }
    this.#sharing = true;
    do {
      this.#shareAgain = false;
      const { room, next } = this.#recordsRead;
      try {
        const records = next < 0 ? this.#records.list() : [];
        const response = await this.#send({
          type: "shareRecords",
          records,
          after: Math.max(0, next),
          ...(next < 0 && { remembered: this.#memory.all() }),
        });
        if (room === this.#recordsRead.room) this.#recordsRead.next = response.records!.next;
        if (this.#records.add(response.records!.list)) this.#set({ records: this.#records.list() });
      } catch {
        // Left the room, or it closed, before it answered. Start over if it comes back.
        if (room === this.#recordsRead.room) this.#recordsRead = { room: "", next: 0 };
        if (this.#state.status === "closed" || this.#state.status === "replaced") break;
      }
      if (this.#recordsRead.room && room !== this.#recordsRead.room) this.#shareAgain = true;
    } while (this.#shareAgain);
    this.#sharing = false;
  }

  #keep(save: RoomSave): void {
    this.#saves.put(save);
    this.#set({ saves: this.#saves.list() });
  }

  /** Remember when the server went away, so that time does not count against a restored timer. */
  #noteStopped(): void {
    const stored = this.#roomUid ? this.#saves.get(this.#roomUid) : null;
    if (stored) this.#saves.put(stored.save, Date.now() + this.#clockOffset);
  }

  async #request(request: Request): Promise<void> {
    await this.#send(request);
  }

  #send(request: Request): Promise<Response & { ok: true }> {
    const { status } = this.#state;
    if (status === "replaced") return Promise.reject(new GameError("replaced", "You are playing in another tab"));
    if (status === "closed") return Promise.reject(new GameError("closed", "The connection was closed"));
    return new Promise((resolve, reject) => {
      const pending: Pending = { id: randomId(12), request, resolve, reject };
      this.#pending.set(pending.id, pending);
      if (status === "online") this.#emit(pending);
    });
  }

  #emit({ id, request }: Pending): void {
    this.#socket.emit("request", id, request, (response: Response) => {
      const pending = this.#pending.get(id);
      if (!pending) return;
      this.#pending.delete(id);
      if (response.ok) pending.resolve(response);
      else pending.reject(new GameError(response.code, response.message));
    });
  }

  #rejectAll(error: GameError): void {
    for (const pending of this.#pending.values()) pending.reject(error);
    this.#pending.clear();
  }

  #set(change: Partial<ClientState<View, Config>>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of [...this.#listeners]) listener();
  }
}

type SaveAge = Pick<RoomSave, "epoch" | "revision">;

function isNewer(a: SaveAge, b: SaveAge): boolean {
  return a.epoch > b.epoch || (a.epoch === b.epoch && a.revision > b.revision);
}
