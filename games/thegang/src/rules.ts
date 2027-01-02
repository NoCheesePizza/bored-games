import {
  ACE, bestHand, compareHands, defineGame, HAND_RANKS, JACK, LOWEST_VALUE, playingCards, readCard, RuleError,
  type GameContext, type PlayerId, type PokerHand, type Random,
} from "@bored/engine";
import { z } from "zod";
import { CHALLENGES, SPARE_JACK, SPECIALISTS } from "./cards.js";

export const MODES = ["basic", "advanced", "professional", "master"] as const;
export type Mode = (typeof MODES)[number];
export const GOLD_TO_WIN = 3;
export const LAST_ROUND = 4;
/** The colours of the chips, one for each round. */
export const CHIP_COLORS = ["white", "yellow", "orange", "red"] as const;
/** How many shared cards are face up in each round. */
export const SHARED = [0, 3, 4, 5];

const [QUICK_ACCESS, NOISE_SENSORS, MOTION_DETECTOR, RETINA_SCAN, HASTY_GETAWAY] = [1, 2, 3, 4, 5];
const [VENTILATION_SHAFT, LASER_TRIPWIRES, BLACKOUT, FINGERPRINT_SCAN, SECURITY_CAMERAS] = [6, 7, 8, 9, 10];
const [INFORMANT, GETAWAY_DRIVER, INVESTOR, MASTERMIND, HACKER, COORDINATOR, THE_JACK, MATH_WHIZ, CON_ARTIST, MUSCLE] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/**
 * - `mix` and `pass`: the Con Artist and the Coordinator, before the first chips
 * - `guess`: the Retina Scan and the Fingerprint Scan, before the top hand is shown
 * - `result`: how the heist went, until everyone is ready for the next one
 */
export type PhaseName = "mix" | "pass" | "chips" | "showdown" | "guess" | "result";

/** What everybody got to know during this heist. */
export type Fact =
  | { kind: "faces" | "sum"; player: PlayerId; count: number }
  | { kind: "count"; player: PlayerId; value: number; count: number }
  | { kind: "hand"; player: PlayerId; rank: number; round: number }
  | { kind: "showed"; player: PlayerId; to: PlayerId }
  | { kind: "hacked" | "jack" | "muscle" | "redealt"; player: PlayerId };

export interface Outcome {
  success: boolean;
  /** Everyone whose hand was weaker than one before it. */
  wrong: PlayerId[];
  /** The scans that were answered wrongly. */
  failedScans: number[];
}

export type Scan = "value" | "hand";

/** Somebody takes a chip, perhaps from another player, while so many lie in the middle. */
export interface Take {
  player: PlayerId;
  stars: number;
  from: PlayerId | null;
  free: number;
}

interface State {
  mode: Mode;
  /** Clockwise. The next player sits on someone's left. */
  order: PlayerId[];
  heist: number;
  /** Goes up with every deal, also if a heist has to start again. */
  deal: number;
  gold: number;
  alarms: number;

  /** Face down, the next one first. */
  challengeStack: number[];
  specialistStack: number[];
  /** Active for the whole game, in professional mode. */
  permanent: number | null;
  /** Active for this heist, besides the permanent one. */
  challenges: number[];
  specialist: number | null;
  /** Every job card that came up, such as "c3" or "s10", for the next games in this room. */
  seen: string[];
  /** Whether somebody has used the specialist. */
  used: boolean;

  phase: PhaseName;
  round: number;
  deck: string[];
  discards: string[];
  pockets: Record<PlayerId, string[]>;
  shared: string[];
  /** Who has each chip, by round and then by stars, both from 0. */
  chips: (PlayerId | null)[][];
  /** Every chip somebody took in this round, in order. Missing in older saves. */
  takes?: Take[];
  ready: PlayerId[];
  facts: Fact[];
  /** Cards chosen for the Coordinator. */
  passed: Record<PlayerId, string>;
  /** Who has one pocket card too many, after the Hacker or the Jack. */
  choosing: PlayerId | null;
  informed: { from: PlayerId; to: PlayerId; card: string } | null;
  muscle: PlayerId | null;
  revealed: PlayerId[];
  votes: Record<Scan, Record<PlayerId, number>>;
  /** What was agreed on. */
  answers: Partial<Record<Scan, number>>;
  outcome: Outcome | null;
  /** Once everyone has seen how the last heist went. */
  over: boolean;
  /** Everyone without a connection. */
  gone: PlayerId[];
  /** Skipped by the host: the rest goes on without waiting for them, until the next step or until they are back. */
  excused: PlayerId[];
}

