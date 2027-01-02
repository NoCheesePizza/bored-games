import { canUndo, defineGame, dropUndos, keepUndo, RuleError, undo, type PlayerId, type Random, type Undoable } from "@bored/engine";
import { z } from "zod";

/** In the order they came in the great race. Each one's place is its number, from 1. */
export const ANIMALS = ["rat", "ox", "tiger", "rabbit", "dragon", "snake", "horse", "goat", "monkey", "rooster", "dog", "pig"] as const;
export type Animal = (typeof ANIMALS)[number];
export const numberOf = (animal: Animal): number => ANIMALS.indexOf(animal) + 1;

export const KINDS = ["terrace", "grass", "bamboo", "town", "peak", "river"] as const;
export type Kind = (typeof KINDS)[number];

export interface Land {
  id: string;
  kind: Kind;
  /** Only for bamboo: what it is worth. */
  worth: number;
}
interface Card extends Land {
  /** On its back: whose lantern comes first. */
  lanterns: PlayerId[];
}

export const ROUNDS = 9;
export const HAND_SIZE = 5;
export const MAX_PLAYERS = 5;
const START_POINTS = 2;
export const TIGER_POINTS = 3;
export const ROOSTER_POINTS = 5;
export const GIFT = 2;
/** The river counts no higher than this. */
export const RIVER_MOST = 6;
/** For having this many kinds of land at the end. */
export const VARIETY: Record<number, number> = { 5: 5, 6: 10 };

/** How many lands of each kind there are, by the number of players. Two rows for every player, nine times, and one to spare. */
export const DECKS: Record<number, Record<Kind, number>> = {
  2: { terrace: 4, grass: 3, bamboo: 4, town: 3, peak: 4, river: 3 },
  3: { terrace: 6, grass: 5, bamboo: 5, town: 5, peak: 5, river: 5 },
  4: { terrace: 7, grass: 7, bamboo: 7, town: 7, peak: 7, river: 6 },
  5: { terrace: 9, grass: 9, bamboo: 8, town: 8, peak: 9, river: 8 },
};

export type Phase =
  /** Everyone chooses an animal in secret. */
  | { name: "pick" }
  /** The actor has to say how to use their animal. */
  | { name: "power"; animal: "ox" | "horse" | "goat" | "monkey" | "dog" }
  | { name: "take" }
  | { name: "over" };

/** What everyone could see happen, for the bar and the sounds. */
export type News = { id: number; player: PlayerId } & (
  | { kind: "land"; land: Land; points: number }
  | { kind: "rat"; others: PlayerId[] }
  | { kind: "ox"; to: PlayerId }
  | { kind: "points"; animal: "tiger" | "rabbit" | "dragon" | "rooster"; points: number }
  | { kind: "snake"; from: PlayerId | null; points: number }
  | { kind: "horse"; out: Kind; in: Kind }
  | { kind: "goat"; animal: Animal }
  | { kind: "monkey"; near: Kind; far: Kind }
  | { kind: "dog"; out: Kind; in: Kind; points: number }
  /** There was nothing for the goat or the dog to do. */
  | { kind: "nothing"; animal: "goat" | "dog" }
);
type Untold<T> = T extends unknown ? Omit<T, "id"> : never;
const NEWS_KEPT = 16;

/** Where points came from. */
export type Source = "start" | "animals" | Kind | "variety";
export type Tally = Partial<Record<Source, number>>;

interface Seat {
  hand: Animal[];
  deck: Animal[];
  /** Everyone can see these. */
  used: Animal[];
  /** Chosen for this round. Secret until everyone has one. */
  pick: Animal | null;
  lands: Land[];
  tally: Tally;
}

