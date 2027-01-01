import { seededRandom, withBots, type BotLevel, type GameContext, type PlayerId, type Random } from "@bored/engine";
import {
  ARTIFACT_TRACK,
  BRIDGE_STONE,
  byColor,
  canStep,
  COLORS,
  current,
  HAND_SIZE,
  LAST_STONE,
  lastCrossing,
  limits,
  lostcities,
  REMOVED_FOR_TWO,
  score,
  STONES,
  type Action,
  type Card,
  type Color,
  type Config,
  type State,
  type View,
} from "./rules.js";

/** How a bot weighs things up, in points. */
interface Habits {
  /** How many of the useful cards still in the deck it expects to get, compared with its fair share. */
  luck: number;
  /** Added to what a path that has not been started looks worth. */
  eager: number;
  /** How much it minds discarding something that helps an opponent. */
  guarded: number;
  /** What a card from the deck is worth on average. */
  deck: number;
  arrow: number;
  /** Turns it takes an opponent to move one stone. */
  pace: number;
  /** How far off its judgement can be. */
  sloppy: number;
}

const SENSIBLE: Habits = { luck: 0.62, eager: 6, guarded: 1, deck: 3, arrow: 6, pace: 1.3, sloppy: 0 };
const CARELESS: Habits = { ...SENSIBLE, luck: 1.3, eager: 15, guarded: 0, sloppy: 10 };

const VALUES = 11;

/** Points for being at a stone, or somewhere between two. */
function worth(stone: number): number {
  if (stone <= 0) return 0;
  if (stone <= 1) return stone * STONES[0]!;
  const below = Math.min(Math.floor(stone), LAST_STONE - 1);
  const from = STONES[below - 1]!;
  return from + (STONES[below]! - from) * (stone - below);
}

/** One player's path of a colour, as far as a bot cares. */
interface Path {
  stone: number;
  researcher: boolean;
  /** Which cards can still go on it. While it can go either way, both are true. */
  up: boolean;
  down: boolean;
  last: number;
  /** How many cards of each value are in their hand, and how many could be in the deck. */
  hand: number[];
  unseen: number[];
  tiles: { stone: number; kind: "artifact" | "arrow" | "points"; value: number }[];
}

interface Outlook {
  paths: Path[];
  researcherFree: boolean;
  artifacts: number;
  points: number;
  /** Every card that could be in the deck, or in someone else's hand. */
  unseen: number;
  /** With fewer players, more of the cards they want reach them in the end. */
  room: number;
  /** Turns they can still expect to have, after this one. */
  turns: number;
}

/** Turns until somebody makes the last crossing, or the deck runs out. */
function turnsLeft(state: State, habits: Habits): number {
  const players = state.order.length;
  const toCross: number[] = [];
  for (const id of state.order) {
    const distances = state.explorers
      .filter((e) => e.owner === id && e.stone < BRIDGE_STONE)
      .map((e) => (e.color ? BRIDGE_STONE - e.stone : BRIDGE_STONE + 3))
      .sort((a, b) => a - b);
    let total = 0;
    for (const distance of distances) toCross.push((total += distance));
  }
  toCross.sort((a, b) => a - b);
  const bridges = (toCross[lastCrossing(state) - state.crossings.length - 1] ?? Infinity) * habits.pace;
  return Math.max(0, Math.min(state.deck.length / players, bridges) - 0.5);
}

/** Only looks at what this player can see. */
function outlook(state: State, me: PlayerId, habits: Habits): Outlook {
  const seat = state.seats[me]!;
  const unseen = COLORS.map(() => new Array<number>(VALUES).fill(2));
  const paths = COLORS.map((color, c): Path => {
    for (const id of state.order) for (const card of state.seats[id]!.columns[color]) --unseen[c]![card.value]!;
    const top = state.discards[color].at(-1);
    if (top) --unseen[c]![top.value]!;
    const column = seat.columns[color];
    const { min, max } = limits(column, state.descending);
    const explorer = state.explorers.find((e) => e.owner === me && e.color === color);
    return {
      stone: explorer?.stone ?? 0,
      researcher: explorer?.researcher ?? false,
      up: max === VALUES - 1,
      down: state.descending && min === 0,
      last: column.at(-1)?.value ?? -1,
      hand: new Array<number>(VALUES).fill(0),
      unseen: unseen[c]!,
      tiles: state.tiles
        .filter((t) => t.color === color)
        .map(({ stone, tile }) => ({ stone, kind: tile.kind, value: tile.kind === "points" ? tile.value : 0 })),
    };
  });
  for (const { color, value } of seat.hand) {
    const path = paths[COLORS.indexOf(color)]!;
    ++path.hand[value]!;
    --path.unseen[value]!;
  }
  let total = 0;
  for (const counts of unseen) for (const count of counts) total += count;
  return {
    paths,
    researcherFree: state.explorers.some((e) => e.owner === me && e.researcher && !e.color),
    artifacts: seat.artifacts.length,
    points: seat.points.reduce((sum, p) => sum + p.value, 0),
    unseen: total,
    room: 1 + (4 - state.order.length) * 0.2,
    turns: turnsLeft(state, habits),
  };
}

