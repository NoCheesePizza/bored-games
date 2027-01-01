import { defineGame, hexagon, hexDistance, hexNeighbours, hexStep, RuleError, type GameContext, type PlayerId } from "@bored/engine";
import { z } from "zod";
import { calamityOf, CARD_IDS, cardOf, COLORS, SUMMER, WINTER, type CalamityId, type Card, type Color, type Kind, type Step } from "./cards.js";

/** The seventh is the year of rest. */
export const YEARS = 6;
export const HEALTH = 3;
export const IDOL_COST = { lesser: 2, greater: 3 };
/** There are only this many coins, which is what every idol costs together. */
export const MOST_GOLD = 15;
/** In summer, and again in winter. */
export const CALAMITIES = 5;
const MORE_CALAMITIES = 2;
/** A plant next to this many water tiles gives extra gold. */
const WATERED = 3;

export const CELLS = hexagon(2);
export const MIDDLE = CELLS.findIndex((c) => c.q === 0 && c.r === 0);
const NEIGHBOURS = CELLS.map((_, i) => hexNeighbours(CELLS, i));
export const neighbours = (cell: number): readonly number[] => NEIGHBOURS[cell]!;
const ring = (cell: number) => hexDistance(CELLS[cell]!, CELLS[MIDDLE]!);
const isEvenColumn = (cell: number) => Math.abs(CELLS[cell]!.q) === 1;

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export interface Tile {
  id: string;
  kind: Kind;
  plant: boolean;
  /** Its gold has been taken. The plant itself stays until winter. */
  picked?: boolean;
  /** The id of the locust on it. */
  locust: string | null;
}

interface Drawn {
  key: string;
  id: CalamityId;
  shown: boolean;
  /** Rolled when it is shown: 0 to 5, clockwise from north. */
  direction: number | null;
  tile: Color | null;
}

export type Phase =
  /** Play a card. In spring and autumn, or go on to the next season. In summer and winter, or stay put. */
  | { name: "move" }
  /** Rejuvenate */
  | { name: "recover" }
  /** Shifting Sands */
  | { name: "swap" }
  /** The end of the year. */
  | { name: "market" }
  | { name: "over"; won: boolean };

export interface Idols {
  lesser: boolean;
  greater: boolean;
}

interface State {
  player: PlayerId;
  year: number;
  season: Season;
  phase: Phase;
  /** Goes up with everything the player does. */
  moves: number;
  tiles: Tile[];
  at: number;
  health: number;
  gold: number;
  hand: string[];
  /** The newest is last. */
  used: string[];
  idols: Record<Color, Idols>;
  /** Still to come. The next one is last. */
  calamities: Drawn[];
  calamityDeck: CalamityId[];
  /** Those that have happened since the last summer or winter began. The newest is last. Missing from older saves. */
  past?: Drawn[];
  /** Counts calamities and locusts, to give each its own id. */
  made: number;
  /** How many calamities will be ignored. */
  cover: number;
  /** Calamities whose effect lasts all season. */
  lasting: CalamityId[];
  /** What just happened. */
  news: string[];
}
type Ctx = GameContext<Config>;
type Position = Pick<State, "at" | "tiles" | "idols">;

const cellNumber = z.number().int().min(0).max(CELLS.length - 1);
const cardId = z.enum(CARD_IDS as [string, ...string[]]);
const color = z.enum(COLORS);
const actionSchema = z.discriminatedUnion("type", [
  /** Walk along `path`, which does not include the tile the player is on. */
  z.object({ type: z.literal("walk"), card: cardId, path: z.array(cellNumber) }),
  /** Use a power that replaces the card's movement. */
  z.object({ type: z.literal("power"), card: cardId, to: cellNumber.optional() }),
  /** Let the calamity happen without playing a card. */
  z.object({ type: z.literal("stay") }),
  z.object({ type: z.literal("nextSeason") }),
  z.object({ type: z.literal("recover"), card: cardId.nullable() }),
  z.object({ type: z.literal("swap"), cells: z.tuple([cellNumber, cellNumber]).nullable() }),
  z.object({ type: z.literal("buy"), color, idol: z.enum(["lesser", "greater"]) }),
  z.object({ type: z.literal("nextYear") }),
]);
export type Action = z.infer<typeof actionSchema>;
const configSchema = z.object({});
export type Config = z.infer<typeof configSchema>;

