import type { Area, Vec3 } from "@bored/table";
import type { Color } from "./cards.js";

/** From the middle of a tile to its corners. */
export const RADIUS = 1;
export const TILE_HEIGHT = 0.3;

interface Place {
  at: Vec3;
  scale: number;
}

export interface Layout {
  home: Area;
  /** The calamity that happens next. */
  next: Place;
  /** The ones after it, soonest first. */
  later: (index: number, count: number) => Place;
  /** Calamities that last all season. */
  lasting: (index: number) => Place;
  used: Place;
  die: Vec3;
  /** Where the season is written when there are no calamities. */
  season: Vec3;
}

const ROW = -5.55;
const tall: Layout = {
  home: { left: -4.45, right: 4.45, far: -7.9, near: 4.5 },
  next: { at: [2.35, 0, ROW], scale: 1.1 },
  later: (index, count) => ({ at: [1.05 - index * Math.min(0.92, 2.76 / Math.max(1, count - 1)), 0.03 * (4 - index), ROW + 0.1], scale: 0.85 }),
  lasting: (index) => ({ at: [-2.75 + index * 0.25, index * 0.03, ROW + 0.1], scale: 0.7 }),
  used: { at: [-3.85, 0, ROW + 0.1], scale: 0.85 },
  die: [3.75, 0, ROW],
  season: [0.4, 0, ROW + 0.1],
};
const wide: Layout = {
  home: { left: -4.5, right: 9.3, far: -4.9, near: 4.5 },
  next: { at: [6.2, 0, -2.5], scale: 1.75 },
  later: (index, count) => ({ at: [8.45 - index * Math.min(1.15, 3.3 / Math.max(1, count - 1)), 0.03 * (4 - index), 0.6], scale: 0.9 }),
  lasting: (index) => ({ at: [7.2 + index * 0.6, index * 0.03, 2.9], scale: 0.9 }),
  used: { at: [5.4, 0, 2.9], scale: 0.9 },
  die: [8.3, 0, -2.5],
  season: [6.9, 0, -2],
};
export const makeLayout = (isWide: boolean) => (isWide ? wide : tall);

/** The corners around the island. */
export const CORNERS: Record<Color | "purse", [x: number, z: number]> = {
  leaf: [-3.45, -3.5],
  water: [3.45, -3.5],
  sun: [-3.45, 3.45],
  purse: [3.45, 3.45],
};
