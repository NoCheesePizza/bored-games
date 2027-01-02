import type { Gesture, PlayerId } from "@bored/client";
export type { Gesture } from "@bored/client";
import { createContext, useContext } from "react";
import type { PlayerInfo } from "../blocks/players.js";

/** Connects a table to those of other people in the room. */
export interface GestureLink {
  /** Shows what this player is doing. Null if nobody is watching, or if they are watching themselves. */
  share: ((gesture: Gesture | null) => void) | null;
  /** What everyone playing is doing, for someone who is watching. Otherwise null. */
  watched: (() => ReadonlyMap<PlayerId, Gesture>) | null;
  players: PlayerInfo[];
  /** Everyone the game is waiting for. */
  active: readonly string[];
}

const GestureContext = createContext<GestureLink>({ share: null, watched: null, players: [], active: [] });
export const GestureProvider = GestureContext.Provider;

/** For the table, which uses this by itself. Games do not need it. */
export const useGestures = (): GestureLink => useContext(GestureContext);