/** How many of these cards can still go on a path. */
function usable({ up, down, last }: Path, counts: number[]): number {
  let above = 0;
  let below = 0;
  for (let value = 0; value < VALUES; ++value) {
    if (value >= last) above += counts[value]!;
    if (last < 0 || value <= last) below += counts[value]!;
  }
  return Math.max(up ? above : 0, down ? below : 0);
}

const artifactWorth = (count: number) => ARTIFACT_TRACK[Math.min(count, ARTIFACT_TRACK.length - 1)]!;

/** What a path is worth if it gets this many more cards, not counting artifacts. */
function pathWorth(path: Path, gain: number, habits: Habits): number {
  const end = Math.min(LAST_STONE, path.stone + gain);
  let total = worth(end) * (path.researcher ? 2 : 1);
  for (const { stone, kind, value } of path.tiles) {
    if (stone <= path.stone || kind === "artifact") continue;
    total += chance(stone, end) * (kind === "points" ? value : habits.arrow);
  }
  // More cards for a path that is done move other explorers.
  return total + Math.max(0, path.stone + gain - LAST_STONE) * habits.arrow;
}

/** How likely they are to reach a stone if they expect to end up at another. */
const chance = (stone: number, end: number) => Math.max(0, Math.min(1, end + 0.5 - stone));

const gains = COLORS.map(() => 0);

/** Roughly how many points they will end up with. Runs very often, so it avoids making objects. */
function prospects(look: Outlook, habits: Habits): number {
  const { paths, turns } = look;
  const draws = (Math.min(turns, 20) * habits.luck * look.room) / Math.max(1, look.unseen);
  let needed = 0;
  for (let c = 0; c < paths.length; ++c) {
    const path = paths[c]!;
    const gain = usable(path, path.hand) + usable(path, path.unseen) * draws;
    const goes = path.stone > 0 || pathWorth(path, gain, habits) + habits.eager > 0;
    gains[c] = goes ? gain : -1;
    if (goes) needed += gain;
  }
  const share = Math.min(1, turns / Math.max(1, needed));

  let total = look.points;
  let bestNew = 0;
  let artifacts = look.artifacts;
  for (let c = 0; c < paths.length; ++c) {
    if (gains[c]! < 0) continue;
    const path = paths[c]!;
    const gain = gains[c]! * share;
    const points = pathWorth(path, gain, habits);
    if (path.stone === 0) {
      if (points + habits.eager <= 0) continue;
      bestNew = Math.max(bestNew, points);
    }
    total += points;
    for (const { stone, kind } of path.tiles) {
      // Someone else may get there first.
      if (kind === "artifact" && stone > path.stone) artifacts += 0.75 * chance(stone, path.stone + gain);
    }
  }
  if (look.researcherFree) total += bestNew;
  const whole = Math.floor(artifacts);
  const from = artifactWorth(whole);
  return total + from + (artifactWorth(whole + 1) - from) * (artifacts - whole);
}

/** How much a discarded card helps the players after this one. */
function gift(state: State, me: PlayerId, card: Card): number {
  let total = 0;
  const start = state.order.indexOf(me);
  let chance = 1;
  for (let i = 1; i < state.order.length; ++i) {
    const id = state.order[(start + i) % state.order.length]!;
    const column = state.seats[id]!.columns[card.color];
    const explorer = state.explorers.find((e) => e.owner === id && e.color === card.color);
    if (!explorer || explorer.stone >= LAST_STONE) continue;
    const { min, max } = limits(column, state.descending);
    if (card.value < min || card.value > max) continue;
    const gap = Math.abs(card.value - column.at(-1)!.value);
    total += chance * (explorer.researcher ? 2 : 1) * Math.max(1, 8 - 1.5 * gap);
    chance *= 0.6;
  }
  return total;
}

/** Draws from discard piles so far. If everyone kept doing that, the game would never end. */
function stalling(state: State): number {
  const players = state.order.length;
  const deck = COLORS.length * 2 * VALUES - (players === 2 ? REMOVED_FOR_TWO : 0) - HAND_SIZE * players;
  return Math.max(0, state.turn - (deck - state.deck.length));
}

