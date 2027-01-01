import type { PlayerId, PracticeStep } from "@bored/engine";
import { OUTDATED } from "@bored/protocol";
import type {
  ClientToServerEvents,
  ErrorCode,
  GameInfo,
  Gesture,
  NoRoomReason,
  Request,
  Response,
  RoomListing,
  RoomSave,
  RoomSnapshot,
  RoomUpdate,
  SaveUpdate,
  ServerToClientEvents,
} from "@bored/protocol";
import { io, type Socket } from "socket.io-client";
import { MemoryStore } from "./memory.js";
import { hasGame, parseSave, safeStorage, SaveStore, type SaveStorage, type SaveSummary } from "./saves.js";

export type * from "@bored/protocol";
export type * from "@bored/engine";
export type { SaveStorage, SaveSummary } from "./saves.js";

/**
 * - `connecting`: first connection. This can take a minute if the server was asleep.
 * - `reconnecting`: the connection dropped and is being restored automatically.
 * - `updating`: this page and the server were built from different code. Keeps trying until they match.
 * - `replaced`: the same player opened another tab. Call `takeOver()` to play here instead.
 */
export type ConnectionStatus = "connecting" | "online" | "reconnecting" | "updating" | "replaced" | "closed";

export interface ClientState<View = unknown, Config = unknown> {
  status: ConnectionStatus;
  playerId: PlayerId | null;
  /** Kept while reconnecting, so the screen does not have to change. */
  room: RoomSnapshot<View, Config> | null;
  /** Why the player is no longer in the room they were in. `none` usually means the server restarted. */
  leftBecause: NoRoomReason | null;
  /** Games the server is running, or null until it has answered. */
  games: GameInfo[] | null;
  /** Every room on the server, newest first. Only kept up to date outside a room, and null until it is known. */
  rooms: RoomListing[] | null;
  /** Games kept on this device, newest first. The host of a room can load one with `loadSave(uid)`. */
  saves: SaveSummary[];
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
  /** Identifies the code this was built from. Only connects to a server with the same version. */
  version?: string;
  /** Called whenever the server turns out to have another version, for example to reload the page. */
  onOutdated?: () => void;
  outdatedRetryMs?: number;
}

