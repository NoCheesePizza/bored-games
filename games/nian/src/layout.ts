import { around, CARD_HEIGHT, CARD_WIDTH, type Area, type Vec3 } from "@bored/table";
import { ANIMALS, KINDS, type Kind } from "./rules.js";

/** How wide everything in the middle is. */
const WIDTH = 8.4;
const PITCH = 1.38;
/** From one row of lands to the next, with its sign. */
const ROW = 2.16;
const RIVER = 2.05;
const PLATE = 0.58;
const GAP = 0.25;
/** Room behind the river for the heads of the animals. */
const HIGH = 0.22;

/** How large cards are in a realm of size 1. */
const LAND_SCALE = 0.8;
const USED_SCALE = 0.5;
const LANDS_DEEP = 2.25;
const USED_DEEP = 0.96;
const HAND_DEEP = 1.5;

/** One player's side of the table, from its top down: name, lands beside the animal of this round, and used animals. */
function makeRealm(x: number, top: number, scale: number, open: boolean) {
  const deep = PLATE + (LANDS_DEEP + USED_DEEP + (open ? HAND_DEEP : 0)) * scale;
  const left = x - (WIDTH / 2) * scale;
  const lands = top + PLATE;
  return {
    scale,
    area: { left, right: x + (WIDTH / 2) * scale, far: top, near: top + deep } as Area,
    middle: [x, 0, top + deep / 2] as Vec3,
    size: [WIDTH * scale + 0.12, deep + 0.06] as [number, number],
    plate: { position: [x, 0.03, top + PLATE / 2 - 0.02] as Vec3, size: [Math.min(WIDTH * scale - 0.1, 5), PLATE - 0.1] as [number, number] },
    landScale: LAND_SCALE * scale,
    land: (kind: Kind, index: number, count: number): Vec3 => [
      left + (0.58 + KINDS.indexOf(kind) * 1.1) * scale,
      0.035 + index * 0.022,
      lands + (0.76 + index * Math.min(0.3, 0.78 / Math.max(1, count - 1))) * scale,
    ],
    /** Around all the lands. */
    lands: { position: [x - 0.85 * scale, 0.03, lands + 1.08 * scale] as Vec3, size: [6.65 * scale, 2.1 * scale] as [number, number] },
    usedScale: USED_SCALE * scale,
    used: (number: number): Vec3 => [
      x + (number - (ANIMALS.length + 1) / 2) * (WIDTH / ANIMALS.length - 0.01) * scale,
      0.03,
      lands + (LANDS_DEEP + USED_DEEP / 2 - 0.03) * scale,
    ],
    play: [x + (WIDTH / 2 - 0.78) * scale, 0.03, lands + 1.02 * scale] as Vec3,
    playScale: scale,
    hand: { position: [left + 0.7 * scale, 0.03, lands + (LANDS_DEEP + USED_DEEP + 0.72) * scale] as Vec3, scale: 0.8 * scale, spacing: 1.12 * scale },
  };
}
export type Realm = ReturnType<typeof makeRealm>;

/** Lanterns in free places, always the same ones. They never stand on something, or right in front of it. */
function scatter({ left, right, far, near }: Area, taken: Area[], count: number, large: number): LanternSpot[] {
  const spots: LanternSpot[] = [];
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900 && spots.length < count; ++i) {
    const size = large * (0.8 + random() * 0.5);
    // Left and right in turn, so that they do not all end up on one side.
    const x = (spots.length % 2 ? 1 : -1) * random() * Math.max(-left, right);
    const z = far + random() * (near - far);
    const covers = x < left || x > right || taken.some((t) => x > t.left - size && x < t.right + size && z > t.far - size && z < t.near + size * 2.4);
    if (!covers && spots.every(({ position: [a, , b] }) => Math.hypot(a - x, b - z) > large * 6)) spots.push({ position: [x, 0, z], size });
  }
  return spots;
}
export interface LanternSpot {
  position: Vec3;
  /** Half as wide as it is. */
  size: number;
}

/**
 * Where everything goes. The river is behind the two rows of lands, and this player's side in front. The others are
 * around the table in the order they sit: behind the river on a tall screen, and on both sides of it on a wide one.
 * For people watching, the first player is in front, and every realm has room for a hand.
 */
