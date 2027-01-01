/** An ordinary deck of 52 playing cards, and poker hands. Cards are ids, such as "s14" for the ace of spades. */

export const SUITS = ["spades", "hearts", "diamonds", "clubs"] as const;
export type Suit = (typeof SUITS)[number];
export const LOWEST_VALUE = 2;
export const JACK = 11;
export const ACE = 14;

export interface PlayingCard {
  /** 2 to 14, where 11 is a jack and 14 is an ace. */
  value: number;
  /** Null for a card that belongs to no suit, such as "x11". */
  suit: Suit | null;
}

/** All 52 in order. Shuffle them with `ctx.random`. */
export const playingCards = (): string[] =>
  SUITS.flatMap((suit) => Array.from({ length: ACE - LOWEST_VALUE + 1 }, (_, i) => `${suit[0]}${i + LOWEST_VALUE}`));

export const readCard = (id: string): PlayingCard => ({
  value: Number(id.slice(1)),
  suit: SUITS.find((suit) => suit[0] === id[0]) ?? null,
});

const LETTERS: Record<number, string> = { 11: "J", 12: "Q", 13: "K", 14: "A" };
const NAMES: Record<number, string> = { 11: "jack", 12: "queen", 13: "king", 14: "ace" };
/** As printed in the corner of a card: "7" or "K". */
export const valueLetter = (value: number): string => LETTERS[value] ?? `${value}`;
/** For a sentence: "7" or "king". */
export const valueName = (value: number): string => (value > 10 ? NAMES[value]! : `${value}`);
export const valueNames = (value: number): string => `${valueName(value)}s`;
export const cardName = (id: string): string => {
  const { value, suit } = readCard(id);
  return suit ? `${valueName(value)} of ${suit}` : valueName(value);
};

/** From weak to strong. */
export const HAND_RANKS = [
  "High card", "Pair", "Two pair", "Three of a kind", "Straight", "Flush", "Full house", "Four of a kind", "Straight flush", "Royal flush",
] as const;

export interface PokerHand {
  /** An index in `HAND_RANKS`. */
  rank: number;
  /** What decides between two hands of the same rank, most important first. */
  values: number[];
  /** The cards that make it, five at most. */
  cards: string[];
}

/** Up to five cards, all of which count. */
function read(cards: string[]): PokerHand {
  const all = cards.map(readCard);
  const counts = new Map<number, number>();
  for (const { value } of all) counts.set(value, (counts.get(value) ?? 0) + 1);
  const groups = [...counts].sort(([a, n], [b, m]) => m - n || b - a);
  const values = groups.map(([value]) => value);
  const [first = 0, second = 0] = groups.map(([, count]) => count);
  const hand = (rank: number, by = values): PokerHand => ({ rank, values: by, cards });

  if (cards.length === 5 && groups.length === 5) {
    const flush = all[0]!.suit !== null && all.every(({ suit }) => suit === all[0]!.suit);
    // An ace may also come before a 2.
    const low = values.join() === "14,5,4,3,2";
    const top = low ? 5 : values[0]!;
    if (low || values[0]! - values[4]! === 4) return hand(flush ? (top === ACE ? 9 : 8) : 4, [top]);
    if (flush) return hand(5);
  }
  // A fifth one, from outside the deck, only counts as the odd card.
  if (first === 5) return hand(7, [values[0]!, values[0]!]);
  if (first === 4) return hand(7);
  if (first === 3) return hand(second === 2 ? 6 : 3);
  if (first === 2) return hand(second === 2 ? 2 : 1);
  return hand(0);
}

/** Below zero if `a` is weaker, above zero if it is stronger, and zero for a true tie. */
export function compareHands(a: PokerHand, b: PokerHand): number {
  const [x, y] = [[a.rank, ...a.values], [b.rank, ...b.values]];
  const at = x.findIndex((value, i) => value !== y[i]);
  return at < 0 ? 0 : x[at]! - (y[at] ?? 0);
}

/** The strongest hand of five cards among these. With fewer than five, the strongest so far. */
export function bestHand(cards: string[]): PokerHand {
  if (cards.length <= 5) return read(cards);
  let best: PokerHand | null = null;
  const choose = (from: number, chosen: string[]) => {
    if (chosen.length === 5) {
      const hand = read(chosen);
      if (!best || compareHands(hand, best) > 0) best = hand;
      return;
    }
    for (let i = from; i <= cards.length - (5 - chosen.length); ++i) choose(i + 1, [...chosen, cards[i]!]);
  };
  choose(0, []);
  return best!;
}

