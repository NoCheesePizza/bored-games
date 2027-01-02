import { quickRandom, withBots, type BotLevel, type GameContext, type PlayerId, type Random } from "@bored/engine";
import {
  ANIMALS, countOf, DECKS, GIFT, KINDS, kindsOf, neighboursOf, nian, numberOf, pointsOf, rewardOf, ROOSTER_POINTS, ROUNDS, TIGER_POINTS,
  type Action, type Animal, type Config, type Kind, type Land, type State, type View,
} from "./rules.js";

/** How a bot plays. Everything is roughly in points. */
interface Habits {
  /** Whether it remembers which animals everyone has used, and so what they can still have. */
  counts: boolean;
  /** How much it thinks about later rounds, from 0 to 1. */
  ahead: number;
  /** How far off its judgement can be. */
  sloppy: number;
}

/** What using an animal at another time would bring on average. It is a waste to use the good ones for less. */
const USUAL: Record<Animal, number> = { rat: -0.5, ox: -1, tiger: 1.5, rabbit: 2, dragon: 4, snake: 1.5, horse: 1, goat: 1.5, monkey: 2, rooster: 2.5, dog: 6, pig: 6 };
const average = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0) / Math.max(1, numbers.length);

/** What a land is worth to somebody: the points now, and what it does for later. */
function worthOf(state: State, me: PlayerId, land: Land, animal: Animal, habits: Habits): number {
  const { lands, hand } = state.seats[me]!;
  const beside = neighboursOf(state.order, me).map((id) => state.seats[id]!.lands);
  const now = rewardOf(land, lands, beside, animal) * (animal === "pig" ? 2 : 1);
  const left = ROUNDS - state.round;
  const mine = countOf(lands, land.kind);
  const more = left * 0.22;
  let later = mine === 0 ? 0.25 * left + (kindsOf(lands) >= 3 ? 3 : 1) : 0;
  switch (land.kind) {
    case "terrace":
      later += 2 * more;
      break;
    case "grass":
      // It also helps the neighbours.
      later += more - 0.6 * beside.length * more;
      break;
    case "bamboo":
      later += hand.includes("dragon") ? 2.5 : 0;
      break;
    case "peak":
      later += mine === 0 ? 10 * Math.min(0.8, left * 0.13) : mine === 2 ? 20 * Math.min(0.7, left * 0.1) : 0;
      break;
    case "river":
      later += 5 * more;
      break;
  }
  return now + later * habits.ahead;
}

/** The numbers that somebody could still play. Without counting cards, that is any of them. */
const possible = (state: State, id: PlayerId, habits: Habits): number[] =>
  ANIMALS.filter((animal) => !habits.counts || !state.seats[id]!.used.includes(animal)).map(numberOf);

