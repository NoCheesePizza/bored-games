import { decide, GameSession, seededRandom, type PlayerId } from "@bored/engine";
import { expect, it } from "vitest";
import { lostcitiesWithBots as game } from "../src/bots.js";
import type { View } from "../src/rules.js";

const level = (id: string) => game.bots!.find((bot) => bot.id === id)!;

/** Plays a whole game through the real session. */
function play(ids: string[], seed: number, { descending = false, crossings = 5 } = {}) {
  const random = seededRandom(seed);
  const config = { descending, crossings };
  const players = ids.map((_, i) => `p${i}`);
  const session = new GameSession(game, { players, config, random });
  for (let moves = 0; !session.result; ++moves) {
    if (moves > 1500) throw new Error("The bots never finished");
    const me = session.snapshot(null).active[0]!;
    const view = session.snapshot(me).view as View;
    session.act(me, decide(level(ids[players.indexOf(me)]!), { me, view, config, random }));
  }
  return session.result!;
}

const wins = (ids: string[], seeds: number, options = {}) => {
  const won = new Map<PlayerId, number>();
  for (let seed = 0; seed < seeds; ++seed) for (const id of play(ids, seed, options).winners) won.set(id, (won.get(id) ?? 0) + 1);
  return ids.map((_, i) => won.get(`p${i}`) ?? 0);
};

it.each([2, 3, 4])("plays legal games with %i players", (count) => {
  for (const descending of [false, true]) {
    play(["easy", "medium", "easy", "medium"].slice(0, count), count, { descending });
  }
  for (const crossings of [1, 5 * count]) play(Array(count).fill("medium"), count, { crossings });
}, 60_000);

it("plays better on medium than on easy", () => {
  const [easy, medium] = wins(["easy", "medium"], 20);
  expect(medium).toBeGreaterThan(easy! * 2);
}, 60_000);

it("gets explorers over bridges instead of leaving them on every path", () => {
  const random = seededRandom(3);
  const config = { descending: false, crossings: 5 };
  let crossings = 0;
  let stuck = 0;
  for (let round = 0; round < 10; ++round) {
    const session = new GameSession(game, { players: ["a", "b"], config, random });
    while (!session.result) {
      const me = session.snapshot(null).active[0]!;
      session.act(me, decide(level("medium"), { me, view: session.snapshot(me).view as View, config, random }));
    }
    const view = session.snapshot(null).view as View;
    crossings += view.crossings.length;
    stuck += view.explorers.filter((e) => e.color && e.stone <= 3).length;
  }
  // On average for both players together.
  expect(crossings / 10).toBeGreaterThan(2);
  expect(stuck / 10).toBeLessThan(6);
}, 60_000);

it("thinks ahead on hard, and stops when it has to hurry", () => {
  play(["hard", "medium"], 1);
  const session = new GameSession(game, { players: ["a", "b"], config: game.defaultConfig, random: seededRandom(1) });
  const me = session.snapshot(null).active[0]!;
  const seat = { me, view: session.snapshot(me).view as View, config: game.defaultConfig, random: seededRandom(1), hurry: true };
  const { done, value } = level("hard").choose(seat).next();
  expect(done).toBe(true);
  session.act(me, value);
}, 60_000);
