import { quickRandom, withBots, type BotLevel, type GameContext, type PlayerId, type Random } from "@bored/engine";
import {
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

/** How a bot weighs things up, roughly in points. */
interface Habits {
  /** What each value it skips on a path costs. The cards in between can never go there any more. */
  gap: number;
  /** For going on with a path, however little that brings right now. */
  play: number;
  /** How much the points on the next stone count. */
  gain: number;
  /** Added to what a new path looks worth. */
  start: number;
  /** How many cards it hopes to get for a path in each turn. */
  luck: number;
  /** How many cards of a colour are enough to send the researcher. */
  strong: number;
  /** What each card of a colour it has not started is worth keeping. */
  hold: number;
  /** How much it minds discarding something that helps an opponent. */
  gift: number;
  /** What a card from the deck is worth on average. */
  deck: number;
  /** How far off its judgement can be. */
  sloppy: number;
}

const SENSIBLE: Habits = { gap: 2.5, play: 8, gain: 0.3, start: -1, luck: 0.12, strong: 4, hold: 2.5, gift: 0.6, deck: 3, sloppy: 0 };
const CARELESS: Habits = { ...SENSIBLE, gap: 1, start: 25, luck: 0.3, hold: 0.5, gift: 0, sloppy: 8 };

const VALUES = 11;
const ARTIFACT = 12;
const ARROW = 8;
/** Turns it takes an opponent to move one stone. */
const PACE = 1.3;

/** Points for being at a stone, or somewhere between two. */
function worth(stone: number): number {
  if (stone <= 0) return 0;
  if (stone <= 1) return stone * STONES[0]!;
  const below = Math.min(Math.floor(stone), LAST_STONE - 1);
  const from = STONES[below - 1]!;
  return from + (STONES[below]! - from) * (stone - below);
}

/** Turns until somebody makes the last crossing, or the deck runs out. */
function turnsLeft(state: State): number {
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
  const bridges = (toCross[lastCrossing(state) - state.crossings.length - 1] ?? Infinity) * PACE;
  return Math.max(0, Math.min(state.deck.length / players, bridges) - 0.5);
}

/** What moving onto the next stone brings. */
function stepWorth(state: State, color: Color, stone: number, researcher: boolean): number {
  const points = (STONES[stone]! - (stone > 0 ? STONES[stone - 1]! : 0)) * (researcher ? 2 : 1);
  const tile = state.tiles.find((t) => t.color === color && t.stone === stone + 1)?.tile;
  return points + (!tile ? 0 : tile.kind === "points" ? tile.value : tile.kind === "artifact" ? ARTIFACT : ARROW);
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
  const { hand, columns } = state.seats[me]!;
  const options: { action: Action; value: number }[] = [];
  const add = (action: Action, value: number) => {
    const slip = habits.sloppy ? ((random.int(2001) - 1000) / 1000) * habits.sloppy : 0;
    options.push({ action, value: value + slip });
  };
  const turns = turnsLeft(state);

  /** One for each colour: where this player is on it, and what they could still add to it. */
  const paths = COLORS.map((color) => {
    const column = columns[color];
    const { min, max } = limits(column, state.descending);
    const cards = hand.filter((card) => card.color === color && card.value >= min && card.value <= max);
    return { color, explorer: state.explorers.find((e) => e.owner === me && e.color === color), last: column.at(-1)?.value, min, max, cards };
  });
  const pathOf = (color: Color) => paths[COLORS.indexOf(color)]!;
  let ready = 0;
  for (const path of paths) if (path.explorer) ready += path.cards.length;
  /** Below one if there are more cards to play than turns, so that skipping some does not matter. */
  const calm = Math.min(1, (turns + 1) / Math.max(1, ready));
  const fits = ({ min, max }: (typeof paths)[number], value: number) => value >= min && value <= max;
  const gapTo = ({ last }: (typeof paths)[number], value: number) =>
    last === undefined ? (state.descending ? Math.min(value, VALUES - 1 - value) : value) : Math.abs(value - last);
  /** What a new path could come to, with this many cards for it in hand. */
  const promise = (count: number): number => {
    const stones = Math.min(count + habits.luck * turns, turns + 1 - ready * 0.7, LAST_STONE);
    const researcher = count >= habits.strong && state.explorers.some((e) => e.owner === me && e.researcher && !e.color);
    return stones <= 0 ? -40 : worth(stones) * (researcher ? 1.6 : 1) + 4 * Math.max(0, stones - 2);
  };
  /** What a card is good for to this player. */
  const use = (card: Card, count: number): number => {
    const path = pathOf(card.color);
    if (!fits(path, card.value)) return 0;
    if (path.explorer) return path.explorer.stone === LAST_STONE ? ARROW * calm : Math.max(1, habits.play + 4 - gapTo(path, card.value)) * calm;
    return habits.hold * count * Math.min(1, turns / 12);
  };
  const moving = (explorer: State["explorers"][number]): number => {
    const wins = finish(state, me, explorer);
    return wins === null ? stepWorth(state, explorer.color!, explorer.stone, explorer.researcher) : wins ? WIN : -WIN;
  };

  switch (state.phase.name) {
    case "play":
      for (const card of hand) {
        const path = pathOf(card.color);
        add({ type: "discard", card: card.id }, -use(card, path.cards.length) - habits.gift * gift(state, me, card));
        if (!fits(path, card.value)) continue;
        const skipped = habits.gap * gapTo(path, card.value);
        const play: Action = { type: "play", card: card.id };
        if (!path.explorer) add(play, habits.start + 0.3 * promise(path.cards.length) - skipped);
        else if (path.explorer.stone === LAST_STONE) add(play, ARROW - skipped * calm);
        else {
          const brings = moving(path.explorer);
          add(play, Math.abs(brings) === WIN ? brings : habits.play + habits.gain * brings - skipped * calm);
        }
      }
      break;
    case "start": {
      const count = pathOf(state.phase.color).cards.length + 1;
      for (const researcher of [true, false]) {
        const explorer = state.explorers.find((e) => e.owner === me && !e.color && e.researcher === researcher);
        if (explorer) add({ type: "move", explorer: explorer.id }, researcher === count >= habits.strong ? 10 : 0);
      }
      break;
    }
    case "arrow":
    case "city":
      add({ type: "stay" }, 0);
      for (const explorer of state.explorers) {
        if (explorer.owner === me && canStep(explorer)) add({ type: "move", explorer: explorer.id }, moving(explorer));
      }
      break;
    case "draw":
      add({ type: "draw", from: "deck" }, habits.deck + Math.max(0, stalling(state) - 15) * 0.5);
      for (const color of COLORS) {
        const card = state.discards[color].at(-1);
        if (card) add({ type: "draw", from: color }, use(card, pathOf(color).cards.length + 1));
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

/** Moves never use it. */
const NO_CONTEXT = {} as GameContext<Config>;

/** Follows its first idea. */
const simple = (id: string, name: string, habits: Habits): BotLevel<View, Action, Config> => ({
  id,
  name,
  *choose({ view, me, random: slow }) {
    const random = quickRandom(slow);
    return rank(imagine(view, me, random), me, habits, random)[0]!.action;
  },
});

/** Being a little ahead matters most. Winning by even more is hardly better. */
const leadWorth = (lead: number) => Math.tanh(lead / 60);

/** Tries its best ideas in imagined games, where everyone plays sensibly to the end. `trust` is how many of those games its first impression counts for. */
const thinker = (id: string, name: string, { ideas = 3, games = 40, trust = 15, habits = SENSIBLE } = {}): BotLevel<View, Action, Config> => ({
  id,
  name,
  *choose(seat) {
    const { view, me } = seat;
    const random = quickRandom(seat.random);
    const options = rank(imagine(view, me, random), me, habits, random).slice(0, ideas);
    if (options.length === 1) return options[0]!.action;
    const totals = options.map(({ value }) => trust * leadWorth(value - options[0]!.value));
    for (let game = 0; game < games && !seat.hurry; ++game) {
      // Every idea is tried with the same hidden cards, so that luck does not decide.
      const start = imagine(view, me, random);
      for (const [i, { action }] of options.entries()) {
        const state = copy(start);
        lostcities.act(state, me, action, NO_CONTEXT);
        for (let moves = 0; !state.ended && moves < 1000; ++moves) {
          const player = current(state);
          lostcities.act(state, player, rank(state, player, habits, random)[0]!.action, NO_CONTEXT);
        }
        const points = (id: PlayerId) => score(state, id).total;
        totals[i]! += leadWorth(points(me) - Math.max(...state.order.filter((id) => id !== me).map(points)));
        yield;
      }
    }
    return options[totals.indexOf(Math.max(...totals))]!.action;
  },
});

const levels = [
  simple("easy", "Easy", CARELESS),
  simple("medium", "Medium", { ...SENSIBLE, sloppy: 7 }),
  thinker("hard", "Hard"),
];

export const lostcitiesWithBots = withBots(lostcities, levels);
