import type { GameSnapshot, PlayerId, SessionSave } from "@bored/engine";

export interface GameInfo {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
}

export interface RoomMember {
  id: PlayerId;
  name: string;
  connected: boolean;
  /** Chose to watch instead of play. */
  spectating: boolean;
}

/** The result of a finished game, for leaderboards. Kept in browsers and shared between friends. */
export interface GameRecord {
  /** The game's own id, so a result is never counted twice. */
  id: string;
  gameId: string;
  /** Server time in milliseconds. */
  finishedAt: number;
  players: { id: PlayerId; name: string; won: boolean; score?: number }[];
}

/** For each game id, ids of things its players have had, such as questions. Longest ago first. */
export type Remembered = Record<string, string[]>;

/** Everyone's results in one game, added up until the leader resets them. */
export interface Totals {
  games: number;
  /** The last game added, so it is never added twice. */
  lastId: string;
  players: {
    id: PlayerId;
    name: string;
    won: number;
    /** Scores added up, or games won if the game has no scores. */
    points: number;
    /** Points from the last game, or null if they were not in it. */
    last: number | null;
  }[];
}

export type RoomStatus = "lobby" | "playing" | "finished";

/** The whole room as one member sees it. Always sent in full, so there is nothing to catch up on. */
export interface RoomSnapshot<View = unknown, Config = unknown> {
  code: string;
  gameInfo: GameInfo;
  status: RoomStatus;
  leaderId: PlayerId;
  members: RoomMember[];
  config: Config;
  game: GameSnapshot<View> | null;
  /** Why the last game stopped early, if it did. */
  notice: string | null;
  /** The last game stopped early and can be picked up again with `continueGame`. */
  canContinue: boolean;
  /** The result of the game on screen, once it has finished. */
  record: GameRecord | null;
  /** Null until a game has finished. Includes the one on screen once that has finished. */
  totals: Totals | null;
}

/**
 * A whole room, kept in every member's browser so the game survives if the server does not.
 * It includes everyone's hidden information, so never show its contents.
 */
export interface RoomSave {
  format: 1;
  /** Identifies the room for good. Codes can be reused. */
  uid: string;
  /** Goes up with each restore, and `revision` with each change, so newer saves can be told apart. */
  epoch: number;
  revision: number;
  /** Server time in milliseconds. */
  savedAt: number;
  code: string;
  gameId: string;
  gameName: string;
  gameVersion: number;
  config: unknown;
  leaderId: PlayerId;
  members: Omit<RoomMember, "connected">[];
  status: RoomStatus;
  notice: string | null;
  session: SessionSave | null;
  /** A game that stopped early, with the names of its players. */
  stopped: { session: SessionSave; names: [PlayerId, string][] } | null;
  /** By game id. */
  totals?: Record<string, Totals>;
}

export interface SaveUpdate {
  save: RoomSave;
  /**
   * Set while a restored room has not been played in yet, to the save it was restored from.
   * Someone holding a newer save from before the restart should send it.
   */
  restoredFrom: { epoch: number; revision: number } | null;
}

/** Why a player is not in a room. `none` means the server knows of no room for them. */
export type NoRoomReason = "none" | "left" | "kicked" | "closed";

export interface RoomUpdate {
  you: PlayerId;
  serverNow: number;
  room: RoomSnapshot | null;
  reason?: NoRoomReason;
}

export type Request =
  | { type: "createRoom"; gameId: string; name: string }
  | { type: "joinRoom"; code: string; name: string }
  | { type: "leaveRoom" }
  | { type: "rename"; name: string }
  | { type: "setSpectating"; spectating: boolean }
  | { type: "act"; action: unknown; stamp: string }
  | { type: "setPaused"; paused: boolean }
  | { type: "continueGame" }
  /**
   * Adds results to the room's list and asks for everything from position `after` on. Asking again
   * from the same position gives the same answer, so nothing is lost with a connection.
   */
  | { type: "shareRecords"; records: GameRecord[]; after: number; remembered?: Remembered }
  /** `stoppedAt` is the server time when the sender lost the connection, if known. */
  | { type: "restoreRoom"; save: RoomSave; stoppedAt: number; name: string }
  // Leader only
  | { type: "setGame"; gameId: string }
  | { type: "setConfig"; config: unknown }
  | { type: "start" }
  | { type: "backToLobby" }
  | { type: "resetTotals" }
  | { type: "kick"; playerId: PlayerId }
  | { type: "makeLeader"; playerId: PlayerId };

export type ErrorCode =
  | "bad_request"
  | "not_allowed"
  | "rule"
  | "room_not_found"
  | "game_not_found"
  | "bad_save"
  | "server_full"
  | "internal";

export type Response =
  | { ok: true; records?: { list: GameRecord[]; next: number } }
  | { ok: false; code: ErrorCode; message: string };

export interface ClientToServerEvents {
  /** `id` lets the server recognise a request that was sent again after a reconnect. */
  request(id: string, request: Request, reply: (response: Response) => void): void;
  probe(reply: () => void): void;
}

export interface ServerToClientEvents {
  room(update: RoomUpdate): void;
  save(update: SaveUpdate): void;
  /** The room's list of results has grown to this length. */
  records(count: number): void;
  /** Keep these for this player's next room. */
  remembered(remembered: Remembered): void;
  /** The games this server is running, sent on every connection. */
  games(games: GameInfo[]): void;
  /** The same player connected from somewhere else. */
  replaced(): void;
}
