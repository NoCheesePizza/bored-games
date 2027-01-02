import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineGame, GameSession, RuleError, seededRandom, type Parser, type PlayerId } from "../src/index.js";

const any = <T>(): Parser<T> => ({ parse: (input) => input as T });

/** Ordinary turns, with hidden hands. Highest total after everyone's cards are gone wins. */
const cards = defineGame({
  id: "cards",
  name: "Cards",
  minPlayers: 2,
  maxPlayers: 4,
  defaultConfig: {},
  config: any<object>(),
  action: {
    parse: (input) => {
      if (typeof input !== "number") throw new Error("not a card");
      return input;
    },
  },
  setup: ({ players, random }) => {
    const deck = random.shuffle([1, 2, 3, 4, 5, 6, 7, 8]);
    return {
      order: [...players],
      turn: 0,
      hands: new Map(players.map((id) => [id, deck.splice(0, 2)])),
      played: [] as { player: PlayerId; card: number }[],
    };
  },
  activePlayers: (s) => [s.order[s.turn % s.order.length]!],
  act: (s, player, card) => {
    const hand = s.hands.get(player)!;
    s.played.push({ player, card }); // changed before the check on purpose
    if (!hand.includes(card)) throw new RuleError("You do not have that card");
    hand.splice(hand.indexOf(card), 1);
    ++s.turn;
  },
  view: (s, viewer) => ({
    hand: viewer ? (s.hands.get(viewer) ?? []) : [],
    handSizes: Object.fromEntries([...s.hands].map(([id, hand]) => [id, hand.length])),
    played: s.played,
  }),
  result: (s) => ([...s.hands.values()].every((hand) => hand.length === 0) ? { winners: [s.order[0]!] } : null),
  onLeave: (s, player, ctx) => {
    s.hands.delete(player);
    s.order = [...ctx.players];
  },
});

/** Everyone chooses secretly at once, against the clock, over several rounds. */
const secret = defineGame({
  id: "secret",
  name: "Secret",
  minPlayers: 2,
  maxPlayers: 4,
  defaultConfig: { rounds: 2 },
  config: any<{ rounds: number }>(),
  action: any<string>(),
  setup: (ctx) => {
    ctx.setTimer("round", 1000);
    return { round: 1, rounds: ctx.config.rounds, players: [...ctx.players], choices: {} as Record<string, string> };
  },
  activePlayers: (s) => s.players, // stays active, so choices can be changed until time is up
  step: (s) => s.round,
  act: (s, player, choice) => {
    s.choices[player] = choice;
  },
  onTimer: (s, _name, ctx) => {
    ++s.round;
    s.choices = {};
    if (s.round <= s.rounds) ctx.setTimer("round", 1000);
  },
  view: (s, viewer) => ({ round: s.round, chosen: Object.keys(s.choices), mine: viewer ? (s.choices[viewer] ?? null) : null }),
  result: (s) => (s.round > s.rounds ? { winners: [], reason: "time" } : null),
});

