import type { Random } from "./random.js";

export type PlayerId = string;

/** Anything with a throwing `parse`, such as a Zod schema. */
export interface Parser<T> {
  parse(input: unknown): T;
}

/** Throw this for an illegal move. The message is shown to the player and the move has no effect. */
export class RuleError extends Error {
  override name = "RuleError";
}

export interface GameContext<Config> {
  /** Players still in the game, in seat order. */
  readonly players: readonly PlayerId[];
  readonly config: Config;
  readonly random: Random;
  /** Current time in milliseconds. */
  readonly now: number;
  /** Start a timer, replacing any timer with the same name. Players can see timer names. */
  setTimer(name: string, ms: number): void;
  clearTimer(name: string): void;
}

export interface GameResult {
  /** Empty for a draw, or when a cooperative game is lost. */
  winners: PlayerId[];
  scores?: Record<PlayerId, number>;
  reason?: string;
}

/**
 * The rules of one game. Functions change `state` directly: they are given a copy, which is
 * thrown away if they throw, so a rejected move can never leave the state half changed.
 *
 * `state` must be plain data (no functions or class instances). Maps and Sets are fine in state
 * but not in views, because views are sent as JSON.
 */
export interface GameDefinition<State extends object = any, Action = any, View = any, Config = any> {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  defaultConfig: Config;
  config: Parser<Config>;
  action: Parser<Action>;

  setup(ctx: GameContext<Config>): State;

  /**
   * Everyone who may act right now. One player for ordinary turns, several when players choose
   * at the same time or may react to a move. Actions from anyone else are rejected.
   */
  activePlayers(state: State): PlayerId[];

  act(state: State, player: PlayerId, action: Action, ctx: GameContext<Config>): void;

  /** What this viewer may see. `null` is a spectator. Leave hidden information out here. */
  view(state: State, viewer: PlayerId | null): View;

  /** Return a result once the game is over, otherwise null. */
  result(state: State): GameResult | null;

  onTimer?(state: State, name: string, ctx: GameContext<Config>): void;

  /**
   * Return something that changes whenever earlier moves should stop counting, such as the
   * question number. A late move made during a previous step is then rejected. This is only
   * needed when a player can stay active from one step to the next.
   */
  step?(state: State): string | number;

  /**
   * Active players as shown to this viewer. Override it when knowing who is acting gives
   * something away, such as a secret role acting at night.
   */
  visibleActive?(state: State, viewer: PlayerId | null): PlayerId[];

  /** Lets people join a game in progress. Without it, they watch until the next one. */
  onJoin?(state: State, player: PlayerId, ctx: GameContext<Config>): void;

  /** A player left for good. `ctx.players` no longer has them. Without it, the game ends. */
  onLeave?(state: State, player: PlayerId, ctx: GameContext<Config>): void;

  /** A player lost connection or came back. Their seat is kept, so most games can ignore this. */
  onPresence?(state: State, player: PlayerId, connected: boolean, ctx: GameContext<Config>): void;
}

/** Keeps the types of a game's rules linked together. */
export function defineGame<State extends object, Action, View, Config>(
  definition: GameDefinition<State, Action, View, Config>,
): GameDefinition<State, Action, View, Config> {
  return definition;
}

export interface TimerSnapshot {
  name: string;
  /** Server time in milliseconds. */
  endsAt: number;
}

/** Everything one viewer needs to draw the game from scratch. */
export interface GameSnapshot<View = unknown> {
  view: View;
  players: PlayerId[];
  active: PlayerId[];
  canAct: boolean;
  /** Sent back with each action so the game can tell when it is out of date. */
  stamp: string;
  timers: TimerSnapshot[];
  result: GameResult | null;
}
