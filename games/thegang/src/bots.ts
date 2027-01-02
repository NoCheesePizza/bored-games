import {
  ACE, cardCode, handScore, LOWEST_VALUE, playingCards, quickRandom, RANK_SCORE, readCard, seededRandom, withBots,
  type BotLevel, type BotSeat, type PlayerId, type Random,
} from "@bored/engine";
import { SPARE_JACK } from "./cards.js";
import { isFace, LAST_ROUND, SHARED, thegang, worth, type Action, type Config, type Fact, type View } from "./rules.js";

/** How a bot thinks. */
interface Habits {
  /** How far off it can be about its own hand, where 1 is the difference between the worst and the best. */
  sloppy: number;
  /** How many steps it takes through the deals that could explain the chips. */
  steps: number;
  /** How much it reads into each chip of this round by itself. */
  place: number;
  /** Whether it also looks at the order of the chips, in this round and the ones before. */
  remembers: boolean;
  /** Whether it uses specialists. */
  bold: boolean;
  /** How much it reads into every chip that somebody chose in this round, also if they do not have it any more. */
  claims: number;
  /** How much better another chip has to be than the one it has. Without it, bots never sit still. */
  keep: number;
  /** What taking a chip from someone has to be worth at least, and how much more at most. */
  shy: number;
  wavers: number;
  /** How much more with every chip that it took from others in this round, or two sure bots would go on forever. */
  tires: number;
}

type Seated = BotSeat<View, Config>;

/** Two cards, or three with the Security Cameras, as `cardCode`s. */
type Pocket = number[];

// ---- How good a hand is

/** What can still happen with the shared cards, and how every pocket would do then. */
interface Table {
  boards: number[][];
  /** For each board, the scores of all the pockets, lowest first. */
  scores: Int32Array[];
  known: Map<number, number>;
  /** How good each pocket of the pool is, once somebody asks. */
  pool?: Float64Array;
}

const DECK = playingCards().map(cardCode);
const SPARE = cardCode(SPARE_JACK);
const CARD_COUNT = 128;
/** How many pockets stand for all of them, when there are too many. */
const POOL = 1326;
/** How many ways the shared cards could go on that it looks at, by how many of them there are. */
const BOARDS: Record<number, number> = { 0: 100, 3: 60, 4: 48, 5: 1 };

/** Every pocket of this size, or a fair share of them. */
function pockets(size: number, must: Pocket = [], fits: (pocket: Pocket) => boolean = () => true): Pocket[] {
  const all: Pocket[] = [];
  const add = (from: number, pocket: Pocket) => {
    if (pocket.length === size) {
      if (fits(pocket)) all.push(pocket);
      return;
    }
    for (let i = from; i < DECK.length; ++i) if (!must.includes(DECK[i]!)) add(i + 1, [...pocket, DECK[i]!]);
  };
  add(0, must);
  return all.length <= POOL ? all : seededRandom(all.length).shuffle(all).slice(0, POOL);
}

const keyOf = (pocket: Pocket): number => pocket.toSorted((a, b) => a - b).reduce((key, card) => key * CARD_COUNT + card, 0);

/** The same for every bot that sees the same cards, so they share the work. */
const tables = new Map<string, Table>();
const pools = new Map<number, Pocket[]>();
const poolOf = (size: number): Pocket[] => {
  if (!pools.has(size)) pools.set(size, pockets(size));
  return pools.get(size)!;
};

function* tableFor(shared: string[], size: number, seat: Seated): Generator<void, Table, void> {
  const name = [size, ...shared].join();
  const old = tables.get(name);
  if (old) return old;
  const codes = shared.map(cardCode);
  const left = DECK.filter((card) => !codes.includes(card));
  const random = seededRandom(codes.reduce((seed, code) => seed * 31 + code, 1));
  const pool = poolOf(size);
  const table: Table = { boards: [], scores: [], known: new Map() };
  const count = BOARDS[shared.length]!;
  for (let i = 0; i < count && !(seat.hurry && i > 0); ++i) {
    // With one card to come, each of them has its turn.
    const more = shared.length === 4 ? [left[i]!] : random.shuffle(left).slice(0, 5 - shared.length);
    const board = [...codes, ...more];
    const used = new Uint8Array(CARD_COUNT);
    for (const card of board) used[card] = 1;
    const scores = new Int32Array(pool.length);
    let found = 0;
    for (const pocket of pool) {
      if (!used[pocket[0]!] && !used[pocket[1]!] && !used[pocket[2] ?? 0]) scores[found++] = handScore(board, pocket);
    }
    table.boards.push(board);
    table.scores.push(scores.slice(0, found).sort());
    yield;
  }
  // Not worth keeping if there was no time to finish it.
  if (table.boards.length < count) return table;
  if (tables.size >= 60) tables.delete(tables.keys().next().value!);
  tables.set(name, table);
  return table;
}

