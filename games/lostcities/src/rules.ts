import { canUndo, defineGame, dropUndos, keepUndo, RuleError, undo, type PlayerId, type Undoable } from "@bored/engine";
import { z } from "zod";

export const COLORS = ["blue", "yellow", "green", "white", "red"] as const;
export type Color = (typeof COLORS)[number];

/** Points on each stone. The first is stone 1. */
export const STONES = [-20, -15, -10, 5, 10, 15, 30, 35, 50];
export const LAST_STONE = STONES.length;
export const HAND_SIZE = 8;
/** Cards left out of a game for two. */
export const REMOVED_FOR_TWO = 30;
/** The bridge is just before this stone. */
export const BRIDGE_STONE = 7;
/** How many crossings end the game, unless the host chooses otherwise. */
export const CROSSINGS_TO_END = 5;
export const EXPLORERS = 5;
/** Everyone together cannot cross more often than this. */
export const mostCrossings = (players: number) => EXPLORERS * players;
/** What 0, 1, 2... artifacts are worth in the one-expedition game. More than 5 counts as 5. */
export const ARTIFACT_TRACK = [-20, -15, 10, 15, 30, 50];

/** Stones with an event tile. White's stone 4 is a guess: the rulebook's pictures do not show it. */
export const EVENT_STONES: Record<Color, number[]> = {
  blue: [2, 4, 6, 7, 9],
  yellow: [2, 3, 4, 7, 9],
  green: [2, 4, 5, 6, 9],
  white: [3, 4, 6, 7, 9],
  red: [3, 5, 6, 7, 9],
};

export type Tile = { kind: "artifact" } | { kind: "arrow" } | { kind: "points"; value: number };

/** The rulebook gives 9, 9 and 7 tiles, but not how many of the 7 are worth 5, 10 and 15. */
const TILES: Tile[] = [
  ...Array.from({ length: 9 }, (): Tile => ({ kind: "artifact" })),
  ...Array.from({ length: 9 }, (): Tile => ({ kind: "arrow" })),
  ...[5, 5, 10, 10, 10, 15, 15].map((value): Tile => ({ kind: "points", value })),
];

export interface Card {
  id: string;
  color: Color;
  value: number;
}

export interface Explorer {
  id: string;
  owner: PlayerId;
  researcher: boolean;
  /** Null while still in the player's supply. */
  color: Color | null;
  /** 1 to 9, or 0 in the supply. */
  stone: number;
}

export interface PlacedTile {
  id: string;
  color: Color;
  stone: number;
  tile: Tile;
}

/**
 * What the current player has to do next.
 * - `start`: put an explorer on the first stone of `color`
 * - `arrow` and `city`: move any explorer already on a path, or stay put
 */
export type Phase =
  | { name: "play" }
  | { name: "start"; color: Color }
  | { name: "arrow" }
  | { name: "city" }
  | { name: "draw" };

export interface Seat {
  hand: Card[];
  columns: Record<Color, Card[]>;
  /** Ids of the tiles taken. */
  artifacts: string[];
  /** Point tiles landed on. */
  points: { tile: string; value: number }[];
}

export interface State extends Undoable {
  order: PlayerId[];
  turn: number;
  phase: Phase;
  descending: boolean;
  deck: Card[];
  discards: Record<Color, Card[]>;
  seats: Record<PlayerId, Seat>;
  explorers: Explorer[];
  tiles: PlacedTile[];
  /** Who crossed a bridge, in order. */
  crossings: PlayerId[];
  /** How many crossings end the game. Missing in games saved before this could be chosen. */
  lastCrossing?: number;
  ended: "bridge" | "deck" | null;
  /** What somebody did last, to tell the others. Missing until then, and in older games. */
  last?: Move;
}

export interface Move {
  player: PlayerId;
  card: Pick<Card, "color" | "value">;
  played: boolean;
  /** Missing until they have drawn. */
  drew?: Color | "deck";
}

export const byColor = <T>(make: (color: Color) => T) =>
  Object.fromEntries(COLORS.map((color) => [color, make(color)])) as Record<Color, T>;

