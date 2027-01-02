import type { BotLevel } from "./bots.js";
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
  /** Current time in milliseconds. Stands still while the game is paused. */
  readonly now: number;
  /** The number of this player's team, or null unless the game is being played in teams. */
  team(player: PlayerId): number | null;
  /** Start a timer, replacing any timer with the same name. It is shown to players unless its name starts with "_". */
  setTimer(name: string, ms: number): void;
  clearTimer(name: string): void;
}

export interface SetupContext<Config> extends GameContext<Config> {
  /** Whatever `remember` returned in these players' earlier games, longest ago first. */
  readonly remembered: readonly string[];
  /** Games finished since the room's totals were last reset, for rules that change from game to game. */
  readonly gamesPlayed: number;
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
 * `state` must be plain data (no functions or class instances), because it is saved after every
 * change. Maps and Sets are fine in state but not in views. Refer to things by id: if two parts of
 * the state point at the same object, they become separate copies after the move.
 */
export interface GameDefinition<State extends object = any, Action = any, View = any, Config = any> {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  /**
   * Raise this when an update changes the shape of `state`, so older saves are refused with a
   * clear message instead of misbehaving. Defaults to 1.
   */
  saveVersion?: number;
  defaultConfig: Config;
  config: Parser<Config>;
  action: Parser<Action>;

  /** Whether these settings mean playing in teams. If so, players choose theirs in the lobby. */
  teams?(config: Config): boolean;

  setup(ctx: SetupContext<Config>): State;

  /**
   * Ids of things that should not come up again soon, such as the questions chosen by `setup`.
   * Players' browsers keep them, and `setup` finds them in `ctx.remembered` next time. Keep ids short.
   */
  remember?(state: State): string[];

  /**
   * Everyone who may act right now. One player for ordinary turns, several when players choose
   * at the same time or may react to a move. Actions from anyone else are rejected.
   */
  activePlayers(state: State): PlayerId[];

  act(state: State, player: PlayerId, action: Action, ctx: GameContext<Config>): void;

  /** What this viewer may see. Leave other players' hidden information out here. `null` is someone only watching, who may see every hand. */
  view(state: State, viewer: PlayerId | null): View;

  /** Return a result once the game is over, otherwise null. */
  result(state: State): GameResult | null;

  onTimer?(state: State, name: string, ctx: GameContext<Config>): void;

  /** Names of timers that nobody has to hurry for, so players do not see them. */
  quietTimers?: string[];

  /**
   * Return something that changes whenever earlier moves should stop counting, such as the
   * question number. A late move made during a previous step is then rejected. This is only
   * needed when a player can stay active from one step to the next.
   */
  step?(state: State): string | number;

  /** Moves that still count after the game has moved on to another `step`, such as talking to each other. */
  timeless?(action: Action): boolean;

  /**
   * Active players as shown to this viewer. Override it when knowing who is acting gives
   * something away, such as a secret role acting at night.
   */
  visibleActive?(state: State, viewer: PlayerId | null): PlayerId[];

  /**
   * The host skips the turn of an active player, usually because they are gone. Finish or drop whatever they were
   * in the middle of, and move on. Without it, turns cannot be skipped.
   */
  onSkip?(state: State, player: PlayerId, ctx: GameContext<Config>): void;

  /**
   * A player left for good or was removed. `ctx.players` no longer has them. Without it, or with fewer than
   * `minPlayers` left, the game ends.
   */
  onLeave?(state: State, player: PlayerId, ctx: GameContext<Config>): void;

  /** A player lost connection or came back. Their seat is kept, so most games can ignore this. */
  onPresence?(state: State, player: PlayerId, connected: boolean, ctx: GameContext<Config>): void;

  /** Computer players the host can add, easiest first. Use `withBots` instead of setting this yourself. */
  bots?: BotLevel<View, Action, Config>[];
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
  /** Time left while the game is paused, otherwise null. */
  pausedMsLeft: number | null;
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
  paused: boolean;
  result: GameResult | null;
}

/** Everything needed to carry on a game later, even in another process. Plain JSON. */
export interface SessionSave {
  id: string;
  config: unknown;
  /** Made by `encode`. */
  state: string;
  players: PlayerId[];
  timers: [name: string, endsAt: number][];
  active: PlayerId[];
  activations: [PlayerId, number][];
  step: string;
  stepCount: number;
  /** What the rules were last told about who is connected. */
  connected: [PlayerId, boolean][];
  pausedAt: number | null;
}