const has = (state: State, challenge: number | undefined) => state.permanent === challenge || state.challenges.includes(challenge!);
const pocketSize = (state: State) => (has(state, SECURITY_CAMERAS) ? 3 : 2);
export const alarmLimit = (mode: Mode) => (mode === "master" ? 2 : 3);
const isDecided = (state: State) => state.gold >= GOLD_TO_WIN || state.alarms >= alarmLimit(state.mode);
export const isFace = (value: number) => value >= JACK && value < ACE;
export const worth = (value: number) => (value === ACE ? 11 : Math.min(10, value));
const hasFace = (card: string) => isFace(readCard(card).value);

/** A dark chip stays with the first player to take it. */
const isDark = (state: State, round: number, star: number) =>
  round < LAST_ROUND && ((star === 1 && has(state, NOISE_SENSORS)) || (star === state.order.length && has(state, VENTILATION_SHAFT)));
const chipsOf = (state: State, round = state.round) => state.chips[round - 1]!;
/** The stars of somebody's chip in a round, or 0. */
const starsOf = (state: State, player: PlayerId, round = state.round) => chipsOf(state, round).indexOf(player) + 1;
/** Everyone from the lowest red chip to the highest. */
const ranking = (state: State) => chipsOf(state, LAST_ROUND).filter((id) => id !== null);
const handOf = (state: State, player: PlayerId): PokerHand => bestHand([...state.pockets[player]!, ...state.shared]);

/** Like `compareHands`, with the Muscle. */
function compare(state: State, a: PlayerId, b: PlayerId): number {
  const [x, y] = [handOf(state, a), handOf(state, b)];
  if (x.rank === y.rank && state.muscle === a) return 1;
  if (x.rank === y.rank && state.muscle === b) return -1;
  return compareHands(x, y);
}

/** Who still has to do something in this phase, whether they are here or not. */
function needed(state: State): PlayerId[] {
  switch (state.phase) {
    case "pass":
      return state.order.filter((id) => !state.passed[id]);
    case "chips":
      // Anyone can take anyone's chip until the last moment.
      return state.order;
    case "showdown":
      return ranking(state).slice(state.revealed.length, state.revealed.length + 1);
    case "guess":
      return ranking(state).slice(0, -1);
    case "mix":
    case "result":
      return state.order.filter((id) => !state.ready.includes(id));
  }
}

/** A new step, so everyone who is connected counts again. */
function enter(state: State, phase: PhaseName): void {
  state.phase = phase;
  state.takes = [];
  state.ready = [];
  state.excused = state.excused.filter((id) => state.gone.includes(id));
}

const draw = (state: State, count: number) => state.deck.splice(-count).reverse();

function startHeist(state: State, random: Random): void {
  ++state.deal;
  const cards = [...[state.permanent, ...state.challenges].filter((id) => id !== null).map((id) => `c${id}`), ...(state.specialist === null ? [] : [`s${state.specialist}`])];
  state.seen = [...state.seen.filter((id) => !cards.includes(id)), ...cards];
  state.deck = random.shuffle(playingCards());
  state.pockets = Object.fromEntries(state.order.map((id) => [id, draw(state, pocketSize(state))]));
  Object.assign(state, {
    round: 1, discards: [], shared: [], facts: [], passed: {}, choosing: null, informed: null, muscle: null, revealed: [], answers: {}, outcome: null, used: false,
    votes: { value: {}, hand: {} },
    chips: CHIP_COLORS.map(() => state.order.map(() => null)),
  } satisfies Partial<State>);

  const tell = (kind: "faces" | "sum", count: (cards: string[]) => number) =>
    state.facts.push(...state.order.map((player) => ({ kind, player, count: count(state.pockets[player]!) })));
  if (state.specialist === INVESTOR) tell("faces", (cards) => cards.filter(hasFace).length);
  if (state.specialist === MATH_WHIZ) tell("sum", (cards) => cards.reduce((sum, card) => sum + worth(readCard(card).value), 0));

  if (state.specialist === COORDINATOR) enter(state, "pass");
  else if (state.specialist === CON_ARTIST) enter(state, "mix");
  else startChips(state);
}