/** How many of these sorted numbers are below this one. */
function countBelow(sorted: Int32Array, value: number): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The share of all pockets that this one beats in the end, from 0 to 1. */
function quality(table: Table, pocket: Pocket, muscle = false): number {
  const key = keyOf(pocket) * 2 + Number(muscle);
  const known = table.known.get(key);
  if (known !== undefined) return known;
  let total = 0;
  let count = 0;
  table.boards.forEach((board, i) => {
    if (pocket.some((card) => board.includes(card))) return;
    const score = handScore(board, pocket);
    const scores = table.scores[i]!;
    // The Muscle beats everything of the same rank.
    const [low, high] = muscle ? [(Math.floor(score / RANK_SCORE) + 1) * RANK_SCORE - 1, 0] : [score, score + 1];
    const below = countBelow(scores, low);
    total += (below + (high ? countBelow(scores, high) : below)) / 2 / scores.length;
    ++count;
  });
  const result = count ? total / count : 0.5;
  table.known.set(key, result);
  return result;
}

/** The same for a list of pockets. */
function qualities(table: Table, options: Pocket[], muscle: boolean): Float64Array {
  const all = () => Float64Array.from(options, (pocket) => quality(table, pocket, muscle));
  return !muscle && options === pools.get(options[0]!.length) ? (table.pool ??= all()) : all();
}

// ---- What the others could have

/** What a card tells in numbers. */
const valueOf = (card: number) => card & 15;

interface Seat {
  id: PlayerId;
  /** Everything it could have. For the bot itself, only what it has. */
  pockets: Pocket[];
  /** For each round that counts, how good each of those was. */
  quality: Float64Array[];
}

interface Imagined {
  seats: Seat[];
  me: number;
  /** In each deal: which pocket everyone has. */
  deals: Int32Array[];
}

/** Whether a pocket agrees with something that everybody was told. */
function agrees(view: View, fact: Fact, pocket: Pocket): boolean {
  switch (fact.kind) {
    case "faces":
      return pocket.filter((card) => isFace(valueOf(card))).length === fact.count;
    case "sum":
      return pocket.reduce((sum, card) => sum + worth(valueOf(card)), 0) === fact.count;
    case "count":
      return pocket.filter((card) => valueOf(card) === fact.value).length === fact.count;
    case "hand":
      return Math.floor(handScore(view.shared.slice(0, SHARED[fact.round - 1]).map(cardCode), pocket) / RANK_SCORE) === fact.rank;
    default:
      return true;
  }
}

/** The pockets someone could have, going by what this bot was told. */
function possible(view: View, me: PlayerId, id: PlayerId): Pocket[] {
  const size = view.seats[id]!.cards - Number(view.choosing === id);
  const facts = view.facts.filter((fact) => fact.player === id);
  const must: Pocket = [];
  if (view.informed?.from === id) must.push(cardCode(view.informed.card));
  if (view.gave?.to === id && !facts.some((fact) => fact.kind === "redealt")) must.push(cardCode(view.gave.card));
  const fits = (pocket: Pocket) => facts.every((fact) => agrees(view, fact, pocket));
  const told = must.length > 0 || facts.some((fact) => ["faces", "sum", "count", "hand"].includes(fact.kind));
  const options = told ? pockets(size, must, fits) : poolOf(size);
  // Most people who take the Jack keep it.
  const jacks = facts.some((fact) => fact.kind === "jack") && !view.seats[me]!.pocket!.includes(SPARE_JACK) ? pockets(size, [SPARE]) : [];
  return options.length + jacks.length > 0 ? [...options, ...Array.from({ length: 20 }, () => jacks).flat()] : poolOf(size);
}

/** How sure the order of the chips in each round makes it that one hand is better than another. Lower is surer. */
const BLUR = [0.28, 0.18, 0.12];
/** The same for the round that is going on, where chips can still change hands. */
const BLUR_NOW = 0.08;

