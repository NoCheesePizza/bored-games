import { defineGame, RuleError, type PlayerId } from "@bored/engine";
import { z } from "zod";
import { problem, type Sheet, type Task } from "./answers.js";
import { CATEGORIES, WORDS } from "./bank.js";
import { categoriesInPlay, wordsInPlay } from "./pool.js";

/** Letters that few words use are left out, unless someone asks for one. */
const LETTERS: Record<Task, string> = {
  starts: "ABCDEFGHILMNOPRSTUW",
  inside: "ACDEGHILMNOPRSTU",
  added: "ABCDEFGHILMNOPRSTUW",
};
/** How long to wait for everyone's last few letters once time is up. */
const COLLECT_MS = 2500;

const config = z.object({
  kind: z.enum(["categories", "words"]),
  rounds: z.number().int().min(1).max(10),
  questions: z.number().int().min(1).max(24),
  seconds: z.number().int().min(10).max(600),
  letter: z.string().regex(/^(any|[A-Z])$/),
  showNames: z.boolean(),
  /** Topics that add no categories, and topics whose categories are never used. */
  topicsOff: z.array(z.string()),
  topicsNever: z.array(z.string()),
  /** Single categories or words that ignore their topics. */
  always: z.array(z.string()),
  never: z.array(z.string()),
});
export type Config = z.infer<typeof config>;

// Everyone can act the whole time, so late messages say what they were for and are ignored.
const action = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("write"),
    round: z.number(),
    answers: z.array(z.string().max(200)).max(24),
    done: z.boolean(),
  }),
  z.object({
    type: z.literal("vote"),
    round: z.number(),
    question: z.number(),
    entry: z.number().int().min(0),
    vote: z.number().int().min(-2).max(2),
  }),
  z.object({ type: z.literal("next"), round: z.number(), question: z.number() }),
]);
export type Action = z.infer<typeof action>;

interface Entry {
  player: PlayerId;
  text: string;
  votes: Record<PlayerId, number>;
}

