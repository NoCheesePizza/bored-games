import { defineGame, RuleError, type PlayerId } from "@bored/engine";
import { z } from "zod";
import { problem, type Sheet, type Task } from "./answers.js";
import { CATEGORIES, WORDS } from "./bank.js";
import { categoriesInPlay, wordsInPlay } from "./pool.js";

export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
/** Letters that few words use start switched off. */
const RARE = "JKQVXYZ";
/** A letter does not come back until this many others have been used, if there are enough. */
const LETTER_GAP = 6;
/** How long to wait for everyone's last few letters once time is up. */
const COLLECT_MS = 2500;

/** How many rounds in a row start with the letter, and how many after that only contain it. */
export const MIXES = ["5:1", "4:1", "3:1", "2:1", "1:1", "1:2", "1:3", "1:4", "1:5"] as const;

const config = z.object({
  kind: z.enum(["categories", "words"]),
  /** Only for categories. "auto" goes back and forth, as `mix` says. */
  rule: z.enum(["auto", "starts", "inside"]),
  mix: z.enum(MIXES),
  questions: z.number().int().min(1).max(24),
  seconds: z.number().int().min(10).max(600),
  letters: z.array(z.string().regex(/^[A-Z]$/)).min(1).max(26),
  showNames: z.boolean(),
  teams: z.boolean(),
  /** Topics that add no categories, and topics whose categories are never used. */
  topicsOff: z.array(z.string()),
  topicsNever: z.array(z.string()),
  /** Single categories or words that ignore their topics. */
  always: z.array(z.string()),
  never: z.array(z.string()),
});
export type Config = z.infer<typeof config>;

// Everyone can act the whole time, so late votes say what they were for and are ignored.
const action = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("write"),
    /** What changed, by question. */
    answers: z.record(z.string(), z.string().max(200)),
    /** The question this player is on. Teammates cannot change it meanwhile. */
    editing: z.number().int().min(0).nullable(),
    /** Sent once time is up, when nothing more is coming. */
    done: z.boolean(),
  }),
  z.object({
    type: z.literal("vote"),
    question: z.number(),
    entry: z.number().int().min(0),
    vote: z.number().int().min(-2).max(2),
  }),
  z.object({ type: z.literal("next"), question: z.number() }),
]);
export type Action = z.infer<typeof action>;

interface Entry {
  team: Team;
  text: string;
  votes: Record<PlayerId, number>;
}

/** How many favourite answers to look back at. */
const BEST = 3;

/** Without teams, everyone is a team of their own, named after themselves. */
type Team = string;

interface State {
  players: PlayerId[];
  /** Includes people who left. */
  teams: Record<PlayerId, Team>;
  showNames: boolean;
  sheet: Sheet;
  /** "best" looks back at the favourite answers before the game ends. */
  phase: "write" | "collect" | "vote" | "best" | "over";
  /** The question being voted on. Past the last one while looking back. */
  question: number;
  answers: Record<Team, string[]>;
  editing: Record<PlayerId, number>;
  done: PlayerId[];
  /** Everyone's answers to each question. */
  entries: Entry[][];
  points: Record<Team, number>;
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const scoreOf = (entry: Entry) => sum(Object.values(entry.votes));
const hasVoted = ({ entries, question, teams }: State, id: PlayerId) =>
  entries[question]!.every((e) => e.team === teams[id] || id in e.votes);
/** The answers that people liked most, best first. */
const favourites = ({ entries }: State) =>
  entries
    .flatMap((list, question) => list.map((entry) => ({ entry, question, score: scoreOf(entry) })))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, BEST);
const pointsOf = ({ points, teams }: State, id: PlayerId) => points[teams[id]!] ?? 0;
const teamName = (id: PlayerId, team: number | null): Team => (team === null ? id : `team ${team}`);

/** Never by chance, so that everyone can see it coming. */
export function taskOf(mix: Config["mix"], round: number): Task {
  const [starts, inside] = mix.split(":").map(Number) as [number, number];
  return round % (starts + inside) < starts ? "starts" : "inside";
}

