import { readCard, seededRandom } from "@bored/engine";
import { describe, expect, it } from "vitest";
import { CHALLENGES, SPECIALISTS } from "../src/cards.js";
import { thegang, type Action, type Mode, type View } from "../src/rules.js";

type State = ReturnType<typeof thegang.setup>;

const NAMES = ["a", "b", "c", "d", "e", "f"];

/** A table where a sits first and b is on a's left. `set` changes the state before the first move. */
function table(set: Partial<State> = {}, { count = 3, mode = "basic" as Mode, seed = 1, remembered = [] as string[] } = {}) {
  const random = seededRandom(seed);
  const ctx = {
    players: NAMES.slice(0, count), config: { mode }, random, now: 0, remembered, gamesPlayed: 0,
    team: () => null, setTimer() {}, clearTimer() {},
  };
  const state = thegang.setup(ctx);
  state.order = NAMES.slice(0, count);
  Object.assign(state, set);
  const act = (player: string, action: Action) => {
    expect(thegang.activePlayers(state)).toContain(player);
    thegang.act(state, player, action, ctx);
  };
  const view = (viewer: string | null = "a") => thegang.view(state, viewer) as View;
  /** Everyone takes the chip with so many stars, and is ready. */
  const round = (...stars: number[]) => {
    stars.forEach((s, i) => act(NAMES[i]!, { type: "take", stars: s }));
    ready();
  };
  const ready = () => {
    const { deal, round, phase } = state;
    for (const id of state.order) if (state.deal === deal && state.round === round && state.phase === phase) act(id, { type: "ready", ready: true });
  };
  const reveal = (times = state.order.length) => {
    for (let i = 0; i < times; ++i) act(thegang.activePlayers(state)[0]!, { type: "reveal" });
  };
  const leave = (player: string) => {
    ctx.players = ctx.players.filter((id) => id !== player);
    thegang.onLeave!(state, player, ctx);
  };
  const skip = (player: string) => thegang.onSkip!(state, player, ctx);
  const presence = (player: string, here: boolean) => thegang.onPresence!(state, player, here, ctx);
  return { state, act, view, round, ready, reveal, leave, skip, presence };
}

/** The same, but the first heist has already gone well or badly, and the next one comes with this card. */
function heistWith(kind: "challenge" | "specialist", id: number, set: Partial<State> = {}, count = 3) {
  const t = table({}, { count, mode: "advanced" });
  const { state } = t;
  state[`${kind}Stack`] = [id, ...state[`${kind}Stack`].filter((other) => other !== id)];
  state.phase = "result";
  state.outcome = { success: kind === "challenge", wrong: [], failedScans: [] };
  t.ready();
  expect(state.phase === "result").toBe(false);
  Object.assign(state, set);
  return t;
}

/** Pockets that are easy to rank with these shared cards: a pair of 2s, 3s, 4s and so on. */
const SHARED = ["s14", "h12", "d10", "c8", "s7"];
const PAIRS = { a: ["s2", "h2"], b: ["s3", "h3"], c: ["s4", "h4"], d: ["s5", "h5"] };
const rig = (state: State, pockets: Record<string, string[]> = PAIRS, shared = SHARED) => {
  state.pockets = Object.fromEntries(state.order.map((id) => [id, [...pockets[id]!]]));
  const used = new Set([...shared, ...state.order.flatMap((id) => pockets[id]!)]);
  state.deck = [...state.deck.filter((id) => !used.has(id)), ...shared.toReversed()];
};