function startChips(state: State): void {
  if (has(state, QUICK_ACCESS)) startRound(state, 2);
  else enter(state, "chips");
}

function startRound(state: State, round: number): void {
  // Round 3 without its chips is only a card, and the next one follows at once.
  state.round = round === 3 && has(state, HASTY_GETAWAY) ? LAST_ROUND : round;
  state.shared.push(...draw(state, SHARED[state.round - 1]! - state.shared.length));
  if (round === 2) {
    const first = chipsOf(state, 1);
    const faces = state.shared.some(hasFace);
    const caught = [has(state, MOTION_DETECTOR) && faces && first[0], has(state, LASER_TRIPWIRES) && !faces && first.at(-1)];
    for (const player of caught) {
      if (!player) continue;
      const old = state.pockets[player]!;
      state.discards.push(...old);
      state.pockets[player] = draw(state, old.length);
      // What the others were told about the old cards is no use any more.
      state.facts = [...state.facts.filter((fact) => fact.player !== player || fact.kind === "muscle"), { kind: "redealt", player }];
      if (state.informed?.from === player) state.informed = null;
    }
  }
  enter(state, "chips");
}

function finishShowdown(state: State): void {
  const order = ranking(state);
  const wrong = order.filter((id, i) => order.slice(0, i).some((before) => compare(state, id, before) < 0));
  const top = order.at(-1)!;
  const { value, hand } = state.answers;
  const failedScans = [
    ...(value !== undefined && !state.pockets[top]!.some((card) => readCard(card).value === value) ? [RETINA_SCAN!] : []),
    ...(hand !== undefined && handOf(state, top).rank !== hand ? [FINGERPRINT_SCAN!] : []),
  ];
  const success = wrong.length === 0 && failedScans.length === 0;
  state.outcome = { success, wrong, failedScans };
  ++state[success ? "gold" : "alarms"];
  enter(state, "result");
}

function nextHeist(state: State, random: Random): void {
  const { success } = state.outcome!;
  ++state.heist;
  const turnOver = (stack: number[]) => stack.shift()!;
  if (state.mode === "master") {
    const lowest = Math.min(...state.challenges);
    state.challenges = [...state.challenges.filter((id) => id !== lowest), turnOver(state.challengeStack)];
    state.challengeStack.push(lowest);
  } else if (state.mode !== "basic") {
    // Every card goes back under its stack after one heist.
    state.challengeStack.push(...state.challenges);
    if (state.specialist !== null) state.specialistStack.push(state.specialist);
    state.challenges = success ? [turnOver(state.challengeStack)] : [];
    state.specialist = success ? null : turnOver(state.specialistStack);
  }
  startHeist(state, random);
}

/** The scans that still need an answer. */
const openScans = (state: State): Scan[] => [
  ...(has(state, RETINA_SCAN) && state.answers.value === undefined ? ["value" as const] : []),
  ...(has(state, FINGERPRINT_SCAN) && state.answers.hand === undefined ? ["hand" as const] : []),
];

