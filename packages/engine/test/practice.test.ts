import { expect, it } from "vitest";
import { z } from "zod";
import { defineGame, defineWalkthrough, Practice, rehearse } from "../src/index.js";

const race = defineGame({
  id: "race",
  name: "Race",
  minPlayers: 2,
  maxPlayers: 2,
  defaultConfig: {},
  config: z.object({}),
  action: z.number(),
  setup: ({ players, setTimer }) => {
    setTimer("hurry", 1000);
    return { players: [...players], turn: 0, steps: 0 };
  },
  activePlayers: (s) => [s.players[s.turn % 2]!],
  act: (s, _player, n) => {
    s.steps += n;
    ++s.turn;
  },
  view: ({ steps }) => ({ steps }),
  result: () => null,
});

const walkthrough = defineWalkthrough({
  rules: race,
  others: [{ id: "bot", name: "Bot" }],
  chapters: () => [
    {
      title: "Steps",
      prepare: (state) => void (state.steps = 10),
      lessons: [
        { title: "Goal", text: "Walk." },
        { title: "Go", text: "Take two steps.", moves: [2], hint: "Two steps!" },
        { title: "Again", text: "Any even number.", first: [{ player: "bot", action: 1 }], allow: (n) => n % 2 === 0, example: () => [4] },
      ],
    },
  ],
});

it("only goes on with the move being taught", () => {
  const practice = new Practice(walkthrough, 0, "me");
  expect(practice.snapshot.timers).toEqual([]);
  expect(practice.snapshot.view).toEqual({ steps: 10 });
  expect(() => practice.act(2)).toThrow("Read this first");
  practice.read();
  expect(() => practice.act(3)).toThrow("Two steps!");
  practice.read();
  expect(practice.at).toBe(1);
  practice.act(2);
  expect(practice.watching).toBe(true);
  expect(() => practice.act(4)).toThrow("Wait");
  practice.playOther();
  expect(practice.snapshot.view).toEqual({ steps: 13 });
  practice.act(6);
  expect(practice.lesson).toBeNull();
});

it("tells which lesson cannot be finished", () => {
  expect(rehearse(walkthrough)).toHaveLength(1);
  const broken = { ...walkthrough, chapters: () => [{ title: "Bad", prepare: () => {}, lessons: [{ title: "Odd", text: "", allow: () => false, example: () => [1] }] }] };
  expect(() => rehearse(broken)).toThrow('Bad, "Odd"');
});