interface Pending {
  id: string;
  request: Request;
  resolve(): void;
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
  /** Says that this player is in a room, to know after reopening the page that it is gone. */
  readonly #inRoomKey: string;
  readonly #version: string | undefined;
  readonly #onOutdated: (() => void) | undefined;
  readonly #outdatedRetryMs: number;
  #outdatedTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #saves: SaveStore;
  readonly #memory: MemoryStore;
  /** The room that knows what this player remembers. A restored room has to be told again. */
  #sharedWith: string | null = null;
  readonly #id: PlayerId;
  /** Apart from the state, since it changes many times a second. */
  #gestures: ReadonlyMap<PlayerId, Gesture> = new Map();
  #clockOffset = 0;
  #probing = false;
  #roomUid: string | null = null;
  #state: ClientState<View, Config> = {
    status: "connecting",
    playerId: null,
    room: null,
    leftBecause: null,
    games: null,
    rooms: null,
    saves: [],
  };

  constructor({
    url,
    profile = "default",
    storage,
    probeTimeoutMs = 2500,
    connectTimeoutMs = 5000,
    version,
    onOutdated,
    outdatedRetryMs = 5000,
  }: GameClientOptions) {
    this.#probeTimeoutMs = probeTimeoutMs;
    this.#storage = safeStorage(storage);
    this.#idKey = `bored-games:player:${profile}`;
    this.#inRoomKey = `bored-games:in-room:${profile}`;
    this.#version = version;
    this.#onOutdated = onOutdated;
    this.#outdatedRetryMs = outdatedRetryMs;
    const savedId = this.#storage.getItem(this.#idKey);
    this.#id = savedId && ID_PATTERN.test(savedId) ? savedId : randomId(12);
    this.#storage.setItem(this.#idKey, this.#id);
    this.#saves = new SaveStore(this.#storage, profile);
    this.#memory = new MemoryStore(this.#storage, profile);
    this.#state = { ...this.#state, saves: this.#saves.list() };

    this.#socket = io(url, {
      auth: (send) => send({ playerId: this.#id, version: this.#version }),
      // Connecting straight to WebSocket is faster. Polling is for networks that block it.
      transports: ["websocket", "polling"],
      tryAllTransports: true,
      reconnectionDelay: 250,
      reconnectionDelayMax: 5000,
      timeout: connectTimeoutMs,
      forceNew: true,
    });

    this.#socket.on("room", (update) => this.#onRoom(update));
    this.#socket.on("games", (games, version) => {
      if (this.#version !== undefined && version !== this.#version) this.#waitForUpdate();
      else this.#set({ games });
    });
    this.#socket.on("connect_error", (error) => {
      if (error.message === OUTDATED) this.#waitForUpdate();
    });
    this.#socket.on("rooms", (rooms) => this.#set({ rooms }));
    this.#socket.on("save", (update) => this.#onSave(update));
    this.#socket.on("remembered", (remembered) => this.#memory.add(remembered));
    this.#socket.on("gesture", (player, gesture) => {
      const next = new Map(this.#gestures);
      if (gesture) next.set(player, gesture);
      else next.delete(player);
      this.#gestures = next;
    });
    this.#socket.on("replaced", () => {
      this.#set({ status: "replaced" });
      this.#rejectAll(new GameError("replaced", "You are playing in another tab"));
      this.#socket.disconnect();
    });
    this.#socket.on("disconnect", (reason) => {
      const { status } = this.#state;
      if (status === "replaced" || status === "closed" || status === "updating") return;
      this.#noteStopped();
      this.#gestures = new Map();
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
  /** Closes any room for everyone in it. They keep their saves, and can load those in another room. */
  closeRoom = (code: string) => this.#request({ type: "closeRoom", code });
  rename = (name: string) => this.#request({ type: "rename", name });
  setSpectating = (spectating: boolean) => this.#request({ type: "setSpectating", spectating });
  /** Choose a team, when `room.teams` is true. The host can also move other people. */
  setTeam = (playerId: PlayerId, team: number) => this.#request({ type: "setTeam", playerId, team });
  setGame = (gameId: string) => this.#request({ type: "setGame", gameId });
  setConfig = (config: Config) => this.#request({ type: "setConfig", config });
  /** Everyone learns the current game together. See `room.walkthrough`. */
  startWalkthrough = () => this.#request({ type: "startWalkthrough" });
  endWalkthrough = () => this.#request({ type: "endWalkthrough" });
  /** The room goes on to the next chapter once everyone has finished this one, or right away for `everyone`. */
  finishChapter = (chapter: number, last: boolean, everyone = false) =>
    this.#request({ type: "finishChapter", chapter, last, everyone });
  /** Lets people who chose to watch follow along, in `room.walkthrough.steps`. */
  shareSteps = (chapter: number, steps: PracticeStep[]) => this.#request({ type: "shareSteps", chapter, steps });
  skipWalkthrough = (skip: boolean) => this.#request({ type: "skipWalkthrough", skip });
  start = () => this.#request({ type: "start" });
  /** Sets everyone's totals for the current game back to nothing. */
  resetTotals = () => this.#request({ type: "resetTotals" });
  backToLobby = () => this.#request({ type: "backToLobby" });
  /** Move on without waiting for a player whose turn it is, if `gameInfo.canSkip` is true. */
  skipTurn = (playerId: PlayerId) => this.#request({ type: "skipTurn", playerId });
  /** Remove someone. The game carries on without them if `gameInfo.canLeave` is true and enough players are left. */
  kick = (playerId: PlayerId) => this.#request({ type: "kick", playerId });
  /** Adds a computer player. `level` is the id of one of `gameInfo.bots`. Remove it again with `kick`. */
  addBot = (level: string) => this.#request({ type: "addBot", level });
  setBotLevel = (playerId: PlayerId, level: string) => this.#request({ type: "setBotLevel", playerId, level });
  makeHost = (playerId: PlayerId) => this.#request({ type: "makeHost", playerId });

  /** Stop or restart the clock. Anyone can do this, for example to carry on without a missing player. */
  setPaused = (paused: boolean) => this.#request({ type: "setPaused", paused });
  /** Pick up a game that stopped early, when `room.canContinue` is true. */
  continueGame = () => this.#request({ type: "continueGame" });

  /**
   * Turn the current room into a saved one, such as after the server restarted. Only the host can.
   * Its other players are brought in too, now or whenever they reconnect, unless they are in another room.
   */
  loadSave = (uid: string): Promise<void> => {
    const stored = this.#saves.get(uid);
    if (!stored) return Promise.reject(new GameError("not_found", "That save no longer exists"));
    const { save, stoppedAt } = stored;
    return this.#request({ type: "loadSave", save, stoppedAt });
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

  /** Adds an exported save to this device and returns its uid for `loadSave`. */
  importSave = (text: string): string => {
    const save = parseSave(text);
    if (!save) throw new GameError("bad_save", "That is not a saved game");
    this.#saves.put(save);
    this.#set({ saves: this.#saves.list() });
    return save.uid;
  };

  /**
   * Take the place of a disconnected player in this room, along with their cards and points. It is for good: they
   * come back as a newcomer. Also for someone who comes back on another device.
   */
  takeSeat = (playerId: PlayerId) => this.#request({ type: "takeSeat", playerId });

  /** Make a move. Rejects with a GameError if the rules do not allow it. */
  act = (action: Action) =>
    this.#request({ type: "act", action, stamp: this.#state.room?.game?.stamp ?? "" });

  /** Shows people watching what this player is doing. Lost while offline, since it would be old news afterwards. */
  shareGesture = (gesture: Gesture | null): void => {
    if (this.#socket.connected) this.#socket.emit("gesture", gesture);
  };

  /** While watching: what each player is doing right now. Changes too often to be part of the state, so look at it in every frame. */
  getGestures = (): ReadonlyMap<PlayerId, Gesture> => this.#gestures;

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
    clearTimeout(this.#outdatedTimer);
    this.#set({ status: "closed" });
    this.#rejectAll(new GameError("closed", "The connection was closed"));
    if (typeof window !== "undefined") window.removeEventListener("online", this.checkConnection);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.#onVisibility);
    this.#socket.disconnect();
  };

  #onVisibility = (): void => {
    if (document.visibilityState === "visible") this.checkConnection();
  };

  /** Either the server or this page is about to be updated, so try again until they are the same. */
  #waitForUpdate(): void {
    this.#set({ status: "updating" });
    this.#socket.disconnect();
    this.#onOutdated?.();
    clearTimeout(this.#outdatedTimer);
    this.#outdatedTimer = setTimeout(() => this.#socket.connect(), this.#outdatedRetryMs);
  }

  #onRoom(update: RoomUpdate): void {
    const previous = this.#state;
    const { game, walkthrough } = update.room ?? {};
    if (!walkthrough && (!game || game.players.includes(update.you))) this.#gestures = new Map();
    const wasInRoom = previous.room !== null || this.#storage.getItem(this.#inRoomKey) !== null;
    if (update.room) this.#storage.setItem(this.#inRoomKey, "yes");
    else this.#storage.removeItem(this.#inRoomKey);
    this.#clockOffset = update.serverNow - Date.now();
    if (!update.room && (update.reason === "left" || update.reason === "kicked")) this.#dropIfUnplayed(this.#roomUid);
    if (!update.room) this.#roomUid = this.#sharedWith = null;
    this.#set({
      status: "online",
      playerId: update.you,
      room: update.room as RoomSnapshot<View, Config> | null,
      leftBecause: update.room ? null : wasInRoom ? (update.reason ?? "none") : previous.leftBecause,
      saves: this.#saves.list(),
    });
    // The server always sends the room first after connecting, so anything unanswered was lost.
    if (previous.status !== "online") for (const pending of this.#pending.values()) this.#send(pending);
  }

  #onSave({ save, restoredFrom }: SaveUpdate): void {
    // The room was just loaded from a save, so what it was before no longer matters.
    if (this.#roomUid !== save.uid) this.#dropIfUnplayed(this.#roomUid);
    this.#roomUid = save.uid;
    const room = `${save.uid}.${save.epoch}`;
    if (room !== this.#sharedWith) {
      this.#sharedWith = room;
      this.#request({ type: "shareRemembered", remembered: this.#memory.all() }).catch(() => {}); // left already
    }
    const stored = this.#saves.get(save.uid);
    const mine = stored?.save;
    // The host loaded an older save than this one, and nobody has moved since.
    if (mine && restoredFrom && mine.epoch < save.epoch && isNewer(mine, restoredFrom)) {
      this.#request({ type: "offerSave", ...stored! }).catch(() => this.#keep(save));
      return;
    }
    this.#keep(save);
  }

  #dropIfUnplayed(uid: string | null): void {
    const save = uid && this.#saves.get(uid)?.save;
    if (save && !hasGame(save)) this.#saves.remove(save.uid);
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

  #request(request: Request): Promise<void> {
    const { status } = this.#state;
    if (status === "replaced") return Promise.reject(new GameError("replaced", "You are playing in another tab"));
    if (status === "closed") return Promise.reject(new GameError("closed", "The connection was closed"));
    return new Promise((resolve, reject) => {
      const pending: Pending = { id: randomId(12), request, resolve, reject };
      this.#pending.set(pending.id, pending);
      if (status === "online") this.#send(pending);
    });
  }

  #send({ id, request }: Pending): void {
    this.#socket.emit("request", id, request, (response: Response) => {
      const pending = this.#pending.get(id);
      if (!pending) return;
      this.#pending.delete(id);
      if (response.ok) pending.resolve();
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
