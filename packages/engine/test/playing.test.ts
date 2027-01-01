import { describe, expect, it } from "vitest";
import { bestHand, cardCode, cardName, compareHands, HAND_RANKS, handScore, RANK_SCORE, handName, playingCards, seededRandom } from "../src/index.js";

const hand = (cards: string) => bestHand(cards.split(" "));
const named = (cards: string) => handName(hand(cards));
/** Weaker hand first. */
const beats = (weak: string, strong: string) => {
  expect(compareHands(hand(weak), hand(strong))).toBeLessThan(0);
  expect(compareHands(hand(strong), hand(weak))).toBeGreaterThan(0);
};

it("has 52 different cards", () => {
  expect(new Set(playingCards()).size).toBe(52);
  expect(cardName("s14")).toBe("ace of spades");
  expect(cardName("h7")).toBe("7 of hearts");
});

describe("poker hands", () => {
  it.each([
    ["s13 h11 d8 c6 s2", "High card, king"],
    ["s5 h5 d11 c10 s3", "Pair of 5s"],
    ["s8 h8 d3 c3 s12", "Two pair, 8s and 3s"],
    ["s2 h2 d2 c6 s13", "Three 2s"],
    ["s7 h8 d9 c10 s11", "Straight, jack"],
    ["s14 h2 d3 c4 s5", "Straight, 5"],
    ["h13 h11 h9 h5 h2", "Flush, king"],
    ["s2 h2 d2 c10 s10", "Full house, 2s and 10s"],
    ["s6 h6 d6 c6 s13", "Four 6s"],
    ["c7 c8 c9 c10 c11", "Straight flush, jack"],
    ["d14 d2 d3 d4 d5", "Straight flush, 5"],
    ["d10 d11 d12 d13 d14", "Royal flush"],
  ])("%s is %s", (cards, name) => expect(named(cards)).toBe(name));

  it("does not count a straight around the ace, or too few cards", () => {
    expect(named("s13 h14 d2 c3 s4")).toBe("High card, ace");
    expect(named("h2 h3 h4 h5")).toBe("High card, 5");
    expect(named("h9 s9")).toBe("Pair of 9s");
  });

  it("picks the best five of seven or eight", () => {
    expect(named("s2 h2 d14 c14 s14 h7 d9")).toBe("Full house, aces and 2s");
    expect(named("s2 h2 d3 c3 s4 h4 d9")).toBe("Two pair, 4s and 3s");
    expect(named("h2 h3 h4 h5 s6 h9 d10 c11")).toBe("Flush, 9");
    expect(hand("h2 h3 h4 h5 s6 h9 d10").cards).toHaveLength(5);
    // Two sets of three make a full house.
    expect(named("s5 h5 d5 s9 h9 d9 c2")).toBe("Full house, 9s and 5s");
  });

  it("decides between equal ranks by the values, then the other cards", () => {
    beats("s13 h11 d8 c6 s2", "s13 h11 d8 c7 s2");
    beats("s5 h5 d14 c13 s12", "s6 h6 d2 c3 s4");
    beats("s8 h8 d3 c3 s12", "s8 h8 d3 c3 s13");
    beats("s8 h8 d3 c3 s14", "s8 h8 d4 c4 s2");
    beats("s14 h2 d3 c4 s5", "s2 h3 d4 c5 s6");
    beats("s2 h2 d2 c14 s14", "s3 h3 d3 c4 s4");
    beats("s6 h6 d6 c6 s2", "s6 h6 d6 c6 s3");
  });

  it("is a true tie when only the suits differ, or when all five are shared", () => {
    expect(compareHands(hand("s13 h11 d8 c6 s2"), hand("h13 s11 c8 d6 h2"))).toBe(0);
    const shared = "s10 h11 d12 c13 s14";
    expect(compareHands(hand(`${shared} h2 h3`), hand(`${shared} d4 d5`))).toBe(0);
  });

  it("lets a jack without a suit count for everything except a flush", () => {
    expect(named("x11 s11")).toBe("Pair of jacks");
    expect(named("x11 s10 h9 d8 c7")).toBe("Straight, jack");
    expect(named("x11 h10 h9 h8 h2")).toBe("High card, jack");
    const five = hand("x11 s11 h11 d11 c11");
    expect(five).toMatchObject({ rank: 7, values: [11, 11] });
    expect(compareHands(five, hand("s11 h11 d11 c11 s12"))).toBeLessThan(0);
  });

  it("comes up as often as it should", () => {
    const random = seededRandom(5);
    const counts = HAND_RANKS.map(() => 0);
    const deals = 20_000;
    for (let i = 0; i < deals; ++i) ++counts[bestHand(random.shuffle(playingCards()).slice(0, 7)).rank]!;
    // The known chances for seven cards, in percent.
    const expected = [17.4, 43.8, 23.5, 4.83, 4.62, 3.03, 2.6, 0.168, 0.0279, 0.0032];
    counts.forEach((count, i) => expect(Math.abs((count / deals) * 100 - expected[i]!)).toBeLessThan(1.3));
  }, 20_000);
});

it("scores hands in the same order as it compares them", () => {
  const random = seededRandom(7);
  // Few different cards, so that strong and equal hands come up a lot.
  const decks = [[...playingCards(), "x11"], ["s", "h", "d", "c"].flatMap((suit) => [2, 3, 4, 5, 6, 11, 14].map((value) => suit + value)).concat("x11")];
  for (let i = 0; i < 6000; ++i) {
    const cards = random.shuffle(random.pick(decks));
    const size = 2 + random.int(7);
    const shared = cards.splice(0, random.int(size));
    const [a, b] = [0, 1].map(() => [...shared, ...cards.splice(0, size - shared.length)]) as [string[], string[]];
    const [x, y] = [a, b].map((ids) => handScore(ids.map(cardCode))) as [number, number];
    expect([a, b, Math.sign(x - y)]).toEqual([a, b, Math.sign(compareHands(bestHand(a), bestHand(b)))]);
    expect(Math.floor(x / RANK_SCORE)).toBe(bestHand(a).rank);
    expect(handScore(shared.map(cardCode), a.slice(shared.length).map(cardCode))).toBe(x);
  }
});
