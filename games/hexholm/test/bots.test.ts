import { GameSession, seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { hexholmWithBots as game } from "../src/bots.js";
import type { View } from "../src/rules.js";
import { level, play } from "./play.js";

it("does better on hard than on easy", () => {
  let won = 0;
  // Each seat in turn, and an even share would be 6 of 24.
  for (let seed = 0; seed < 24; ++seed) won += Number(play(Array.from({ length: 4 }, (_, i) => (i === seed % 4 ? "hard" : "easy")), seed).winner === seed % 4);
  expect(won).toBeGreaterThan(9);
}, 60_000);

it("answers at once when it has to hurry", () => {
  const session = new GameSession(game, { players: ["a", "b", "c"], config: { goal: 10 }, random: seededRandom(1) });
  const me = session.snapshot(null).active[0]!;
  const thinking = level("hard").choose({ me, view: session.snapshot(me).view as View, config: { goal: 10 }, random: seededRandom(1), hurry: true });
  let steps = 0;
  let step = thinking.next();
  while (!step.done) {
    step = thinking.next();
    ++steps;
  }
  expect(steps).toBeLessThan(15);
  session.act(me, step.value);
});