/** Goes on as soon as nobody has to do anything any more. */
function settle(state: State, random: Random): void {
  // Each turn of this finishes at least one step, and it stops when it has to wait for someone who is here.
  while (!state.over && state.order.some((id) => !state.excused.includes(id))) {
    const isHere = (id: PlayerId) => !state.excused.includes(id);
    const waiting = needed(state).filter(isHere);
    switch (state.phase) {
      case "mix": {
        if (waiting.length > 0) return;
        const cards = random.shuffle(state.order.flatMap((id) => state.pockets[id]!));
        for (const id of state.order) state.pockets[id] = cards.splice(0, pocketSize(state));
        startChips(state);
        break;
      }
      case "pass": {
        if (waiting.length > 0) return;
        for (const id of state.order) state.passed[id] ??= state.pockets[id]![0]!;
        for (const [i, id] of state.order.entries()) {
          const card = state.passed[id]!;
          state.pockets[id]!.splice(state.pockets[id]!.indexOf(card), 1);
          state.pockets[state.order[(i + 1) % state.order.length]!]!.push(card);
        }
        startChips(state);
        break;
      }
      case "chips": {
        const { choosing } = state;
        // The card that was added last.
        if (choosing && !isHere(choosing)) throwAway(state, choosing, state.pockets[choosing]!.at(-1)!);
        if (state.choosing) return;
        const chips = chipsOf(state);
        const without = state.order.filter((id) => !chips.includes(id));
        if (without.some(isHere)) return;
        // Whoever was skipped gets what the others left.
        for (const id of without) chips[chips.indexOf(null)] = id;
        if (state.order.some((id) => isHere(id) && !state.ready.includes(id))) return;
        if (state.round < LAST_ROUND) startRound(state, state.round + 1);
        else enter(state, "showdown");
        break;
      }
      case "showdown": {
        if (state.revealed.length === state.order.length) {
          finishShowdown(state);
          return;
        }
        if (state.revealed.length === state.order.length - 1 && openScans(state).length > 0) {
          enter(state, "guess");
          break;
        }
        if (waiting.length > 0) return;
        state.revealed.push(needed(state)[0]!);
        break;
      }
      case "guess": {
        for (const scan of openScans(state)) {
          const votes = waiting.map((id) => state.votes[scan][id]);
          if (votes.length > 0 && votes.every((vote) => vote !== undefined && vote === votes[0])) state.answers[scan] = votes[0]!;
        }
        // With nobody left to guess, there is no scan.
        if (openScans(state).length > 0 && waiting.length > 0) return;
        if (waiting.length === 0) for (const scan of openScans(state)) state.answers[scan] = topAnswer(state, scan);
        enter(state, "showdown");
        break;
      }
      case "result":
        if (waiting.length > 0) return;
        if (isDecided(state)) state.over = true;
        else nextHeist(state, random);
        break;
    }
  }
}

const topAnswer = (state: State, scan: Scan): number => {
  const top = ranking(state).at(-1)!;
  return scan === "hand" ? handOf(state, top).rank : readCard(state.pockets[top]![0]!).value;
};

function throwAway(state: State, player: PlayerId, card: string): void {
  const pocket = state.pockets[player]!;
  if (!pocket.includes(card)) throw new RuleError("That card is not in your pocket");
  pocket.splice(pocket.indexOf(card), 1);
  state.discards.push(card);
  state.choosing = null;
}

/** Checks that a specialist can be used now, and uses it up. */
function use(state: State, ...specialists: (number | undefined)[]): void {
  if (state.phase !== "chips") throw new RuleError("Specialists can only help before the showdown");
  if (!specialists.includes(state.specialist ?? undefined)) throw new RuleError("That specialist is not here");
  if (state.used) throw new RuleError("Somebody has used this specialist already");
  state.used = true;
  // Everyone may want to think again.
  state.ready = [];
}

const REASONS: Record<PhaseName, string> = {
  mix: "Look at your pocket cards first. They are about to be shuffled",
  pass: "Everyone has to pass a card first",
  chips: "This round is not over yet",
  showdown: "It is time for the showdown",
  guess: "The others have to agree on an answer first",
  result: "This heist is over",
};
const expect = (state: State, ...phases: PhaseName[]) => {
  if (!phases.includes(state.phase)) throw new RuleError(REASONS[state.phase]);
};

function setup(players: readonly PlayerId[], mode: Mode, { shuffle, int }: Random, remembered: readonly string[]): Omit<State, "pockets"> {
  /** Cards that did not come up lately first. */
  const stack = (kind: string, cards: Record<number, unknown>): number[] => {
    const ids = shuffle(Object.keys(cards).map(Number).filter((id) => !(kind === "c" && id === QUICK_ACCESS && mode !== "advanced")));
    const age = (id: number) => remembered.lastIndexOf(`${kind}${id}`);
    return ids.sort((a, b) => age(a) - age(b));
  };
  const first = int(players.length);
  const challengeStack = stack("c", CHALLENGES);
  return {
    mode, heist: 1, deal: 0, gold: 0, alarms: 0,
    order: [...players.slice(first), ...players.slice(0, first)],
    permanent: mode === "professional" ? challengeStack.shift()! : null,
    challenges: mode === "master" ? challengeStack.splice(0, 2) : [],
    challengeStack, specialistStack: stack("s", SPECIALISTS), specialist: null, seen: [], used: false,
    phase: "chips", round: 1, deck: [], discards: [], shared: [], chips: [], ready: [], facts: [], passed: {}, choosing: null, informed: null,
    muscle: null, revealed: [], votes: { value: {}, hand: {} }, answers: {}, outcome: null, over: false, gone: [], excused: [],
  };
}

const card = z.string();

