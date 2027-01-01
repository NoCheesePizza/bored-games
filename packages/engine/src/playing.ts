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