/** Deals that could be the real one. The better a deal explains the chips, the more often it comes up. */
function* imagine(asked: Seated, now: Table, habits: Habits, random: Random): Generator<void, Imagined, void> {
  const { view, me } = asked;
  const { order, round } = view;
  const count = order.length;
  const mine = order.indexOf(me);
  const myPocket = view.seats[me]!.pocket!.map(cardCode);

  // Chips of earlier rounds that still say something, and then those of this round.
  const redealt = view.facts.flatMap((fact) => (fact.kind === "redealt" ? [fact.player] : []));
  const rounds: { table: Table; chips: number[]; blur: number }[] = [];
  for (let past = 1; past < round && habits.remembers; ++past) {
    const chips = view.chips[past - 1]!.flatMap((id) => (id && !(past === 1 && redealt.includes(id)) ? [order.indexOf(id)] : []));
    if (chips.length < 2) continue;
    rounds.push({ chips, blur: BLUR[past - 1]!, table: yield* tableFor(view.shared.slice(0, SHARED[past - 1]), view.seats[me]!.cards, asked) });
  }
  const held = view.chips[round - 1]!;
  /** What everyone said about their hand by the chips they chose. The last word counts most, and a leftover chip says nothing. */
  const said = order.map((id) => view.takes.filter((take) => take.player === id && (take.from !== null || take.free > 1)).slice(-3).map(({ stars }, i, all) => ({ star: stars - 1, weight: habits.claims * 0.5 ** (all.length - 1 - i) })));
  const holders = held.flatMap((id) => (id ? [order.indexOf(id)] : []));
  if (habits.remembers && holders.length > 1) rounds.push({ chips: holders, blur: BLUR_NOW, table: now });
  const seats = order.map((id, seat): Seat => {
    const options = seat === mine ? [myPocket] : possible(view, me, id);
    const muscle = view.muscle === id;
    return {
      id,
      pockets: options,
      quality: [...rounds.map(({ table }) => table), now].map((table) => qualities(table, options, muscle)),
    };
  });
  yield;

  const taken = new Uint8Array(CARD_COUNT);
  for (const card of [...view.shared.map(cardCode), ...myPocket]) taken[card] = 1;
  const isFree = (pocket: Pocket) => {
    for (const card of pocket) if (card !== SPARE && taken[card]) return false;
    return true;
  };
  const mark = (pocket: Pocket, value: number) => {
    for (const card of pocket) taken[card] = value;
  };
  const deal = new Int32Array(count);
  for (const [seat, { pockets: options }] of seats.entries()) {
    if (seat === mine) continue;
    for (let tries = 0; tries < 500; ++tries) {
      deal[seat] = random.int(options.length);
      if (isFree(options[deal[seat]!]!)) break;
    }
    mark(options[deal[seat]!]!, 1);
  }

  /** How well the chips fit if someone has this pocket, and the others what they have now. */
  const fit = (seat: number, pocket: number): number => {
    let total = 0;
    for (let r = 0; r < rounds.length; ++r) {
      const { chips, blur } = rounds[r]!;
      const at = chips.indexOf(seat);
      if (at < 0) continue;
      const own = seats[seat]!.quality[r]![pocket]!;
      if (at > 0) total -= Math.log1p(Math.exp((seats[chips[at - 1]!]!.quality[r]![deal[chips[at - 1]!]!]! - own) / blur));
      if (at < chips.length - 1) total -= Math.log1p(Math.exp((own - seats[chips[at + 1]!]!.quality[r]![deal[chips[at + 1]!]!]!) / blur));
    }
    if (habits.claims > 0 && said[seat]!.length > 0) {
      const own = Math.min(0.98, Math.max(0.02, seats[seat]!.quality[rounds.length]![pocket]!));
      for (const { star, weight } of said[seat]!) total += weight * (star * Math.log(own) + (count - 1 - star) * Math.log(1 - own));
    }
    const star = held.indexOf(order[seat]!);
    if (star >= 0) {
      const own = Math.min(0.98, Math.max(0.02, seats[seat]!.quality[rounds.length]![pocket]!));
      total += habits.place * (star * Math.log(own) + (count - 1 - star) * Math.log(1 - own));
    }
    return total;
  };

  const others = order.map((_, i) => i).filter((i) => i !== mine);
  const deals: Int32Array[] = [];
  const first = habits.steps / 5;
  for (let step = 0; step < habits.steps; ++step) {
    const seat = others[step % others.length]!;
    const { pockets: options } = seats[seat]!;
    const before = deal[seat]!;
    const after = random.int(options.length);
    mark(options[before]!, 0);
    const better = isFree(options[after]!) ? fit(seat, after) - fit(seat, before) : -Infinity;
    if (better >= 0 || random.int(2 ** 30) / 2 ** 30 < Math.exp(better)) deal[seat] = after;
    mark(options[deal[seat]!]!, 1);
    if (step >= first && step % 8 === 0) deals.push(deal.slice());
    if (step % 400 === 399) {
      yield;
      if (asked.hurry && deals.length > 0) break;
    }
  }
  return { seats, me: mine, deals };
}