interface State {
  players: PlayerId[];
  showNames: boolean;
  sheets: Sheet[];
  round: number;
  phase: "write" | "collect" | "vote" | "scores" | "over";
  /** The question being voted on. */
  question: number;
  answers: Record<PlayerId, string[]>;
  done: PlayerId[];
  /** This round's answers to each question. */
  entries: Entry[][];
  /** Points in each round. */
  points: Record<PlayerId, number>[];
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const scoreOf = (entry: Entry) => sum(Object.values(entry.votes));
const totalOf = (state: State, id: PlayerId) => sum(state.points.map((round) => round[id] ?? 0));
const hasVoted = (entries: Entry[], id: PlayerId) => entries.every((e) => e.player === id || id in e.votes);

/** Short, because browsers keep one for every question their player has had. */
function idOf(question: string): string {
  let hash = 0;
  for (const char of question) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return hash.toString(36);
}

export const scattergories = defineGame({
  id: "scattergories",
  name: "Scattergories",
  minPlayers: 2,
  maxPlayers: 16,
  defaultConfig: {
    kind: "categories",
    rounds: 3,
    questions: 12,
    seconds: 120,
    letter: "any",
    showNames: true,
    topicsOff: [],
    topicsNever: [],
    always: [],
    never: [],
  } as Config,
  config,
  action,

  setup: ({ players, config, random, remembered, setTimer }): State => {
    const pool = config.kind === "words" ? wordsInPlay(WORDS, config) : categoriesInPlay(CATEGORIES, config);
    if (pool.length === 0) throw new RuleError("Every question is switched off. Turn some on in the question bank.");
    // New ones first, then those from longest ago.
    const lastSeen = new Map(remembered.map((id, i) => [id, i]));
    const order = random
      .shuffle(pool)
      .sort((a, b) => (lastSeen.get(idOf(a)) ?? -1) - (lastSeen.get(idOf(b)) ?? -1));

    const perRound = Math.min(config.questions, pool.length);
    const usedLetters: string[] = [];
    const sheets = Array.from({ length: config.rounds }, (_, round): Sheet => {
      const task: Task = config.kind === "words" ? "added" : round % 3 === 2 ? "inside" : "starts";
      const letters = [...LETTERS[task]].filter((l) => !usedLetters.includes(l));
      const letter = config.letter === "any" ? random.pick(letters) : config.letter;
      usedLetters.push(letter);
      // Starts over if there are not enough for the whole game.
      const questions = Array.from({ length: perRound }, (_, i) => order[(round * perRound + i) % order.length]!);
      return { task, letter, questions };
    });

    setTimer("write", config.seconds * 1000);
    return {
      players: [...players],
      showNames: config.showNames,
      sheets,
      round: 0,
      phase: "write",
      question: 0,
      answers: {},
      done: [],
      entries: [],
      points: sheets.map(() => ({})),
    };
  },
  remember: (state) => [...new Set(state.sheets.flatMap((sheet) => sheet.questions.map(idOf)))],

  activePlayers: (state) => state.players,
  /** Who everyone is waiting for. */
  visibleActive: (state) => {
    if (state.phase === "write") return state.players.filter((id) => !state.done.includes(id));
    if (state.phase === "vote") return state.players.filter((id) => !hasVoted(state.entries[state.question]!, id));
    return [];
  },

  act: (state, player, action, ctx) => {
    if (action.round !== state.round) return;
    if (action.type === "write") {
      if (state.phase !== "write" && state.phase !== "collect") return;
      state.answers[player] = action.answers.map((text) => text.trim());
      state.done = state.done.filter((id) => id !== player);
      if (action.done) state.done.push(player);
      stopWritingIfDone(state, ctx);
      return;
    }

    if (action.question !== state.question) return;
    if (action.type === "vote") {
      const entry = state.phase === "vote" ? state.entries[state.question]![action.entry] : undefined;
      if (!entry) return;
      if (entry.player === player) throw new RuleError("You cannot vote for your own answer");
      entry.votes[player] = action.vote;
    } else if (state.phase === "vote") {
      const points = state.points[state.round]!;
      for (const entry of state.entries[state.question]!) {
        if (scoreOf(entry) > 0) points[entry.player] = (points[entry.player] ?? 0) + 1;
      }
      if (state.question + 1 < state.entries.length) ++state.question;
      else state.phase = state.round + 1 < state.sheets.length ? "scores" : "over";
    } else if (state.phase === "scores") {
      ++state.round;
      state.phase = "write";
      state.question = 0;
      state.answers = {};
      state.done = [];
      state.entries = [];
      ctx.setTimer("write", ctx.config.seconds * 1000);
    }
  },

  onTimer: (state, name, ctx) => {
    if (name === "write") {
      state.phase = "collect";
      state.done = [];
      ctx.setTimer("_collect", COLLECT_MS);
    } else {
      startVoting(state, ctx);
    }
  },

  onJoin: (state, player) => void state.players.push(player),
  onLeave: (state, player, ctx) => {
    state.players = state.players.filter((id) => id !== player);
    state.done = state.done.filter((id) => id !== player);
    for (const entry of state.entries.flat()) delete entry.votes[player];
    if (state.phase === "write" || state.phase === "collect") stopWritingIfDone(state, ctx);
  },

  view: (state, viewer) => {
    const { round, phase, question } = state;
    const sheet = state.sheets[round]!;
    return {
      phase,
      round,
      rounds: state.sheets.length,
      question,
      sheet,
      myAnswers: (viewer && state.answers[viewer]) || [],
      iAmDone: viewer !== null && state.done.includes(viewer),
      entries:
        phase === "vote"
          ? state.entries[question]!.map((entry) => ({
              player: state.showNames || entry.player === viewer ? entry.player : null,
              text: entry.text,
              score: scoreOf(entry),
              votes: Object.keys(entry.votes).length,
              voters: state.players.filter((id) => id !== entry.player).length,
              myVote: viewer === null ? null : (entry.votes[viewer] ?? null),
            }))
          : [],
      points: state.points.slice(0, round + 1),
      totals: Object.fromEntries(state.players.map((id) => [id, totalOf(state, id)])),
    };
  },

  result: (state) => {
    if (state.phase !== "over") return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, totalOf(state, id)]));
    const best = Math.max(...Object.values(scores));
    return { winners: best > 0 ? state.players.filter((id) => scores[id] === best) : [], scores };
  },
});

type Context = Parameters<typeof scattergories.act>[3];

function stopWritingIfDone(state: State, ctx: Context): void {
  if (!state.players.every((id) => state.done.includes(id))) return;
  ctx.clearTimer("write");
  ctx.clearTimer("_collect");
  startVoting(state, ctx);
}

function startVoting(state: State, ctx: Context): void {
  const sheet = state.sheets[state.round]!;
  state.phase = "vote";
  state.question = 0;
  state.entries = sheet.questions.map((_, index) =>
    // Mixed up, so the order does not give away who wrote what.
    ctx.random.shuffle(
      Object.entries(state.answers)
        .filter(([, answers]) => answers[index] && !problem(sheet, answers, index))
        .map(([player, answers]): Entry => ({ player, text: answers[index]!, votes: {} })),
    ),
  );
}

export type View = ReturnType<typeof scattergories.view>;