describe("a heist", () => {
  it("deals two cards each and has one chip for every player", () => {
    for (const count of [3, 4, 5, 6]) {
      const { view } = table({}, { count });
      expect(view()).toMatchObject({ heist: 1, round: 1, phase: "chips", shared: [], gold: 0, alarms: 0, alarmLimit: 3, specialist: null, challenges: [], permanent: null });
      expect(view().chips.map((c) => c.length)).toEqual([count, count, count, count]);
      expect(view().deck).toBe(52 - count * 2);
    }
  });

  it("lets anyone take any chip from anyone, one each", () => {
    const { state, act, view } = table();
    act("a", { type: "take", stars: 3 });
    act("b", { type: "take", stars: 3 });
    expect(view().chips[0]).toEqual([null, null, "b"]);
    act("b", { type: "take", stars: 1 });
    expect(view().chips[0]).toEqual(["b", null, null]);
    act("b", { type: "putBack" });
    expect(view().chips[0]).toEqual([null, null, null]);
    expect(() => act("a", { type: "take", stars: 4 })).toThrow("no such chip");
    expect(state.round).toBe(1);
  });

  it("goes on once everyone has a chip and is ready, and a grab undoes that", () => {
    const { act, view } = table();
    act("a", { type: "take", stars: 1 });
    expect(() => act("a", { type: "ready", ready: true })).toThrow("Everyone needs a chip");
    act("b", { type: "take", stars: 2 });
    act("c", { type: "take", stars: 3 });
    act("a", { type: "ready", ready: true });
    act("b", { type: "ready", ready: true });
    act("b", { type: "ready", ready: false });
    expect(view().ready).toEqual(["a"]);
    act("c", { type: "take", stars: 1 });
    expect(view().ready).toEqual([]);
    act("a", { type: "take", stars: 3 });
    for (const id of ["a", "b", "c"]) act(id, { type: "ready", ready: true });
    expect(view()).toMatchObject({ round: 2, ready: [], chips: [["c", "b", "a"], [null, null, null], [null, null, null], [null, null, null]] });
    expect(view().shared).toHaveLength(3);
  });

  it("shows three, one and one more card, then the hands from low to high", () => {
    const { state, act, view, round, reveal } = table();
    rig(state);
    round(1, 2, 3);
    expect(view().shared).toEqual(SHARED.slice(0, 3));
    round(3, 2, 1);
    expect(view().shared).toEqual(SHARED.slice(0, 4));
    round(1, 2, 3);
    expect(view().shared).toEqual(SHARED);
    round(1, 2, 3);
    expect(view().phase).toBe("showdown");
    expect(thegang.activePlayers(state)).toEqual(["a"]);
    expect(view("c").seats.a!.pocket).toBeNull();
    act("a", { type: "reveal" });
    expect(view("c").seats.a!.pocket).toEqual(["s2", "h2"]);
    reveal(2);
    expect(view()).toMatchObject({ phase: "result", gold: 1, alarms: 0, outcome: { success: true, wrong: [] } });
  });

  it("only counts the red chips, and says whose hand was too weak", () => {
    const { state, view, round, reveal } = table();
    rig(state);
    round(1, 2, 3);
    round(1, 2, 3);
    round(1, 2, 3);
    round(3, 1, 2);
    reveal();
    expect(view()).toMatchObject({ gold: 0, alarms: 1, outcome: { success: false, wrong: ["a"] } });
  });

  it("does not mind the order of a true tie", () => {
    const { state, view, round, reveal } = table();
    rig(state, { a: ["s2", "h3"], b: ["c2", "d3"], c: ["s9", "h9"] });
    for (let i = 0; i < 4; ++i) round(2, 1, 3);
    reveal();
    expect(view().outcome).toMatchObject({ success: true });
  });

  it("starts the next heist with new cards once everyone is ready", () => {
    const { state, view, round, reveal, ready } = table();
    for (let i = 0; i < 4; ++i) round(1, 2, 3);
    reveal();
    const before = state.deal;
    ready();
    expect(view()).toMatchObject({ heist: 2, round: 1, phase: "chips", shared: [], revealed: [], outcome: null, deck: 46 });
    expect(state.deal).toBe(before + 1);
  });

  it("is won with three gold bars and lost with three alarms, or two for master thieves", () => {
    const end = (set: Partial<State>, mode: Mode, good: boolean) => {
      const t = table(set, { mode });
      t.state.permanent = null;
      t.state.challenges = [];
      rig(t.state);
      for (let i = 0; i < 4; ++i) t.round(...(good ? [1, 2, 3] : [3, 2, 1]));
      t.reveal();
      // Everyone gets to see the last hands first.
      expect(thegang.result(t.state)).toBeNull();
      t.ready();
      return { result: thegang.result(t.state), active: thegang.activePlayers(t.state) };
    };
    expect(end({ gold: 2, alarms: 2 }, "basic", true)).toMatchObject({ result: { winners: ["a", "b", "c"] }, active: [] });
    expect(end({ gold: 2, alarms: 2 }, "basic", false)).toMatchObject({ result: { winners: [] }, active: [] });
    expect(thegang.result(table().state)).toBeNull();
    expect(end({ alarms: 1 }, "advanced", false).result).toBeNull();
    expect(end({ alarms: 1 }, "master", false).result).toMatchObject({ winners: [] });
  });
});

