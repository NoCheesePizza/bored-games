import { decode, encode, GameSession, seededRandom } from "@bored/engine";
import { describe, expect, it } from "vitest";
import { ANIMALS, DECKS, KINDS, nian, neighboursOf, pointsOf, rewardOf, ROUNDS, type Action, type Animal, type Kind, type Land, type State, type View } from "../src/rules.js";

let made = 0;
const land = (kind: Kind, worth = 0): Land => ({ id: `test-${kind}-${++made}`, kind, worth });
const card = (kind: Kind, worth = 0) => ({ ...land(kind, worth), lanterns: ["a", "b", "c", "d", "e"] });
const lands = (...kinds: Kind[]) => kinds.map((kind) => land(kind));

/** A game where everyone has every animal in hand, and the first lantern is a's. */
function table({ count = 3, change = (_: State) => {} } = {}) {
  const players = ["a", "b", "c", "d", "e"].slice(0, count);
  const save = new GameSession(nian, { players, config: nian.defaultConfig, random: seededRandom(1) }).save();
  const state = decode(save.state) as State;
  for (const seat of Object.values(state.seats)) Object.assign(seat, { hand: [...ANIMALS], deck: [] });
  for (const each of [...state.near, ...state.far, ...state.deck]) each.lanterns = players;
  change(state);
  const session = GameSession.restore(nian, { ...save, state: encode(state) }, Date.now(), { random: seededRandom(2) } as never);
  session.unpause();
  const view = (who: string | null = "a") => session.snapshot(who).view as View;
  const now = () => decode(session.save().state) as State;
  return {
    session, view, now,
    act: (player: string, action: Action) => session.act(player, action),
    pick: (...animals: Animal[]) => animals.forEach((animal, i) => session.act(players[i]!, { type: "pick", animal })),
    take: (player: string, at = 0) => session.act(player, { type: "take", land: view().near[at]!.id }),
    points: () => Object.fromEntries(now().order.map((id) => [id, pointsOf(now().seats[id]!.tally)])),
    animals: (id: string) => now().seats[id]!.tally.animals ?? 0,
  };
}

describe("lands", () => {
  it("bring what they say", () => {
    expect(rewardOf(land("terrace"), lands("terrace", "terrace"), [], "rat")).toBe(6);
    expect(rewardOf(land("grass"), lands("grass"), [lands("grass", "peak"), lands("grass", "grass")], "rat")).toBe(5);
    expect(rewardOf(land("bamboo", 5), [], [], "rat")).toBe(5);
    expect(rewardOf(land("town"), lands("peak", "peak", "grass"), [], "rat")).toBe(6);
    expect([0, 1, 2, 3, 4].map((n) => rewardOf(land("peak"), lands(...Array<Kind>(n).fill("peak")), [], "rat"))).toEqual([0, 10, 0, 20, 0]);
    expect(rewardOf(land("river"), lands("river"), [], "tiger")).toBe(6);
    expect(rewardOf(land("river"), lands("river"), [], "pig")).toBe(12);
  });

  it("are enough for two rows, nine rounds and the lanterns", () => {
    for (const [count, deck] of Object.entries(DECKS)) expect(KINDS.reduce((all, kind) => all + deck[kind], 0)).toBe((ROUNDS + 1) * Number(count) + 1);
  });
});

describe("the race", () => {
  it("starts when everyone has chosen, and keeps that secret until then", () => {
    const t = table();
    t.pick("pig", "rat");
    expect(t.view("c").seats.a).toMatchObject({ hasPicked: true, pick: null, hand: null, points: null, tally: null });
    expect(t.view("a").seats.a!.pick).toBe("pig");
    expect(t.view(null).seats.a!.pick).toBe("pig");
    expect(JSON.stringify(t.view("c"))).not.toContain("undos");
    expect(() => t.act("a", { type: "pick", animal: "ox" })).toThrow("not your turn");
    t.act("c", { type: "pick", animal: "dragon" });
    expect(t.view("c").seats.a!.pick).toBe("pig");
    for (const id of ["b", "c", "a"]) {
      expect(t.view().actor).toBe(id);
      t.take(id);
    }
    expect(t.view()).toMatchObject({ round: 2, actor: null, done: [], phase: { name: "pick" } });
    expect(t.view().seats.b!.used).toEqual(["rat"]);
  });

  it("is settled by the lanterns in a tie", () => {
    const t = table({ change: (s) => (s.deck.at(-1)!.lanterns = ["c", "a", "b"]) });
    t.pick("dragon", "dragon", "dragon");
    for (const id of ["c", "a", "b"]) {
      expect(t.view().actor).toBe(id);
      t.take(id);
    }
  });

  it("refuses moves at the wrong time", () => {
    const t = table({ change: (s) => (s.seats.a!.hand = ["ox"]) });
    expect(() => t.act("a", { type: "pick", animal: "pig" })).toThrow("do not have");
    expect(() => t.act("a", { type: "take", land: t.view().near[0]!.id })).toThrow("Choose an animal");
    t.pick("ox", "pig", "pig");
    expect(() => t.take("a")).toThrow("Use your ox");
    expect(() => t.act("a", { type: "recall", animal: "ox" })).toThrow("Use your ox");
    t.act("a", { type: "help", to: "b" });
    expect(() => t.act("a", { type: "take", land: t.view().far[0]!.id })).toThrow("first row");
  });

  it("moves the next row closer", () => {
    const t = table({ count: 2 });
    const { far } = t.view();
    t.pick("rat", "dragon");
    t.take("a");
    t.take("b");
    expect(t.view().near).toEqual(far);
    expect(t.view().far).toHaveLength(2);
    expect(t.view().deck).toBe(DECKS[2]!.grass + 21 - 4 - 2 - DECKS[2]!.grass);
  });
});

