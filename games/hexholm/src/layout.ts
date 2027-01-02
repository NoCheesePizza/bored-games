import type { Area, DockArea, HexIsland, Vec3 } from "@bored/table";
import { GRIDS, type Size } from "./map.js";

export const TILE_HEIGHT = 0.2;
/** How far the sea is below the tiles and the docks. */
export const LEVEL = -0.16;
/** From the middle of a tile to its corners, so that both islands need about the same room. */
export const RADIUS: Record<Size, number> = { small: 1, large: 0.84 };

/** Another player's place. */
export const SEAT = { width: 2.7, depth: 1.24 };
/** Inside it, from its middle. */
export const inSeat = {
  name: [0, 0.03, -0.42] as Vec3,
  says: [0, 0.12, 0.78] as Vec3,
  card: (i: number, count: number): Vec3 => [-1.1 + i * Math.min(0.24, 1.35 / Math.max(1, count - 1)), 0.03 + i * 0.006, 0.1],
  secret: (i: number, count: number): Vec3 => [0.72 + i * Math.min(0.24, 0.42 / Math.max(1, count - 1)), 0.03 + i * 0.006, 0.1],
  cardScale: 0.3,
  award: (i: number): Vec3 => [-0.95 + i * 0.5, 0.03, 0.46],
};

export const PLATES = ["road", "village", "town", "card"] as const;
export type Plate = (typeof PLATES)[number];
export const PLATE_SIZE: [number, number] = [1.24, 1.5];

export interface Layout {
  home: Area;
  /** The other players, clockwise from the left. */
  seat: (index: number) => Vec3;
  /** Where the player's own things are, or a sixth seat for people watching. */
  own: Vec3;
  /** The player's own name and points. */
  name: { position: Vec3; size: [number, number] };
  /** What the player can build, with its price. */
  plate: (index: number) => Vec3;
  supply: (index: number) => Vec3;
  supplyScale: number;
  deck: Vec3;
  die: (index: number) => Vec3;
  /** The two awards, until somebody earns them. */
  award: (index: number) => Vec3;
  /** Where the player keeps awards of their own. */
  ownAward: (index: number) => Vec3;
  docks: DockArea[];
}

const dock = (left: number, right: number, far: number, near: number): DockArea => ({ position: [(left + right) / 2, 0, (far + near) / 2], size: [right - left, near - far] });
const seatDock = ([x, , z]: Vec3): DockArea => dock(x - SEAT.width / 2 - 0.08, x + SEAT.width / 2 + 0.08, z - SEAT.depth / 2 - 0.08, z + SEAT.depth / 2 + 0.08);

function tall(others: number): Layout {
  const crowd = others > 2;
  // Two sit at the far corners of the sea, and the rest behind the island.
  const corners: Vec3[] = [[-3.72, 0, -4.72], [3.72, 0, -4.72]];
  const back: Vec3[] = others === 3 ? [[0, 0, -6.15]] : others === 4 ? [[-1.5, 0, -6.15], [1.5, 0, -6.15]] : [[-2.95, 0, -6.15], [0, 0, -6.15], [2.95, 0, -6.15]];
  const seats = crowd ? [corners[0]!, ...back.slice(0, others - 2), corners[1]!] : corners;
  return {
    home: { left: -5.1, right: 5.1, far: crowd ? -6.95 : -5.5, near: 8 },
    seat: (i) => seats[i]!,
    own: [-2.4, 0, 6.35],
    name: { position: [0, 0.03, 7.62], size: [4.6, 0.46] },
    plate: (i) => [-4.42 + i * 1.33, 0, 6.42],
    supply: (i) => [1.18 + i * 0.89, 0, 6.3],
    supplyScale: 0.62,
    deck: [4.4, 0, 4.62],
    die: (i) => [-4.55 + i * 0.72, 0, 4.75],
    award: (i) => [3.5, 0.02, 4.3 + i * 0.6],
    ownAward: (i) => [-3, 0.02, 4.45 + i * 0.6],
    docks: [dock(-5.15, 5.15, 5.55, 7.95), dock(-5.05, -2.62, 4.02, 5.3), dock(3.05, 5.05, 3.95, 5.3), ...seats.map(seatDock)],
  };
}

