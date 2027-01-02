import { decode, encode } from "./encode.js";
import { secureRandom, type Random } from "./random.js";
import {
  RuleError,
  type GameContext,
  type GameDefinition,
  type GameResult,
  type GameSnapshot,
  type PlayerId,
  type SessionSave,
} from "./types.js";

/** setTimeout fires immediately for anything longer than this. */
const MAX_TIMER_MS = 2 ** 31 - 1;
/** After a restore, nobody should lose their turn the moment the game resumes. */
const MIN_RESTORED_TIMER_MS = 5000;

export interface SessionOptions<Config> {
  players: PlayerId[];
  config: Config;
  random?: Random;
  /** What these players had in earlier games, for `setup`. */
  remembered?: readonly string[];
  /** Games finished since the totals were last reset, for `setup`. */
  gamesPlayed?: number;
  /** Which team a player is on, if there are teams. */
  team?: (player: PlayerId) => number | null;
  /** Called after a timer changes the game. Other changes happen inside calls you make. */
  onChange?: () => void;
  /** Called if the rules crash inside a timer. The session has stopped by then. */
  onCrash?: (error: unknown) => void;
}

interface Committed {
  /** Kept encoded, so a restored game behaves exactly like one that never stopped. */
  state: string;
  players: PlayerId[];
  timers: Map<string, number>;
  active: PlayerId[];
  activations: Map<PlayerId, number>;
  step: string;
  stepCount: number;
  result: GameResult | null;
  snapshots: Map<PlayerId | null, GameSnapshot>;
}

/** Runs one play-through of a game. Has no networking, so solo games can use it in the browser. */
export class GameSession<State extends object = any, Action = any, View = any, Config = any> {
  readonly #definition: GameDefinition<State, Action, View, Config>;
  readonly #options: SessionOptions<Config>;
  readonly #id: string;
  readonly #connected: Map<PlayerId, boolean>;
  readonly #wanted: Map<PlayerId, boolean>;
  #pausedAt: number | null = null;
  #current: Committed;
  #timeout: ReturnType<typeof setTimeout> | undefined;
  #disposed = false;

  /**
   * Carry on from a save. The game starts paused, with its timers as they were at `stoppedAt`.
   * Throws if the save does not fit the rules.
   */
  static restore<State extends object, Action, View, Config>(
    definition: GameDefinition<State, Action, View, Config>,
    save: SessionSave,
    stoppedAt: number,
    options: Omit<SessionOptions<Config>, "players" | "config"> = {},
  ): GameSession<State, Action, View, Config> {
    const config = definition.config.parse(save.config);
    return new GameSession(definition, { ...options, players: save.players, config }, { save, stoppedAt });
  }

  constructor(
    definition: GameDefinition<State, Action, View, Config>,
    options: SessionOptions<Config>,
    restored?: { save: SessionSave; stoppedAt: number },
  ) {
    this.#definition = definition;
    this.#options = options;
    if (restored) {
      const { save, stoppedAt } = restored;
      this.#id = save.id;
      this.#connected = new Map(save.connected);
      this.#wanted = new Map(save.connected);
      const pausedAt = save.pausedAt ?? stoppedAt;
      this.#pausedAt = pausedAt;
      const timers = new Map(
        save.timers.map(([name, endsAt]) => [name, Math.max(endsAt, pausedAt + MIN_RESTORED_TIMER_MS)]),
      );
      this.#current = this.#evaluate(decode(save.state) as State, [...save.players], timers, {
        active: save.active,
        activations: new Map(save.activations),
        step: save.step,
        stepCount: save.stepCount,
      });
      if (this.#current.result) this.#pausedAt = null;
      return;
    }

    this.#id = secureRandom.int(2 ** 32).toString(36);
    this.#connected = new Map(options.players.map((id) => [id, true]));
    this.#wanted = new Map(this.#connected);
    const count = options.players.length;
    if (count < definition.minPlayers || count > definition.maxPlayers) {
      throw new RuleError(
        definition.minPlayers === definition.maxPlayers
          ? `This game needs exactly ${definition.minPlayers} player(s)`
          : `This game needs ${definition.minPlayers} to ${definition.maxPlayers} players`,
      );
    }