export const thegang = defineGame({
  // Its first name. Saved games refer to it, so it stays.
  id: "thegang",
  name: "Blunderbust",
  minPlayers: 3,
  maxPlayers: 6,
  defaultConfig: { mode: "basic" as Mode },
  config: z.object({ mode: z.enum(MODES) }),
  action: z.discriminatedUnion("type", [
    /** Takes this round's chip with so many stars, from the middle or from whoever has it. */
    z.object({ type: z.literal("take"), stars: z.number().int().min(1).max(6) }),
    z.object({ type: z.literal("putBack") }),
    z.object({ type: z.literal("ready"), ready: z.boolean() }),
    z.object({ type: z.literal("reveal") }),
    z.object({ type: z.literal("guess"), scan: z.enum(["value", "hand"]), answer: z.number().int() }),
    /** Passes a card on for the Coordinator, or throws one away after the Hacker or the Jack. */
    z.object({ type: z.literal("giveUp"), card }),
    /** Uses the Getaway Driver, the Hacker, the Jack or the Muscle. */
    z.object({ type: z.literal("use") }),
    z.object({ type: z.literal("show"), card, to: z.string() }),
    z.object({ type: z.literal("count"), value: z.number().int().min(LOWEST_VALUE).max(ACE) }),
  ]),

  setup: ({ players, config, random, remembered }): State => {
    const state: State = { ...setup(players, config.mode, random, remembered), pockets: {} };
    startHeist(state, random);
    return state;
  },

  remember: ({ seen }) => seen,

  activePlayers: (state) => (state.over ? [] : needed(state).filter((id) => !state.excused.includes(id))),

  step: ({ deal, round, phase, revealed }) => [deal, round, phase, revealed.length].join(),

  act: (state, player, action, { random }) => {
    switch (action.type) {
      case "take": {
        expect(state, "chips");
        const chips = chipsOf(state);
        const at = action.stars - 1;
        if (at >= chips.length) throw new RuleError("There is no such chip");
        if (chips[at] === player) return;
        if (chips[at] !== null && isDark(state, state.round, action.stars)) throw new RuleError("A dark chip stays with whoever took it first");
        const mine = starsOf(state, player);
        if (mine && isDark(state, state.round, mine)) throw new RuleError("You have to keep your dark chip");
        // What it says about a hand depends on what else there was to take.
        (state.takes ??= []).push({ player, stars: action.stars, from: chips[at]!, free: chips.filter((owner) => owner === null).length });
        if (mine) chips[mine - 1] = null;
        chips[at] = player;
        state.ready = [];
        break;
      }
      case "putBack": {
        expect(state, "chips");
        const mine = starsOf(state, player);
        if (!mine) return;
        if (isDark(state, state.round, mine)) throw new RuleError("You have to keep your dark chip");
        chipsOf(state)[mine - 1] = null;
        state.ready = [];
        break;
      }
      case "ready": {
        expect(state, "chips", "mix", "result");
        if (action.ready && state.phase === "chips") {
          if (state.choosing) throw new RuleError("Somebody still has to throw a card away");
          if (chipsOf(state).some((owner) => owner === null)) throw new RuleError("Everyone needs a chip first");
        }
        state.ready = state.ready.filter((id) => id !== player);
        if (action.ready) state.ready.push(player);
        break;
      }
      case "reveal":
        expect(state, "showdown");
        state.revealed.push(player);
        state.excused = state.excused.filter((id) => state.gone.includes(id));
        break;
      case "guess": {
        expect(state, "guess");
        if (!openScans(state).includes(action.scan)) throw new RuleError("That has been answered already");
        const [low, high] = action.scan === "hand" ? [0, HAND_RANKS.length - 1] : [LOWEST_VALUE, ACE];
        if (action.answer < low || action.answer > high) throw new RuleError("That is not one of the answers");
        state.votes[action.scan][player] = action.answer;
        break;
      }
      case "giveUp":
        if (state.choosing === player) throwAway(state, player, action.card);
        else {
          expect(state, "pass");
          if (!state.pockets[player]!.includes(action.card)) throw new RuleError("That card is not in your pocket");
          state.passed[player] = action.card;
        }
        break;
      case "use":
        use(state, GETAWAY_DRIVER, HACKER, THE_JACK, MUSCLE);
        switch (state.specialist) {
          case GETAWAY_DRIVER:
            state.facts.push({ kind: "hand", player, rank: handOf(state, player).rank, round: state.round });
            break;
          case MUSCLE:
            state.muscle = player;
            state.facts.push({ kind: "muscle", player });
            break;
          default: {
            const jack = state.specialist === THE_JACK;
            state.pockets[player]!.push(...(jack ? [SPARE_JACK] : draw(state, 1)));
            state.choosing = player;
            state.facts.push({ kind: jack ? "jack" : "hacked", player });
          }
        }
        break;
      case "show":
        if (!state.pockets[player]!.includes(action.card)) throw new RuleError("That card is not in your pocket");
        if (action.to === player || !state.order.includes(action.to)) throw new RuleError("Show it to somebody else");
        use(state, INFORMANT);
        state.informed = { from: player, to: action.to, card: action.card };
        state.facts.push({ kind: "showed", player, to: action.to });
        break;
      case "count":
        use(state, MASTERMIND);
        state.facts.push({
          kind: "count", player, value: action.value,
          count: state.pockets[player]!.filter((id) => readCard(id).value === action.value).length,
        });
        break;
    }
    settle(state, random);
  },

  onSkip: (state, player, { random }) => {
    state.excused.push(player);
    settle(state, random);
  },

  onPresence: (state, player, connected, { random }) => {
    state.gone = state.gone.filter((id) => id !== player);
    if (!connected) state.gone.push(player);
    else if (state.excused.includes(player)) {
      state.excused = state.excused.filter((id) => id !== player);
      settle(state, random);
    }
  },

  /** There is one chip for each player, so the heist starts again with new cards. */
  onLeave: (state, player, { random }) => {
    for (const key of ["order", "gone", "excused", "ready"] as const) state[key] = state[key].filter((id) => id !== player);
    if (state.over) return;
    if (state.phase === "result") settle(state, random);
    else startHeist(state, random);
  },

  view: (state, viewer) => {
    const { mode, heist, gold, alarms, round, phase, order, shared, ready, facts, revealed, outcome, votes, answers, muscle, choosing, used, specialist, permanent, challenges } = state;
    const sees = (id: PlayerId) => viewer === null || viewer === id || revealed.includes(id);
    const { informed } = state;
    return {
      mode, heist, gold, alarms, round, phase, order, shared, ready, facts, revealed, outcome, votes, answers, muscle, choosing, used, specialist, permanent, challenges,
      deal: state.deal,
      takes: state.takes ?? [],
      alarmLimit: alarmLimit(mode),
      deck: state.deck.length,
      discards: state.discards.length,
      /** Chips from earlier rounds are put away during a Blackout. */
      chips: state.chips.map((chips, i) => (has(state, BLACKOUT) && i + 1 < round ? chips.map(() => null) : chips)),
      /** The chips of this round that cannot change hands, by their stars. */
      dark: order.map((_, i) => i + 1).filter((stars) => isDark(state, round, stars)),
      skipped: CHIP_COLORS.map((_, i) => (i === 0 && has(state, QUICK_ACCESS)) || (i === 2 && has(state, HASTY_GETAWAY))),
      /** Who still has to choose a card to pass. */
      passing: phase === "pass" ? order.filter((id) => !state.passed[id]) : [],
      informed: informed && (viewer === null || viewer === informed.from || viewer === informed.to) ? informed : null,
      /** The card that the viewer passed on for the Coordinator, and who has it now. */
      gave: viewer && phase !== "pass" && state.passed[viewer] ? { card: state.passed[viewer], to: order[(order.indexOf(viewer) + 1) % order.length]! } : null,
      openScans: phase === "guess" ? openScans(state) : [],
      seats: Object.fromEntries(
        order.map((id) => [id, { cards: state.pockets[id]!.length, pocket: sees(id) ? state.pockets[id]! : null, hand: sees(id) ? handOf(state, id) : null }]),
      ),
    };
  },

  result: (state) => {
    if (!state.over) return null;
    const won = state.gold >= GOLD_TO_WIN;
    return {
      winners: won ? [...state.order] : [],
      reason: won ? "All the gold is yours. Nobody ever saw you." : `Alarm number ${state.alarms} went off. The police are here.`,
    };
  },
});

export type View = ReturnType<typeof thegang.view>;
export type Action = ReturnType<typeof thegang.action.parse>;
export type Config = ReturnType<typeof thegang.config.parse>;