/** What is best to do, the best first. It only looks at what this player may see. */
function rank(state: State, me: PlayerId, habits: Habits, random: Random): { action: Action; value: number }[] {
  const seat = state.seats[me]!;
  const noise = () => (habits.sloppy > 0 ? ((random.int(2001) - 1000) / 1000) * habits.sloppy : 0);
  const sorted = (options: { action: Action; value: number }[]) => options.map((o) => ({ ...o, value: o.value + noise() })).sort((a, b) => b.value - a.value);
  const { phase } = state;

  if (phase.name === "pick") {
    const others = state.order.filter((id) => id !== me);
    const beside = neighboursOf(state.order, me);
    const numbers = new Map(others.map((id) => [id, possible(state, id, habits)]));
    /** How likely it is that somebody goes before this number. */
    const before = (id: PlayerId, number: number) => average(numbers.get(id)!.map((n) => (n < number ? 1 : n === number ? 0.5 : 0)));
    return sorted(
      seat.hand.map((animal) => {
        const number = numberOf(animal);
        const ahead = others.reduce((all, id) => all + before(id, number), 0);
        const worths = state.near.map((land) => worthOf(state, me, land, animal, habits)).sort((a, b) => b - a);
        // The others do not always want the same lands.
        const at = Math.min(worths.length - 1, ahead * 0.75);
        const land = worths[Math.floor(at)]! * (1 - (at % 1)) + worths[Math.ceil(at)]! * (at % 1);
        const before2 = beside.map((id) => before(id, number));
        const power = {
          rat: -0.4 * others.length * 0.5,
          ox: -GIFT / others.length,
          tiger: TIGER_POINTS * before2.reduce((all, p) => all * (1 - p), 1),
          rabbit: 2 * beside.length * 0.5,
          dragon: 3 * countOf(seat.lands, "bamboo"),
          snake: GIFT * Math.min(1, ahead) + 0.5,
          horse: 1,
          goat: seat.used.length > 0 ? 1 + Math.max(...seat.used.map((used) => USUAL[used])) * 0.3 : -2,
          monkey: animal !== "monkey" ? 0 : Math.max(0, Math.max(...state.far.map((l) => worthOf(state, me, l, animal, habits))) - worths[Math.round(at)]!) * 0.7,
          rooster: ROOSTER_POINTS * before2.reduce((all, p) => all * p, 1),
          dog: animal !== "dog" ? 0 : seat.lands.length > 0 ? average(KINDS.map((kind) => worthOf(state, me, { id: "", kind, worth: 4 }, "pig", { ...habits, ahead: 0 }) / 2)) : -2,
          pig: 0,
        }[animal];
        const usual = animal === "pig" ? worths[0]! * 0.35 : USUAL[animal];
        return { action: { type: "pick", animal }, value: land + power - usual * Math.min(1, (ROUNDS - state.round) / 4) * habits.ahead };
      }),
    );
  }

  const animal = seat.pick!;
  const worth = (land: Land) => worthOf(state, me, land, animal, habits);
  if (phase.name !== "power") return sorted(state.near.map((land) => ({ action: { type: "take", land: land.id }, value: worth(land) })));
  switch (phase.animal) {
    case "ox":
      return sorted(state.order.filter((id) => id !== me).map((id) => ({ action: { type: "help", to: id }, value: -pointsOf(state.seats[id]!.tally) })));
    case "goat":
      return sorted([...new Set(seat.used)].map((used) => ({ action: { type: "recall", animal: used }, value: USUAL[used] })));
    case "horse":
      return sorted(
        [...state.near, ...state.far].map((land) => {
          const others = state.near.filter((l) => l !== land).map(worth);
          // A new land is worth about 6, and only matters now if it lands in the first row.
          const best = Math.max(...others, state.near.some((l) => l === land) ? 6 : 0);
          return { action: { type: "swap", land: land.id }, value: best - (state.far.some((l) => l === land) ? worth(land) * 0.1 : 0) };
        }),
      );
    case "monkey":
      return sorted(
        state.near.flatMap((near) =>
          state.far.map((far) => ({
            action: { type: "trade", near: near.id, far: far.id },
            value: Math.max(worth(far), ...state.near.filter((l) => l !== near).map(worth)) + 0.2 * worth(near) - 0.1 * worth(far),
          })),
        ),
      );
    case "dog":
      return sorted(
        seat.lands.map((land) => {
          const count = countOf(seat.lands, land.kind);
          const keep: Record<Kind, number> = { terrace: 2 * count, grass: count, bamboo: seat.hand.includes("dragon") ? 3 : 0, town: 0, peak: count === 1 || count === 3 ? 7 : 0, river: 4 * count };
          return { action: { type: "swap", land: land.id }, value: -keep[land.kind] - (count === 1 ? 3 : 0) };
        }),
      );
  }
}