/** Which cards may go on a column next. */
export function limits(column: Card[], descending: boolean): { min: number; max: number } {
  const first = column[0]?.value;
  const last = column.at(-1)?.value;
  if (first === undefined || last === undefined) return { min: 0, max: 10 };
  if (!descending || last > first) return { min: last, max: 10 };
  // Until two different values are down, the column can still go either way.
  return last < first ? { min: 0, max: last } : { min: 0, max: 10 };
}

/** Why a card cannot go on a column, or null if it can. */
export function refusal(column: Card[], card: Card, descending: boolean): string | null {
  const { min, max } = limits(column, descending);
  if (card.value < min) return min === 10 ? "Needs a 10" : `Needs ${min} or higher`;
  if (card.value > max) return max === 0 ? "Needs a 0" : `Needs ${max} or lower`;
  return null;
}

export interface Score {
  paths: { color: Color; researcher: boolean; points: number }[];
  tiles: number;
  artifacts: number;
  /** What counts at the end. */
  total: number;
  /** The same, but it also says how far below zero they are. */
  standing: number;
}

export function score(state: State, player: PlayerId): Score {
  const seat = state.seats[player]!;
  const paths = state.explorers
    .filter((e) => e.owner === player && e.color)
    .map((e) => ({
      color: e.color!,
      researcher: e.researcher,
      points: STONES[e.stone - 1]! * (e.researcher ? 2 : 1),
    }));
  const tiles = seat.points.reduce((sum, p) => sum + p.value, 0);
  const artifacts = ARTIFACT_TRACK[Math.min(seat.artifacts.length, ARTIFACT_TRACK.length - 1)]!;
  // Points are paid in tokens, so nobody can go below zero at either step.
  const walked = tiles + paths.reduce((sum, p) => sum + p.points, 0);
  const total = Math.max(0, Math.max(0, walked) + artifacts);
  return { paths, tiles, artifacts, total, standing: total || walked + artifacts };
}

export const lastCrossing = (state: State) => state.lastCrossing ?? CROSSINGS_TO_END;
export const current = (state: State) => state.order[state.turn % state.order.length]!;
export const canStep = (e: Explorer) => e.color !== null && e.stone < LAST_STONE;

function step(state: State, explorer: Explorer): void {
  ++explorer.stone;
  if (explorer.stone === BRIDGE_STONE) {
    state.crossings.push(explorer.owner);
    if (state.crossings.length >= lastCrossing(state)) {
      // The tile on this stone does not count.
      state.ended = "bridge";
      return;
    }
  }
  const index = state.tiles.findIndex((t) => t.color === explorer.color && t.stone === explorer.stone);
  const { id = "", tile } = state.tiles[index] ?? {};
  const seat = state.seats[explorer.owner]!;
  switch (tile?.kind) {
    case "artifact":
      seat.artifacts.push(id);
      state.tiles.splice(index, 1);
      break;
    case "points":
      seat.points.push({ tile: id, value: tile.value });
      break;
    case "arrow":
      return offerStep(state, "arrow");
  }
  state.phase = { name: "draw" };
}

/** Lets the current player move any explorer, without asking when there is nothing to decide. */
function offerStep(state: State, name: "arrow" | "city"): void {
  const movable = state.explorers.filter((e) => e.owner === current(state) && canStep(e));
  if (movable.length === 0) {
    state.phase = { name: "draw" };
  } else if (movable.length === 1 && movable[0]!.stone !== BRIDGE_STONE - 1) {
    step(state, movable[0]!);
  } else {
    // Crossing a bridge brings the end closer, so that is always the player's choice.
    state.phase = { name };
  }
}

function takeFromHand(seat: Seat, id: string): Card {
  const index = seat.hand.findIndex((c) => c.id === id);
  if (index < 0) throw new RuleError("That card is not in your hand");
  return seat.hand.splice(index, 1)[0]!;
}

function expect(state: State, ...phases: Phase["name"][]): void {
  if (phases.includes(state.phase.name)) return;
  const reasons: Record<Phase["name"], string> = {
    play: "Play or discard a card first",
    start: "Choose an explorer for the new path first",
    arrow: "Move an explorer first, or stay put",
    city: "Move an explorer first, or stay put",
    draw: "Draw a card to finish your turn",
  };
  throw new RuleError(reasons[state.phase.name]);
}

/** What a card can change, up to drawing a new one. */
const CHANGED = ["phase", "seats", "discards", "explorers", "tiles", "crossings", "last"] as const;

