import type { PlayerId } from "@bored/engine";
import type {
  ClientToServerEvents,
  ErrorCode,
  NoRoomReason,
  Request,
  Response,
  RoomSnapshot,
  RoomUpdate,
  ServerToClientEvents,
} from "@bored/protocol";
import { io, type Socket } from "socket.io-client";

export type * from "@bored/protocol";
export type * from "@bored/engine";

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
}

/** The server refused a request. `message` can be shown to the player. */
export class GameError extends Error {
  override name = "GameError";
  constructor(
    readonly code: ErrorCode | "replaced" | "closed",
    message: string,
  ) {
    super(message);
  }
}

export interface GameClientOptions {
  url: string;
  /** Use different names to be several players in one browser while testing. */
  profile?: string;
  storage?: Pick<Storage, "getItem" | "setItem">;
  /** When returning to the tab, how long the server has to answer before reconnecting. */
  probeTimeoutMs?: number;
  /** Give up on a connection attempt that gets no answer after this long, and try again. */
  connectTimeoutMs?: number;
}

interface Pending {
  id: string;
  request: Request;
  resolve(): void;
  reject(error: GameError): void;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

function randomId(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

function loadToken(profile: string, storage: GameClientOptions["storage"]): string {
  const key = `bored-games:token:${profile}`;
  try {
    // Reading localStorage itself can throw when the browser blocks it.
    const store = storage ?? localStorage;
    const saved = store.getItem(key);
    if (saved && TOKEN_PATTERN.test(saved)) return saved;
    const token = randomId(24);
    store.setItem(key, token);
    return token;
  } catch {
    return randomId(24); // Works until the page is refreshed.
  }
}

/** Keeps one player connected. Has no UI, and `subscribe`/`getState` fit React's useSyncExternalStore. */
export class GameClient<View = unknown, Action = unknown, Config = unknown> {
  readonly #socket: Socket<ServerToClientEvents, ClientToServerEvents>;
  readonly #listeners = new Set<() => void>();
  readonly #pending = new Map<string, Pending>();
  readonly #probeTimeoutMs: number;
  #clockOffset = 0;
  #probing = false;
  #state: ClientState<View, Config> = {
    status: "connecting",
    playerId: null,
    room: null,
    leftBecause: null,
  };

  constructor({
    url,
    profile = "default",
    storage,
    probeTimeoutMs = 2500,
    connectTimeoutMs = 5000,
  }: GameClientOptions) {
    this.#probeTimeoutMs = probeTimeoutMs;
    this.#socket = io(url, {
      auth: { token: loadToken(profile, storage) },
      // Connecting straight to WebSocket is faster. Polling is for networks that block it.
      transports: ["websocket", "polling"],
      tryAllTransports: true,
      reconnectionDelay: 250,
      reconnectionDelayMax: 5000,
      timeout: connectTimeoutMs,
      forceNew: true,
    });

    this.#socket.on("room", (update) => this.#onRoom(update));
    this.#socket.on("replaced", () => {
      this.#set({ status: "replaced" });
      this.#rejectAll(new GameError("replaced", "You are playing in another tab"));
      this.#socket.disconnect();
    });
    this.#socket.on("disconnect", (reason) => {
      if (this.#state.status === "replaced" || this.#state.status === "closed") return;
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
  backToLobby = () => this.#request({ type: "backToLobby" });
  kick = (playerId: PlayerId) => this.#request({ type: "kick", playerId });
  makeLeader = (playerId: PlayerId) => this.#request({ type: "makeLeader", playerId });

  /** Make a move. Rejects with a GameError if the rules do not allow it. */
  act = (action: Action) =>
    this.#request({ type: "act", action, stamp: this.#state.room?.game?.stamp ?? "" });

  /** Milliseconds left on a game timer, corrected for this device's clock, or null if it is not running. */
  timeLeft = (name: string): number | null => {
    const timer = this.#state.room?.game?.timers.find((t) => t.name === name);
    return timer ? Math.max(0, timer.endsAt - (Date.now() + this.#clockOffset)) : null;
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
    this.#set({
      status: "online",
      playerId: update.you,
      room: update.room as RoomSnapshot<View, Config> | null,
      leftBecause: update.room ? null : previous.room ? (update.reason ?? "none") : previous.leftBecause,
    });
    // The server always sends the room first after connecting, so anything unanswered was lost.
    if (previous.status !== "online") for (const pending of this.#pending.values()) this.#send(pending);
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