describe("what players see", () => {
  it("hides pockets from the others, but not from people watching", () => {
    const { state, view } = table();
    expect(view("a").seats.a!.pocket).toEqual(state.pockets.a);
    expect(view("a").seats.b).toEqual({ cards: 2, pocket: null, hand: null });
    expect(Object.values(view(null).seats).map((s) => s.pocket)).toEqual([state.pockets.a, state.pockets.b, state.pockets.c]);
    const secret = JSON.stringify(view("a"));
    for (const card of [...state.pockets.b!, ...state.deck]) if (!state.pockets.a!.includes(card)) expect(secret).not.toContain(`"${card}"`);
  });
});

describe("modes", () => {
  const states = (mode: Mode) => Array.from({ length: 30 }, (_, seed) => table({}, { mode, seed }).state);

  it("has no cards in a basic game or the first advanced heist", () => {
    for (const mode of ["basic", "advanced"] as const)
      for (const s of states(mode)) expect([s.permanent, s.challenges, s.specialist]).toEqual([null, [], null]);
  });

  it("keeps one challenge for the whole professional game, and never Quick Access", () => {
    const seen = new Set<number>();
    for (const s of states("professional")) {
      seen.add(s.permanent!);
      expect(s.challengeStack).toHaveLength(8);
      expect([...s.challengeStack, s.permanent]).not.toContain(1);
    }
    expect(seen.size).toBeGreaterThan(4);
  });

  it("has two challenges in every master heist, and swaps the lowest", () => {
    const t = table({}, { mode: "master" });
    const [low, high] = [...t.state.challenges].sort((a, b) => a - b);
    const next = t.state.challengeStack[0]!;
    t.state.phase = "result";
    t.state.outcome = { success: false, wrong: [], failedScans: [] };
    t.ready();
    expect(t.state.challenges).toEqual([high, next]);
    expect(t.state.challengeStack.at(-1)).toBe(low);
    expect(t.state.specialist).toBeNull();
  });

  it("brings a challenge after a success and a specialist after a failure, for one heist", () => {
    for (const mode of ["advanced", "professional"] as const) {
      const t = table({}, { mode });
      const { permanent } = t.state;
      const after = (success: boolean) => {
        t.state.phase = "result";
        t.state.ready = [];
        t.state.outcome = { success, wrong: [], failedScans: [] };
        t.ready();
        return [t.state.challenges.length, t.state.specialist !== null, t.state.permanent === permanent];
      };
      expect(after(true)).toEqual([1, false, true]);
      const used = t.state.challenges[0];
      expect(after(false)).toEqual([0, true, true]);
      expect(t.state.challengeStack.at(-1)).toBe(used);
      expect(after(true)).toEqual([1, false, true]);
      expect(t.state.specialistStack).toHaveLength(10);
    }
  });

  it("brings cards that the players have not had lately first", () => {
    const remembered = ["c5", "s1", "s2", "s3", "c2", "s4", "s5", "s6", "s7", "s8", "s9"];
    for (let seed = 0; seed < 10; ++seed) {
      const { state } = table({}, { mode: "advanced", seed, remembered });
      expect(state.specialistStack.slice(0, 2)).toEqual([10, 1]);
      expect(state.challengeStack.slice(-2)).toEqual([5, 2]);
    }
    const t = heistWith("specialist", 7);
    expect(thegang.remember!(t.state)).toContain("s7");
  });
});