/** The colours still to walk on after these, or null if the card does not allow them. */
export function left(steps: readonly Step[], walked: readonly Kind[]): Step[] | null {
  const rest = [...steps];
  for (const kind of walked) {
    let index = rest.indexOf(kind as Step);
    if (index < 0) index = rest.indexOf("wild");
    if (index < 0 || kind === "camp") return null;
    rest.splice(index, 1);
  }
  return rest;
}

/** Whether a whole walk matches the card. */
function fits(card: Card, kinds: readonly Kind[], anyOrder: boolean): boolean {
  if (kinds.length !== card.steps.length || !left(card.steps, kinds)) return false;
  return anyOrder || (kinds.at(-1) === card.color && !!left(card.steps.slice(0, -1), kinds.slice(0, -1)));
}

/** Every way to walk with this card after starting with `path`, which has to be possible. No tile is stepped on twice, and the camp never is. It may come back to where it began. */
export function walks({ at, tiles, idols }: Position, id: string, path: readonly number[] = []): number[][] {
  const card = cardOf(id);
  const anyOrder = idols[card.color].lesser;
  const found: number[][] = [];
  const go = (cells: number[]) => {
    const kinds = cells.map((cell) => tiles[cell]!.kind);
    if (!left(card.steps, kinds)) return;
    if (cells.length === card.steps.length) return void (fits(card, kinds, anyOrder) && found.push(cells));
    for (const next of neighbours(cells.at(-1) ?? at)) {
      if (!cells.includes(next) && tiles[next]!.kind !== "camp") go([...cells, next]);
    }
  };
  go([...path]);
  return found;
}

/** Where the next step can go so that the walk can still be finished. */
export const nextSteps = (position: Position, id: string, path: readonly number[]): number[] => [
  ...new Set(walks(position, id, path).flatMap((walk) => walk[path.length] ?? [])),
];

/** What a plant here is worth. */
export const worth = (tiles: readonly Tile[], cell: number): number =>
  neighbours(cell).filter((n) => tiles[n]!.kind === "water").length >= WATERED ? 2 : 1;

/** The gold on a tile, for whoever walks over it in autumn. */
export const goldOn = (tiles: readonly Tile[], cell: number): number => (tiles[cell]!.plant && !tiles[cell]!.picked ? worth(tiles, cell) : 0);

/** The tiles that hurt when this calamity happens. */
export function harmful(tiles: readonly Tile[], id: CalamityId, tile: Color | null): number[] {
  const hurts: Partial<Record<CalamityId, (cell: number) => boolean>> = {
    blizzard: (cell) => tiles[cell]!.kind === tile,
    avalanche: (cell) => tiles[cell]!.kind !== tile,
    tornado: isEvenColumn,
    hurricane: (cell) => !isEvenColumn(cell),
    home: (cell) => ring(cell) === 2,
    toxic: (cell) => ring(cell) === 1,
  };
  const test = hurts[id];
  return test ? tiles.flatMap((_, cell) => (test(cell) ? [cell] : [])) : [];
}

const isUnlocked = (state: Pick<State, "idols">, id: string) => {
  const { power, color } = cardOf(id);
  return !!power && state.idols[color].greater;
};

/** Like every calamity, Slippery Slope happens after the player's move, so that move can still use a wildcard. */
const isSlippery = ({ lasting }: State) => lasting.includes("slope");

