import { GameSession, seededRandom } from "@bored/engine";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { problem, type Sheet } from "../src/answers.js";
import { CATEGORIES, WORDS } from "../src/bank.js";
import { categoriesInPlay } from "../src/pool.js";
import { scattergories, taskOf, type Action, type Config } from "../src/rules.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function begin(config: Partial<Config> = {}, remembered: string[] = [], players = ["a", "b", "c"], gamesPlayed = 1, teams?: Record<string, number>) {
  const game = new GameSession(scattergories, {
    players,
    config: { ...scattergories.defaultConfig, questions: 2, letters: ["S"], ...config },
    remembered,
    gamesPlayed,
    ...(teams && { team: (id: string) => teams[id]! }),
    random: seededRandom(1),
  });
  const view = (id: string | null = null) => game.snapshot(id).view;
  return {
    game,
    view,
    /** Runs out the clock for writing. */
    timeUp: () => {
      vi.advanceTimersByTime(600_000 + 2500);
    },
    write: (id: string, answers: string[], done = false, editing: number | null = null) =>
      game.act(id, { type: "write", answers: Object.fromEntries(Object.entries(answers)), editing, done } satisfies Action),
    vote: (id: string, text: string, vote: number) => {
      const { question, entries } = view();
      const entry = entries.findIndex((e) => e.text === text);
      game.act(id, { type: "vote", question, entry, vote } satisfies Action);
    },
    next: (id = "a") => {
      game.act(id, { type: "next", question: view().question } satisfies Action);
    },
  };
}

it("scores answers that others like", () => {
  const { game, view, write, timeUp, vote, next } = begin();
  write("a", ["Snake", "Sun"]);
  write("b", ["Seal", ""]);
  write("c", ["", "Sand"], true);
  expect(view().phase).toBe("write"); // it always takes until time is up
  timeUp();
  expect(view().phase).toBe("vote");
  expect(view().entries.map((e) => e.text).sort()).toEqual(["Seal", "Snake"]);

  vote("b", "Snake", 2);
  vote("c", "Snake", -1);
  vote("a", "Seal", 1);
  expect(game.snapshot(null).active).toEqual(["c"]); // still has to vote for Seal
  vote("c", "Seal", -1);
  expect(() => vote("a", "Snake", 2)).toThrow("your own");
  next();
  expect(view().points).toEqual({ a: 1, b: 0, c: 0 });
  vote("a", "Sand", 1);
  vote("b", "Sun", 1);
  next("b");
  expect(game.result).toBeNull(); // first a look back
  expect(view().best.map((e) => e.text).sort()).toEqual(["Sand", "Snake", "Sun"]);
  next();
  expect(game.result).toEqual({ winners: ["a"], scores: { a: 2, b: 0, c: 1 } });
});

it("shows who has written something on which line, but not what", () => {
  const { view, write, timeUp } = begin();
  write("a", ["", "Sun"]);
  expect(view("b").filled).toEqual({ a: [false, true], b: [false, false], c: [false, false] });
  expect(JSON.stringify(view("b"))).not.toContain("Sun\"");
  timeUp();
  expect(view("b").filled).toBeNull();
});

it("looks back at the answers people liked most, best first", () => {
  const { game, view, write, timeUp, vote, next } = begin({ questions: 1, showNames: false });
  write("a", ["Snake"]);
  write("b", ["Seal"]);
  write("c", ["Sofa"]);
  timeUp();
  vote("a", "Seal", 2);
  vote("c", "Seal", 2);
  vote("b", "Snake", 1);
  vote("a", "Sofa", -2);
  const { question } = view();
  next();
  // Somebody else pressed it at the same moment.
  game.act("b", { type: "next", question } satisfies Action);
  expect(view().phase).toBe("best");
  expect(view("a").best).toMatchObject([
    { text: "Seal", score: 4, votes: [2, 2], players: null },
    { text: "Snake", score: 1, players: ["a"] },
  ]);
  next();
  expect(game.result).toMatchObject({ winners: ["a", "b"] });
});