describe("animals", () => {
  it("rat: everyone who still has theirs gains 1", () => {
    const t = table({ change: (s) => (s.seats.c!.hand = ["pig"]) });
    t.pick("rat", "pig", "pig");
    expect([t.animals("a"), t.animals("b"), t.animals("c")]).toEqual([0, 1, 0]);
  });

  it("ox: gives somebody else 2, which can be undone", () => {
    const t = table();
    t.pick("ox", "pig", "pig");
    expect(() => t.act("a", { type: "help", to: "a" })).toThrow("another player");
    t.act("a", { type: "help", to: "c" });
    expect(t.animals("c")).toBe(2);
    t.act("a", { type: "undo" });
    expect(t.animals("c")).toBe(0);
    t.act("a", { type: "help", to: "b" });
    expect(t.animals("b")).toBe(2);
    t.take("a");
    expect(t.view().canUndo).toBe(false);
    const two = table({ count: 2 });
    two.pick("ox", "pig");
    expect(two.animals("b")).toBe(2);
    expect(two.view().phase.name).toBe("take");
  });

  it("tiger: 3 before both neighbours", () => {
    const t = table();
    t.pick("tiger", "tiger", "pig");
    t.take("a");
    t.take("b");
    expect([t.animals("a"), t.animals("b")]).toEqual([3, 0]);
  });

  it("rabbit: 2 for each neighbour with an odd number", () => {
    const t = table({ count: 4 });
    t.pick("rabbit", "dog", "dragon", "dragon");
    expect(t.animals("a")).toBe(4);
  });

  it("dragon: 3 for each bamboo already there", () => {
    const t = table({ change: (s) => (s.seats.a!.lands = lands("bamboo", "bamboo", "peak")) });
    t.pick("dragon", "pig", "pig");
    expect(t.animals("a")).toBe(6);
  });

  it("snake: steals from whoever went just before", () => {
    const t = table({ change: (s) => (s.near[0] = card("bamboo", 5)) });
    t.pick("snake", "rabbit", "pig");
    t.take("b");
    expect([t.animals("a"), t.animals("b")]).toEqual([2, -2]);
    const poor = table({ change: (s) => { s.near[0] = card("peak"); s.seats.b!.tally = { start: 1 }; } });
    poor.pick("snake", "rabbit", "pig");
    poor.take("b");
    expect([poor.animals("a"), poor.points().b]).toEqual([1, 0]);
    const first = table();
    first.pick("snake", "pig", "pig");
    expect(first.animals("a")).toBe(0);
  });

  it("horse: swaps a land with the top of the deck, and the lanterns with it", () => {
    const t = table({ change: (s) => (s.near[0]!.lanterns = ["c", "b", "a"]) });
    const top = t.now().deck.at(-1)!;
    const out = t.view().far[0]!;
    t.pick("horse", "dog", "dog");
    t.act("a", { type: "swap", land: out.id });
    expect(t.view().far[0]!.id).toBe(top.id);
    expect(t.now().deck.at(-1)!.id).toBe(out.id);
    expect(t.view().canUndo).toBe(false);
    const other = table({ change: (s) => (s.near[0]!.lanterns = ["c", "b", "a"]) });
    other.pick("horse", "rooster", "rooster");
    other.act("a", { type: "swap", land: other.view().near[0]!.id });
    other.take("a");
    expect(other.view().actor).toBe("c");
  });

  it("goat: brings a used animal back", () => {
    const t = table({ change: (s) => { s.seats.a!.used = ["rat", "ox"]; s.seats.a!.hand = ["goat"]; } });
    t.pick("goat", "pig", "pig");
    expect(() => t.act("a", { type: "recall", animal: "goat" })).toThrow("not used");
    t.act("a", { type: "recall", animal: "rat" });
    expect(t.view().seats.a).toMatchObject({ hand: ["rat"], used: ["ox"] });
    const first = table();
    first.pick("goat", "pig", "pig");
    expect(first.view().phase.name).toBe("take");
  });

  it("monkey: swaps lands between the rows", () => {
    const t = table();
    const { near, far } = t.view();
    t.pick("monkey", "pig", "pig");
    expect(() => t.act("a", { type: "trade", near: far[0]!.id, far: near[0]!.id })).toThrow("each row");
    t.act("a", { type: "trade", near: near[1]!.id, far: far[2]!.id });
    expect([t.view().near[1], t.view().far[2]]).toEqual([far[2], near[1]]);
    t.act("a", { type: "undo" });
    expect(t.view().near).toEqual(near);
  });

  it("rooster: 5 after both neighbours", () => {
    const t = table();
    t.pick("rooster", "rooster", "ox");
    t.act("c", { type: "help", to: "b" });
    t.take("c");
    expect(t.animals("a")).toBe(0);
    t.take("a");
    expect(t.animals("b")).toBe(7);
  });

  it("dog: swaps an own land for the bottom of the deck, and gets what that brings", () => {
    const t = table({ change: (s) => { s.seats.a!.lands = [{ id: "old", kind: "peak", worth: 0 }, land("river")]; s.deck[0] = card("river"); } });
    const count = t.view().deck;
    t.pick("dog", "pig", "pig");
    t.act("a", { type: "swap", land: "old" });
    expect(t.view().seats.a!.lands.map(({ kind }) => kind)).toEqual(["river", "river"]);
    expect(t.now().seats.a!.tally.river).toBe(12);
    expect(t.now().deck[0]!.id).toBe("old");
    expect(t.view().deck).toBe(count);
    const first = table();
    first.pick("dog", "pig", "pig");
    expect(first.view().phase.name).toBe("take");
  });

  it("pig: doubles the land", () => {
    const t = table({ change: (s) => (s.near[0] = card("bamboo", 6)) });
    t.pick("pig", "rat", "rat");
    t.take("b", 1);
    t.take("c", 1);
    t.take("a");
    expect(t.now().seats.a!.tally.bamboo).toBe(12);
  });
});

