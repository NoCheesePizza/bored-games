import type { Area, Vec3 } from "@bored/table";

/** Another player's place at the table. */
export const SEAT = { width: 4.3, depth: 2.9 };
const CHIP_GAP = 0.94;

/**
 * Where everything goes. The others sit clockwise around the table, starting on the player's left. On a wide screen the
 * vault and the job cards lie beside the player's chips, and on a tall one between them and the shared cards.
 */
export function makeLayout(wide: boolean, others: number, watching = false) {
  const column = SEAT.width + 0.25;
  const row = SEAT.depth + 0.2;
  const shared = wide ? -0.9 : 0;
  /** From the player's left to their right. */
  const seats: [number, number][] = wide
    ? {
        2: [[-0.75, 0], [0.75, 0]],
        3: [[-1.1, 0], [0, 0], [1.1, 0]],
        4: [[-1.5, 1], [-0.55, 0], [0.55, 0], [1.5, 1]],
        5: [[-1.5, 1], [-1, 0], [0, 0], [1, 0], [1.5, 1]],
      }[others]!.map(([x, side]) => [x! * column, side ? -1.35 : -4.35] as [number, number])
    : {
        2: [[-0.5, 0], [0.5, 0]],
        3: [[-0.5, 0], [0, 1], [0.5, 0]],
        4: [[-0.5, 0], [-0.5, 1], [0.5, 1], [0.5, 0]],
        5: [[-0.5, 0], [-0.5, 1], [0, 2], [0.5, 1], [0.5, 0]],
      }[others]!.map(([x, far]) => [x! * column, -2.75 - far! * row] as [number, number]);
  const mine = wide ? 2.75 : 5.4;
  const near = watching ? mine + (wide ? 0.55 : 1.15) : mine;
  const far = Math.min(...seats.map(([, z]) => z)) - SEAT.depth / 2;
  const side = wide && others > 3;
  return {
    wide,
    seat: (index: number): Vec3 => [seats[index]![0], 0, seats[index]![1]],
    /** Where the one sits whose place is at the bottom, for people watching. */
    nearSeat: [0, 0, near] as Vec3,
    shared: (index: number): Vec3 => [(index - 2) * 1.46, 0.02, shared],
    sheet: { position: [0, 0.008, shared + 0.52] as Vec3, size: [8.1, 3.6] as [number, number] },
    /** Free chips of this round. */
    pool: (index: number, count: number): Vec3 => [(index - (count - 1) / 2) * 1.12, 0.02, shared + 1.6],
    poolArea: { position: [0, 0.02, shared + 1.6] as Vec3, size: [7.4, 1.2] as [number, number] },
    /** My own chip of each round. */
    chip: (round: number): Vec3 => [(round - 2.5) * 1.1, 0.02, mine],
    mine: { position: [0, 0.01, mine] as Vec3, size: [4.7, 1.15] as [number, number] },
    facts: [0, 0.02, mine + 0.84] as Vec3,
    vault: (wide ? [-6.2, 0, 2.3] : [-3.15, 0, 3.2]) as Vec3,
    alarm: (index: number, count: number): Vec3 => (wide ? [-4.25, 0, 2.3 + (index - (count - 1) / 2) * 0.72] : [-1.2, 0, 3.2 + (index - (count - 1) / 2) * 0.66]),
    job: (index: number): Vec3 => (wide ? [4.45 + index * 1.5, 0.02, 2.4] : [0.55 + index * 1.62, 0.02, 3.42]),
    jobScale: wide ? 1.1 : 1.16,
    deck: (wide ? [3.1, 0.02, mine] : [3.05, 0.02, mine]) as Vec3,
    discards: (wide ? [-3.1, 0.02, mine] : [4, 0.02, mine]) as Vec3,
    home: (wide
      ? { left: side ? -8.9 : -7.9, right: side ? 8.9 : 7.9, far: far - 0.1, near: watching ? near + 1.7 : 3.9 }
      : { left: -4.65, right: 4.65, far: far - 0.1, near: watching ? near + 1.7 : 6.5 }) as Area,
  };
}
export type Layout = ReturnType<typeof makeLayout>;

/** Things in another player's place, measured from its middle. */
export const inSeat = {
  name: [-0.85, 0.03, -1.16] as Vec3,
  ready: [1.75, 0.04, -1.16] as Vec3,
  card: (index: number, count: number, large = false): Vec3 => {
    const pitch = count > 2 ? 0.62 : 1.02;
    return [-1.52 + index * pitch + (count > 2 ? 0 : 0.02), 0.03 + index * 0.02, large ? -0.06 : -0.06];
  },
  cardScale: 0.78,
  chip: (round: number): Vec3 => [0.72 + ((round - 1) % 2) * CHIP_GAP, 0.03, -0.46 + Math.floor((round - 1) / 2) * 0.9],
  words: [0, 0.03, 1.14] as Vec3,
};