/** One way the hidden cards could be, as this player sees it. */
function imagine(view: View, me: PlayerId, random: Random): State {
  const seen = new Set([...view.near, ...view.far, ...view.order.flatMap((id) => view.seats[id]!.lands)].map(({ id }) => id));
  const counts = DECKS[view.order.length]!;
  const hidden = random.shuffle(KINDS.flatMap((kind) => Array.from({ length: counts[kind] }, (_, i): Land => ({ id: `${kind}-${i}`, kind, worth: kind === "bamboo" ? 3 + (i % 4) : 0 }))).filter(({ id }) => !seen.has(id)));
  // Somebody left, so there are more lands than usual.
  while (hidden.length < view.deck) hidden.push({ id: `more-${hidden.length}`, kind: random.pick(KINDS), worth: 4 });
  const shuffled = () => random.shuffle(view.order);
  const deck = hidden.slice(0, view.deck).map((land) => ({ ...land, lanterns: shuffled() }));
  if (deck.length > 0) deck.at(-1)!.lanterns = [...view.lanterns];
  return {
    order: [...view.order],
    round: view.round,
    phase: view.phase,
    actor: view.actor,
    done: [...view.done],
    near: view.near.map((land) => ({ ...land, lanterns: shuffled() })),
    far: view.far.map((land) => ({ ...land, lanterns: shuffled() })),
    deck,
    seats: Object.fromEntries(
      view.order.map((id) => {
        const { hand, cards, hasPicked, pick, used, lands, points } = view.seats[id]!;
        const unused = random.shuffle(ANIMALS.filter((animal) => !used.includes(animal) && animal !== pick && !hand?.includes(animal)));
        return [
          id,
          {
            hand: hand ? [...hand] : unused.splice(0, cards + (hasPicked && !pick ? 1 : 0)),
            deck: unused,
            used: [...used],
            pick,
            lands: [...lands],
            tally: { start: points ?? guessPoints(view, id) },
          },
        ];
      }),
    ),
    openPoints: false,
    news: [],
    nextId: 1,
  };
}

/** About how many points somebody has, by what everyone could see them collect. */
function guessPoints(view: View, id: PlayerId): number {
  const { lands, used } = view.seats[id]!;
  const beside = neighboursOf(view.order, id).map((other) => view.seats[other]!.lands);
  return 2 + 1.5 * used.length + lands.reduce((all, land, i) => all + rewardOf(land, lands.slice(0, i), beside.map((other) => other.slice(0, i)), used[i] ?? "snake"), 0);
}

/** Much faster than `structuredClone`. */
const copy = (state: State): State => ({
  ...state,
  done: [...state.done],
  near: [...state.near],
  far: [...state.far],
  deck: [...state.deck],
  seats: Object.fromEntries(
    Object.entries(state.seats).map(([id, seat]) => [id, { ...seat, hand: [...seat.hand], deck: [...seat.deck], used: [...seat.used], lands: [...seat.lands], tally: { ...seat.tally } }]),
  ),
  news: [],
});

/** Moves never use it. */
const NO_CONTEXT = {} as GameContext<Config>;
const SENSIBLE: Habits = { counts: true, ahead: 1, sloppy: 0 };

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
const leadWorth = (lead: number) => Math.tanh(lead / 25);

/** Tries its best ideas in imagined games that are played to the end. `trust` is how many of those its first impression counts for. */
const thinker = (id: string, name: string, { ideas = 4, games = 40, trust = 6, habits = SENSIBLE } = {}): BotLevel<View, Action, Config> => ({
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
        nian.act(state, me, action, NO_CONTEXT);
        for (let moves = 0; state.phase.name !== "over" && moves < 1000; ++moves) {
          const player = nian.activePlayers(state)[0]!;
          nian.act(state, player, rank(state, player, { ...habits, sloppy: 1.5 }, random)[0]!.action, NO_CONTEXT);
        }
        const points = (id: PlayerId) => pointsOf(state.seats[id]!.tally);
        totals[i]! += leadWorth(points(me) - Math.max(...state.order.filter((id) => id !== me).map(points)));
        yield;
      }
    }
    return options[totals.indexOf(Math.max(...totals))]!.action;
  },
});

export const nianWithBots = withBots(nian, [
  simple("easy", "Easy", { counts: false, ahead: 0, sloppy: 7 }),
  simple("medium", "Medium", { counts: false, ahead: 1, sloppy: 2.5 }),
  thinker("hard", "Hard"),
]);