/** Whether moving now ends the game with this player in front, or null if it does not end the game. */
function finish(state: State, me: PlayerId, explorer: { color: Color | null; stone: number; researcher: boolean }): boolean | null {
  if (explorer.stone !== BRIDGE_STONE - 1 || state.crossings.length + 1 < lastCrossing(state)) return null;
  const mine = score(state, me).total + (STONES[BRIDGE_STONE - 1]! - STONES[BRIDGE_STONE - 2]!) * (explorer.researcher ? 2 : 1);
  return state.order.every((id) => id === me || score(state, id).total < mine);
}

const WIN = 1000;

/** What the player would like to do most, best first. Only uses what they can see. */
function rank(state: State, me: PlayerId, habits: Habits, random: Random): { action: Action; value: number }[] {
  const look = outlook(state, me, habits);
  const options: { action: Action; value: number }[] = [];
  const add = (action: Action, value: number) => {
    const slip = habits.sloppy ? ((random.int(2001) - 1000) / 1000) * habits.sloppy : 0;
    options.push({ action, value: value + slip });
  };

  /** The outlook after an explorer moves one stone. */
  const stepped = (c: number, run: () => number): number => {
    const path = look.paths[c]!;
    ++path.stone;
    const tile = path.tiles.find((t) => t.stone === path.stone);
    const { artifacts, points } = look;
    if (tile?.kind === "artifact") ++look.artifacts;
    if (tile?.kind === "points") look.points += tile.value;
    const value = run() + (tile?.kind === "arrow" ? habits.arrow : 0);
    Object.assign(look, { artifacts, points });
    --path.stone;
    return value;
  };
  const explorerOn = (color: Color) => state.explorers.find((e) => e.owner === me && e.color === color);
  const judge = () => prospects(look, habits);
  const moving = (color: Color, run = judge): number => {
    const explorer = explorerOn(color);
    const wins = explorer ? finish(state, me, explorer) : null;
    return wins === null ? stepped(COLORS.indexOf(color), run) : wins ? WIN : -WIN;
  };

  switch (state.phase.name) {
    case "play": {
      const seen = new Set<string>();
      for (const card of state.seats[me]!.hand) {
        const kind = `${card.color}${card.value}`;
        if (seen.has(kind)) continue;
        seen.add(kind);
        const c = COLORS.indexOf(card.color);
        const path = look.paths[c]!;
        --path.hand[card.value]!;
        // A discarded card is gone, and might help someone.
        add({ type: "discard", card: card.id }, judge() - habits.guarded * gift(state, me, card));

        const { min, max } = limits(state.seats[me]!.columns[card.color], state.descending);
        if (card.value >= min && card.value <= max) {
          const { up, down, last } = path;
          const after = limits([...state.seats[me]!.columns[card.color], card], state.descending);
          Object.assign(path, { up: after.max === VALUES - 1, down: state.descending && after.min === 0, last: card.value });
          const value =
            path.stone === LAST_STONE ? judge() + habits.arrow : path.stone === 0 ? stepped(c, judge) + habits.eager : moving(card.color);
          add({ type: "play", card: card.id }, value);
          Object.assign(path, { up, down, last });
        }
        ++path.hand[card.value]!;
      }
      break;
    }
    case "start": {
      const c = COLORS.indexOf(state.phase.color);
      const waiting = state.explorers.filter((e) => e.owner === me && !e.color);
      for (const researcher of [true, false]) {
        const explorer = waiting.find((e) => e.researcher === researcher);
        if (!explorer) continue;
        look.paths[c]!.researcher = researcher;
        look.researcherFree = !researcher;
        add({ type: "move", explorer: explorer.id }, stepped(c, judge));
      }
      break;
    }
    case "arrow":
    case "city":
      add({ type: "stay" }, judge());
      for (const explorer of state.explorers) {
        if (explorer.owner === me && canStep(explorer)) add({ type: "move", explorer: explorer.id }, moving(explorer.color!));
      }
      break;
    case "draw": {
      const before = judge();
      add({ type: "draw", from: "deck" }, before + habits.deck + Math.max(0, stalling(state) - 15) * 0.5);
      COLORS.forEach((color, c) => {
        const card = state.discards[color].at(-1);
        if (!card) return;
        const { hand } = look.paths[c]!;
        ++hand[card.value]!;
        add({ type: "draw", from: color }, judge());
        --hand[card.value]!;
      });
    }
  }
  return options.sort((a, b) => b.value - a.value);
}