describe("challenges", () => {
  it("describes all of them", () => {
    expect([Object.keys(CHALLENGES), Object.keys(SPECIALISTS)].map((k) => k.length)).toEqual([10, 10]);
  });

  it("1, Quick Access: skips the white chips", () => {
    const { view } = heistWith("challenge", 1);
    expect(view()).toMatchObject({ round: 2, phase: "chips", skipped: [true, false, false, false] });
    expect(view().shared).toHaveLength(3);
  });

  it.each([[2, 1], [6, 3]])("%i: the chip with %i stars stays with the first to take it, until the last round", (id, dark) => {
    const { act, view, round } = heistWith("challenge", id);
    const other = dark === 1 ? 3 : 1;
    expect(view().dark).toEqual([dark]);
    act("b", { type: "take", stars: 2 });
    act("b", { type: "take", stars: dark });
    expect(() => act("a", { type: "take", stars: dark })).toThrow("whoever took it first");
    expect(() => act("b", { type: "take", stars: 2 })).toThrow("keep your dark chip");
    expect(() => act("b", { type: "putBack" })).toThrow("keep your dark chip");
    round(other, dark, 2);
    round(dark, 2, other);
    round(dark, 2, other);
    expect(view()).toMatchObject({ round: 4, dark: [] });
    act("a", { type: "take", stars: dark });
    act("b", { type: "take", stars: dark });
  });

  it.each([
    [3, ["s12", "h4", "d5"], ["a"]],
    [3, ["s14", "h4", "d5"], []],
    [7, ["s14", "h4", "d5"], ["c"]],
    [7, ["s11", "h4", "d5"], []],
  ])("%i with %j gives new cards to %j", (id, first, expected) => {
    const { state, view, round } = heistWith("challenge", id);
    rig(state, { a: ["s2", "h2"], b: ["s3", "h3"], c: ["d2", "c2"] }, [...first, "c9", "c10"]);
    const before = structuredClone(state.pockets);
    round(1, 2, 3);
    for (const player of state.order) expect(state.pockets[player]!.join() !== before[player]!.join()).toBe(expected.includes(player));
    expect(view().facts).toEqual(expected.map((player) => ({ kind: "redealt", player })));
    expect(view().discards).toBe(expected.length * 2);
  });

  const scan = (id: number, name: "value" | "hand", answer: number) => {
    const t = heistWith("challenge", id);
    rig(t.state);
    for (let i = 0; i < 4; ++i) t.round(1, 2, 3);
    t.reveal(2);
    expect(t.view()).toMatchObject({ phase: "guess", openScans: [name] });
    expect(thegang.activePlayers(t.state)).toEqual(["a", "b"]);
    t.act("a", { type: "guess", scan: name, answer });
    t.act("b", { type: "guess", scan: name, answer: answer === 5 ? 6 : 5 });
    expect(t.view().phase).toBe("guess");
    t.act("b", { type: "guess", scan: name, answer });
    expect(t.view()).toMatchObject({ phase: "showdown", answers: { [name]: answer } });
    t.reveal(1);
    return t.view();
  };
  it("4, Retina Scan: the others have to name a value in the top pocket", () => {
    expect(scan(4, "value", 4)).toMatchObject({ gold: 1, outcome: { success: true, failedScans: [] } });
    expect(scan(4, "value", 14)).toMatchObject({ gold: 0, alarms: 1, outcome: { success: false, wrong: [], failedScans: [4] } });
  });
  it("9, Fingerprint Scan: the others have to name the top hand", () => {
    expect(scan(9, "hand", 1)).toMatchObject({ gold: 1, outcome: { success: true } });
    expect(scan(9, "hand", 2)).toMatchObject({ gold: 0, outcome: { success: false, failedScans: [9] } });
  });

  it("asks for both scans if both are active", () => {
    const t = heistWith("challenge", 4);
    t.state.permanent = 9;
    rig(t.state);
    for (let i = 0; i < 4; ++i) t.round(1, 2, 3);
    t.reveal(2);
    expect(t.view().openScans).toEqual(["value", "hand"]);
    for (const id of ["a", "b"]) t.act(id, { type: "guess", scan: "value", answer: 4 });
    expect(t.view().openScans).toEqual(["hand"]);
    expect(() => t.act("a", { type: "guess", scan: "value", answer: 5 })).toThrow("answered already");
    expect(() => t.act("a", { type: "guess", scan: "hand", answer: 12 })).toThrow("not one of the answers");
    for (const id of ["a", "b"]) t.act(id, { type: "guess", scan: "hand", answer: 1 });
    t.reveal(1);
    expect(t.view().gold).toBe(1);
  });

  it("5, Hasty Getaway: goes straight from yellow to red", () => {
    const { view, round } = heistWith("challenge", 5);
    round(1, 2, 3);
    round(1, 2, 3);
    expect(view()).toMatchObject({ round: 4, skipped: [false, false, true, false] });
    expect(view().shared).toHaveLength(5);
  });

  it("8, Blackout: puts earlier chips away", () => {
    const { view, round } = heistWith("challenge", 8);
    round(1, 2, 3);
    expect(view().chips[0]).toEqual([null, null, null]);
    round(1, 2, 3);
    round(1, 2, 3);
    round(1, 2, 3);
    expect(view().chips).toEqual([[null, null, null], [null, null, null], [null, null, null], ["a", "b", "c"]]);
  });

  it("10, Security Cameras: deals three pocket cards", () => {
    const { view } = heistWith("challenge", 10);
    expect(view().seats.a!.pocket).toHaveLength(3);
    expect(view().deck).toBe(43);
  });
});

