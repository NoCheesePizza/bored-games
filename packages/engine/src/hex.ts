/** A place on a grid of hexagons with flat tops. `q` is the column, and `r` goes down it. */
export interface Hex {
  q: number;
  r: number;
}

/** The six neighbours, clockwise from north. */
export const HEX_DIRECTIONS = [
  { name: "north", q: 0, r: -1 },
  { name: "north-east", q: 1, r: -1 },
  { name: "south-east", q: 1, r: 0 },
  { name: "south", q: 0, r: 1 },
  { name: "south-west", q: -1, r: 1 },
  { name: "north-west", q: -1, r: 0 },
] as const;

export const hexDistance = (a: Hex, b: Hex): number =>
  Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

/** Every place within `radius` of the middle, by column and then from top to bottom. */
export function hexagon(radius: number): Hex[] {
  const cells: Hex[] = [];
  for (let q = -radius; q <= radius; ++q) {
    for (let r = Math.max(-radius, -radius - q); r <= Math.min(radius, radius - q); ++r) cells.push({ q, r });
  }
  return cells;
}

export const hexIndex = (cells: readonly Hex[], { q, r }: Hex): number => cells.findIndex((c) => c.q === q && c.r === r);

/** Indexes of the places next to one, leaving out those off the board. */
export const hexNeighbours = (cells: readonly Hex[], index: number): number[] =>
  HEX_DIRECTIONS.map((d) => hexIndex(cells, { q: cells[index]!.q + d.q, r: cells[index]!.r + d.r })).filter((i) => i >= 0);

/** One step in a direction (0 to 5). Going off the board comes back in at the other end of the same line. */
export function hexStep(cells: readonly Hex[], index: number, direction: number): number {
  const { q, r } = HEX_DIRECTIONS[direction]!;
  const from = cells[index]!;
  const next = hexIndex(cells, { q: from.q + q, r: from.r + r });
  if (next >= 0) return next;
  let end = index;
  for (let back = index; back >= 0; back = hexIndex(cells, { q: cells[end]!.q - q, r: cells[end]!.r - r })) end = back;
  return end;
}