const color = z.enum(COLORS);

export const lostcities = defineGame({
  id: "lostcities",
  name: "Lost Cities",
  minPlayers: 2,
  maxPlayers: 4,
  defaultConfig: { descending: false, crossings: CROSSINGS_TO_END },
  config: z.object({
    descending: z.boolean(),
    /** More than the players can manage counts as the most they can. */
    crossings: z.number().int().min(1).default(CROSSINGS_TO_END),
  }),
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("play"), card: z.string() }),
    z.object({ type: z.literal("discard"), card: z.string() }),
    z.object({ type: z.literal("move"), explorer: z.string() }),
    z.object({ type: z.literal("stay") }),
    /** Takes back the card, and everything that came of it. */
    z.object({ type: z.literal("undo") }),
    z.object({ type: z.literal("draw"), from: z.union([z.literal("deck"), color]) }),
  ]),

  setup: ({ players, config, random }): State => {
    const deck = random.shuffle(
      COLORS.flatMap((color) =>
        Array.from({ length: 22 }, (_, i): Card => ({
          id: `${color}-${i >> 1}${i % 2 ? "b" : "a"}`,
          color,
          value: i >> 1,
        })),
      ),
    );
    if (players.length === 2) deck.splice(0, REMOVED_FOR_TWO);
    const first = random.int(players.length);
    const tiles = random.shuffle(TILES);
    return {
      order: [...players.slice(first), ...players.slice(0, first)],
      turn: 0,
      phase: { name: "play" },
      descending: config.descending,
      seats: Object.fromEntries(
        players.map((id): [PlayerId, Seat] => [
          id,
          { hand: deck.splice(0, HAND_SIZE), columns: byColor(() => []), artifacts: [], points: [] },
        ]),
      ),
      deck,
      discards: byColor(() => []),
      explorers: players.flatMap((owner) =>
        Array.from({ length: EXPLORERS }, (_, i): Explorer => ({
          id: `${owner}-${i}`,
          owner,
          researcher: i === 0,
          color: null,
          stone: 0,
        })),
      ),
      tiles: COLORS.flatMap((color) =>
        EVENT_STONES[color].map((stone): PlacedTile => ({
          id: `${color}-${stone}`,
          color,
          stone,
          tile: tiles.pop()!,
        })),
      ),
      crossings: [],
      lastCrossing: Math.min(config.crossings, mostCrossings(players.length)),
      ended: null,
    };
  },

  activePlayers: (state) => [current(state)],

  act: (state, player, action) => {
    const seat = state.seats[player]!;
    switch (action.type) {
      case "play": {
        expect(state, "play");
        keepUndo(state, CHANGED);
        const card = takeFromHand(seat, action.card);
        const column = seat.columns[card.color];
        const reason = refusal(column, card, state.descending);
        if (reason) throw new RuleError(reason);
        column.push(card);
        state.last = { player, card: { color: card.color, value: card.value }, played: true };
        const explorer = state.explorers.find((e) => e.owner === player && e.color === card.color);
        if (!explorer) {
          const waiting = state.explorers.filter((e) => e.owner === player && !e.color);
          const same = waiting.every((e) => e.researcher === waiting[0]!.researcher);
          if (same) {
            // Adventurers are all alike, so there is nothing to choose.
            waiting[0]!.color = card.color;
            step(state, waiting[0]!);
          } else {
            state.phase = { name: "start", color: card.color };
          }
        } else if (explorer.stone === LAST_STONE) offerStep(state, "city");
        else step(state, explorer);
        return;
      }
      case "discard": {
        expect(state, "play");
        keepUndo(state, CHANGED);
        const card = takeFromHand(seat, action.card);
        state.discards[card.color].push(card);
        state.last = { player, card: { color: card.color, value: card.value }, played: false };
        state.phase = { name: "draw" };
        return;
      }
      case "move": {
        expect(state, "start", "arrow", "city");
        const explorer = state.explorers.find((e) => e.id === action.explorer && e.owner === player);
        if (!explorer) throw new RuleError("That is not your explorer");
        if (state.phase.name === "start") {
          if (explorer.color) throw new RuleError("That explorer is already on a path");
          explorer.color = state.phase.color;
        } else if (!explorer.color) {
          throw new RuleError("Only explorers already on a path can move");
        } else if (!canStep(explorer)) {
          throw new RuleError("That explorer has already reached its city");
        }
        step(state, explorer);
        return;
      }
      case "stay":
        expect(state, "arrow", "city");
        state.phase = { name: "draw" };
        return;
      case "undo":
        undo(state);
        return;
      case "draw": {
        expect(state, "draw");
        // The new card is a secret until now.
        dropUndos(state);
        const card = (action.from === "deck" ? state.deck : state.discards[action.from]).pop();
        if (!card) throw new RuleError("That pile is empty");
        seat.hand.push(card);
        if (state.last) state.last.drew = action.from;
        if (state.deck.length === 0) state.ended = "deck";
        ++state.turn;
        state.phase = { name: "play" };
      }
    }
  },

  onSkip: (state, player) => {
    dropUndos(state);
    const seat = state.seats[player]!;
    if (state.phase.name === "start") {
      // Their card is already down, so the path needs someone on it. Keep the researcher for them to choose.
      const waiting = state.explorers.filter((e) => e.owner === player && !e.color);
      const explorer = waiting.find((e) => !e.researcher) ?? waiting[0]!;
      explorer.color = state.phase.color;
      step(state, explorer);
      if (state.ended) return;
    }
    if (state.phase.name !== "play") {
      seat.hand.push(state.deck.pop()!);
      if (state.deck.length === 0) state.ended = "deck";
    }
    ++state.turn;
    state.phase = { name: "play" };
  },

  /** Their hand goes back into the deck, and everything they had on the table is removed. */
  onLeave: (state, player, { random }) => {
    dropUndos(state);
    const turn = state.turn % state.order.length;
    const index = state.order.indexOf(player);
    if (state.last?.player === player) delete state.last;
    if (index === turn) state.phase = { name: "play" };
    state.order.splice(index, 1);
    state.turn = (index < turn ? turn - 1 : turn) % state.order.length;
    state.deck = random.shuffle([...state.deck, ...state.seats[player]!.hand]);
    delete state.seats[player];
    state.explorers = state.explorers.filter((e) => e.owner !== player);
    state.crossings = state.crossings.filter((id) => id !== player);
    state.lastCrossing = Math.min(lastCrossing(state), mostCrossings(state.order.length));
    if (state.crossings.length >= state.lastCrossing) state.ended = "bridge";
  },

  view: (state, viewer) => ({
    order: state.order,
    turn: state.turn,
    phase: state.phase,
    descending: state.descending,
    deck: state.deck.length,
    discards: byColor((c) => ({ top: state.discards[c].at(-1) ?? null, count: state.discards[c].length })),
    hand: viewer === null ? [] : (state.seats[viewer]?.hand ?? []),
    seats: Object.fromEntries(
      state.order.map((id) => {
        const { hand, columns, artifacts, points } = state.seats[id]!;
        // People watching see every hand. Nobody else sees anyone's.
        return [id, { cards: hand.length, hand: viewer === null ? hand : null, columns, artifacts, points, score: score(state, id) }];
      }),
    ),
    explorers: state.explorers,
    tiles: state.tiles,
    crossings: state.crossings,
    lastCrossing: lastCrossing(state),
    last: state.last ?? null,
    /** Whether the current player can take back their card. */
    canUndo: canUndo(state),
  }),

  result: (state) => {
    if (!state.ended) return null;
    const scores = Object.fromEntries(state.order.map((id) => [id, score(state, id).total]));
    const best = Math.max(...Object.values(scores));
    const tied = state.order.filter((id) => scores[id] === best);
    const artifacts = Math.max(...tied.map((id) => state.seats[id]!.artifacts.length));
    return {
      winners: tied.filter((id) => state.seats[id]!.artifacts.length === artifacts),
      scores,
      reason: state.ended === "bridge" ? lastCrossing(state) === 1 ? "An explorer crossed a bridge" : `${lastCrossing(state)} explorers crossed a bridge` : "The deck ran out",
    };
  },
});

export type View = ReturnType<typeof lostcities.view>;
export type Action = ReturnType<typeof lostcities.action.parse>;
export type Config = ReturnType<typeof lostcities.config.parse>;
