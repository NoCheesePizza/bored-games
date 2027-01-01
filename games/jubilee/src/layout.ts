import type { Area, Vec3 } from "@bored/table";
import { COLORS, type Color } from "./cards.js";

/** From the middle of a tile to its corners. */
export const RADIUS = 1;
export const TILE_HEIGHT = 0.3;
export const SHELF_HEIGHT = 0.08;

interface Place {
  at: Vec3;
  scale: number;
}
interface Flat {
  position: Vec3;
  size: [width: number, height: number];
}
/** Coins lying side by side, with room for all of them. */
interface Coins {
  at: (index: number) => Vec3;
  mat: Flat;
  label: Vec3;
}

/** Every place for cards has words that say what lies there. */
type CardPlace = "next" | "later" | "lasting" | "used" | "past";

export interface Layout {
  home: Area;
  /** The calamity that happens next. */
  next: Place;
  /** The ones after it, soonest first. */
  later: (index: number, count: number) => Place;
  /** Calamities that last all season. */
  lasting: (index: number) => Place;
  used: Place;
  past: Place;
  /** Above or below the cards, in short words where there is little room. */
  signs: { places: Record<CardPlace, { at: Vec3; width: number }>; height: number; short: boolean };
  decks: Record<"summer" | "winter", Place>;
  dice: Record<"direction" | "tile", Vec3>;
  /** Where the season is written when there are no calamities. */
  season: Vec3;
  /** The plank that all the idols stand on. */
  shelf: Flat;
  /** The middle of a pair of idols. */
  pair: (color: Color) => Vec3;
  /** How far the idols of a pair are to either side of its middle. */
  apart: number;
  pairSize: [width: number, height: number];
  heart: (index: number) => Vec3;
  /** The player's gold. */
  purse: Coins;
  bank: Coins;
  /** Wooden decks in the water, under everything that is not on the island. */
  docks: Flat[];
  /** Plants that are not on the island. */
  plant: (index: number) => Vec3;
}

const COLUMNS = 5;
const ROWS = 3;
/** Coins around a middle, with a name above or below. */
const coins = (x: number, z: number, pitch: number, labelAbove = false): Coins => ({
  at: (index) => [x + ((index % COLUMNS) - (COLUMNS - 1) / 2) * pitch, 0.02, z + (Math.floor(index / COLUMNS) - (ROWS - 1) / 2) * pitch],
  mat: { position: [x, 0, z], size: [COLUMNS * pitch + 0.04, ROWS * pitch + 0.04] },
  label: [x, 0.02, z + (labelAbove ? -1 : 1) * ((ROWS / 2) * pitch + 0.16)],
});
const plants = (x: number, z: number) => (index: number): Vec3 => [x + ((index % 3) - 1) * 0.6, 0, z + (index < 3 ? -0.3 : 0.3)];

const dock = (left: number, right: number, far: number, near: number): Flat => ({ position: [(left + right) / 2, 0, (far + near) / 2], size: [right - left, near - far] });