    const players = [...options.players];
    const timers = new Map<string, number>();
    const state = definition.setup({
      ...this.#context(players, timers),
      remembered: options.remembered ?? [],
      gamesPlayed: options.gamesPlayed ?? 0,
    });
    this.#current = this.#evaluate(state, players, timers, null);
    this.#schedule();
  }

  get players(): readonly PlayerId[] {
    return this.#current.players;
  }

  get config(): Config {
    return structuredClone(this.#options.config);
  }

  get result(): GameResult | null {
    return this.#current.result;
  }

  /** What this game's players should not get again soon. */
  get remember(): string[] {
    return this.#definition.remember?.(decode(this.#current.state) as State) ?? [];
  }

  /** Anyone who is not a player gets the spectator's view. */
  snapshot(viewer: PlayerId | null): GameSnapshot<View> {
    const { snapshots, timers } = this.#current;
    const pausedAt = this.#pausedAt;
    return {
      ...structuredClone(snapshots.get(viewer) ?? snapshots.get(null)!),
      timers: [...timers].filter(([name]) => !this.#definition.quietTimers?.includes(name)).map(([name, endsAt]) => ({
        name,
        endsAt,
        pausedMsLeft: pausedAt === null ? null : Math.max(0, endsAt - pausedAt),
      })),
      paused: pausedAt !== null,
    } as GameSnapshot<View>;
  }

  save(): SessionSave {
    const { state, players, timers, active, activations, step, stepCount } = this.#current;
    return structuredClone({
      id: this.#id,
      config: this.#options.config,
      state,
      players,
      timers: [...timers],
      active,
      activations: [...activations],
      step,
      stepCount,
      connected: [...this.#connected],
      pausedAt: this.#pausedAt,
    });
  }

  get paused(): boolean {
    return this.#pausedAt !== null;
  }

  /** Stops timers and moves until `unpause`. */
  pause(): void {
    if (this.#pausedAt !== null || this.#current.result) return;
    this.#pausedAt = Date.now();
    this.#schedule();
  }

  unpause(): void {
    if (this.#pausedAt === null) return;
    const pausedFor = Date.now() - this.#pausedAt;
    this.#pausedAt = null;
    for (const [name, endsAt] of this.#current.timers) this.#current.timers.set(name, endsAt + pausedFor);
    this.#schedule();
    for (const [player, connected] of this.#wanted) this.setConnected(player, connected);
  }

  /** Throws a RuleError if the move is not allowed. */
  act(player: PlayerId, input: unknown, stamp?: string): void {
    const current = this.#current;
    if (current.result) throw new RuleError("The game is over");
    if (this.paused) throw new RuleError("The game is paused");
    if (!current.players.includes(player)) throw new RuleError("You are not playing in this game");
    const late = stamp !== undefined && stamp !== this.#stamp(current, player);
    let action: Action | undefined;
    try {
      action = this.#definition.action.parse(input);
    } catch {
      if (!late) throw new RuleError("That is not a valid move");
    }
    if (late && !(action !== undefined && this.#definition.timeless?.(action))) throw new RuleError("Too late, the game has moved on");
    if (!current.active.includes(player)) throw new RuleError("It is not your turn");
    this.#change((state, ctx) => this.#definition.act(state, player, action!, ctx));
  }

  /**
   * Gives a player's place to someone who is not in the game, along with everything they have. Works because state
   * only refers to players by their whole id. They count as disconnected until `setConnected`.
   */
  replacePlayer(from: PlayerId, to: PlayerId): void {
    const { players } = this.#current;
    if (!players.includes(from) || players.includes(to)) throw new RuleError("That seat cannot be taken");
    const save = replaceInSave(this.save(), from, to);
    this.#current = this.#evaluate(decode(save.state) as State, save.players, new Map(save.timers), {
      active: save.active,
      activations: new Map(save.activations),
      step: save.step,
      stepCount: save.stepCount,
    });
    for (const presence of [this.#connected, this.#wanted]) {
      presence.set(to, presence.get(from)!);
      presence.delete(from);
    }
  }

  /** Skips the turn of a player who can act right now. */
  skip(player: PlayerId): void {
    const { onSkip } = this.#definition;
    if (!onSkip) throw new RuleError("Turns cannot be skipped in this game");
    if (this.paused) throw new RuleError("The game is paused");
    if (!this.#current.active.includes(player)) throw new RuleError("It is not their turn anymore");
    this.#change((state, ctx) => onSkip(state, player, ctx));
  }

  /** Returns false if the game cannot continue without this player. */
  leave(player: PlayerId): boolean {
    const { players, result } = this.#current;
    if (result || !players.includes(player)) return true;
    const remaining = players.filter((id) => id !== player);
    if (!this.#definition.onLeave || remaining.length < this.#definition.minPlayers) return false;
    this.#change((state, ctx) => this.#definition.onLeave!(state, player, ctx), remaining);
    this.#connected.delete(player);
    this.#wanted.delete(player);
    return true;
  }

  setConnected(player: PlayerId, connected: boolean): void {
    if (this.#current.result || !this.#current.players.includes(player)) return;
    this.#wanted.set(player, connected);
    // While paused, people coming and going should not affect the game. `unpause` catches up.
    if (this.paused || this.#connected.get(player) === connected) return;
    this.#connected.set(player, connected);
    if (!this.#definition.onPresence) return;
    this.#change((state, ctx) => this.#definition.onPresence!(state, player, connected, ctx));
  }

  dispose(): void {
    this.#disposed = true;
    clearTimeout(this.#timeout);
  }

  #context(players: PlayerId[], timers: Map<string, number>): GameContext<Config> {
    const now = this.#pausedAt ?? Date.now();
    return {
      players: [...players],
      config: structuredClone(this.#options.config),
      random: this.#options.random ?? secureRandom,
      now,
      team: (player) => this.#options.team?.(player) ?? null,
      setTimer: (name, ms) => {
        if (!(ms >= 0 && ms <= MAX_TIMER_MS)) throw new Error(`Invalid duration for timer "${name}": ${ms}`);
        if (!this.#definition.onTimer) throw new Error(`Timer "${name}" was set but the game has no onTimer`);
        timers.set(name, now + ms);
      },
      clearTimer: (name) => void timers.delete(name),
    };
  }

  /** Runs the rules on a copy and only keeps it if nothing throws, including the views. */
  #change(
    run: (state: State, ctx: GameContext<Config>) => unknown,
    players = this.#current.players,
    timers = new Map(this.#current.timers),
  ): void {
    if (this.#disposed) throw new RuleError("The game has ended");
    const state = decode(this.#current.state) as State;
    if (run(state, this.#context(players, timers)) instanceof Promise) {
      throw new Error("Game rules must not be async");
    }
    this.#current = this.#evaluate(state, players, timers, this.#current);
    this.#schedule();
  }

  #evaluate(
    state: State,
    players: PlayerId[],
    timers: Map<string, number>,
    previous: Pick<Committed, "active" | "activations" | "step" | "stepCount"> | null,
  ): Committed {
    const definition = this.#definition;
    const result = definition.result(state);
    const active = result ? [] : [...new Set(definition.activePlayers(state))];
    if (result) timers.clear();

    const stranger = active.find((id) => !players.includes(id));
    if (stranger !== undefined) {
      throw new Error(`activePlayers returned "${stranger}", who is not in the game`);
    }
    if (!result && active.length === 0 && timers.size === 0) {
      throw new Error("The game is stuck: nobody can act, no timer is running and there is no result");
    }

    const step = String(definition.step?.(state) ?? "");
    const activations = new Map(previous?.activations);
    for (const id of active) {
      if (!previous?.active.includes(id)) activations.set(id, (activations.get(id) ?? 0) + 1);
    }

    const next: Committed = {
      state: encode(state),
      players,
      timers,
      active,
      activations,
      step,
      stepCount: previous ? previous.stepCount + (step === previous.step ? 0 : 1) : 0,
      result,
      snapshots: new Map(),
    };

    for (const viewer of [...players, null]) {
      const view = definition.view(state, viewer);
      assertJson(view, "view");
      next.snapshots.set(
        viewer,
        structuredClone({
          view,
          players,
          active: result ? [] : (definition.visibleActive?.(state, viewer) ?? active),
          canAct: viewer !== null && active.includes(viewer),
          stamp: viewer === null ? "" : this.#stamp(next, viewer),
          timers: [],
          paused: false,
          result,
        }),
      );
    }
    return next;
  }

  #stamp(committed: Committed, player: PlayerId): string {
    return `${this.#id}.${committed.activations.get(player) ?? 0}.${committed.stepCount}`;
  }

  #schedule(): void {
    clearTimeout(this.#timeout);
    if (this.#disposed || this.paused || this.#current.timers.size === 0) return;
    const [name, endsAt] = [...this.#current.timers].reduce((a, b) => (b[1] < a[1] ? b : a));
    this.#timeout = setTimeout(() => this.#fire(name, endsAt), Math.max(0, endsAt - Date.now()));
  }

  #fire(name: string, endsAt: number): void {
    // Node can fire a millisecond early.
    if (Date.now() < endsAt) return this.#schedule();
    try {
      const timers = new Map(this.#current.timers);
      timers.delete(name);
      this.#change((state, ctx) => this.#definition.onTimer!(state, name, ctx), this.#current.players, timers);
    } catch (error) {
      this.dispose();
      this.#options.onCrash?.(error);
      return;
    }
    this.#options.onChange?.();
  }
}

/** The same game, with one player's place given to someone else. */
export function replaceInSave(save: SessionSave, from: PlayerId, to: PlayerId): SessionSave {
  const swap = (value: unknown): unknown => {
    if (value === from) return to;
    if (Array.isArray(value)) return value.map(swap);
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key === from ? to : key, swap(item)]));
  };
  const { id, config, state, ...rest } = save;
  return { id, config, state: JSON.stringify(swap(JSON.parse(state))), ...(swap(rest) as typeof rest) };
}

/** Catches values that JSON would silently drop or change on the way to the browser. */
function assertJson(value: unknown, path: string): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return;
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => assertJson(item, `${path}[${i}]`));
    return;
  } else if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      for (const [key, item] of Object.entries(value)) {
        if (item !== undefined) assertJson(item, `${path}.${key}`);
      }
      return;
    }
  }
  throw new Error(`${path} cannot be sent to players: use plain objects, arrays, strings and finite numbers`);
}
