import { hexagon, hexNeighbours, type Hex, type Random } from "@bored/engine";

/** The goods that the island makes, which are also the cards in everyone's hand. */
export const GOODS = ["timber", "clay", "wool", "grain", "stone"] as const;
export type Good = (typeof GOODS)[number];
export type Land = Good | "barren";

/** A harbour trades three of anything, or two of one kind. */
export type Harbour = Good | "any";

/** Where a village or town can stand. */
export interface Corner {
  /** From the middle of the island, where a tile measures 1 from its middle to its corners. */
  x: number;
  z: number;
  tiles: number[];
  edges: number[];
  /** The corners one road away. */
  next: number[];
}
/** Where a road can lie. */
export interface Edge {
  x: number;
  z: number;
  /** In radians, seen from above. */
  turn: number;
  ends: [number, number];
  tiles: number[];
}

export interface Grid {
  cells: Hex[];
  /** The middle of each tile, like the corners. */
  middles: { x: number; z: number }[];
  corners: Corner[];
  edges: Edge[];
  /** The edges by the sea, going round the island. */
  coast: number[];
}

const HEIGHT = Math.sqrt(3);

function makeGrid(cells: Hex[], shift: number): Grid {
  const corners: Corner[] = [];
  const edges: Edge[] = [];
  const cornerAt = new Map<string, number>();
  const edgeAt = new Map<string, number>();
  const middles = cells.map(({ q, r }) => ({ x: q * 1.5, z: (r + q / 2 - shift) * HEIGHT }));
  middles.forEach(({ x, z }, tile) => {
    const around = Array.from({ length: 6 }, (_, k) => {
      const [cx, cz] = [x + Math.cos((k * Math.PI) / 3), z + Math.sin((k * Math.PI) / 3)];
      const key = `${Math.round(cx * 20)} ${Math.round(cz * 20)}`;
      if (!cornerAt.has(key)) cornerAt.set(key, corners.push({ x: cx, z: cz, tiles: [], edges: [], next: [] }) - 1);
      const id = cornerAt.get(key)!;
      corners[id]!.tiles.push(tile);
      return id;
    });
    around.forEach((a, k) => {
      const b = around[(k + 1) % 6]!;
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (!edgeAt.has(key)) {
        const [from, to] = [corners[a]!, corners[b]!];
        const id = edges.push({ x: (from.x + to.x) / 2, z: (from.z + to.z) / 2, turn: Math.atan2(from.z - to.z, to.x - from.x), ends: [a, b], tiles: [] }) - 1;
        edgeAt.set(key, id);
        from.edges.push(id);
        to.edges.push(id);
        from.next.push(b);
        to.next.push(a);
      }
      edges[edgeAt.get(key)!]!.tiles.push(tile);
    });
  });
  const bySea = (edge: number) => edges[edge]!.tiles.length === 1;
  const coast = [edges.findIndex((_, i) => bySea(i))];
  for (let corner = edges[coast[0]!]!.ends[1]; ; ) {
    const next = corners[corner]!.edges.find((edge) => bySea(edge) && edge !== coast.at(-1))!;
    if (next === coast[0]) break;
    coast.push(next);
    corner = edges[next]!.ends.find((end) => end !== corner)!;
  }
  return { cells, middles, corners, edges, coast };
}

/** Columns of 3, 4, 5, 6, 5, 4 and 3 tiles. */
const longer = (): Hex[] => {
  const cells: Hex[] = [];
  for (let q = -3; q <= 3; ++q) {
    const count = 6 - Math.abs(q);
    const first = Math.round((1 - q - (count - 1)) / 2);
    for (let i = 0; i < count; ++i) cells.push({ q, r: first + i });
  }
  return cells;
};

export type Size = "small" | "large";
export const GRIDS: Record<Size, Grid> = { small: makeGrid(hexagon(2), 0), large: makeGrid(longer(), 0.5) };
/** From how many players on the island is larger, and turns come in pairs. */
export const CROWD = 5;

interface Box {
  lands: Record<Land, number>;
  numbers: number[];
  harbours: Harbour[];
  /** Cards of each good. */
  goods: number;
  cards: Record<"guard" | "landmark" | "crew" | "harvest" | "collector", number>;
}
/** What is in the box. */
export const BOXES: Record<Size, Box> = {
  small: {
    lands: { timber: 4, clay: 3, wool: 4, grain: 4, stone: 3, barren: 1 },
    numbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
    harbours: ["any", "any", "any", "any", ...GOODS],
    goods: 19,
    cards: { guard: 14, landmark: 5, crew: 2, harvest: 2, collector: 2 },
  },
  large: {
    lands: { timber: 6, clay: 5, wool: 6, grain: 6, stone: 5, barren: 2 },
    numbers: [2, 2, 12, 12, ...[3, 4, 5, 6, 8, 9, 10, 11].flatMap((n) => [n, n, n])],
    harbours: ["any", "any", "any", "any", "any", "wool", ...GOODS],
    goods: 24,
    cards: { guard: 20, landmark: 5, crew: 3, harvest: 3, collector: 3 },
  },
};

export interface Tile {
  land: Land;
  /** Null on barren land. */
  number: number | null;
}
export interface Port {
  edge: number;
  harbour: Harbour;
}

/** How many of the 36 throws of two dice give this number. */
export const chances = (number: number | null): number => (number === null ? 0 : 6 - Math.abs(7 - number));
const isBusy = (number: number | null) => number === 6 || number === 8;

/**
 * An island that is different every time, but fair: three tiles that meet are never all the same, a 6 or 8 is never next
 * to another, and neither are two tiles with the same number.
 */
export function makeIsland(size: Size, random: Random): { tiles: Tile[]; ports: Port[] } {
  const grid = GRIDS[size];
  const { lands, numbers, harbours } = BOXES[size];
  const sides = grid.cells.map((_, i) => hexNeighbours(grid.cells, i));
  const all = (Object.keys(lands) as Land[]).flatMap((land) => Array.from({ length: lands[land] }, () => land));

  let land = random.shuffle(all);
  while (
    grid.corners.some(({ tiles: [a, b, c] }) => c !== undefined && land[a!] === land[b!] && land[b!] === land[c]) ||
    land.some((kind, i) => kind === "barren" && sides[i]!.some((j) => land[j] === "barren"))
  ) {
    land = random.shuffle(all);
  }

  const order = [...numbers.filter(isBusy), ...numbers.filter((n) => !isBusy(n))];
  const place = (): (number | null)[] | null => {
    const placed: (number | null)[] = land.map(() => null);
    const free = new Set(random.shuffle(land.flatMap((kind, i) => (kind === "barren" ? [] : [i]))));
    for (const number of order) {
      const spot = [...free].find((i) => sides[i]!.every((j) => placed[j] !== number && !(isBusy(number) && isBusy(placed[j]!))));
      if (spot === undefined) return null;
      placed[spot] = number;
      free.delete(spot);
    }
    return placed;
  };
  let placed = place();
  while (!placed) placed = place();

  const start = random.int(grid.coast.length);
  const ports = random.shuffle(harbours).map((harbour, i) => ({
    edge: grid.coast[(start + Math.floor((i * grid.coast.length) / harbours.length)) % grid.coast.length]!,
    harbour,
  }));
  return { tiles: land.map((kind, i) => ({ land: kind, number: placed[i]! })), ports };
}

/** How many points a game can go to. More would take ages, and there are not enough pieces for everyone. */
export const GOALS: [number, number] = [5, 15];