/** A whole game that fits what the player can see, with the hidden cards dealt at random. */
export function imagine(view: View, me: PlayerId, random: Random): State {
  const seen = new Set<string>(view.hand.map((card) => card.id));
  for (const color of COLORS) {
    const { top } = view.discards[color];
    if (top) seen.add(top.id);
    for (const id of view.order) for (const card of view.seats[id]!.columns[color]) seen.add(card.id);
  }
  const hidden = random.shuffle(
    COLORS.flatMap((color) =>
      Array.from({ length: 2 * VALUES }, (_, i): Card => ({ id: `${color}-${i >> 1}${i % 2 ? "b" : "a"}`, color, value: i >> 1 })),
    ).filter((card) => !seen.has(card.id)),
  );
  return {
    order: [...view.order],
    turn: view.turn,
    phase: view.phase,
    descending: view.descending,
    discards: byColor((color) => {
      const { top, count } = view.discards[color];
      return top ? [...hidden.splice(0, count - 1), top] : [];
    }),
    seats: Object.fromEntries(
      view.order.map((id) => {
        const { cards, columns, artifacts, points } = view.seats[id]!;
        return [
          id,
          {
            hand: id === me ? [...view.hand] : hidden.splice(0, cards),
            columns: byColor((color) => [...columns[color]]),
            artifacts: [...artifacts],
            points: [...points],
          },
        ];
      }),
    ),
    deck: hidden.splice(0, view.deck),
    explorers: view.explorers.map((e) => ({ ...e })),
    tiles: [...view.tiles],
    crossings: [...view.crossings],
    lastCrossing: view.lastCrossing,
    ended: null,
  };
}

/** Much faster than `structuredClone`. */
const copy = (state: State): State => ({
  ...state,
  deck: [...state.deck],
  discards: byColor((color) => [...state.discards[color]]),
  seats: Object.fromEntries(
    Object.entries(state.seats).map(([id, { hand, columns, artifacts, points }]) => [
      id,
      { hand: [...hand], columns: byColor((color) => [...columns[color]]), artifacts: [...artifacts], points: [...points] },
    ]),
  ),
  explorers: state.explorers.map((e) => ({ ...e })),
  tiles: [...state.tiles],
  crossings: [...state.crossings],
});

/** Random numbers that are not worth predicting, but a lot faster. */
const quick = (random: Random) => seededRandom(random.int(2 ** 32));

/** Moves never use it. */
const NO_CONTEXT = {} as GameContext<Config>;

/** Follows its first idea. */
const simple = (id: string, name: string, habits: Habits): BotLevel<View, Action, Config> => ({
  id,
  name,
  *choose({ view, me, random: slow }) {
    const random = quick(slow);
    return rank(imagine(view, me, random), me, habits, random)[0]!.action;
  },
});

/** Being a little ahead matters most. Winning by even more is hardly better. */
const leadWorth = (lead: number) => Math.tanh(lead / 60);

/**
 * Tries its best ideas in imagined games, where everyone plays sensibly for some rounds. `trust` is how many of those
 * games its first impression counts for.
 */
const thinker = (id: string, name: string, { ideas = 5, games = 40, rounds = 10, trust = 8, habits = SENSIBLE } = {}): BotLevel<View, Action, Config> => ({
  id,
  name,
  *choose(seat) {
    const { view, me } = seat;
    const random = quick(seat.random);
    const options = rank(imagine(view, me, random), me, habits, random).slice(0, ideas);
    const totals = options.map(({ value }) => trust * leadWorth(value - options[0]!.value));
    if (options.length === 1) return options[0]!.action;
    for (let game = 0; game < games && !seat.hurry; ++game) {
      // Every idea is tried with the same hidden cards, so that luck does not decide.
      const start = imagine(view, me, random);
      for (const [i, { action }] of options.entries()) {
        const state = copy(start);
        lostcities.act(state, me, action, NO_CONTEXT);
        const end = state.turn + rounds * state.order.length;
        while (!state.ended && state.turn < end) {
          const player = current(state);
          lostcities.act(state, player, rank(state, player, habits, random)[0]!.action, NO_CONTEXT);
        }
        const points = (id: PlayerId) => (state.ended ? score(state, id).total : Math.max(0, prospects(outlook(state, id, habits), habits)));
        totals[i]! += leadWorth(points(me) - Math.max(...state.order.filter((id) => id !== me).map(points)));
        yield;
      }
    }
    return options[totals.indexOf(Math.max(...totals))]!.action;
  },
});

const levels = [
  simple("easy", "Easy", CARELESS),
  simple("medium", "Medium", SENSIBLE),
  thinker("hard", "Hard"),
];

export const lostcitiesWithBots = withBots(lostcities, levels);
