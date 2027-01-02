import { useSyncExternalStore } from "react";

/** One person's choices on one device. Rules of a game belong in its config instead. */
export interface Prefs {
  name: string;
  muted: boolean;
  /** Draws 3D tables with less detail, for slower devices. */
  simpleGraphics: boolean;
  /** How fast cards are dealt and drawn, in every game. */
  drawSpeed: DrawSpeed;
  /** The last game this person chose for a room. */
  game: string;
  /** The looks they chose for each game. See `looks` in `GameUI`. */
  looks: Record<string, Looks>;
}

export const DRAW_SPEEDS = ["slow", "normal", "fast"] as const;
export type DrawSpeed = (typeof DRAW_SPEEDS)[number];
export type Looks = Record<string, string>;

const START: Prefs = { name: "", muted: false, simpleGraphics: false, drawSpeed: "normal", game: "", looks: {} };
const keyOf = (key: keyof Prefs) => `bored-games:${key}`;
const listeners = new Set<() => void>();
let prefs: Prefs = { ...START, name: read("name") ?? "", muted: read("muted") === "yes", simpleGraphics: read("simpleGraphics") === "yes", drawSpeed: DRAW_SPEEDS.find((speed) => speed === read("drawSpeed")) ?? START.drawSpeed, game: read("game") ?? "", looks: readLooks() };

function read(key: keyof Prefs): string | null {
  try {
    return localStorage.getItem(keyOf(key));
  } catch {
    return null;
  }
}

function readLooks(): Prefs["looks"] {
  try {
    return JSON.parse(read("looks") ?? "{}");
  } catch {
    return {};
  }
}

export const getPrefs = (): Prefs => prefs;

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  prefs = { ...prefs, [key]: value };
  try {
    localStorage.setItem(keyOf(key), typeof value === "boolean" ? (value ? "yes" : "no") : typeof value === "string" ? value : JSON.stringify(value));
  } catch {
    // Not remembered, which is fine.
  }
  for (const listener of listeners) listener();
}

export const usePrefs = (): Prefs =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, getPrefs);