/** Why a card cannot be used at all right now, or null. */
function blocked(state: State, id: string): string | null {
  if (cardOf(id).wild && isSlippery(state)) return "Too slippery for cards with a wildcard";
  return null;
}

/** Why its power cannot replace the movement now, or null. */
function powerProblem(state: State, id: string): string | null {
  const { power, color } = cardOf(id);
  if (!power?.instead) return "This card has no power to use instead of moving";
  if (!state.idols[color].greater) return "Buy this colour's greater idol first";
  if (id === "rainbows" && state.calamities.length === 0) return "There are no calamities to ignore now";
  return null;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Steps onto a tile: kills its locust, and takes the gold of its plant in autumn. */
function enter(state: State, cell: number, gain: { gold: number; killed: number }): void {
  state.at = cell;
  const tile = state.tiles[cell]!;
  if (tile.locust) {
    tile.locust = null;
    ++gain.killed;
  }
  if (state.season === "autumn") {
    gain.gold += goldOn(state.tiles, cell);
    if (tile.plant) tile.picked = true;
  }
}

/** Where there is a plant already, it gets its gold back. Nothing grows in winter. */
function plant(state: State, cells: readonly number[]): number {
  if (state.season === "winter") return 0;
  const free = cells.map((cell) => state.tiles[cell]!).filter((t) => t.kind === "leaf" && (!t.plant || t.picked) && !t.locust);
  for (const tile of free) Object.assign(tile, { plant: true, picked: false });
  return free.length;
}

function clearPlants(state: State): void {
  for (const tile of state.tiles) Object.assign(tile, { plant: false, picked: false });
}

/** Uses up a card, moves along `path` and applies the card's power if it has been unlocked. */
function walk(state: State, id: string, path: readonly number[], ctx: Ctx): void {
  const unlocked = isUnlocked(state, id);
  const gain = { gold: 0, killed: 0 };
  let planted = 0;
  for (const cell of path) enter(state, cell, gain);
  if (unlocked && id === "reap") gain.gold *= 2;
  if (state.season === "spring") planted += plant(state, [state.at]);
  state.phase = { name: "move" };
  if (unlocked) {
    switch (id) {
      case "fountain":
        if (state.health < HEALTH) {
          ++state.health;
          state.news.push("You recovered 1 health.");
        }
        break;
      case "growth":
        planted += plant(state, [state.at, ...neighbours(state.at)]);
        break;
      case "irradiate":
        for (const cell of neighbours(state.at)) {
          if (!state.tiles[cell]!.locust) continue;
          state.tiles[cell]!.locust = null;
          ++gain.killed;
        }
        break;
      case "clear-skies":
        for (const drawn of state.calamities) show(drawn, ctx);
        break;
      case "rejuvenate":
        if (state.used.length > 0) state.phase = { name: "recover" };
        break;
      case "sands":
        state.phase = { name: "swap" };
        break;
    }
  }
  const gold = Math.min(gain.gold, MOST_GOLD - state.gold);
  state.gold += gold;
  if (planted > 0) state.news.push(`You planted ${plural(planted, "seed")}.`);
  if (gain.killed > 0) state.news.push(`You killed ${plural(gain.killed, "locust")}.`);
  if (gold > 0) state.news.push(`You harvested ${gold} gold.`);
  if (gold < gain.gold) state.news.push(`You cannot hold more than ${MOST_GOLD}.`);
}

function use(state: State, id: string): void {
  const index = state.hand.indexOf(id);
  if (index < 0) throw new RuleError("That card is not in your hand");
  const problem = blocked(state, id);
  if (problem) throw new RuleError(problem);
  state.hand.splice(index, 1);
}

function show(drawn: Drawn, { random }: Ctx): void {
  if (drawn.shown) return;
  drawn.shown = true;
  const { roll } = calamityOf(drawn.id);
  if (roll === "direction") drawn.direction = random.int(6);
  if (roll === "tile") drawn.tile = random.pick(COLORS);
}

function draw(state: State, count: number): void {
  for (const id of state.calamityDeck.splice(0, count)) {
    // On the left, so they come after the ones already there.
    state.calamities.unshift({ key: `calamity-${++state.made}`, id, shown: false, direction: null, tile: null });
  }
}

const newLocust = (state: State) => `locust-${++state.made}`;

const ate = (plants: number) => `Advancing Locusts: ${plants > 0 ? `${plural(plants, "plant")} eaten` : "nothing eaten"}.`;

export interface Flight {
  locust: string;
  /** Every tile it touches, in order. It stops early if it meets the player. */
  cells: number[];
  /** Meeting the player kills it. */
  dies: boolean;
}

/** Where every locust goes when they all move in a direction. */
export function flights(tiles: readonly Tile[], player: number, direction: number, distance: number): Flight[] {
  return tiles.flatMap(({ locust }, from): Flight[] => {
    if (!locust) return [];
    const cells: number[] = [];
    for (let i = 0, cell = from; i < distance; ++i) {
      cell = hexStep(CELLS, cell, direction);
      if (cell === player) return [{ locust, cells, dies: true }];
      cells.push(cell);
    }
    return [{ locust, cells, dies: false }];
  });
}

/** How far locusts move at a time. */
export const flightDistance = (lasting: readonly CalamityId[]) => (lasting.includes("wings") ? 2 : 1);

const withPlants = (tiles: readonly Tile[], cells: readonly number[]) => [...new Set(cells)].filter((cell) => tiles[cell]!.plant);

/** The plants eaten by locusts that move like this. */
export const eatenBy = (tiles: readonly Tile[], moves: readonly Flight[]) => withPlants(tiles, moves.flatMap((flight) => flight.cells));

/** The plants next to locusts, which Ravenous Appetite takes. */
export const besideLocusts = (tiles: readonly Tile[]) =>
  withPlants(tiles, tiles.flatMap((tile, cell) => (tile.locust ? neighbours(cell) : [])));

function advanceLocusts(state: State, direction: number): void {
  const moves = flights(state.tiles, state.at, direction, flightDistance(state.lasting));
  const eaten = eatenBy(state.tiles, moves);
  for (const tile of state.tiles) tile.locust = null;
  for (const { locust, cells, dies } of moves) if (!dies) state.tiles[cells.at(-1)!]!.locust = locust;
  for (const cell of eaten) state.tiles[cell]!.plant = false;
  state.news.push(ate(eaten.length));
}

/** The shown calamity happens, then the next one is shown. */
function strike(state: State, ctx: Ctx): void {
  const drawn = state.calamities.pop()!;
  (state.past ??= []).push(drawn);
  const { name } = calamityOf(drawn.id);
  if (state.cover > 0) {
    --state.cover;
    state.news.push(`${name} was ignored.`);
  } else {
    switch (drawn.id) {
      case "advance":
        advanceLocusts(state, drawn.direction!);
        break;
      case "appetite": {
        const eaten = besideLocusts(state.tiles);
        for (const cell of eaten) state.tiles[cell]!.plant = false;
        state.news.push(`${name}: ${eaten.length > 0 ? `${plural(eaten.length, "plant")} eaten` : "nothing eaten"}.`);
        break;
      }
      case "everlasting":
      case "silent":
        draw(state, MORE_CALAMITIES);
        state.news.push(`${name}: two more calamities.`);
        break;
      case "wings":
      case "infestation":
      case "slope":
        state.lasting.push(drawn.id);
        state.news.push(`${name} lasts for the rest of ${state.season}.`);
        break;
      default:
        if (harmful(state.tiles, drawn.id, drawn.tile).includes(state.at)) {
          --state.health;
          state.news.push(`${name}: you lost 1 health.`);
        } else {
          state.news.push(`${name}: you are safe.`);
        }
    }
    if (state.lasting.includes("infestation")) {
      const cell = state.tiles.findIndex((tile) => tile.kind === "camp");
      if (cell !== state.at) state.tiles[cell]!.locust ??= newLocust(state);
    }
  }
  if (state.health <= 0) state.phase = { name: "over", won: false };
  else if (state.calamities.length > 0) show(state.calamities.at(-1)!, ctx);
  else if (state.season === "summer") startSeason(state, "autumn", ctx);
  else state.phase = { name: "market" };
}

function startSeason(state: State, season: Season, ctx: Ctx): void {
  state.season = season;
  state.phase = { name: "move" };
  state.cover = 0;
  state.lasting = [];
  if (season === "winter") clearPlants(state);
  for (const tile of state.tiles) tile.locust = season === "summer" && tile.kind === "water" ? newLocust(state) : null;
  if (season === "summer") {
    // Stepping onto one kills it, and so does standing where one appears.
    state.tiles[state.at]!.locust = null;
  }
  if (season === "summer" || season === "winter") {
    const deck: readonly { id: CalamityId; copies: number }[] = season === "summer" ? SUMMER : WINTER;
    state.calamityDeck = ctx.random.shuffle(deck.flatMap(({ id, copies }) => Array<CalamityId>(copies).fill(id)));
    state.past = [];
    draw(state, CALAMITIES);
    show(state.calamities.at(-1)!, ctx);
  }
}

const swap = ({ tiles }: State, a: number, b: number) => void ([tiles[a], tiles[b]] = [tiles[b]!, tiles[a]!]);

function startYear(state: State, ctx: Ctx): void {
  ++state.year;
  clearPlants(state);
  // The camp is pitched where the last year ended.
  const camp = state.tiles.findIndex((tile) => tile.kind === "camp");
  if (camp !== state.at) {
    swap(state, camp, state.at);
    state.news.push("You set up camp where you ended the year.");
  }
  state.hand = [...CARD_IDS];
  state.used = [];
  state.past = [];
  startSeason(state, "spring", ctx);
}

/** In summer and winter, a turn ends with the calamity. */
function endTurn(state: State, ctx: Ctx): void {
  state.phase = { name: "move" };
  if (state.calamities.length > 0) strike(state, ctx);
}

function act(state: State, action: Action, ctx: Ctx): void {
  const { phase } = state;
  const during = (name: Phase["name"]) => {
    if (phase.name !== name) throw new RuleError("You cannot do that now");
  };
  ++state.moves;
  state.news = [];
  switch (action.type) {
    case "walk": {
      during("move");
      use(state, action.card);
      const { path } = action;
      if (!walks(state, action.card).some((w) => w.join() === path.join())) {
        throw new RuleError("That walk does not match the card");
      }
      walk(state, action.card, path, ctx);
      state.used.push(action.card);
      if (state.phase.name === "move") endTurn(state, ctx);
      return;
    }
    case "power": {
      during("move");
      const problem = powerProblem(state, action.card);
      if (problem) throw new RuleError(problem);
      use(state, action.card);
      if (action.card === "laminar") {
        const { to } = action;
        if (to === undefined || to === state.at || state.tiles[to]!.kind === "camp") {
          throw new RuleError("Choose a tile that is not the camp");
        }
        walk(state, action.card, [to], ctx);
      } else {
        state.cover += 2;
      }
      state.used.push(action.card);
      return endTurn(state, ctx);
    }
    case "stay":
      during("move");
      if (state.calamities.length === 0) throw new RuleError("Go on to the next season instead");
      return endTurn(state, ctx);
    case "nextSeason":
      during("move");
      if (state.calamities.length > 0) throw new RuleError("The season ends when every calamity has happened");
      return startSeason(state, SEASONS[SEASONS.indexOf(state.season) + 1]!, ctx);
    case "recover": {
      during("recover");
      const { card } = action;
      if (card !== null) {
        const index = state.used.indexOf(card);
        if (index < 0 || card === "rejuvenate") throw new RuleError("Choose another card you have used");
        state.used.splice(index, 1);
        state.hand.push(card);
      }
      return endTurn(state, ctx);
    }
    case "swap": {
      during("swap");
      if (action.cells) {
        const [a, b] = action.cells;
        if (a === b) throw new RuleError("Choose two different tiles");
        swap(state, a, b);
        state.at = state.at === a ? b : state.at === b ? a : state.at;
      }
      return endTurn(state, ctx);
    }
    case "buy": {
      during("market");
      const idols = state.idols[action.color];
      if (idols[action.idol]) throw new RuleError("You already have that idol");
      if (action.idol === "greater" && !idols.lesser) throw new RuleError("Buy the lesser idol first");
      const cost = IDOL_COST[action.idol];
      if (state.gold < cost) throw new RuleError(`A ${action.idol} idol costs ${cost} gold`);
      state.gold -= cost;
      idols[action.idol] = true;
      if (COLORS.every((c) => state.idols[c].greater)) state.phase = { name: "over", won: true };
      return;
    }
    case "nextYear":
      during("market");
      if (state.year >= YEARS) state.phase = { name: "over", won: false };
      else startYear(state, ctx);
  }
}

export const jubilee = defineGame({
  id: "jubilee",
  name: "Jubilee",
  minPlayers: 1,
  maxPlayers: 1,
  defaultConfig: {},
  config: configSchema,
  action: actionSchema,

  setup(ctx): State {
    const kinds = ctx.random.shuffle(COLORS.flatMap((kind) => Array.from({ length: 6 }, (_, i) => ({ id: `${kind}-${i}`, kind: kind as Kind }))));
    const state: State = {
      player: ctx.players[0]!,
      year: 0,
      season: "spring",
      phase: { name: "move" },
      moves: 0,
      tiles: [...kinds.slice(0, MIDDLE), { id: "camp", kind: "camp" as const }, ...kinds.slice(MIDDLE)].map((tile) => ({ ...tile, plant: false, locust: null })),
      at: MIDDLE,
      health: HEALTH,
      gold: 0,
      hand: [],
      used: [],
      idols: { leaf: { lesser: false, greater: false }, sun: { lesser: false, greater: false }, water: { lesser: false, greater: false } },
      calamities: [],
      calamityDeck: [],
      made: 0,
      cover: 0,
      lasting: [],
      news: [],
    };
    startYear(state, ctx);
    return state;
  },

  activePlayers: (state) => (state.phase.name === "over" ? [] : [state.player]),
  act: (state, _player, action, ctx) => act(state, action, ctx),
  // A second press on a button must not let the next calamity happen as well.
  step: (state) => state.moves,

  view: (state) => ({
    year: state.year,
    season: state.season,
    phase: state.phase,
    tiles: state.tiles,
    at: state.at,
    health: state.health,
    gold: state.gold,
    hand: state.hand,
    used: state.used,
    idols: state.idols,
    calamities: state.calamities.map(({ key, id, shown, direction, tile }) => ({ key, id: shown ? id : null, direction, tile })),
    past: (state.past ?? []).map(({ key, id, direction, tile }) => ({ key, id, direction, tile })),
    /** Face-down cards left in this season's deck. */
    undrawn: state.calamityDeck.length,
    cover: state.cover,
    lasting: state.lasting,
    slippery: isSlippery(state),
    news: state.news,
  }),

  result: ({ phase, player, health, year }) => {
    if (phase.name !== "over") return null;
    if (phase.won) return { winners: [player], reason: `All three greater idols are yours in year ${year}` };
    return { winners: [], reason: health <= 0 ? `You did not survive the winter of year ${year}` : "Six years have passed, and the seventh is for rest" };
  },
});

export type View = ReturnType<typeof jubilee.view>;