/** Plays to the end by skipping everyone, which makes random choices. */
const finish = (session: GameSession) => {
  for (let moves = 0; !session.result; ++moves) {
    if (moves > 200) throw new Error("It never ends");
    session.skip(session.snapshot(null).active[0]!);
  }
};

describe("the end", () => {
  it.each([2, 3, 4, 5])("comes after nine rounds with %i players, and everyone has nine lands", (count) => {
    for (let seed = 0; seed < 20; ++seed) {
      const players = ["a", "b", "c", "d", "e"].slice(0, count);
      const session = new GameSession(nian, { players, config: nian.defaultConfig, random: seededRandom(seed) });
      finish(session);
      const view = session.snapshot("a").view as View;
      for (const id of players) {
        expect(view.seats[id]!.lands).toHaveLength(ROUNDS);
        expect(pointsOf(view.seats[id]!.tally!)).toBe(session.result!.scores![id]);
      }
      const all = [...view.near, ...view.far, ...players.flatMap((id) => view.seats[id]!.lands)].map(({ id }) => id);
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it("rewards variety, and lets the lanterns decide a tie", () => {
    const six = lands("terrace", "grass", "bamboo", "town", "peak");
    const t = table({
      count: 2,
      change: (s) => {
        s.round = ROUNDS;
        for (const id of ["a", "b"]) Object.assign(s.seats[id]!, { lands: [...six], tally: { start: 20 } });
        s.near = [{ ...card("peak"), lanterns: [] }, { ...card("peak"), lanterns: [] }];
        for (const id of ["a", "b"]) s.seats[id]!.lands.splice(4, 1, land("river"), land("peak"), land("peak"));
        s.deck.at(-1)!.lanterns = ["b", "a"];
      },
    });
    t.pick("pig", "pig");
    t.take("b");
    t.take("a");
    expect(t.now().seats.a!.tally.variety).toBe(10);
    expect(t.session.result).toMatchObject({ winners: ["b"], scores: { a: 30, b: 30 } });
  });
});

describe("leaving", () => {
  it("works at any moment", () => {
    for (let steps = 0; steps < 24; ++steps) {
      for (const gone of steps % 2 ? ["a", "c"] : ["b", "d"]) {
        const session = new GameSession(nian, { players: ["a", "b", "c", "d"], config: nian.defaultConfig, random: seededRandom(steps) });
        for (let i = 0; i < steps; ++i) session.skip(session.snapshot(null).active[0]!);
        expect(session.leave(gone)).toBe(true);
        finish(session);
        for (const seat of Object.values((session.snapshot(null).view as View).seats)) expect(seat.lands).toHaveLength(ROUNDS);
      }
    }
  });

  it("knows who sits beside whom", () => {
    expect(neighboursOf(["a", "b"], "a")).toEqual(["b"]);
    expect(neighboursOf(["a", "b", "c", "d"], "a")).toEqual(["d", "b"]);
  });
});