export function makeLayout(wide: boolean, players: number, watching = false) {
  const others = players - 1;
  const small = wide ? 0.72 : 0.5;
  const otherDeep = makeRealm(0, 0, small, watching).size[1] + GAP;
  const rows = wide ? 0 : Math.ceil(others / 2);
  const river = { far: 0, near: RIVER };
  const farRow = RIVER + 0.38 + CARD_HEIGHT / 2;
  const nearRow = farRow + ROW;
  const front = makeRealm(0, nearRow + CARD_HEIGHT / 2 + GAP, 1, watching);

  /** Around the table, starting to the left of the player in front. */
  const other = (index: number): Realm => {
    if (wide) {
      const onLeft = Math.ceil(others / 2);
      const left = index < onLeft;
      // The ones that sit beside this player are closest to them.
      const back = left ? index : others - 1 - index;
      const count = left ? onLeft : others - onLeft;
      const deep = front.area.near;
      const top = count === 1 ? (deep - otherDeep) / 2 : deep - otherDeep - back * Math.max(otherDeep, deep - otherDeep);
      return makeRealm((left ? -1 : 1) * ((WIDTH / 2) * (1 + small) + 0.45), top, small, watching);
    }
    const left = index < others / 2;
    const back = left ? index : others - 1 - index;
    const alone = others % 2 === 1 && index === (others - 1) / 2;
    return makeRealm(alone ? 0 : (left ? -1 : 1) * ((WIDTH * small) / 2 + 0.06), -otherDeep * (back + 1) - HIGH, small, watching);
  };
  const realms = [front, ...Array.from({ length: others }, (_, i) => other(i))];
  const table = { left: -WIDTH / 2, right: WIDTH / 2, far: river.far, near: front.area.near };
  /** The deck is beside the lands. */
  const column = (index: number) => (index - players / 2) * PITCH;
  const spread = WIDTH / players;
  const lanternPitch = Math.min(0.5, (CARD_HEIGHT - 0.04) / players);
  const lanternTop = nearRow + 0.08 - ((players - 1) / 2) * lanternPitch;
  // On a tall screen, the button that resets the view covers the far right corner.
  const home = around([{ ...table, far: table.far - otherDeep * rows - (wide ? 0.3 : HIGH + 0.4) }, ...realms.map(({ area }) => area)], 0.12);
  const beside = front.plate.size[0] / 2 + 0.62;
  return {
    wide,
    rows,
    /** Plain ones that light up the table. The first two stand beside this player's name, where there is always room. */
    lights: [
      ...[-1, 1].map((side): LanternSpot => ({ position: [side * beside, 0.02, front.plate.position[2] + 0.06], size: 0.24 })),
      ...scatter({ left: home.left - 0.25, right: home.right + 0.25, far: home.far, near: home.near + 0.1 }, [
        ...realms.map(({ area }) => area),
        { left: -WIDTH / 2 - 0.2, right: WIDTH / 2 + 0.2, far: -HIGH, near: RIVER },
        { left: column(0) - CARD_WIDTH / 2, right: column(players) + CARD_WIDTH / 2, far: RIVER, near: front.area.far },
      ], wide ? 12 : 10, wide ? 0.27 : 0.2),
    ],
    river: { position: [0, 0, RIVER / 2] as Vec3, size: [WIDTH + 0.2, RIVER - 0.1] as [number, number] },
    /** The lanterns hang from top to bottom in the free place below the deck, first to last. */
    lantern: (place: number): Vec3 => [column(players), 0.2, lanternTop + place * lanternPitch],
    lanternSize: lanternPitch / 2,
    lanternLabel: [column(players), 0.03, nearRow - CARD_HEIGHT / 2 - 0.19] as Vec3,
    /** Where the animals stand, first to last. Whoever had their turn is on the other bank. */
    step: (place: number, done: boolean): Vec3 => [(place - (players - 1) / 2) * Math.min(1.9, spread), 0.22, done ? 1.16 : 1.38],
    stone: (place: number): Vec3 => [(place - (players - 1) / 2) * Math.min(1.9, spread), 0, 1.38],
    near: (index: number): Vec3 => [column(index), 0.03, nearRow],
    far: (index: number): Vec3 => [column(index), 0.03, farRow],
    nearLabel: [-0.7, 0.03, nearRow - CARD_HEIGHT / 2 - 0.19] as Vec3,
    farLabel: [-0.7, 0.03, farRow - CARD_HEIGHT / 2 - 0.19] as Vec3,
    deck: [column(players), 0.01, farRow] as Vec3,
    deckLabel: [column(players), 0.03, farRow - CARD_HEIGHT / 2 - 0.29] as Vec3,
    slot: [CARD_WIDTH, CARD_HEIGHT] as [number, number],
    realms,
    home,
  };
}
export type Layout = ReturnType<typeof makeLayout>;