/** A move that others may block out of turn before it takes effect. */
const reactions = defineGame({
  id: "reactions",
  name: "Reactions",
  minPlayers: 3,
  maxPlayers: 3,
  defaultConfig: {},
  config: any<object>(),
  action: any<"claim" | "block" | "pass">(),
  setup: ({ players }) => ({ players: [...players], turn: 0, waiting: null as PlayerId[] | null, log: [] as string[] }),
  activePlayers: (s) => s.waiting ?? [s.players[s.turn % 3]!],
  act: (s, player, action) => {
    if ((action === "claim") === (s.waiting !== null)) throw new RuleError("Not now");
    if (action === "claim") {
      s.waiting = s.players.filter((id) => id !== player);
      return;
    }
    s.waiting = action === "block" ? [] : s.waiting!.filter((id) => id !== player);
    if (s.waiting.length === 0) {
      s.log.push(action === "block" ? `blocked by ${player}` : "allowed");
      s.waiting = null;
      ++s.turn;
    }
  },
  view: (s) => ({ log: s.log }),
  visibleActive: () => [],
  result: (s) => (s.log.length === 3 ? { winners: ["a"] } : null),
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("ordinary turns", () => {
  const start = () => new GameSession(cards, { players: ["a", "b"], config: {}, random: seededRandom(1) });

  it("only lets the current player move", () => {
    const game = start();
    expect(() => game.act("b", game.snapshot("b").view.hand[0])).toThrow("not your turn");
    game.act("a", game.snapshot("a").view.hand[0]);
    expect(game.snapshot("b").canAct).toBe(true);
    expect(game.snapshot("a").canAct).toBe(false);
  });

  it("hides hands from opponents and spectators", () => {
    const game = start();
    expect(game.snapshot("a").view.hand).toHaveLength(2);
    expect(game.snapshot("a").view.hand).not.toEqual(game.snapshot("b").view.hand);
    expect(game.snapshot("someone watching").view.hand).toEqual([]);
  });

  it("undoes everything an illegal move changed", () => {
    const game = start();
    const before = game.snapshot("a");
    expect(() => game.act("a", 99)).toThrow("do not have that card");
    expect(() => game.act("a", "nonsense")).toThrow("not a valid move");
    expect(game.snapshot("a")).toEqual(before);
  });

  it("plays to the end and then refuses moves", () => {
    const game = start();
    for (const id of ["a", "b", "a", "b"]) game.act(id, game.snapshot(id).view.hand[0]);
    expect(game.result).toEqual({ winners: ["a"] });
    expect(game.snapshot("a").active).toEqual([]);
    expect(() => game.act("a", 1)).toThrow("game is over");
  });

  it("carries on when the current player leaves", () => {
    const game = new GameSession(cards, { players: ["a", "b", "c"], config: {} });
    expect(game.leave("a")).toBe(true);
    expect(game.snapshot("b").active).toEqual(["b"]);
  });

  it("checks the number of players", () => {
    expect(() => new GameSession(cards, { players: ["a"], config: {} })).toThrow("2 to 4 players");
  });

  it("rejects a move made for an earlier turn", () => {
    const game = start();
    const { stamp, view } = game.snapshot("a");
    game.act("a", view.hand[0], stamp);
    game.act("b", game.snapshot("b").view.hand[0]);
    expect(() => game.act("a", view.hand[1], stamp)).toThrow("Too late");
    game.act("a", view.hand[1], game.snapshot("a").stamp);
  });
});

describe("simultaneous secret choices", () => {
  const start = (onChange = () => {}) =>
    new GameSession(secret, { players: ["a", "b"], config: { rounds: 2 }, onChange });

  it("shows who has chosen but not what", () => {
    const game = start();
    game.act("a", "rock");
    game.act("b", "paper");
    game.act("a", "scissors");
    expect(game.snapshot("a").view).toEqual({ round: 1, chosen: ["a", "b"], mine: "scissors" });
    expect(game.snapshot(null).view.mine).toBeNull();
  });

  it("moves on when time runs out, and finishes", () => {
    const onChange = vi.fn();
    const game = start(onChange);
    vi.advanceTimersByTime(1000);
    expect(game.snapshot("a").view.round).toBe(2);
    expect(game.snapshot("a").timers).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(game.result?.reason).toBe("time");
    expect(game.snapshot("a").timers).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not show timers that nobody has to hurry for", () => {
    const shown = new GameSession(secret, { players: ["a", "b"], config: { rounds: 2 } }).snapshot("a").timers;
    expect(shown).toHaveLength(1);
    const quiet = new GameSession({ ...secret, quietTimers: [shown[0]!.name] }, { players: ["a", "b"], config: { rounds: 2 } });
    expect(quiet.snapshot("a").timers).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(quiet.snapshot("a").view.round).toBe(2);
  });

  it("takes what is never late, also after the previous round", () => {
    const game = new GameSession({ ...secret, timeless: (action) => action === "paper" }, { players: ["a", "b"], config: { rounds: 2 } });
    const { stamp } = game.snapshot("a");
    vi.advanceTimersByTime(1000);
    expect(() => game.act("a", "rock", stamp)).toThrow("Too late");
    game.act("a", "paper", stamp);
    expect(game.snapshot("a").view.mine).toBe("paper");
  });

  it("rejects a choice meant for the previous round", () => {
    const game = start();
    const { stamp } = game.snapshot("a");
    vi.advanceTimersByTime(1000);
    expect(() => game.act("a", "rock", stamp)).toThrow("Too late");
  });
});

it("supports reacting out of turn", () => {
  const game = new GameSession(reactions, { players: ["a", "b", "c"], config: {} });
  game.act("a", "claim");
  expect(() => game.act("a", "pass")).toThrow("not your turn");
  game.act("c", "pass");
  game.act("b", "pass");
  game.act("b", "claim");
  game.act("a", "block");
  expect(game.snapshot("a").view.log).toEqual(["allowed", "blocked by a"]);
  expect(game.snapshot("a").active).toEqual([]); // hidden by visibleActive
  expect(game.snapshot("c").canAct).toBe(true);
});

describe("mistakes in a game's rules", () => {
  it("catches a game nobody can continue", () => {
    const stuck = { ...cards, activePlayers: () => [] };
    expect(() => new GameSession(stuck, { players: ["a", "b"], config: {} })).toThrow("stuck");
  });

  it("catches views that would be damaged on the way to the browser", () => {
    const broken = { ...cards, view: (s: any) => ({ hands: s.hands }) as any };
    expect(() => new GameSession(broken, { players: ["a", "b"], config: {} })).toThrow("view.hands cannot be sent");
  });

  it("reports a crash inside a timer and stops", () => {
    const onCrash = vi.fn();
    const broken = { ...secret, onTimer: () => { throw new Error("oops"); } };
    const game = new GameSession(broken, { players: ["a", "b"], config: { rounds: 1 }, onCrash });
    vi.advanceTimersByTime(1000);
    expect(onCrash).toHaveBeenCalledOnce();
    expect(() => game.act("a", "x")).toThrow(RuleError);
  });
});

it("shuffles fairly and repeats with the same seed", () => {
  expect(seededRandom(5).shuffle([1, 2, 3, 4, 5])).toEqual(seededRandom(5).shuffle([1, 2, 3, 4, 5]));
  const random = seededRandom(7);
  const firsts = [0, 0, 0];
  for (let i = 0; i < 9000; ++i) ++firsts[random.shuffle([0, 1, 2])[0]!]!;
  for (const count of firsts) expect(Math.abs(count - 3000)).toBeLessThan(200);
});
