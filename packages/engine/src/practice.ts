import { seededRandom } from "./random.js";
import { GameSession } from "./session.js";
import { RuleError, type GameDefinition, type GameSnapshot, type PlayerId } from "./types.js";

/** One thing to learn. Players go on by making the right move, or with a button if there is no move to make. */
export interface Lesson<Action = any, View = any> {
  title: string;
  /** What to do and why, in a sentence or three. It has to fit on a phone, in 195 characters. */
  text: string;
  /** What to light up, by the ids of things and drop zones on the table, or `data-lesson` in a flat game. */
  focus?: readonly string[];
  /** Moves the pretend players make before this lesson can be done, one after another. */
  first?: readonly { player: PlayerId; action: Action }[];
  /** The moves that are accepted. Any one of them will do. */
  moves?: readonly Action[];
  /** For when there are too many good moves to list. `view` is from before the move. */
  allow?: (action: Action, view: View) => boolean;
  /** When the lesson is done, if one accepted move may not be enough. */
  until?: (view: View, action: Action) => boolean;
  /** The only cards to use, if the others should be refused before the player has planned a whole move with them. */
  cards?: readonly string[];
  /** What to say about any other move. Defaults to pointing at the text. */
  hint?: string;
  /** Moves that complete it, for the tests. Defaults to the first of `moves`. */
  example?: (view: View) => Action[];
}

/** Lessons that follow from each other. Everyone finishes a chapter before the room goes on to the next. */
export interface Chapter<State extends object = any, Action = any, View = any> {
  title: string;
  /** Changes the state after `setup`, so that the chapter starts exactly where it needs to. */
  prepare(state: State): void;
  /** Decides what the dice show. The same seed always gives the same game. */
  seed?: number;
  lessons: readonly Lesson<Action, View>[];
}

/** Teaches a game by playing it. Every player has a practice game of their own, with the real rules. */
export interface Walkthrough<State extends object = any, Action = any, View = any, Config = any> {
  rules: GameDefinition<State, Action, View, Config>;
  config?: Config;
  /** Pretend players, for games that need more than one. */
  others?: readonly { id: PlayerId; name: string }[];
  /** Moves that always go through, such as drafts sent while typing. They only count where a lesson allows them. */
  anytime?: (action: NoInfer<Action>) => boolean;
  /** `me` is whoever is learning. */
  chapters(me: PlayerId): Chapter<NoInfer<State>, NoInfer<Action>, NoInfer<View>>[];
}

export function defineWalkthrough<State extends object, Action, View, Config>(
  walkthrough: Walkthrough<State, Action, View, Config>,
): Walkthrough<State, Action, View, Config> {
  return walkthrough;
}

/** For lessons without a hint. */
export const NOT_NOW = "Good idea, but try what the lesson says first";

const same = (a: unknown, b: unknown): boolean => {
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return a === b;
  const [one, two] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(one);
  return keys.length === Object.keys(two).length && keys.every((key) => key in two && same(one[key], two[key]));
};

/** Something a learner did. Repeating all of them gives the same practice game again, for someone watching. */
export type PracticeStep = "read" | "other" | { act: unknown };

/** One player going through one chapter. Runs in the browser. Nothing here has a time limit. */
export class Practice {
  readonly chapter: Chapter;
  readonly config: unknown;
  readonly #me: PlayerId;
  readonly #anytime: (action: unknown) => boolean;
  readonly #session: GameSession;
  #at = 0;
  /** Everything so far, in order. */
  readonly steps: PracticeStep[] = [];
  #waiting: NonNullable<Lesson["first"]>[number][];

  constructor({ rules, config = rules.defaultConfig, others = [], anytime, chapters }: Walkthrough, chapter: number, me: PlayerId) {
    this.#me = me;
    this.#anytime = anytime ?? (() => false);
    this.config = config;
    this.chapter = chapters(me)[chapter]!;
    const untimed = { setTimer: () => {}, clearTimer: () => {} };
    this.#session = new GameSession(
      {
        ...rules,
        setup: (ctx) => {
          const state = rules.setup({ ...ctx, ...untimed });
          this.chapter.prepare(state);
          return state;
        },
        act: (state, player, action, ctx) => rules.act(state, player, action, { ...ctx, ...untimed }),
      },
      { players: [me, ...others.map(({ id }) => id)], config, random: seededRandom(this.chapter.seed ?? 1) },
    );
    this.#waiting = [...(this.lesson!.first ?? [])];
  }

  get at(): number {
    return this.#at;
  }

  /** Null once the chapter is finished. */
  get lesson(): Lesson | null {
    return this.chapter.lessons[this.#at] ?? null;
  }

  /** Whether there is nothing to do but read. */
  get reading(): boolean {
    return !!this.lesson && !this.lesson.moves && !this.lesson.allow;
  }

  /** Whether a pretend player has to move first. */
  get watching(): boolean {
    return this.#waiting.length > 0;
  }

  get snapshot(): GameSnapshot {
    return this.#session.snapshot(this.#me);
  }

  /** The next move of a pretend player. */
  playOther(): void {
    const next = this.#waiting.shift();
    if (!next) return;
    this.#session.act(next.player, next.action);
    this.steps.push("other");
  }

  /** Goes on after reading. */
  read(): void {
    if (!this.reading || this.watching) return;
    this.steps.push("read");
    this.#next();
  }

  /** Does what somebody else did in their own practice game. */
  repeat(step: PracticeStep): void {
    if (step === "read") this.read();
    else if (step === "other") this.playOther();
    else this.act(step.act);
  }

  /** Throws a RuleError for any move but the one being taught. */
  act(action: unknown): void {
    const { lesson } = this;
    const ready = lesson && !this.watching;
    const good = ready && (lesson.moves?.some((move) => same(move, action)) || lesson.allow?.(action, this.snapshot.view));
    if (!good && !this.#anytime(action)) {
      if (!lesson) throw new RuleError("You have finished this part");
      if (this.watching) throw new RuleError("Wait for the other player");
      if (this.reading) throw new RuleError("Read this first, then press the button");
      throw new RuleError(lesson.hint ?? NOT_NOW);
    }
    this.#session.act(this.#me, action);
    this.steps.push({ act: action });
    if (good && (!lesson.until || lesson.until(this.snapshot.view, action))) this.#next();
  }

  dispose(): void {
    this.#session.dispose();
  }

  #next(): void {
    ++this.#at;
    this.#waiting = [...(this.lesson?.first ?? [])];
  }
}

/** More does not fit on a phone without scrolling. */
const LONGEST = 195;

/** Goes through everything with the example moves, and throws if any of it does not work. For tests. */
export function rehearse(walkthrough: Walkthrough, me: PlayerId = "me"): GameSnapshot[] {
  return walkthrough.chapters(me).map(({ title }, chapter) => {
    const practice = new Practice(walkthrough, chapter, me);
    while (practice.lesson) {
      const { lesson, at } = practice;
      try {
        if (lesson.text.length > LONGEST) throw new Error(`${lesson.text.length} characters are too many for a phone. Use up to ${LONGEST}`);
        while (practice.watching) practice.playOther();
        if (practice.reading) practice.read();
        else {
          for (const move of lesson.example?.(practice.snapshot.view) ?? lesson.moves!.slice(0, 1)) practice.act(move);
        }
        if (practice.at === at) throw new Error("the example does not finish it");
      } catch (error) {
        throw new Error(`${title}, "${lesson.title}": ${(error as Error).message}`);
      }
    }
    practice.dispose();
    return practice.snapshot;
  });
}
