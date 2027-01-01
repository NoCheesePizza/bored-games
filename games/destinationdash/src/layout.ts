import { CARD_HEIGHT, type Area, type Vec3 } from "@bored/table";

/** The printed cards are 200 by 324. */
export const CARD_WIDTH = (CARD_HEIGHT * 200) / 324;

export interface Place {
  at: Vec3;
  scale: number;
}

export interface Layout {
  home: Area;
  itinerary: (slot: number) => Vec3;
  map: Place;
  boneyard: Place;
  scrapyard: Place;
  log: Place;
  hangar: Place;
  /** Where cards are played, and stay while they are in effect. */
  play: Place & { width: number };
  tank: Place & { width: number };
  plane: Vec3;
  /** Planes not in use. */
  spare: (index: number) => Vec3;
  die: (index: number) => Vec3;
  /** The fuel gauge. */
  gauge: { at: Vec3; radius: number };
  /** The middle of the runway, which goes from side to side. */
  runway: { z: number; from: number; to: number };
  /** Painted on the ground, from the plane to the runway. */
  taxiway: Vec3[];
  /** The way out for a plane that takes off from its stand. */
  leave: Vec3[];
  /** Then once around the airport, until it can land on a destination. */
  circuit: Vec3[];
  /** Passengers who have not boarded stand together, to the right of everything else. */
  waiting: (index: number) => Vec3;
}

const GROUP = 4;
const APART = 0.42;
const group = (right: number, z: number) => (index: number): Vec3 => [
  right + 0.6 + (index % GROUP) * APART,
  0,
  z + (Math.floor(index / GROUP) - (GROUP - 1) / 2) * APART,
];
/** How much of the table is in use, with the waiting passengers. */
export const fieldOf = ({ home: { left, right, far, near } }: Layout): Area => ({
  left: left - 0.7, right: right + 0.6 + (GROUP - 1) * APART + 0.5, far: far - 0.45, near: near + 0.7,
});

const wide: Layout = {
  home: { left: -5.35, right: 5.35, far: -3.1, near: 2.65 },
  itinerary: (slot) => [-4.7 + slot * 1.28, 0, -1.1],
  map: { at: [-0.75, 0, -1.1], scale: 1 },
  log: { at: [0.6, 0, -1.1], scale: 1 },
  hangar: { at: [4.7, 0, -1.1], scale: 1 },
  play: { at: [2.65, 0, -1.1], scale: 1, width: 2.5 },
  tank: { at: [-3.08, 0, 1.4], scale: 1, width: 2.66 },
  gauge: { at: [-4.95, 0, 1.4], radius: 0.43 },
  runway: { z: -2.75, from: 5.6, to: -5.6 },
  taxiway: [[1.27, 0, 0.3], [1.27, 0, -2.1], [0.7, 0, -2.75]],
  leave: [[1.25, 0.02, 0.7], [1.27, 0.02, -0.6], [1.27, 0.02, -1.9], [0.7, 0.02, -2.65], [-0.8, 0.02, -2.7], [-2.4, 0.3, -2.55]],
  circuit: [[-4.1, 0.8, -2.15], [-5.3, 1.1, -0.8]],
  plane: [-0.33, 0, 1.4],
  spare: (index) => [1.25, 0, 0.7 + index * 0.7],
  die: (index) => [2.15, 0, 0.95 + index * 0.9],
  waiting: group(5.35, 0.25),
  boneyard: { at: [3.35, 0, 1.4], scale: 1 },
  scrapyard: { at: [4.7, 0, 1.4], scale: 1 },
};

const small = 0.72;
const tall: Layout = {
  home: { left: -2.65, right: 2.65, far: -5.45, near: 2.85 },
  itinerary: (slot) => [-1.95 + slot * 1.22, 0, -3.36],
  map: { at: [1.95, 0, -3.36], scale: 1 },
  tank: { at: [-1.3, 0, -0.85], scale: 1, width: 2.55 },
  plane: [1.42, 0, -0.76],
  boneyard: { at: [-2.2, 0, 1.15], scale: small },
  scrapyard: { at: [-1.13, 0, 1.15], scale: small },
  play: { at: [0.08, 0, 1.15], scale: small, width: 1.3 },
  log: { at: [1.24, 0, 1.15], scale: small },
  hangar: { at: [2.18, 0, 1.15], scale: small },
  spare: (index) => [-2.2 + index * 0.64, 0, 2.45],
  gauge: { at: [-0.14, 0, 2.45], radius: 0.38 },
  runway: { z: -4.97, from: 2.9, to: -2.9 },
  taxiway: [],
  leave: [[-2.2, 0.02, 2.45], [-2.2, 0.15, 1.7], [-1.6, 0.7, 0.3], [0.2, 1.1, -0.9], [1.5, 1.2, -2.4]],
  circuit: [[1.2, 1.2, -4.1], [-0.6, 1.2, -4.6], [-2.2, 1.1, -3.9]],
  die: (index) => [0.9 + index * 0.8, 0, 2.5],
  waiting: group(2.65, -0.76),
};

export const makeLayout = (isWide: boolean) => (isWide ? wide : tall);

/**
 * Lays cards of these widths in a row, overlapping only as much as needed to fit. Every card keeps its left edge in
 * view. Gives their middles, measured from the middle of the row, and how much of each stays in view.
 */
export function row(widths: readonly number[], space: number): { middles: number[]; showing: number } {
  const GAP = 0.06;
  let lefts: number[] = [];
  let end = 0;
  for (const width of widths) {
    lefts.push(end);
    end += width + GAP;
  }
  end -= GAP;
  let showing = Infinity;
  if (end > space) {
    showing = Math.min(...widths.map((width, i) => (i === 0 ? Infinity : (space - width) / i)));
    lefts = widths.map((_, i) => i * showing);
    end = Math.max(...widths.map((width, i) => i * showing + width));
  }
  return { middles: widths.map((width, i) => lefts[i]! + width / 2 - end / 2), showing };
}