/** How likely each place from the weakest to the strongest is, if this bot's hand is this good. */
function places({ seats, me, deals }: Imagined, mine: number): number[] {
  const chances = seats.map(() => 0);
  for (const deal of deals) {
    let [below, same] = [0, 0];
    for (let seat = 0; seat < seats.length; ++seat) {
      if (seat === me) continue;
      const theirs = seats[seat]!.quality.at(-1)![deal[seat]!]!;
      if (theirs < mine) ++below;
      else if (theirs === mine) ++same;
    }
    // Either order is fine for hands that are equally good.
    for (let place = below; place <= below + same; ++place) chances[place]! += 1 / deals.length;
  }
  return chances;
}

// ---- Moves

/** What to keep after getting an extra card. */
function worst(table: Table, pocket: string[]): string {
  const without = (card: string) => quality(table, pocket.filter((id) => id !== card).map(cardCode));
  return pocket.toSorted((a, b) => without(b) - without(a))[0]!;
}

/** Whether and how to use the specialist now. */
function help(view: View, me: PlayerId, table: Table, imagined: Imagined, chances: number[]): Action | null {
  if (view.used || view.choosing) return null;
  const pocket = view.seats[me]!.pocket!;
  const codes = pocket.map(cardCode);
  const sure = Math.max(...chances);
  const last = view.round === LAST_ROUND;
  const isTop = chances.indexOf(sure) === chances.length - 1;
  switch (view.specialist) {
    case 1: {
      if (!last || sure > 0.75) return null;
      // To whoever is the hardest to tell apart from this bot.
      const mine = quality(table, codes, view.muscle === me);
      const doubt = ({ quality: theirs }: Seat, seat: number) =>
        Math.abs(imagined.deals.filter((deal) => theirs.at(-1)![deal[seat]!]! < mine).length / imagined.deals.length - 0.5);
      const others = imagined.seats.map((seat, i) => ({ id: seat.id, doubt: doubt(seat, i) })).filter(({ id }) => id !== me);
      const to = others.sort((a, b) => a.doubt - b.doubt)[0]!.id;
      // The card that the hand needs most.
      const shared = view.shared.map(cardCode);
      const without = (card: string) => handScore(shared, codes.filter((code) => code !== cardCode(card)));
      return { type: "show", card: pocket.toSorted((a, b) => without(a) - without(b))[0]!, to };
    }
    case 2:
      return last && sure < 0.75 ? { type: "use" } : null;
    case 4: {
      if (!last || sure > 0.75) return null;
      const values = pocket.map((id) => readCard(id).value);
      const all = [...values, ...view.shared.map((id) => readCard(id).value)];
      const often = (value: number) => all.filter((other) => other === value).length * 20 + value;
      return { type: "count", value: values.sort((a, b) => often(b) - often(a))[0]! };
    }
    case 5:
    case 7:
      // The strongest hand can only get further away from the others.
      return view.round >= 2 && !last && isTop ? { type: "use" } : null;
    case 10: {
      if (!last) return null;
      const stronger = places(imagined, quality(table, codes, true));
      return Math.max(...stronger) > sure + 0.08 ? { type: "use" } : null;
    }
    default:
      return null;
  }
}

