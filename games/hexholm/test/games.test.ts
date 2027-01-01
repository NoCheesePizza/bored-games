import { expect, it } from "vitest";
import { play } from "./play.js";

it.each([3, 4, 5, 6])("finishes whole games with %i players", (count) => {
  const actions = new Set<string>();
  for (let seed = 0; seed < 3; ++seed) {
    for (const action of play(Array.from({ length: count }, (_, i) => ["easy", "medium", "hard"][(i + seed) % 3]!), seed).actions) actions.add(action);
  }
  expect([...actions]).toEqual(expect.arrayContaining(["roll", "build", "buy", "play", "bandit", "market", "offer", "answer", "trade", "end"]));
}, 60_000);
