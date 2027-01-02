import type { GameSnapshot, PlayerId, PracticeStep, SessionSave } from "@bored/engine";

export interface GameInfo {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /** Whether the host can skip someone's turn. */
  canSkip: boolean;
  /** Whether the game carries on when someone leaves, as long as `minPlayers` are left. */
  canLeave: boolean;
  /** Difficulties the host can choose for bots, easiest first. Empty if the game has no bots. */
  bots: { id: string; name: string }[];
}

export interface RoomMember {
  id: PlayerId;
  name: string;
  connected: boolean;
  /** Someone else may take their place: they have been disconnected for long enough, or are a bot. */
  seatOpen: boolean;
  /** Chose to watch instead of play. */
  spectating: boolean;
  /** Only matters while `RoomSnapshot.teams` is true. */
  team: number;
  /** Which player colour they have. Stays the same when others leave. */
  color: number;
  /** The difficulty of a bot. Left out for people. Bots always count as connected. */
  bot?: string;
}

/** For each game id, ids of things its players have had, such as questions. Longest ago first. */
export type Remembered = Record<string, string[]>;

/** Everyone's results in one game, added up until the host resets them. */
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

/** Everyone learning the game together, each in a practice game of their own. */
export interface WalkthroughStatus {
  /** The chapter everyone is in, starting from 0. */
  chapter: number;
  /** Who has finished it and is waiting for the others. */
  done: PlayerId[];
  /** Who chose not to take part. */
  skipped: PlayerId[];
  /** Who still has to finish. */
  waitingFor: PlayerId[];
  /** What everyone has done in this chapter, to follow along. Only sent to people who chose to watch. */
  steps: Record<PlayerId, PracticeStep[]>;
}

export type RoomStatus = "lobby" | "playing" | "finished";

/** The whole room as one member sees it. Always sent in full, so there is nothing to catch up on. */
export interface RoomSnapshot<View = unknown, Config = unknown> {
  /** Identifies the room for good, and matches its save. */
  uid: string;
  code: string;
  gameInfo: GameInfo;
  status: RoomStatus;
  hostId: PlayerId;
  members: RoomMember[];
  config: Config;
  /** Whether the current settings mean playing in teams. */
  teams: boolean;
  game: GameSnapshot<View> | null;
  walkthrough: WalkthroughStatus | null;
  /** Why the last game stopped early, if it did. */
  notice: string | null;
  /** The last game stopped early and can be picked up again with `continueGame`. */
  canContinue: boolean;
  /** Null until a game has finished. Includes the one on screen once that has finished. */
  totals: Totals | null;
}

/** A room as shown to people who are not in one. */
export interface RoomListing {
  uid: string;
  code: string;
  gameId: string;
  gameName: string;
  status: RoomStatus;
  host: string;
  /** Everyone's names apart from bots, with the host's first. */
  members: string[];
  /** The player color of each of them. */
  colors: number[];
  /** How many of them are connected. */
  connected: number;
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
  members: Omit<RoomMember, "connected" | "seatOpen">[];
  status: RoomStatus;
  notice: string | null;
  session: SessionSave | null;
  /** A game that stopped early, with the names of its players. */
  stopped: { session: SessionSave; names: [PlayerId, string][]; bots?: Record<PlayerId, string> } | null;
  /** By game id. */
  totals?: Record<string, Totals>;
  /** The chapter of the walkthrough they were in, if any. */
  walkthrough?: number | null;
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
  /** Anyone can close any room, to free the server's memory. Players keep their saves. */
  | { type: "closeRoom"; code: string }
  /** Take the place of a bot, or of someone who is disconnected, for good. */
  | { type: "takeSeat"; playerId: PlayerId }
  | { type: "rename"; name: string }
  | { type: "setSpectating"; spectating: boolean }
  /** Only the host can choose for someone else. */
  | { type: "setTeam"; playerId: PlayerId; team: number }
  | { type: "act"; action: unknown; stamp: string }
  | { type: "setPaused"; paused: boolean }
  | { type: "continueGame" }
  /** What this player has had in earlier games, sent once after entering a room. */
  | { type: "shareRemembered"; remembered: Remembered }
  /** Sent by itself when a room was loaded from an older save than this one. See `SaveUpdate.restoredFrom`. */
  | { type: "offerSave"; save: RoomSave; stoppedAt: number }
  /** This player has finished a chapter. The host can also move on without waiting for the others. */
  | { type: "finishChapter"; chapter: number; last: boolean; everyone: boolean }
  /** Everything this player has done in a chapter so far. */
  | { type: "shareSteps"; chapter: number; steps: PracticeStep[] }
  /** Leaves the walkthrough, or joins in again. */
  | { type: "skipWalkthrough"; skip: boolean }
  // Host only
  /** Turns the room into the saved one. `stoppedAt` is the server time when the sender lost the connection, if known. */
  | { type: "loadSave"; save: RoomSave; stoppedAt: number }
  | { type: "setGame"; gameId: string }
  | { type: "setConfig"; config: unknown }
  | { type: "start" }
  | { type: "startWalkthrough" }
  | { type: "endWalkthrough" }
  | { type: "backToLobby" }
  | { type: "resetTotals" }
  | { type: "skipTurn"; playerId: PlayerId }
  | { type: "addBot"; level: string }
  /** Removing one is done with `kick`. */
  | { type: "setBotLevel"; playerId: PlayerId; level: string }
  | { type: "kick"; playerId: PlayerId }
  | { type: "makeHost"; playerId: PlayerId };

/** What a player is doing with their mouse or finger right now, for people who are watching. Never saved. */
export interface Gesture {
  /** The id of the thing under their mouse, or that they have picked. */
  hover: string | null;
  /** The card they are looking at up close. */
  look: string | null;
  drag: {
    id: string;
    /** The place under it, where it could be dropped. */
    over: string | null;
    /** Where it is on the table. Null while it is still in their hand. */
    at: [x: number, z: number] | null;
    /** Whether their table is laid out for a wide screen. On another layout, `at` means nothing. */
    wide: boolean;
  } | null;
}

/** Refuses a connection from a website that was built from different code than the server. */
export const OUTDATED = "outdated";

export type ErrorCode =
  | "bad_request"
  | "not_allowed"
  | "rule"
  | "room_not_found"
  | "game_not_found"
  | "bad_save"
  | "server_full"
  | "internal";

export type Response = { ok: true } | { ok: false; code: ErrorCode; message: string };

export interface ClientToServerEvents {
  /** `id` lets the server recognise a request that was sent again after a reconnect. */
  request(id: string, request: Request, reply: (response: Response) => void): void;
  probe(reply: () => void): void;
  /** Null when they are doing nothing. Only passed on to people watching. */
  gesture(gesture: Gesture | null): void;
}

export interface ServerToClientEvents {
  room(update: RoomUpdate): void;
  save(update: SaveUpdate): void;
  /** Keep these for this player's next room. */
  remembered(remembered: Remembered): void;
  /** The games this server is running and its version, sent first on every connection. */
  games(games: GameInfo[], version?: string): void;
  /** Every room, newest first. Sent to people who are not in one, whenever it changes. */
  rooms(rooms: RoomListing[]): void;
  /** What one of the players is doing. Only sent to people watching. */
  gesture(player: PlayerId, gesture: Gesture | null): void;
  /** The same player connected from somewhere else. */
  replaced(): void;
}