/** Marks a remembered letter, to tell it from a question. */
const LETTER = "letter:";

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
  saveVersion: 4,
  defaultConfig: {
    kind: "categories",
    rule: "auto",
    mix: "2:1",
    questions: 12,
    seconds: 120,
    letters: LETTERS.filter((letter) => !RARE.includes(letter)),
    showNames: true,
    teams: false,
    topicsOff: [],
    topicsNever: [],
    always: [],
    never: [],
  } as Config,
  config,
  action,
  teams: (config) => config.teams,

  setup: ({ players, team, config, random, remembered, gamesPlayed, setTimer }): State => {
    const teams = Object.fromEntries(players.map((id) => [id, teamName(id, team(id))]));
    if (new Set(Object.values(teams)).size < 2) throw new RuleError("Everyone is on the same team. Make at least two.");
    const pool = config.kind === "words" ? wordsInPlay(WORDS, config) : categoriesInPlay(CATEGORIES, config);
    if (pool.length === 0) throw new RuleError("Every question is switched off. Turn some on in the question bank.");
    // New ones first, then those from longest ago.
    const lastSeen = new Map(remembered.map((id, i) => [id, i]));
    const order = random
      .shuffle(pool)
      .sort((a, b) => (lastSeen.get(idOf(a)) ?? -1) - (lastSeen.get(idOf(b)) ?? -1));

    const task: Task = config.kind === "words" ? "added" : config.rule === "auto" ? taskOf(config.mix, gamesPlayed) : config.rule;
    const used = remembered.filter((id) => config.letters.some((letter) => id === LETTER + letter));
    const recent = used.slice(Math.max(0, used.length - Math.min(LETTER_GAP, config.letters.length - 1)));
    const letter = random.pick(
      config.letters.length === 1 ? config.letters : config.letters.filter((l) => !recent.includes(LETTER + l)),
    );

    setTimer("write", config.seconds * 1000);
    return {
      players: [...players],
      teams,
      showNames: config.showNames,
      sheet: { task, letter, questions: order.slice(0, config.questions) },
      phase: "write",
      question: 0,
      answers: {},
      editing: {},
      done: [],
      entries: [],
      points: {},
    };
  },
  remember: ({ sheet }) => [...sheet.questions.map(idOf), LETTER + sheet.letter],

  activePlayers: (state) => state.players,
  /** Who everyone is waiting for. Nobody while writing, which always takes until time is up. */
  visibleActive: (state) => {
    if (state.phase === "vote") return state.players.filter((id) => !hasVoted(state, id));
    return [];
  },

  act: (state, player, action, ctx) => {
    if (action.type === "write") {
      if (state.phase !== "write" && state.phase !== "collect") return;
      const { teams, editing, players, sheet } = state;
      const team = teams[player]!;
      const taken = (question: number) =>
        players.some((id) => id !== player && teams[id] === team && editing[id] === question);
      const answers = (state.answers[team] ??= sheet.questions.map(() => ""));
      for (const [key, text] of Object.entries(action.answers)) {
        const question = Number(key);
        if (question in answers && !taken(question)) answers[question] = text.trim();
      }
      // Once time is up, people keep the question they were on, so that only their last letters change it.
      if (action.editing === null) delete editing[player];
      else if (state.phase === "write") {
        if (taken(action.editing)) delete editing[player];
        else editing[player] = action.editing;
      }
      if (state.phase !== "collect") return;
      if (action.done && !state.done.includes(player)) state.done.push(player);
      voteIfCollected(state, ctx);
      return;
    }

    if (action.question !== state.question) return;
    if (action.type === "vote") {
      const entry = state.phase === "vote" ? state.entries[state.question]![action.entry] : undefined;
      if (!entry) return;
      if (entry.team === state.teams[player]) throw new RuleError("You cannot vote for your own answer");
      entry.votes[player] = action.vote;
    } else if (state.phase === "vote") {
      const { points } = state;
      for (const entry of state.entries[state.question]!) {
        if (scoreOf(entry) > 0) points[entry.team] = (points[entry.team] ?? 0) + 1;
      }
      if (state.question + 1 < state.entries.length) ++state.question;
      else {
        state.question = state.entries.length;
        state.phase = favourites(state).length > 0 ? "best" : "over";
      }
    } else if (state.phase === "best") {
      state.phase = "over";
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

  onPresence: (state, player, connected) => {
    if (!connected) delete state.editing[player];
  },
  onLeave: (state, player, ctx) => {
    state.players = state.players.filter((id) => id !== player);
    state.done = state.done.filter((id) => id !== player);
    delete state.editing[player];
    for (const entry of state.entries.flat()) delete entry.votes[player];
    if (state.phase === "collect") voteIfCollected(state, ctx);
  },

  view: (state, viewer) => {
    const { phase, question, sheet, teams, editing } = state;
    const myTeam = viewer === null ? null : teams[viewer]!;
    const membersOf = (team: Team) => state.players.filter((id) => teams[id] === team);
    /** Whoever is still here of the team that wrote it. Null if names are hidden. */
    const writers = ({ team }: Entry) => (state.showNames || team === myTeam ? membersOf(team) : null);
    return {
      phase,
      question,
      sheet,
      /** This player and their teammates. Just them if there are no teams, and nobody for spectators. */
      team: myTeam === null ? [] : membersOf(myTeam),
      /** What this player's team has written. */
      answers: (myTeam !== null && state.answers[myTeam]) || [],
      /** Who else in the team is on which question. */
      editing: Object.entries(editing).flatMap(([player, question]) =>
        player !== viewer && teams[player] === myTeam ? [{ player, question }] : [],
      ),
      entries:
        phase === "vote"
          ? state.entries[question]!.map((entry) => ({
              mine: entry.team === myTeam,
              players: writers(entry),
              text: entry.text,
              score: scoreOf(entry),
              /** In the order they came in, without saying whose they are. */
              votes: Object.values(entry.votes),
              voters: state.players.filter((id) => teams[id] !== entry.team).length,
              myVote: viewer === null ? null : (entry.votes[viewer] ?? null),
            }))
          : [],
      /** Which questions each player, or their team, has written something for. Never what. */
      filled:
        phase === "write" || phase === "collect"
          ? Object.fromEntries(state.players.map((id) => [id, sheet.questions.map((_, i) => !!state.answers[teams[id]!]?.[i])]))
          : null,
      best:
        phase === "best"
          ? favourites(state).map(({ entry, question, score }) => ({
              question: sheet.questions[question]!,
              text: entry.text,
              players: writers(entry),
              score,
              votes: Object.values(entry.votes),
            }))
          : [],
      points: Object.fromEntries(state.players.map((id) => [id, pointsOf(state, id)])),
    };
  },

  result: (state) => {
    if (state.phase !== "over") return null;
    const scores = Object.fromEntries(state.players.map((id) => [id, pointsOf(state, id)]));
    const best = Math.max(...Object.values(scores));
    return { winners: best > 0 ? state.players.filter((id) => scores[id] === best) : [], scores };
  },
});

type Context = Parameters<typeof scattergories.act>[3];

function voteIfCollected(state: State, ctx: Context): void {
  if (!state.players.every((id) => state.done.includes(id))) return;
  ctx.clearTimer("_collect");
  startVoting(state, ctx);
}

function startVoting(state: State, ctx: Context): void {
  const { sheet } = state;
  state.phase = "vote";
  state.question = 0;
  state.entries = sheet.questions.map((_, index) =>
    // Mixed up, so the order does not give away who wrote what.
    ctx.random.shuffle(
      Object.entries(state.answers)
        .filter(([, answers]) => answers[index] && !problem(sheet, answers, index))
        .map(([team, answers]): Entry => ({ team, text: answers[index]!, votes: {} })),
    ),
  );
}

export type View = ReturnType<typeof scattergories.view>;