describe("specialists", () => {
  it("1, Informant: only one other player sees the card", () => {
    const { state, act, view } = heistWith("specialist", 1);
    const card = state.pockets.a![1]!;
    expect(() => act("b", { type: "show", card, to: "c" })).toThrow("not in your pocket");
    expect(() => act("a", { type: "show", card, to: "a" })).toThrow("somebody else");
    act("a", { type: "show", card, to: "c" });
    expect([view("a").informed, view("b").informed, view("c").informed?.card, view(null).informed?.card]).toEqual([{ from: "a", to: "c", card }, null, card, card]);
    expect(view("b").facts).toEqual([{ kind: "showed", player: "a", to: "c" }]);
    expect(() => act("c", { type: "show", card: state.pockets.c![0]!, to: "a" })).toThrow("used this specialist already");
  });

  it("2, Getaway Driver: tells everyone the rank so far", () => {
    const { state, act, view } = heistWith("specialist", 2);
    rig(state);
    act("b", { type: "use" });
    expect(view("a").facts).toEqual([{ kind: "hand", player: "b", rank: 1, round: 1 }]);
  });

  it("3 and 8, Investor and Math Whiz: tell everyone at the start", () => {
    for (const [id, kind] of [[3, "faces"], [8, "sum"]] as const) {
      const { state, view } = heistWith("specialist", id);
      const expected = state.order.map((player) => {
        const values = state.pockets[player]!.map((card) => readCard(card).value);
        const count = id === 3 ? values.filter((v) => v > 10 && v < 14).length : values.reduce((sum, v) => sum + (v === 14 ? 11 : Math.min(v, 10)), 0);
        return { kind, player, count };
      });
      expect(view().facts).toEqual(expected);
    }
  });

  it("4, Mastermind: tells everyone how many of a value", () => {
    const { state, act, view } = heistWith("specialist", 4);
    rig(state);
    act("c", { type: "count", value: 4 });
    expect(view("a").facts).toEqual([{ kind: "count", player: "c", value: 4, count: 2 }]);
  });

  it.each([[5, "hacked"], [7, "jack"]] as const)("%i: adds a card, then throws one away", (id, kind) => {
    const { state, act, view } = heistWith("specialist", id);
    act("a", { type: "take", stars: 1 });
    act("b", { type: "take", stars: 2 });
    act("c", { type: "take", stars: 3 });
    act("b", { type: "ready", ready: true });
    act("a", { type: "use" });
    expect(view()).toMatchObject({ choosing: "a", ready: [], facts: [{ kind, player: "a" }] });
    expect(state.pockets.a).toHaveLength(3);
    if (id === 7) expect(state.pockets.a).toContain("x11");
    expect(() => act("b", { type: "ready", ready: true })).toThrow("throw a card away");
    expect(() => act("b", { type: "giveUp", card: state.pockets.b![0]! })).toThrow();
    const [first, ...rest] = state.pockets.a!;
    act("a", { type: "giveUp", card: first! });
    expect(state.pockets.a).toEqual(rest);
    expect(view()).toMatchObject({ choosing: null, discards: 1 });
    expect(() => act("b", { type: "use" })).toThrow("used this specialist already");
  });

  it("6, Coordinator: everyone passes a card to the left at once", () => {
    const { state, act, view } = heistWith("specialist", 6);
    rig(state);
    expect(view()).toMatchObject({ phase: "pass", passing: ["a", "b", "c"] });
    act("a", { type: "giveUp", card: "s2" });
    expect(view("b").seats.b!.pocket).toEqual(["s3", "h3"]);
    expect(thegang.activePlayers(state)).toEqual(["b", "c"]);
    act("b", { type: "giveUp", card: "h3" });
    act("c", { type: "giveUp", card: "s4" });
    expect(state.pockets).toEqual({ a: ["h2", "s4"], b: ["s3", "s2"], c: ["h4", "h3"] });
    expect(view().phase).toBe("chips");
  });

  it("9, Con Artist: shuffles the pockets once everyone has looked", () => {
    const { state, view, ready } = heistWith("specialist", 9);
    const before = Object.values(state.pockets).flat();
    expect(view().phase).toBe("mix");
    ready();
    const after = Object.values(state.pockets).flat();
    expect(after).not.toEqual(before);
    expect(after.toSorted()).toEqual(before.toSorted());
    expect(view().phase).toBe("chips");
  });

  it("10, Muscle: beats every hand of the same rank, but no better one", () => {
    const order = (...stars: number[]) => {
      const t = heistWith("specialist", 10, {}, 4);
      rig(t.state, { a: ["s2", "h2"], b: ["s3", "h3"], c: ["s4", "h4"], d: ["h14", "c14"] });
      t.act("a", { type: "use" });
      expect(t.view().muscle).toBe("a");
      for (let i = 0; i < 4; ++i) t.round(...stars);
      t.reveal();
      return t.view().outcome!.success;
    };
    expect(order(3, 1, 2, 4)).toBe(true);
    expect(order(1, 2, 3, 4)).toBe(false);
    expect(order(4, 1, 2, 3)).toBe(false);
  });

  it("can no longer help during the showdown, and only the right one can", () => {
    const { act, round } = heistWith("specialist", 10);
    expect(() => act("a", { type: "count", value: 3 })).toThrow("not here");
    for (let i = 0; i < 4; ++i) round(1, 2, 3);
    expect(() => act("a", { type: "use" })).toThrow("before the showdown");
  });
});