/** What the others agree on most, if it makes sense, or else the best guess. They all have to say the same. */
function guess(view: View, me: PlayerId, { seats, deals }: Imagined, random: Random): Action | null {
  const scan = view.openScans[0]!;
  const top = seats.findIndex(({ id }) => id === view.chips[LAST_ROUND - 1]!.at(-1));
  const shared = view.shared.map(cardCode);
  const answers = scan === "hand" ? Array.from({ length: 10 }, (_, rank) => rank) : Array.from({ length: ACE - LOWEST_VALUE + 1 }, (_, i) => i + LOWEST_VALUE);
  const chances = new Map(answers.map((answer) => [answer, 0]));
  for (const deal of deals) {
    const pocket = seats[top]!.pockets[deal[top]!]!;
    const found = scan === "hand" ? [Math.floor(handScore(shared, pocket) / RANK_SCORE)] : new Set(pocket.map(valueOf));
    for (const answer of found) chances.set(answer, chances.get(answer)! + 1 / deals.length);
  }
  const votes = view.votes[scan];
  const said = (answer: number) => Object.entries(votes).filter(([id, vote]) => id !== me && vote === answer).length;
  // Sometimes gives in, or two sides would wait for each other forever.
  const stubborn = random.int(3) > 0 ? 1 : -1;
  const best = answers.sort((a, b) => said(b) - said(a) || stubborn * (chances.get(b)! - chances.get(a)!))[0]!;
  const answer = said(best) > 0 ? best : answers.sort((a, b) => chances.get(b)! - chances.get(a)!)[0]!;
  return votes[me] === answer ? null : { type: "guess", scan, answer };
}

function* choose(seat: Seated, habits: Habits, random: Random): Generator<void, Action | null, void> {
  const { view, me } = seat;
  const { phase, round } = view;
  const pocket = view.seats[me]!.pocket!;
  if (view.ready.includes(me)) return null;
  const ready: Action = { type: "ready", ready: true };
  if (phase === "mix" || phase === "result") return ready;
  if (phase === "showdown") return { type: "reveal" };
  if (phase === "pass") {
    if (!view.passing.includes(me)) return null;
    return { type: "giveUp", card: pocket.toSorted((a, b) => readCard(a).value - readCard(b).value)[0]! };
  }

  const size = pocket.length - Number(view.choosing === me);
  const table = yield* tableFor(view.shared, size, seat);
  if (view.choosing === me) return { type: "giveUp", card: worst(table, pocket) };
  if (view.choosing) return null;
  const imagined = yield* imagine(seat, table, habits, random);
  if (phase === "guess") return guess(view, me, imagined, random);

  const chips = view.chips[round - 1]!;
  const mine = chips.indexOf(me);
  const isFull = chips.every((owner) => owner !== null);
  if (mine >= 0 && view.dark.includes(mine + 1)) return isFull ? ready : null;

  // The same each time it looks at the same cards, or it would keep changing its mind.
  const mood = seededRandom([...pocket, ...view.shared, me].join().split("").reduce((seed, letter) => (seed * 31 + letter.charCodeAt(0)) >>> 0, view.deal));
  const slip = habits.sloppy * (mood.int(2001) / 1000 - 1);
  const chances = places(imagined, quality(table, pocket.map(cardCode), view.muscle === me) + slip);
  const expected = chances.reduce((sum, chance, place) => sum + chance * place, 0);
  const grabs = view.takes.filter(({ player, from }) => player === me && from !== null).length;
  const likes = chips.map((owner, place) => {
    // Close is better than far, and decides if nothing else does.
    const like = chances[place]! - 0.05 * Math.abs(place - expected);
    if (place === mine) return like + habits.keep;
    if (owner === null) return like;
    if (view.dark.includes(place + 1)) return -Infinity;
    return like - habits.shy - habits.tires * grabs - (habits.wavers * random.int(1000)) / 1000;
  });
  const best = likes.indexOf(Math.max(...likes));
  if (best !== mine) return { type: "take", stars: best + 1 };
  if (!isFull) return null;
  return (habits.bold && help(view, me, table, imagined, chances)) || ready;
}

export const makeBot = (id: string, name: string, habits: Habits): BotLevel<View, Action, Config> => ({
  id,
  name,
  choose: (seat) => choose(seat, habits, quickRandom(seat.random)),
});

/** Whole games, among themselves and with somebody who takes chips like a person, decided the numbers. */
const SWAPS = { keep: 0.08, shy: 0.08, tires: 0.2 };
export const LEVELS = {
  easy: { ...SWAPS, claims: 0.15, wavers: 0.4, sloppy: 0.25, steps: 1500, place: 0.2, remembers: false, bold: false },
  medium: { ...SWAPS, claims: 0.4, wavers: 0.2, sloppy: 0.12, steps: 4000, place: 0.35, remembers: true, bold: true },
  hard: { ...SWAPS, claims: 0.8, wavers: 0.05, sloppy: 0, steps: 8000, place: 0.35, remembers: true, bold: true },
} satisfies Record<string, Habits>;

export const thegangWithBots = withBots(thegang, [makeBot("easy", "Easy", LEVELS.easy), makeBot("medium", "Medium", LEVELS.medium), makeBot("hard", "Hard", LEVELS.hard)]);
