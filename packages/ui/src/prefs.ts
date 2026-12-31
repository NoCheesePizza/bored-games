import { useSyncExternalStore } from "react";

/** One person's choices on one device. Rules of a game belong in its config instead. */
export interface Prefs {
  name: string;
  muted: boolean;
  /** Draws 3D tables with less detail, for slower devices. */
  simpleGraphics: boolean;
}

const START: Prefs = { name: "", muted: false, simpleGraphics: false };
const keyOf = (key: keyof Prefs) => `bored-games:${key}`;
const listeners = new Set<() => void>();
let prefs: Prefs = { ...START, name: read("name") ?? "", muted: read("muted") === "yes", simpleGraphics: read("simpleGraphics") === "yes" };

function read(key: keyof Prefs): string | null {
  try {
    return localStorage.getItem(keyOf(key));
  } catch {
    return null;
  }
}

export const getPrefs = (): Prefs => prefs;

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  prefs = { ...prefs, [key]: value };
  try {
    localStorage.setItem(keyOf(key), typeof value === "boolean" ? (value ? "yes" : "no") : value);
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
