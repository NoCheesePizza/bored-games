import { seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { nian } from "../src/rules.js";
import { level, play, wins } from "./play.js";

it.each([2, 3, 4, 5])("plays legal games with %i players", (count) => {
  for (let seed = 0; seed < 4; ++seed) play(["easy", "medium", "easy", "medium", "medium"].slice(0, count), seed);
}, 60_000);

it("plays better on medium than on easy", () => {
  const [easy, medium] = wins(["easy", "medium"], 30);
  expect(medium).toBeGreaterThan(easy! * 1.5);
}, 60_000);

it("thinks ahead on hard", () => {
  const [medium, hard] = wins(["medium", "hard"], 4);
  expect(hard).toBeGreaterThan(medium!);
}, 60_000);

it("stops thinking when it has to hurry", () => {
  const state = nian.setup({ players: ["a", "b"], config: nian.defaultConfig, random: seededRandom(1), now: 0, team: () => null, setTimer: () => {}, clearTimer: () => {}, remembered: [], gamesPlayed: 0 });
  const { done } = level("hard").choose({ me: "a", view: nian.view(state, "a"), config: nian.defaultConfig, random: seededRandom(1), hurry: true }).next();
  expect(done).toBe(true);
});