export interface State extends Undoable {
  /** Around the table. */
  order: PlayerId[];
  round: number;
  phase: Phase;
  /** Who is using their animal now. Only after everyone has chosen. */
  actor: PlayerId | null;
  /** Who has had their turn in this round, first to last. */
  done: PlayerId[];
  /** The lands for this round. */
  near: Card[];
  /** The ones for the next round. */
  far: Card[];
  /** The last one is on top. */
  deck: Card[];
  seats: Record<PlayerId, Seat>;
  openPoints: boolean;
  news: News[];
  nextId: number;
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
export const pointsOf = (tally: Tally): number => sum(Object.values(tally));
export const countOf = (lands: readonly Land[], kind: Kind): number => lands.filter((land) => land.kind === kind).length;
export const kindsOf = (lands: readonly Land[]): number => new Set(lands.map(({ kind }) => kind)).size;

/** The players on both sides, which is the same one in a game for two. */
export function neighboursOf(order: readonly PlayerId[], player: PlayerId): PlayerId[] {
  const at = order.indexOf(player);
  return [...new Set([order.at(at - 1)!, order[(at + 1) % order.length]!])].filter((id) => id !== player);
}

/** What a land brings when it joins `mine`, which does not have it yet. */
export function rewardOf(land: Land, mine: readonly Land[], beside: readonly (readonly Land[])[], animal: Animal): number {
  const count = countOf(mine, land.kind) + 1;
  switch (land.kind) {
    case "terrace":
      return 2 * count;
    case "grass":
      return count + sum(beside.map((lands) => countOf(lands, "grass")));
    case "bamboo":
      return land.worth;
    case "town":
      return 2 * kindsOf([...mine, land]);
    case "peak":
      return count === 2 ? 10 : count === 4 ? 20 : 0;
    case "river":
      return count * Math.min(RIVER_MOST, numberOf(animal));
  }
}

const tell = (state: State, news: Untold<News>) => {
  state.news = [...state.news, { ...news, id: state.nextId++ } as News].slice(-NEWS_KEPT);
};
const gain = (state: State, player: PlayerId, source: Source, points: number) => {
  const { tally } = state.seats[player]!;
  tally[source] = (tally[source] ?? 0) + points;
};
const lanternsOf = (state: State): PlayerId[] => state.deck.at(-1)?.lanterns ?? state.order;
const plain = ({ id, kind, worth }: Land): Land => ({ id, kind, worth });

/** Who goes next: the lowest number, and then the first lantern. The horse can change the lanterns on the way. */
function nextUp(state: State): PlayerId | undefined {
  const lanterns = lanternsOf(state);
  const place = (id: PlayerId) => numberOf(state.seats[id]!.pick!) * 10 + lanterns.indexOf(id);
  return state.order.filter((id) => !state.done.includes(id)).sort((a, b) => place(a) - place(b))[0];
}

const reward = (state: State, player: PlayerId, land: Land): number =>
  rewardOf(land, state.seats[player]!.lands, neighboursOf(state.order, player).map((id) => state.seats[id]!.lands), state.seats[player]!.pick!);

/** Animals do their thing by themselves, unless there is something to choose. */
function goOn(state: State): void {
  const player = nextUp(state);
  dropUndos(state);
  if (player === undefined) return endRound(state);
  state.actor = player;
  state.phase = { name: "take" };
  const seat = state.seats[player]!;
  const animal = seat.pick!;
  const beside = neighboursOf(state.order, player);
  const earn = (which: "tiger" | "rabbit" | "dragon" | "rooster", points: number) => {
    gain(state, player, "animals", points);
    tell(state, { kind: "points", player, animal: which, points });
  };
  switch (animal) {
    case "rat": {
      const others = state.order.filter((id) => state.seats[id]!.hand.includes("rat"));
      for (const id of others) gain(state, id, "animals", 1);
      return tell(state, { kind: "rat", player, others });
    }
    case "tiger":
      return earn(animal, beside.some((id) => state.done.includes(id)) ? 0 : TIGER_POINTS);
    case "rabbit":
      return earn(animal, 2 * beside.filter((id) => numberOf(state.seats[id]!.pick!) % 2 === 1).length);
    case "dragon":
      return earn(animal, 3 * countOf(seat.lands, "bamboo"));
    case "rooster":
      return earn(animal, beside.every((id) => state.done.includes(id)) ? ROOSTER_POINTS : 0);
    case "snake": {
      const from = state.done.at(-1) ?? null;
      const points = from === null ? 0 : Math.min(GIFT, pointsOf(state.seats[from]!.tally));
      if (from !== null) gain(state, from, "animals", -points);
      gain(state, player, "animals", points);
      return tell(state, { kind: "snake", player, from, points });
    }
    case "goat":
      if (seat.used.length > 0) state.phase = { name: "power", animal };
      else tell(state, { kind: "nothing", player, animal });
      return;
    case "dog":
      if (seat.lands.length > 0) state.phase = { name: "power", animal };
      else tell(state, { kind: "nothing", player, animal });
      return;
    case "ox":
      // With two players, there is only one to help.
      if (state.order.length === 2) return help(state, player, beside[0]!);
      state.phase = { name: "power", animal };
      return;
    case "horse":
    case "monkey":
      state.phase = { name: "power", animal };
      return;
    case "pig":
      return;
  }
}

function help(state: State, player: PlayerId, to: PlayerId): void {
  gain(state, to, "animals", GIFT);
  tell(state, { kind: "ox", player, to });
}

function take(state: State, player: PlayerId, id: string): void {
  const at = state.near.findIndex((land) => land.id === id);
  if (at < 0) throw new RuleError("That land is not in the first row");
  const land = plain(state.near[at]!);
  const seat = state.seats[player]!;
  const points = reward(state, player, land) * (seat.pick === "pig" ? 2 : 1);
  state.near.splice(at, 1);
  seat.lands.push(land);
  gain(state, player, land.kind, points);
  tell(state, { kind: "land", player, land, points });
  state.done.push(player);
  goOn(state);
}

function endRound(state: State): void {
  state.actor = null;
  state.done = [];
  for (const seat of Object.values(state.seats)) {
    // The goat's friend may already be back in the hand.
    seat.used.push(seat.pick!);
    seat.pick = null;
    while (seat.hand.length < HAND_SIZE && seat.deck.length > 0) seat.hand.push(seat.deck.pop()!);
  }
  if (state.round === ROUNDS) {
    state.phase = { name: "over" };
    for (const [id, { lands }] of Object.entries(state.seats)) {
      const bonus = VARIETY[kindsOf(lands)];
      if (bonus) gain(state, id, "variety", bonus);
    }
    return;
  }
  ++state.round;
  state.phase = { name: "pick" };
  state.near = state.far;
  state.far = state.deck.splice(-state.order.length).reverse();
}

function pick(state: State, player: PlayerId, animal: Animal): void {
  const seat = state.seats[player]!;
  const at = seat.hand.indexOf(animal);
  if (at < 0) throw new RuleError("You do not have that animal in your hand");
  seat.hand.splice(at, 1);
  seat.pick = animal;
  revealIfReady(state);
}
function revealIfReady(state: State): void {
  if (Object.values(state.seats).every((seat) => seat.pick !== null)) goOn(state);
}

/** Everything that the ox, goat and monkey can change. The horse and the dog show a secret, so there is no way back. */
const CHANGED = ["seats", "near", "far", "phase", "news"] as const;
const animal = z.enum(ANIMALS);

/** Uses the animal of whoever is up, when there is something to choose. */
function usePower(state: State, player: PlayerId, action: Extract<Action, { type: "help" | "swap" | "recall" | "trade" }>): void {
  if (state.phase.name !== "power") throw new RuleError(state.phase.name === "pick" ? "Choose an animal first" : "Now take a land");
  const needs = { ox: "help", horse: "swap", monkey: "trade", goat: "recall", dog: "swap" } as const;
  const { animal } = state.phase;
  if (action.type !== needs[animal]) throw new RuleError(`Use your ${animal} first`);
  const seat = state.seats[player]!;
  switch (action.type) {
    case "help":
      if (action.to === player || !state.seats[action.to]) throw new RuleError("Choose another player");
      keepUndo(state, CHANGED);
      help(state, player, action.to);
      break;
    case "recall": {
      const at = seat.used.lastIndexOf(action.animal);
      if (at < 0) throw new RuleError("You have not used that animal yet");
      keepUndo(state, CHANGED);
      seat.used.splice(at, 1);
      seat.hand.push(action.animal);
      tell(state, { kind: "goat", player, animal: action.animal });
      break;
    }
    case "trade": {
      const [a, b] = [state.near.findIndex(({ id }) => id === action.near), state.far.findIndex(({ id }) => id === action.far)];
      if (a < 0 || b < 0) throw new RuleError("Choose one land from each row");
      keepUndo(state, CHANGED);
      const [near, far] = [state.near[a]!, state.far[b]!];
      state.near[a] = far;
      state.far[b] = near;
      tell(state, { kind: "monkey", player, near: near.kind, far: far.kind });
      break;
    }
    case "swap": {
      if (animal === "horse") {
        const row = [state.near, state.far].find((cards) => cards.some(({ id }) => id === action.land));
        if (!row) throw new RuleError("Choose a land from one of the two rows");
        const at = row.findIndex(({ id }) => id === action.land);
        const [out, fresh] = [row[at]!, state.deck.pop()!];
        row[at] = fresh;
        state.deck.push(out);
        tell(state, { kind: "horse", player, out: out.kind, in: fresh.kind });
      } else {
        const at = seat.lands.findIndex(({ id }) => id === action.land);
        if (at < 0) throw new RuleError("Choose one of your own lands");
        const fresh = state.deck.shift()!;
        const [out] = seat.lands.splice(at, 1) as [Land];
        const points = reward(state, player, fresh);
        // Its back is never seen again, so its lanterns do not matter.
        state.deck.unshift({ ...out, lanterns: state.order });
        seat.lands.push(plain(fresh));
        gain(state, player, fresh.kind, points);
        tell(state, { kind: "dog", player, out: out.kind, in: fresh.kind, points });
      }
      break;
    }
  }
  state.phase = { name: "take" };
}

/** For whoever is gone: the first thing that is allowed. */
function usePowerAnyhow(state: State, player: PlayerId, random: Random): void {
  if (state.phase.name !== "power") return;
  const seat = state.seats[player]!;
  switch (state.phase.animal) {
    case "ox":
      return usePower(state, player, { type: "help", to: random.pick(state.order.filter((id) => id !== player)) });
    case "goat":
      return usePower(state, player, { type: "recall", animal: seat.used[0]! });
    case "horse":
      return usePower(state, player, { type: "swap", land: state.near[0]!.id });
    case "dog":
      return usePower(state, player, { type: "swap", land: seat.lands[0]!.id });
    case "monkey":
      return usePower(state, player, { type: "trade", near: state.near[0]!.id, far: state.far[0]!.id });
  }
}

export const nian = defineGame({
  id: "nian",
  name: "Nian",
  minPlayers: 2,
  maxPlayers: MAX_PLAYERS,
  defaultConfig: { openPoints: false },
  config: z.object({ openPoints: z.boolean() }),
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("pick"), animal }),
    /** The ox. */
    z.object({ type: z.literal("help"), to: z.string() }),
    /** The horse changes a land in the rows, and the dog one of the player's own. */
    z.object({ type: z.literal("swap"), land: z.string() }),
    /** The goat. */
    z.object({ type: z.literal("recall"), animal }),
    /** The monkey. */
    z.object({ type: z.literal("trade"), near: z.string(), far: z.string() }),
    z.object({ type: z.literal("take"), land: z.string() }),
    z.object({ type: z.literal("undo") }),
  ]),

  setup: ({ players, config, random }): State => {
    const counts = DECKS[players.length]!;
    const deck = random.shuffle(
      KINDS.flatMap((kind) =>
        Array.from({ length: counts[kind] }, (_, i): Card => ({ id: `${kind}-${i}`, kind, worth: kind === "bamboo" ? 3 + (i % 4) : 0, lanterns: random.shuffle(players) })),
      ),
    );
    const row = () => deck.splice(-players.length).reverse();
    return {
      order: [...players],
      round: 1,
      phase: { name: "pick" },
      actor: null,
      done: [],
      near: row(),
      far: row(),
      deck,
      seats: Object.fromEntries(
        players.map((id): [PlayerId, Seat] => {
          const animals = random.shuffle(ANIMALS);
          return [id, { hand: animals.splice(0, HAND_SIZE), deck: animals, used: [], pick: null, lands: [], tally: { start: START_POINTS } }];
        }),
      ),
      openPoints: config.openPoints,
      news: [],
      nextId: 1,
    };
  },

  activePlayers: (state) => (state.phase.name === "pick" ? state.order.filter((id) => state.seats[id]!.pick === null) : state.actor ? [state.actor] : []),
  step: ({ round, phase }) => `${round} ${phase.name === "pick"}`,

  act: (state, player, action) => {
    switch (action.type) {
      case "pick":
        if (state.phase.name !== "pick") throw new RuleError("The race has started already");
        return pick(state, player, action.animal);
      case "take":
        if (state.phase.name === "pick") throw new RuleError("Choose an animal first");
        if (state.phase.name === "power") throw new RuleError(`Use your ${state.phase.animal} first`);
        return take(state, player, action.land);
      case "undo":
        return undo(state);
      default:
        return usePower(state, player, action);
    }
  },

  onSkip: (state, player, { random }) => {
    if (state.phase.name === "pick") return pick(state, player, random.pick(state.seats[player]!.hand));
    usePowerAnyhow(state, player, random);
    take(state, player, state.near[0]!.id);
  },

  /** Everything they had is taken out of the game, and one land from every row that still had one for them. */
  onLeave: (state, player) => {
    dropUndos(state);
    const waiting = !state.done.includes(player);
    const acting = state.actor === player;
    state.order = state.order.filter((id) => id !== player);
    state.done = state.done.filter((id) => id !== player);
    delete state.seats[player];
    for (const card of [...state.near, ...state.far, ...state.deck]) card.lanterns = card.lanterns.filter((id) => id !== player);
    if (waiting) state.near.pop();
    state.far.pop();
    if (state.phase.name === "pick") revealIfReady(state);
    else if (acting) goOn(state);
  },

  view: (state, viewer) => {
    const over = state.phase.name === "over";
    return {
      order: state.order,
      round: state.round,
      phase: state.phase,
      actor: state.actor,
      done: state.done,
      near: state.near.map(plain),
      far: state.far.map(plain),
      deck: state.deck.length,
      /** On the back of the top card: whose lantern comes first in a tie. */
      lanterns: lanternsOf(state),
      canUndo: canUndo(state),
      news: state.news,
      seats: Object.fromEntries(
        state.order.map((id) => {
          const { hand, deck, used, pick, lands, tally } = state.seats[id]!;
          const sees = viewer === null || viewer === id;
          return [
            id,
            {
              hand: sees ? [...hand] : null,
              cards: hand.length,
              deck: deck.length,
              used,
              hasPicked: pick !== null,
              pick: sees || state.phase.name !== "pick" ? pick : null,
              lands,
              points: sees || over || state.openPoints ? pointsOf(tally) : null,
              tally: over ? tally : null,
            },
          ];
        }),
      ),
    };
  },

  result: (state) => {
    if (state.phase.name !== "over") return null;
    const scores = Object.fromEntries(state.order.map((id) => [id, pointsOf(state.seats[id]!.tally)]));
    const best = Math.max(...Object.values(scores));
    const tied = lanternsOf(state).filter((id) => scores[id] === best);
    return { winners: [tied[0]!], scores, reason: tied.length > 1 ? "It was a tie, and the first lantern decided" : "The year has come to an end" };
  },
});

export type View = ReturnType<typeof nian.view>;
export type Action = ReturnType<typeof nian.action.parse>;
export type Config = ReturnType<typeof nian.config.parse>;
