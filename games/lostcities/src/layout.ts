import type { Area, Vec3 } from "@bored/table";
import { BRIDGE_STONE, COLORS, LAST_STONE, type Color } from "./rules.js";

const PITCH = 1.75;
const STEP = 1.12;
const GAP = 0.55;
const EDGE = 4.95;
/** How far the map goes past the first and last stones. */
const MAP_START = -1;
const MAP_END = 2.2;
const END = (LAST_STONE - 1) * STEP + GAP;

/** How far along its path a stone is. */
const along = (stone: number) => (stone - 1) * STEP + (stone >= BRIDGE_STONE ? GAP : 0);
const RIVER = (along(BRIDGE_STONE - 1) + along(BRIDGE_STONE)) / 2;
const across = (color: Color) => (COLORS.indexOf(color) - 2) * PITCH;

/**
 * Where everything goes. On a tall screen the paths lead away from the player, and on a wide one
 * they run from left to right. People watching see every hand, in an extra row behind each player's side.
 */
/** Where the signs are on a tall screen, from near to far. */
const SIGNS = 6.96;

export function makeLayout(wide: boolean, watching = false) {
  /** `u` is along the paths and `v` is across them. */
  const at = (u: number, v: number, y = 0): Vec3 => (wide ? [u, y, v] : [v, y, -u]);
  const size = (u: number, v: number): [number, number] => (wide ? [u, v] : [v, u]);
  const areaCentre = (index: number, count: number): Vec3 => {
    const x = (index - (count - 1) / 2) * 6.6;
    return wide ? [x + END / 2, 0, -8.8] : [x, 0, -END - 5.4];
  };
  const behind = watching ? 3.85 : 2.3;
  /** Their name is at the near edge of their side, so that this player can always see it. */
  const nameDepth = 2.36;
  return {
    wide,
    pitch: PITCH,
    map: { position: at((END + MAP_END + MAP_START) / 2, 0, 0.012), size: size(END + MAP_END - MAP_START, PITCH * 5 + 0.7) },
    stone: (color: Color, stone: number, y = 0) => at(along(stone), across(color), y),
    tile: (color: Color, stone: number, y = 0): Vec3 => {
      const [x, , z] = at(along(stone), across(color));
      return [x + (wide ? 0.33 : 0.62), y, z + (wide ? -0.62 : -0.3)];
    },
    /** Room for a drawing on the other side of the path than the tiles. */
    sketch: (color: Color, stone: number): Vec3 => {
      const [x, , z] = at(along(stone), across(color));
      return wide ? [x + 0.5, 0, z + 0.62] : [x - 0.66, 0, z - 0.42];
    },
    /** The lost city itself. */
    city: (color: Color) => at(END + 1.32, across(color), 0.012),
    compass: at(along(4) + STEP / 2, 0),
    /** A whole path and the cards beside it: easy to hit with a finger. */
    lane: (color: Color) => ({
      position: at((END + 1.1 - 4.7) / 2, across(color)),
      size: size(END + 1.1 + 4.7, PITCH),
    }),
    /** The river, from -1 on one side of the map to 1 on the other. */
    river: (side: number) => at(RIVER, side * (PITCH * 2.5 + 0.35)),
    bridge: (color: Color) => at(RIVER, across(color), 0.02),
    /** Stones in the river, one for each crossing. */
    peg: (index: number, count: number): Vec3 => {
      // One beside each bridge, or rows of them between the bridges.
      if (count <= COLORS.length) return at(RIVER, (index - 2) * PITCH + (wide ? 0.62 : -0.62), 0.012);
      const row = Math.ceil(count / (COLORS.length - 1));
      const place = (index % row) - (row - 1) / 2;
      return at(RIVER, (Math.floor(index / row) - 1.5) * PITCH + place * 0.27, 0.012);
    },
    column: (color: Color, index: number, count: number): Vec3 => {
      const fan = index * Math.min(0.45, (wide ? 1.5 : 2) / Math.max(1, count - 1));
      const [x, , z] = at(0, across(color));
      const y = 0.01 + index * 0.028;
      return wide ? [-3.55 + fan, y, z] : [x, y, 1.72 + fan];
    },
    /** Explorers that have not set off yet. */
    reserve: (index: number): Vec3 => (wide ? [index * 0.85, 0, EDGE] : [-EDGE, 0, -index * 0.85]),
    treasure: (index: number): Vec3 => {
      const [row, place] = [Math.floor(index / 9), index % 9];
      return wide ? [place * 0.75, 0.01, -EDGE - row * 0.75] : [EDGE + row * 0.75, 0.01, -place * 0.75];
    },
    discard: (color: Color): Vec3 =>
      wide ? [END + 2.85, 0.01, (across(color) / PITCH) * 2] : [(COLORS.indexOf(color) - 1.5) * 1.6, 0.01, 5.8],
    deck: (wide ? [END + 4.45, 0.01, 0] : [-2.5 * 1.6, 0.01, 5.8]) as Vec3,
    /** On a tall screen all signs are in one row. */
    deckLabel: (wide ? [END + 4.45, 0.02, 1.16] : [-4, 0.01, SIGNS]) as Vec3,
    discardLabel: (wide ? [END + 2.85, 0.01, 5.05] : [3.15, 0.01, SIGNS]) as Vec3,
    crossingsLabel: (wide ? [RIVER, 0.01, EDGE + 0.1] : [-1.85, 0.01, SIGNS]) as Vec3,
    artifactsLabel: (wide ? [END + 0.2, 0.01, EDGE + 0.1] : [0.75, 0.01, SIGNS]) as Vec3,
    lantern: (wide ? [-1.6, 0, EDGE] : [-EDGE, 0, 1.6]) as Vec3,
    areaCentre,
    /** This player's own name and points. */
    ownName: {
      size: (wide ? [2.7, 0.56] : [4.4, 0.56]) as [number, number],
      position: (wide ? [-3.7, 0.01, EDGE] : [0, 0.01, 7.66]) as Vec3,
    },
    /** Another player's. Within the first view, even if the rest of their side is not. */
    otherName: (index: number, count: number): Vec3 => {
      const [x, , z] = areaCentre(index, count);
      return [wide ? x : Math.min(EDGE - 0.9, Math.max(0.9 - EDGE, x)), 0.04, z + nameDepth];
    },
    /** The whole side of a player: its middle and its size. */
    side: ([x, , z]: Vec3): { position: Vec3; size: [number, number] } => ({
      position: [x, 0, z + (2.7 - behind + 0.1) / 2],
      size: [6.2, 2.7 + behind - 0.1],
    }),
    home: (watching
      ? { left: wide ? -5.4 : -EDGE - 0.5, right: wide ? END + 5.25 : EDGE + 0.5, far: areaCentre(0, 1)[2] - behind - (wide ? 0 : 2), near: wide ? EDGE + 0.5 : 7.34 }
      : wide
      ? { left: -5.4, right: END + 5.25, far: -7.15, near: EDGE + 0.5 }
      : { left: -EDGE - 0.5, right: EDGE + 0.5, far: -END - 3.75, near: 8.06 }) as Area,
    area: (index: number, count: number): Area => {
      const [x, , z] = areaCentre(index, count);
      return { left: x - 3.2, right: x + 3.2, far: z - behind, near: z + 2.8 };
    },
  };
}

export type Layout = ReturnType<typeof makeLayout>;