describe("people who leave or lose their connection", () => {
  it("gives someone who is skipped the last chip, and does not wait for them until they are back", () => {
    const { act, view, skip, presence, state } = table();
    presence("c", false);
    act("a", { type: "take", stars: 1 });
    skip("c");
    expect(view().chips[0]).toEqual(["a", null, null]);
    act("b", { type: "take", stars: 3 });
    expect(view().chips[0]).toEqual(["a", "c", "b"]);
    act("a", { type: "ready", ready: true });
    act("b", { type: "ready", ready: true });
    expect(view().round).toBe(2);
    expect(thegang.activePlayers(state)).toEqual(["a", "b"]);
    presence("c", true);
    expect(thegang.activePlayers(state)).toEqual(["a", "b", "c"]);
  });

  it("only skips someone who is here until the next round", () => {
    const { act, skip, state, view } = table();
    act("a", { type: "take", stars: 1 });
    act("b", { type: "take", stars: 2 });
    skip("c");
    for (const id of ["a", "b"]) act(id, { type: "ready", ready: true });
    expect(view().round).toBe(2);
    expect(thegang.activePlayers(state)).toEqual(["a", "b", "c"]);
  });

  it("can skip someone in every other phase", () => {
    const pass = heistWith("specialist", 6);
    pass.skip("a");
    pass.act("b", { type: "giveUp", card: pass.state.pockets.b![0]! });
    pass.act("c", { type: "giveUp", card: pass.state.pockets.c![0]! });
    expect(pass.view().phase).toBe("chips");

    const hacker = heistWith("specialist", 5);
    hacker.act("a", { type: "use" });
    const added = hacker.state.pockets.a!.at(-1);
    hacker.skip("a");
    expect(hacker.state.choosing).toBeNull();
    expect(hacker.state.pockets.a).not.toContain(added);

    const scan = heistWith("challenge", 4);
    for (let i = 0; i < 4; ++i) scan.round(1, 2, 3);
    scan.skip("a");
    expect(scan.view().revealed).toEqual(["a"]);
    scan.skip("b");
    expect(scan.view().phase).toBe("guess");
    scan.skip("a");
    scan.act("b", { type: "guess", scan: "value", answer: 9 });
    expect(scan.view().phase).toBe("showdown");
    scan.reveal(1);
    scan.act("a", { type: "ready", ready: true });
    scan.act("b", { type: "ready", ready: true });
    scan.skip("c");
    expect(scan.state.heist).toBe(3);
  });

  it("starts the heist again with one chip less when someone leaves", () => {
    const { state, act, view, leave, round } = table({}, { count: 4 });
    round(1, 2, 3, 4);
    act("a", { type: "take", stars: 4 });
    leave("b");
    expect(view()).toMatchObject({ heist: 1, round: 1, order: ["a", "c", "d"], chips: [[null, null, null], [null, null, null], [null, null, null], [null, null, null]] });
    expect(Object.keys(state.pockets)).toEqual(["a", "c", "d"]);
  });

  it("does not wait for someone who leaves after a heist", () => {
    const { state, act, leave, round, reveal } = table({}, { count: 4 });
    for (let i = 0; i < 4; ++i) round(1, 2, 3, 4);
    reveal();
    for (const id of ["a", "b", "c"]) act(id, { type: "ready", ready: true });
    leave("d");
    expect(state).toMatchObject({ heist: 2, order: ["a", "b", "c"] });
  });
});