it("has no winner when nobody scores", () => {
  const { game, timeUp, next } = begin({}, [], ["a", "b"]);
  timeUp();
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

it("does not wait once everyone's last letters are in", () => {
  const { view, write } = begin({ seconds: 60 });
  vi.advanceTimersByTime(60_000);
  for (const id of ["a", "b", "c"]) write(id, ["Snake"], true);
  expect(view().phase).toBe("vote");
});

it("ignores messages that arrive after everyone moved on", () => {
  const { game, view, write, timeUp, next } = begin();
  for (const id of ["a", "b", "c"]) write(id, ["Snake"]);
  timeUp();
  const late = { question: 0 };
  next();
  game.act("b", { type: "next", ...late });
  game.act("b", { type: "vote", ...late, entry: 0, vote: 2 });
  game.act("b", { type: "write", answers: { 0: "Sock" }, editing: null, done: true });
  expect(view()).toMatchObject({ phase: "vote", question: 1, entries: [] });
});

it("keeps answers private while writing, and names private if asked", () => {
  const { game, view, write, timeUp } = begin({ showNames: false });
  write("a", ["Secret"], false);
  for (const viewer of ["b", null]) expect(JSON.stringify(game.snapshot(viewer))).not.toContain("Secret");
  for (const id of ["a", "b", "c"]) write(id, ["Secret"]);
  timeUp();
  expect(view("a").entries.flatMap((e) => e.players ?? [])).toEqual(["a"]);
  expect(view().entries.every((e) => e.players === null)).toBe(true);
});

it("carries on when someone leaves, and lets someone take over a player's answers, votes and points", () => {
  const { game, view, write, timeUp, vote, next } = begin();
  write("a", ["Snake"]);
  write("b", ["Seal"]);
  game.leave("c");
  timeUp();
  expect(view().phase).toBe("vote");
  vote("b", "Snake", 1);
  game.replacePlayer("a", "d");
  expect(view("d").entries.find((e) => e.mine)).toMatchObject({ text: "Snake", players: ["d"] });
  expect(JSON.stringify(game.save())).not.toContain('"a"');
  next("d");
  expect(view().points).toEqual({ d: 1, b: 0 });
});

it("changes the task every third game, and does not bring a letter straight back", () => {
  let remembered: string[] = [];
  const sheets = Array.from({ length: 12 }, (_, played) => {
    const { game, view } = begin({ letters: scattergories.defaultConfig.letters }, remembered, ["a", "b"], played);
    remembered = [...remembered, ...game.remember];
    return view().sheet;
  });
  expect(sheets.slice(0, 4).map((s) => s.task)).toEqual(["starts", "starts", "inside", "starts"]);
  for (let i = 0; i + 7 <= 12; ++i) expect(new Set(sheets.slice(i, i + 7).map((s) => s.letter)).size).toBe(7);
  expect(new Set(sheets.flatMap((s) => s.questions)).size).toBe(24);
});

it("only uses letters that are on, and takes turns between them", () => {
  let remembered: string[] = [];
  const letters = Array.from({ length: 8 }, (_, played) => {
    const { game, view } = begin({ letters: ["B", "Q"] }, remembered, ["a", "b"], played);
    remembered = [...remembered, ...game.remember];
    return view().sheet.letter;
  });
  expect(letters.join("")).toMatch(/^(BQ){4}$|^(QB){4}$/);
  expect(begin({ letters: ["Z"] }, ["letter:Z"]).view().sheet.letter).toBe("Z");
});

it("prefers questions these players have not had, then the oldest", () => {
  const always = CATEGORIES.slice(0, 6).map(([text]) => text);
  const topicsOff = [...new Set(CATEGORIES.flatMap(([, ...topics]) => topics)), "Everything else"];
  const config = { questions: 3, always, topicsOff };
  const had = (remembered: string[] = []) => begin(config, remembered).game.remember.filter((id) => !id.includes(":"));
  const first = had();
  const second = had(first);
  expect(new Set([...first, ...second]).size).toBe(6);
  expect(had([...first, ...second]).sort()).toEqual([...first].sort());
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

const inTeams = (teams: Record<string, number>, config: Partial<Config> = {}) =>
  begin({ teams: true, ...config }, [], Object.keys(teams), 1, teams);

it("lets teammates share a sheet, but not see other teams'", () => {
  const { game, view, write } = inTeams({ a: 0, b: 0, c: 1, d: 2 });
  write("a", ["Snake"], false, 0);
  expect(view("b")).toMatchObject({ team: ["a", "b"], answers: ["Snake", ""], editing: [{ player: "a", question: 0 }] });
  expect(view("a").editing).toEqual([]);
  for (const id of ["c", null]) expect(JSON.stringify(game.snapshot(id))).not.toMatch(/Snake|"question":0,"player"|"player":"a"/);

  write("b", ["Seal", "Sun"], false, 0); // a is on the first one
  expect(view("a")).toMatchObject({ answers: ["Snake", "Sun"], editing: [] });
  write("a", [], false, 1);
  write("b", ["Seal"], false, 0);
  expect(view("a").answers).toEqual(["Seal", "Sun"]);
});

it("frees a question when its player disconnects or leaves", () => {
  const { game, view, write } = inTeams({ a: 0, b: 0, c: 1 });
  write("a", [], false, 0);
  game.setConnected("a", false);
  expect(view("b").editing).toEqual([]);
  game.setConnected("a", true);
  write("a", [], false, 1);
  game.leave("a");
  expect(view("b").editing).toEqual([]);
});

it("counts what a teammate was halfway through when time ran out", () => {
  const { view, write } = inTeams({ a: 0, b: 0, c: 1 }, { seconds: 60 });
  write("a", ["Sna"], false, 0);
  vi.advanceTimersByTime(60_000);
  write("b", ["Seal"]); // too late to take it over
  write("a", ["Snak"]);
  vi.advanceTimersByTime(2500);
  expect(view().entries).toMatchObject([{ text: "Snak", players: ["a", "b"], voters: 1 }]);
});

it("gives the whole team its points, and lets only other teams vote", () => {
  const { game, view, write, timeUp, vote, next } = inTeams({ a: 0, b: 0, c: 1 }, { questions: 1 });
  write("a", ["Snake"]);
  timeUp();
  expect(view("b").entries[0]!.mine).toBe(true);
  expect(() => vote("b", "Snake", 2)).toThrow("your own");
  expect(game.snapshot(null).active).toEqual(["c"]);
  vote("c", "Snake", 1);
  next();
  next();
  expect(game.result).toEqual({ winners: ["a", "b"], scores: { a: 1, b: 1, c: 0 } });
});

it("needs at least two teams", () => {
  expect(() => inTeams({ a: 1, b: 1 })).toThrow("at least two");
});

it("takes turns between the two rules as the host says, starting with the letter first", () => {
  const rounds = (mix: Config["mix"]) => Array.from({ length: 6 }, (_, round) => taskOf(mix, round)[0]).join("");
  expect([rounds("2:1"), rounds("1:1"), rounds("1:2"), rounds("5:1")]).toEqual(["ssissi", "sisisi", "siisii", "sssssi"]);
  for (const rule of ["starts", "inside"] as const) {
    for (const round of [0, 1, 2, 3]) expect(begin({ rule }, [], ["a", "b"], round).view("a").sheet.task).toBe(rule);
  }
});