/** All cards beside the island are equally large. */
const TALL_CARD = 0.85;
const WIDE_CARD = 1.05;
const ROW = -5.45;
const SIGNS = -6.54;
const tall: Layout = {
  home: { left: -4.45, right: 4.45, far: -7, near: 6.05 },
  next: { at: [3.25, 0, ROW], scale: TALL_CARD },
  later: (index, count) => ({ at: [1.95 - index * Math.min(0.7, 1.75 / Math.max(1, count - 1)), 0.03 * (6 - index), ROW], scale: TALL_CARD }),
  lasting: (index) => ({ at: [-1.7 + index * 0.2, 0.01 + index * 0.03, ROW], scale: TALL_CARD }),
  used: { at: [-4, 0, ROW], scale: TALL_CARD },
  past: { at: [-2.85, 0, ROW], scale: TALL_CARD },
  signs: {
    places: {
      next: { at: [3.25, 0.02, SIGNS], width: 1.2 },
      later: { at: [1.1, 0.02, SIGNS], width: 1.8 },
      lasting: { at: [-1.65, 0.02, SIGNS], width: 1.25 },
      used: { at: [-4, 0.02, SIGNS], width: 1.05 },
      past: { at: [-2.85, 0.02, SIGNS], width: 1.05 },
    },
    height: 0.33,
    short: true,
  },
  decks: { summer: { at: [-4, 0, -3.4], scale: 0.6 }, winter: { at: [-3.15, 0, -3.4], scale: 0.6 } },
  dice: { direction: [3.2, 0, 5.3], tile: [3.95, 0, 5.3] },
  season: [1.3, 0.02, ROW],
  shelf: { position: [-1.65, 0, 5.35], size: [5.4, 1.4] },
  pair: (color) => [-1.65 + (COLORS.indexOf(color) - 1) * 1.77, SHELF_HEIGHT, 5.2],
  apart: 0.42,
  pairSize: [1.72, 1.3],
  heart: (index) => [1.5 + index * 0.52, 0, 5.3],
  purse: coins(3.55, 3.5, 0.36),
  bank: coins(3.55, -3.55, 0.36, true),
  plant: plants(-3.5, 3.5),
  docks: [dock(-4.75, 4.75, -7.15, -4.5), dock(-4.6, -2.6, -4.1, -2.75), dock(2.5, 4.65, -4.4, -2.9), dock(-4.75, 4.75, 4.5, 6.35), dock(2.5, 4.65, 2.85, 4.4), dock(-4.5, -2.55, 2.85, 4.15)],
};
const LEFT = -5.75;
const wide: Layout = {
  home: { left: -6.9, right: 9.05, far: -4.9, near: 4.5 },
  next: { at: [6.6, 0, -3.02], scale: WIDE_CARD },
  later: (index, count) => ({ at: [8.56 - index * Math.min(1.15, 3.1 / Math.max(1, count - 1)), 0.03 * (6 - index), -0.25], scale: WIDE_CARD }),
  // The newest is furthest back, with its name above the others.
  lasting: (index) => ({ at: [8.42, Math.max(0.01, 0.1 - index * 0.03), 2.77 - index * 0.34], scale: WIDE_CARD }),
  used: { at: [5.54, 0, 2.77], scale: WIDE_CARD },
  past: { at: [6.98, 0, 2.77], scale: WIDE_CARD },
  signs: {
    places: {
      next: { at: [6.6, 0.02, -4.36], width: 3.2 },
      later: { at: [7.01, 0.02, -1.47], width: 2.6 },
      lasting: { at: [8.42, 0.02, 3.97], width: 1.5 },
      used: { at: [5.54, 0.02, 3.97], width: 1.34 },
      past: { at: [6.98, 0.02, 3.97], width: 1.34 },
    },
    height: 0.38,
    short: false,
  },
  decks: { summer: { at: [3.2, 0, -3.55], scale: 0.65 }, winter: { at: [4.15, 0, -3.55], scale: 0.65 } },
  dice: { direction: [8.4, 0, -3.5], tile: [8.4, 0, -2.6] },
  season: [6.4, 0.02, -1.7],
  shelf: { position: [LEFT, 0, -1.72], size: [2.2, 5.6] },
  pair: (color) => [LEFT, SHELF_HEIGHT, (COLORS.indexOf(color) - 1) * 1.86 - 1.95],
  apart: 0.46,
  pairSize: [2.1, 1.6],
  heart: (index) => [LEFT + (index - 1) * 0.62, 0, 1.65],
  purse: coins(LEFT, 3, 0.42),
  bank: coins(-3.55, 3.55, 0.36),
  plant: plants(3.5, 3.6),
  docks: [dock(-7.1, -4.55, -5, 4.5), dock(4.72, 9.3, -4.75, 4.4), dock(2.72, 4.64, -4.3, -2.85), dock(-4.47, -2.62, 2.85, 4.5), dock(2.55, 4.64, 2.95, 4.25)],
};
export const makeLayout = (isWide: boolean) => (isWide ? wide : tall);
