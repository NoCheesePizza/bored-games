import { GameSession, seededRandom } from "@bored/engine";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { problem, type Sheet } from "../src/answers.js";
import { CATEGORIES, WORDS } from "../src/bank.js";
import { categoriesInPlay } from "../src/pool.js";
import { scattergories, type Action, type Config } from "../src/rules.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function begin(config: Partial<Config> = {}, remembered: string[] = [], players = ["a", "b", "c"]) {
  const game = new GameSession(scattergories, {
    players,
    config: { ...scattergories.defaultConfig, questions: 2, letter: "S", ...config },
    remembered,
    random: seededRandom(1),
  });
  const view = (id: string | null = null) => game.snapshot(id).view;
  return {
    game,
    view,
    write: (id: string, answers: string[], done = true) =>
      game.act(id, { type: "write", round: view().round, answers, done } satisfies Action),
    vote: (id: string, text: string, vote: number) => {
      const { round, question, entries } = view();
      const entry = entries.findIndex((e) => e.text === text);
      game.act(id, { type: "vote", round, question, entry, vote } satisfies Action);
    },
    next: (id = "a") => {
      const { round, question } = view();
      game.act(id, { type: "next", round, question } satisfies Action);
    },
  };
}

it("scores answers that others like, and adds up the rounds", () => {
  const { game, view, write, vote, next } = begin({ rounds: 2 });
  write("a", ["Snake", "Sun"]);
  write("b", ["Seal", ""]);
  expect(view().phase).toBe("write");
  write("c", ["", "Sand"]);
  expect(view().phase).toBe("vote");
  expect(view().entries.map((e) => e.text).sort()).toEqual(["Seal", "Snake"]);

  vote("b", "Snake", 2);
  vote("c", "Snake", -1);
  vote("a", "Seal", 1);
  expect(game.snapshot(null).active).toEqual(["c"]); // still has to vote for Seal
  vote("c", "Seal", -1);
  expect(() => vote("a", "Snake", 2)).toThrow("your own");
  next();
  expect(view().totals).toEqual({ a: 1, b: 0, c: 0 });
  next();
  expect(view().phase).toBe("scores");
  next("b");
  expect(view()).toMatchObject({ phase: "write", round: 1, entries: [], myAnswers: [] });

  write("a", []);
  write("b", ["Soup", "Salt"]);
  write("c", []);
  vote("a", "Soup", 1);
  next();
  vote("a", "Salt", 1);
  next();
  expect(game.result).toEqual({ winners: ["b"], scores: { a: 1, b: 2, c: 0 } });
});

it("has no winner when nobody scores", () => {
  const { game, write, next } = begin({ rounds: 1 }, [], ["a", "b"]);
  write("a", []);
  write("b", []);
  next();
  next();
  expect(game.result).toMatchObject({ winners: [] });
});

it("uses drafts when time runs out, and waits for the last few letters", () => {
  const { view, write } = begin({ seconds: 60 });
  write("a", ["Sna"], false);
  write("b", ["Seal"], false);
  vi.advanceTimersByTime(60_000);
  expect(view().phase).toBe("collect");
  write("a", ["Snake"]);
  expect(view().phase).toBe("collect");
  vi.advanceTimersByTime(2500);
  expect(view().phase).toBe("vote");
  expect(view().entries.map((e) => e.text).sort()).toEqual(["Seal", "Snake"]);
});

it("ignores messages that arrive after everyone moved on", () => {
  const { game, view, write, next } = begin();
  for (const id of ["a", "b", "c"]) write(id, ["Snake"]);
  const late = { round: 0, question: 0 };
  next();
  game.act("b", { type: "next", ...late });
  game.act("b", { type: "vote", ...late, entry: 0, vote: 2 });
  game.act("b", { type: "write", round: 0, answers: ["Sock"], done: true });
  expect(view()).toMatchObject({ phase: "vote", question: 1, entries: [] });
});

it("keeps answers private while writing, and names private if asked", () => {
  const { game, view, write } = begin({ showNames: false });
  write("a", ["Secret"], false);
  for (const viewer of ["b", null]) expect(JSON.stringify(game.snapshot(viewer))).not.toContain("Secret");
  for (const id of ["a", "b", "c"]) write(id, ["Secret"]);
  expect(view("a").entries.map((e) => e.player).filter(Boolean)).toEqual(["a"]);
  expect(view().entries.every((e) => e.player === null)).toBe(true);
});

