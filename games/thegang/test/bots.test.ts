import { decide, GameSession, seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { thegangWithBots as game } from "../src/bots.js";
import type { Action, Mode, View } from "../src/rules.js";

const level = (id: string) => game.bots!.find((bot) => bot.id === id)!;

/** Lets a team play through the real session, everyone in turn, until the game or this many heists are over. */
function play(ids: string[], seed: number, mode: Mode, heists = Infinity) {
  const random = seededRandom(seed);
  const config = { mode };
  const players = ids.map((_, i) => `p${i}`);
  const session = new GameSession(game, { players, config, random });
  const done = { success: 0, heists: 0, jobs: new Set<string>(), actions: new Set<string>() };
  for (let turn = 0, idle = 0; !session.result && done.heists < heists; ++turn) {
    const me = players[turn % players.length]!;
    const { view: whole, active } = session.snapshot(null);
    const { outcome, heist, phase, challenges, permanent, specialist } = whole as View;
    if (outcome && heist > done.heists) {
      done.heists = heist;
      done.success += Number(outcome.success);
    }
    for (const id of [...challenges, permanent]) done.jobs.add(`c${id}`);
    done.jobs.add(`s${specialist}`);
    const view = session.snapshot(me).view as View;
    const action = active.includes(me) ? (decide(level(ids[turn % ids.length]!), { me, view, config, random }) as Action | null) : null;
    idle = action ? 0 : idle + 1;
    // If nobody wants to do anything, a room with these bots would be stuck.
    if (idle > 3 * players.length || turn > 20_000) throw new Error(`Stuck in ${phase}`);
    if (action) {
      done.actions.add(action.type);
      session.act(me, action);
    }
  }
  return done;
}

it.each([
  ["basic", 6],
  ["advanced", 3],
  ["professional", 4],
  ["master", 5],
] as const)("finishes whole games in %s mode with %i players", (mode, count) => {
  for (let seed = 0; seed < 3; ++seed) play(Array.from({ length: count }, (_, i) => ["easy", "medium", "hard"][(i + seed) % 3]!), seed, mode);
}, 60_000);

it("does better on medium than on easy", () => {
  const rate = (id: string) => {
    let total = 0;
    for (let seed = 0; seed < 25; ++seed) total += play([id, id, id, id], seed, "basic", 1).success;
    return total;
  };
  expect(rate("medium")).toBeGreaterThan(rate("easy") * 1.3);
}, 60_000);

it.each(["easy", "medium", "hard"])("makes room for a person on %s, and sorts itself out again", (id) => {
  const config = { mode: "basic" as const };
  const done = { cases: 0, settled: 0 };
  for (let seed = 0; seed < 20; ++seed) {
    const random = seededRandom(seed);
    const session = new GameSession(game, { players: ["person", "b", "c", "d"], config, random });
    const chips = () => (session.snapshot(null).view as View).chips[0]!;
    const settle = () => {
      for (let turn = 0, idle = 0; idle < 9; ++turn) {
        const me = ["b", "c", "d"][turn % 3]!;
        const { view } = session.snapshot(me);
        const action = (view as View).ready.includes(me) ? null : (decide(level(id), { me, view, config, random }) as Action | null);
        idle = action ? 0 : idle + 1;
        if (turn > 400) throw new Error("They never sit still");
        if (action) session.act(me, action);
      }
    };
    settle();
    const before = [...chips()];
    // The chip of whoever says they are the strongest.
    const stars = before.findLastIndex((owner) => owner !== null) + 1;
    session.act("person", { type: "take", stars });
    settle();
    // If somebody took it back, the person takes what is left.
    if (chips().includes(null)) {
      session.act("person", { type: "take", stars: chips().indexOf(null) + 1 });
      settle();
    }
    expect(new Set(chips()).size).toBe(4);
    // Whoever had the best chip should push the others down, not settle for the worst.
    if (stars === 4 && before[0] === null) {
      ++done.cases;
      done.settled += Number(chips()[0] === before[3]);
    }
  }
  expect(done.cases).toBeGreaterThan(2);
  expect(done.settled).toBeLessThan(done.cases / 2);
}, 60_000);

it("answers at once when it has to hurry", () => {
  const session = new GameSession(game, { players: ["a", "b", "c"], config: { mode: "basic" }, random: seededRandom(1) });
  const thinking = level("hard").choose({ me: "a", view: session.snapshot("a").view as View, config: { mode: "basic" }, random: seededRandom(1), hurry: true });
  let steps = 0;
  let step = thinking.next();
  while (!step.done) {
    step = thinking.next();
    ++steps;
  }
  expect(steps).toBeLessThan(15);
  session.act("a", step.value);
});
