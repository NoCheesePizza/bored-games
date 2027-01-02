import { decide, GameSession, seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { hexholmWithBots as game } from "../src/bots.js";
import { GOODS } from "../src/map.js";
import { emptyBag, type View } from "../src/rules.js";
import { level, play } from "./play.js";

it("does better on hard than on easy", () => {
  let won = 0;
  // Each seat in turn, and an even share would be 6 of 24.
  for (let seed = 0; seed < 24; ++seed) won += Number(play(Array.from({ length: 4 }, (_, i) => (i === seed % 4 ? "hard" : "easy")), seed).winner === seed % 4);
  expect(won).toBeGreaterThan(9);
}, 60_000);

it("always takes a gift", () => {
  const session = new GameSession(game, { players: ["a", "b", "c"], config: { goal: 10 }, random: seededRandom(3) });
  const view = () => session.snapshot(null).view as View;
  const move = (me: string) => session.act(me, decide(level("easy"), { me, view: session.snapshot(me).view as View, config: { goal: 10 }, random: seededRandom(1) }));
  while (view().phase.name !== "build") move(session.snapshot(null).active[0]!);
  const me = view().actor;
  const mine = (session.snapshot(me).view as View).seats[me]!.goods!;
  const good = GOODS.find((name) => mine[name] > 0)!;
  session.act(me, { type: "offer", give: { ...emptyBag(), [good]: 1 }, want: emptyBag() });
  for (const other of view().order.filter((id) => id !== me)) {
    for (const { id } of game.bots!) {
      const answer = decide(level(id), { me: other, view: session.snapshot(other).view as View, config: { goal: 10 }, random: seededRandom(1) });
      expect(answer).toMatchObject({ type: "answer", yes: true });
    }
  }
});

it("answers at once when it has to hurry", () => {
  const session = new GameSession(game, { players: ["a", "b", "c"], config: { goal: 10 }, random: seededRandom(1) });
  while ((session.snapshot(null).view as View).phase.name === "start") session.act(session.snapshot(null).active[0]!, { type: "roll" });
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
