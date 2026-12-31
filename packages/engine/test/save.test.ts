import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decode, defineGame, encode, GameSession, type PlayerId } from "../src/index.js";

const game = defineGame({
  id: "g",
  name: "G",
  minPlayers: 1,
  maxPlayers: 4,
  defaultConfig: {},
  config: { parse: (input) => input as object },
  action: { parse: (input) => input as string },
  setup: (ctx) => {
    ctx.setTimer("turn", 60_000);
    return { players: [...ctx.players], seen: new Map<PlayerId, Set<string>>(), offline: [] as string[], skipped: 0 };
  },
  activePlayers: (s) => s.players,
  act: (s, player, word) => void s.seen.set(player, new Set([...(s.seen.get(player) ?? []), word])),
  onTimer: (s) => void ++s.skipped,
  onPresence: (s, player, connected) => {
    s.offline = s.offline.filter((id) => id !== player);
    if (!connected) s.offline.push(player);
  },
  view: (s) => ({ words: [...s.seen].map(([id, words]) => [id, ...words]), offline: s.offline, skipped: s.skipped }),
  result: (s) => (s.skipped ? { winners: [] } : null),
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("encodes everything state may contain", () => {
  const value = {
    map: new Map<unknown, unknown>([["a", new Set([1, 2])], [{ x: 1 }, undefined]]),
    list: [undefined, null, Infinity, -1.5, "text"],
    $: "a key that looks special",
    nested: { $: { v: 1 } },
  };
  expect(decode(encode(value))).toEqual(value);
  expect(() => encode({ when: new Date() })).toThrow("state.when cannot be saved");
});

it("carries on from a save as if nothing happened", () => {
  const first = new GameSession(game, { players: ["a", "b"], config: {} });
  first.act("a", "x");
  vi.advanceTimersByTime(20_000);
  const save = JSON.parse(JSON.stringify(first.save()));
  const { stamp, view } = first.snapshot("a");
  first.dispose();
  const stoppedAt = Date.now();
  vi.advanceTimersByTime(3_600_000); // an hour later

  const second = GameSession.restore(game, save, stoppedAt);
  expect(second.snapshot("a").view).toEqual(view);
  expect(second.snapshot("a").timers[0]!.pausedMsLeft).toBe(40_000);
  expect(() => second.act("a", "y")).toThrow("paused");
  vi.advanceTimersByTime(100_000);
  expect(second.snapshot("a").view.skipped).toBe(0);

  second.unpause();
  second.act("a", "y", stamp); // a move prepared before the crash still counts
  vi.advanceTimersByTime(39_999);
  expect(second.result).toBeNull();
  vi.advanceTimersByTime(1);
  expect(second.result).not.toBeNull();
});

it("gives a little time back if the clock had almost run out", () => {
  const first = new GameSession(game, { players: ["a"], config: {} });
  vi.advanceTimersByTime(59_999);
  const second = GameSession.restore(game, first.save(), Date.now());
  expect(second.snapshot("a").timers[0]!.pausedMsLeft).toBe(5000);
});

it("tells the rules who is offline only once it resumes", () => {
  const session = new GameSession(game, { players: ["a", "b"], config: {} });
  session.pause();
  session.setConnected("a", false);
  session.setConnected("b", false);
  session.setConnected("b", true);
  expect(session.snapshot(null).view.offline).toEqual([]);
  session.unpause();
  expect(session.snapshot(null).view.offline).toEqual(["a"]);
});
