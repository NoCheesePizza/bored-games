import type { GameSnapshot, PlayerId } from "@bored/engine";

/** Sent by the server when the same player connects from somewhere else. */
export const REPLACED_EVENT = "replaced";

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
  // Leader only
  | { type: "setGame"; gameId: string }
  | { type: "setConfig"; config: unknown }
  | { type: "start" }
  | { type: "backToLobby" }
  | { type: "kick"; playerId: PlayerId }
  | { type: "makeLeader"; playerId: PlayerId };

export type ErrorCode =
  | "bad_request"
  | "not_allowed"
  | "rule"
  | "room_not_found"
  | "game_not_found"
  | "server_full"
  | "internal";

export type Response = { ok: true } | { ok: false; code: ErrorCode; message: string };

export interface ClientToServerEvents {
  /** `id` lets the server recognise a request that was sent again after a reconnect. */
  request(id: string, request: Request, reply: (response: Response) => void): void;
  probe(reply: () => void): void;
}

export interface ServerToClientEvents {
  room(update: RoomUpdate): void;
  replaced(): void;
}