function wide(others: number, own: boolean): Layout {
  const X = 7.05;
  const left = Math.ceil(others / 2);
  const row = (i: number) => -4.7 + i * 1.5;
  // Up the left side and down the right one.
  const seats = Array.from({ length: others }, (_, i): Vec3 => (i < left ? [-X, 0, row(left - 1 - i)] : [X, 0, row(i - left)]));
  return {
    home: { left: -8.6, right: 8.6, far: -5.5, near: 5.5 },
    seat: (i) => seats[i]!,
    own: [-X, 0, 3.5],
    name: { position: [-X, 0.03, 0.52], size: [2.78, 0.35] },
    plate: (i) => [-X - 0.68 + (i % 2) * 1.36, 0, 2.45 + Math.floor(i / 2) * 1.68],
    supply: (i) => [X - 0.95 + (i % 3) * 0.95, 0, 2.3 + Math.floor(i / 3) * 1.72],
    supplyScale: 0.66,
    deck: [X + 0.95, 0, 4.02],
    die: (i) => [X - 0.95 + i * 0.75, 0, 0.55],
    award: (i) => [X + 0.95, 0.02, 0.25 + i * 0.6],
    ownAward: (i) => [-X - 0.35 + i * 0.7, 0.02, 1.15],
    docks: [...(own ? [dock(-8.5, -5.6, 0.2, 5.25)] : []), dock(5.6, 8.5, -0.15, 5.25), ...seats.map(seatDock)],
  };
}

/** `own` is whether anyone sits in the player's place. */
export const makeLayout = (isWide: boolean, others: number, own: boolean): Layout => (isWide ? wide(others, own) : tall(others));

export const islandOf = (size: Size): HexIsland => ({
  key: `hexholm ${size}`,
  places: GRIDS[size].middles.map(({ x, z }) => [x * RADIUS[size], 0, z * RADIUS[size]]),
  radius: RADIUS[size],
});
export const cornerPlace = (size: Size, corner: number): Vec3 => {
  const { x, z } = GRIDS[size].corners[corner]!;
  return [x * RADIUS[size], TILE_HEIGHT, z * RADIUS[size]];
};
export const edgePlace = (size: Size, edge: number): Vec3 => {
  const { x, z } = GRIDS[size].edges[edge]!;
  return [x * RADIUS[size], TILE_HEIGHT, z * RADIUS[size]];
};
/** The number stands in the middle of a tile, and the bandit behind it. */
export const numberPlace = (size: Size, tile: number): Vec3 => {
  const { x, z } = GRIDS[size].middles[tile]!;
  return [x * RADIUS[size], TILE_HEIGHT, (z + 0.16) * RADIUS[size]];
};
export const banditPlace = (size: Size, tile: number): Vec3 => {
  const { x, z } = GRIDS[size].middles[tile]!;
  return [x * RADIUS[size], TILE_HEIGHT, (z - 0.42) * RADIUS[size]];
};
/** In the sea in front of a harbour, and the way out there. */
export const portPlace = (size: Size, edge: number): { at: Vec3; out: [number, number] } => {
  const { x, z, tiles } = GRIDS[size].edges[edge]!;
  const middle = GRIDS[size].middles[tiles[0]!]!;
  const far = Math.hypot(x - middle.x, z - middle.z);
  const out: [number, number] = [(x - middle.x) / far, (z - middle.z) / far];
  const radius = RADIUS[size];
  return { at: [x * radius + out[0] * 0.58, LEVEL + 0.02, z * radius + out[1] * 0.58], out };
};
