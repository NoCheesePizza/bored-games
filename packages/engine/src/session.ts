import { secureRandom, type Random } from "./random.js";
import {
  RuleError,
  type GameContext,
  type GameDefinition,
  type GameResult,
  type GameSnapshot,
  type PlayerId,
} from "./types.js";

/** setTimeout fires immediately for anything longer than this. */
const MAX_TIMER_MS = 2 ** 31 - 1;

export interface SessionOptions<Config> {
  players: PlayerId[];
  config: Config;
  random?: Random;
  /** Called after a timer changes the game. Other changes happen inside calls you make. */
  onChange?: () => void;
  /** Called if the rules crash inside a timer. The session has stopped by then. */
  onCrash?: (error: unknown) => void;
}

interface Committed<State> {
  state: State;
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
  readonly #id = secureRandom.int(2 ** 32).toString(36);
  #current: Committed<State>;
  #timeout: ReturnType<typeof setTimeout> | undefined;
  #disposed = false;

  constructor(definition: GameDefinition<State, Action, View, Config>, options: SessionOptions<Config>) {
    const count = options.players.length;
    if (count < definition.minPlayers || count > definition.maxPlayers) {
      throw new RuleError(
        definition.minPlayers === definition.maxPlayers
          ? `This game needs exactly ${definition.minPlayers} player(s)`
          : `This game needs ${definition.minPlayers} to ${definition.maxPlayers} players`,
      );
    }
    this.#definition = definition;
    this.#options = options;

    const players = [...options.players];
    const timers = new Map<string, number>();
    const state = definition.setup(this.#context(players, timers));
    this.#current = this.#evaluate(state, players, timers, null);
    this.#schedule();
  }

  get players(): readonly PlayerId[] {
    return this.#current.players;
  }

  get result(): GameResult | null {
    return this.#current.result;
  }

  /** Anyone who is not a player gets the spectator's view. */
  snapshot(viewer: PlayerId | null): GameSnapshot<View> {
    const { snapshots } = this.#current;
    return structuredClone(snapshots.get(viewer) ?? snapshots.get(null)!) as GameSnapshot<View>;
  }

  /** Throws a RuleError if the move is not allowed. */
  act(player: PlayerId, input: unknown, stamp?: string): void {
    const current = this.#current;
    if (current.result) throw new RuleError("The game is over");
    if (!current.players.includes(player)) throw new RuleError("You are not playing in this game");
    if (stamp !== undefined && stamp !== this.#stamp(current, player)) {
      throw new RuleError("Too late, the game has moved on");
    }
    if (!current.active.includes(player)) throw new RuleError("It is not your turn");

    let action: Action;
    try {
      action = this.#definition.action.parse(input);
    } catch {
      throw new RuleError("That is not a valid move");
    }
    this.#change((state, ctx) => this.#definition.act(state, player, action, ctx));
  }

  /** Whether `join` would work right now. */
  get canJoin(): boolean {
    const { result, players } = this.#current;
    return !this.#disposed && !result && !!this.#definition.onJoin && players.length < this.#definition.maxPlayers;
  }

  join(player: PlayerId): void {
    if (!this.canJoin || this.#current.players.includes(player)) {
      throw new RuleError("You cannot join this game right now");
    }
    this.#change(
      (state, ctx) => this.#definition.onJoin!(state, player, ctx),
      [...this.#current.players, player],
    );
  }

  /** Returns false if the game cannot continue without this player. */
  leave(player: PlayerId): boolean {
    const { players, result } = this.#current;
    if (result || !players.includes(player)) return true;
    const remaining = players.filter((id) => id !== player);
    if (!this.#definition.onLeave || remaining.length === 0) return false;
    this.#change((state, ctx) => this.#definition.onLeave!(state, player, ctx), remaining);
    return true;
  }

  setConnected(player: PlayerId, connected: boolean): void {
    if (this.#current.result || !this.#definition.onPresence || !this.#current.players.includes(player)) return;
    this.#change((state, ctx) => this.#definition.onPresence!(state, player, connected, ctx));
  }

  dispose(): void {
    this.#disposed = true;
    clearTimeout(this.#timeout);
  }

  #context(players: PlayerId[], timers: Map<string, number>): GameContext<Config> {
    const now = Date.now();
    return {
      players: [...players],
      config: structuredClone(this.#options.config),
      random: this.#options.random ?? secureRandom,
      now,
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
    const state = structuredClone(this.#current.state);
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
    previous: Committed<State> | null,
  ): Committed<State> {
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

    const next: Committed<State> = {
      state,
      players,
      timers,
      active,
      activations,
      step,
      stepCount: previous ? previous.stepCount + (step === previous.step ? 0 : 1) : 0,
      result,
      snapshots: new Map(),
    };

    const timerList = [...timers].map(([name, endsAt]) => ({ name, endsAt }));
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
          timers: timerList,
          result,
        }),
      );
    }
    return next;
  }

  #stamp(committed: Committed<State>, player: PlayerId): string {
    return `${this.#id}.${committed.activations.get(player) ?? 0}.${committed.stepCount}`;
  }

  #schedule(): void {
    clearTimeout(this.#timeout);
    if (this.#disposed || this.#current.timers.size === 0) return;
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