it("carries on when someone leaves, and lets them back in with their points", () => {
  const { game, view, write, vote, next } = begin({ rounds: 2 });
  write("a", ["Snake"]);
  write("b", ["Seal"]);
  game.leave("c");
  expect(view().phase).toBe("vote");
  vote("b", "Snake", 1);
  next();
  game.leave("a");
  game.join("a");
  expect(view().totals).toEqual({ a: 1, b: 0 });
});

it("changes the task every third round and never repeats a letter", () => {
  const { game } = begin({ rounds: 10, letter: "any" });
  const { sheets } = JSON.parse(JSON.stringify(scattergories.setup({
    players: ["a"], config: { ...scattergories.defaultConfig, rounds: 10 }, random: seededRandom(3), now: 0,
    remembered: [], setTimer: () => {}, clearTimer: () => {},
  }))) as { sheets: Sheet[] };
  expect(sheets.map((s) => s.task).slice(0, 4)).toEqual(["starts", "starts", "inside", "starts"]);
  expect(new Set(sheets.map((s) => s.letter)).size).toBe(10);
  expect(new Set(sheets.flatMap((s) => s.questions)).size).toBe(120);
  expect(game.remember).toHaveLength(20);
});

it("prefers questions these players have not had, then the oldest", () => {
  const always = CATEGORIES.slice(0, 6).map(([text]) => text);
  const topicsOff = [...new Set(CATEGORIES.flatMap(([, ...topics]) => topics)), "Everything else"];
  const config = { rounds: 1, questions: 3, always, topicsOff };
  const first = begin(config).game.remember;
  const second = begin(config, first).game.remember;
  expect(new Set([...first, ...second]).size).toBe(6);
  expect(begin(config, [...first, ...second]).game.remember.sort()).toEqual([...first].sort());
});

it("chooses categories by topic, with exceptions", () => {
  const all = [["Meat", "Food"], ["Rice", "Food", "Asia"], ["Hot things"]] as [string, ...string[]][];
  const none = { topicsOff: [], topicsNever: [], always: [], never: [] };
  expect(categoriesInPlay(all, none)).toEqual(["Meat", "Rice", "Hot things"]);
  expect(categoriesInPlay(all, { ...none, topicsOff: ["Food"] })).toEqual(["Rice", "Hot things"]);
  expect(categoriesInPlay(all, { ...none, topicsNever: ["Food"], always: ["Meat"] })).toEqual(["Meat", "Hot things"]);
  expect(categoriesInPlay(all, { ...none, topicsOff: ["Everything else"], never: ["Rice"] })).toEqual(["Meat"]);
  expect(() => begin({ kind: "words", never: WORDS })).toThrow("switched off");
});

it("checks answers", () => {
  const check = (task: Sheet["task"], question: string, answer: string, letter = "N") =>
    problem({ task, letter, questions: [question] }, [answer], 0);
  expect(check("starts", "", "  nose")).toBeNull();
  expect(check("starts", "", '"Night"')).toBeNull();
  expect(check("starts", "", "Éclair", "E")).toBeNull();
  expect(check("starts", "", "ant")).toContain("start with N");
  expect(check("inside", "", "ant")).toBeNull();
  expect(check("inside", "", "nut")).toContain("not start");
  expect(check("inside", "", "cat")).toContain("contain N");
  expect(check("added", "pea", "Peanut")).toBeNull();
  expect(check("added", "pea", "green pea")).toBeNull();
  expect(check("added", "pea", "pea")).toContain("before or after");
  expect(check("added", "pea", "pea and nut")).toContain("one word");
  expect(check("added", "pea", "pea pod")).toContain("letter N");
  expect(check("starts", "", "")).toBeNull();

  const sheet: Sheet = { task: "starts", letter: "N", questions: ["x", "y"] };
  expect(problem(sheet, ["Ice", "Night light"], 1)).toBeNull();
  expect(problem(sheet, ["Night light", "night-light"], 0)).toBeNull();
  expect(problem(sheet, ["Night light", "night-light"], 1)).toContain("number 1");
});