/** A hand in words, such as "Two pair, kings and 8s". */
export function handName({ rank, values }: PokerHand): string {
  const name = HAND_RANKS[rank]!;
  const [a = 0, b = 0] = values;
  switch (rank) {
    case 1:
      return `Pair of ${valueNames(a)}`;
    case 2:
    case 6:
      return `${name}, ${valueNames(a)} and ${valueNames(b)}`;
    case 3:
    case 7:
      return `${rank === 3 ? "Three" : "Four"} ${valueNames(a)}`;
    case 9:
      return name;
    default:
      return `${name}, ${valueName(a)}`;
  }
}

const SUIT_BITS = 4;
/** A card as a number, for `handScore`. */
export function cardCode(id: string): number {
  const { value, suit } = readCard(id);
  return value | ((suit ? SUITS.indexOf(suit) : SUITS.length) << SUIT_BITS);
}

const NONE: number[] = [];
const counts = new Uint8Array(ACE + 1);
/** Which values there are of each suit, and last of cards without one. One bit for each value. */
const suits = new Uint16Array(SUITS.length + 1);

/** The highest card of a straight among these values, or 0. */
function straightTo(values: number): number {
  // An ace may also come before a 2.
  const all = values & (1 << ACE) ? values | 2 : values;
  const runs = all & (all << 1) & (all << 2) & (all << 3) & (all << 4);
  return runs ? 31 - Math.clz32(runs) : 0;
}

/** The scores of one rank are this far apart. */
export const RANK_SCORE = 16 ** 5;

/** The rank, then the values that decide, then the highest other cards. */
function score(rank: number, first: number, next: number, kickers: number, from: number): number {
  let total = rank;
  let places = 5;
  if (first) {
    total = total * 16 + first;
    --places;
  }
  if (next) {
    total = total * 16 + next;
    --places;
  }
  for (let left = from & ~(1 << first) & ~(1 << next); left && kickers > 0; --kickers) {
    const value = 31 - Math.clz32(left);
    left ^= 1 << value;
    total = total * 16 + value;
    --places;
  }
  return total << (4 * places);
}

/**
 * How strong the best hand among these cards is, as one number. Orders hands exactly like `compareHands`, but a few
 * hundred times faster, for bots that look at many of them. Takes any number of `cardCode`s, in up to two lists.
 */
export function handScore(cards: ArrayLike<number>, more: ArrayLike<number> = NONE): number {
  for (let i = 0; i < counts.length; ++i) counts[i] = 0;
  for (let i = 0; i < suits.length; ++i) suits[i] = 0;
  for (let i = 0; i < cards.length + more.length; ++i) {
    const code = i < cards.length ? cards[i]! : more[i - cards.length]!;
    const value = code & 15;
    ++counts[value]!;
    suits[code >> SUIT_BITS]! |= 1 << value;
  }
  let values = suits[SUITS.length]!;
  let flush = 0;
  for (let suit = 0; suit < SUITS.length; ++suit) {
    const mask = suits[suit]!;
    values |= mask;
    let left = mask;
    let size = 0;
    for (; left; left &= left - 1) ++size;
    if (size >= 5) flush = mask;
  }

  let four = 0;
  let three = 0;
  let two = 0;
  let second = 0;
  for (let value = ACE; value >= LOWEST_VALUE; --value) {
    const count = counts[value]!;
    if (count >= 4 && !four) four = value;
    else if (count >= 3 && !three) three = value;
    else if (count >= 2) {
      if (!two) two = value;
      else if (!second) second = value;
    }
  }
  const straightFlush = flush && straightTo(flush);
  if (straightFlush) return score(straightFlush === ACE ? 9 : 8, straightFlush, 0, 0, 0);
  if (four) {
    // A fifth one, from outside the deck, only counts as the odd card.
    let other = counts[four]! > 4 ? four : 0;
    for (let value = ACE; value > other; --value) if (counts[value] && value !== four) other = value;
    return score(7, four, 0, 0, 0) + other * 16 ** 3;
  }
  if (three && two) return score(6, three, two, 0, 0);
  if (flush) return score(5, 0, 0, 5, flush);
  const straight = straightTo(values);
  if (straight) return score(4, straight, 0, 0, 0);
  if (three) return score(3, three, 0, 2, values);
  if (second) return score(2, two, second, 1, values);
  if (two) return score(1, two, 0, 3, values);
  return score(0, 0, 0, 5, values);
}
