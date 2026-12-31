import { GameSession, type GameDefinition, type PlayerId } from "@bored/engine";
import type { GameInfo, RoomMember, RoomSnapshot, RoomStatus } from "@bored/protocol";
import { RequestError } from "./errors.js";

export interface RoomHooks {
  /** Something changed, so members may need a new snapshot. */
  onChange(): void;
  logError(message: string, error: unknown): void;
}

export function gameInfo({ id, name, minPlayers, maxPlayers }: GameDefinition): GameInfo {
  return { id, name, minPlayers, maxPlayers };
}

/** People, seats and leadership around one game at a time. Knows nothing about sockets. */
export class Room {
  /** In seat order. */
  readonly #members = new Map<PlayerId, RoomMember>();
  #definition: GameDefinition;
  #config: unknown;
  #session: GameSession | null = null;
  #leaderId: PlayerId = "";
  #leaderTimer: ReturnType<typeof setTimeout> | undefined;
  #notice: string | null = null;

  constructor(
    readonly code: string,
    definition: GameDefinition,
    private readonly hooks: RoomHooks,
    private readonly leaderTimeoutMs: number,
  ) {
    this.#definition = definition;
    this.#config = structuredClone(definition.defaultConfig);
  }

  get status(): RoomStatus {
    if (!this.#session) return "lobby";
    return this.#session.result ? "finished" : "playing";
  }

  get memberIds(): PlayerId[] {
    return [...this.#members.keys()];
  }

  get hasConnectedMembers(): boolean {
    return [...this.#members.values()].some((member) => member.connected);
  }

  snapshot(viewer: PlayerId): RoomSnapshot {
    return {
      code: this.code,
      gameInfo: gameInfo(this.#definition),
      status: this.status,
      leaderId: this.#leaderId,
      members: [...this.#members.values()].map((member) => ({ ...member })),
      config: this.#config,
      game: this.#session?.snapshot(viewer) ?? null,
      notice: this.#notice,
    };
  }

  add(id: PlayerId, name: string): void {
    this.#members.set(id, { id, name, connected: true, spectating: false });
    if (!this.#leaderId) this.#leaderId = id;
    const session = this.#session;
    if (session?.canJoin) this.#guard("join", () => session.join(id));
    this.hooks.onChange();
  }

  remove(id: PlayerId): void {
    const member = this.#members.get(id);
    if (!member) return;
    this.#members.delete(id);
    if (id === this.#leaderId) this.#chooseLeader();
    this.#removeFromGame(member);
    this.hooks.onChange();
  }

  setConnected(id: PlayerId, connected: boolean): void {
    const member = this.#members.get(id);
    if (!member || member.connected === connected) return;
    member.connected = connected;

    const leader = this.#members.get(this.#leaderId);
    if (id === this.#leaderId && !connected) {
      this.#leaderTimer = setTimeout(() => {
        this.#chooseLeader();
        this.hooks.onChange();
      }, this.leaderTimeoutMs);
    } else if (id === this.#leaderId) {
      clearTimeout(this.#leaderTimer);
      this.#leaderTimer = undefined;
    } else if (connected && !leader?.connected && !this.#leaderTimer) {
      // The leader's time ran out while nobody else was here to take over.
      this.#chooseLeader();
    }

    this.#guard("onPresence", () => this.#session?.setConnected(id, connected));
    this.hooks.onChange();
  }

  rename(id: PlayerId, name: string): void {
    this.#members.get(id)!.name = name;
    this.hooks.onChange();
  }

  setSpectating(id: PlayerId, spectating: boolean): void {
    if (this.status === "playing") throw new RequestError("not_allowed", "Wait for the current game to end");
    this.#members.get(id)!.spectating = spectating;
    this.hooks.onChange();
  }

  /** RuleErrors reach the player. Any other error leaves the game exactly as it was. */
  act(id: PlayerId, action: unknown, stamp: string): void {
    if (!this.#session) throw new RequestError("not_allowed", "No game is being played");
    this.#session.act(id, action, stamp);
    this.hooks.onChange();
  }

  setGame(id: PlayerId, definition: GameDefinition): void {
    this.#requireLeader(id);
    this.#requireNotPlaying();
    this.#endSession(null);
    this.#definition = definition;
    this.#config = structuredClone(definition.defaultConfig);
    this.hooks.onChange();
  }

  setConfig(id: PlayerId, input: unknown): void {
    this.#requireLeader(id);
    this.#requireNotPlaying();
    try {
      this.#config = this.#definition.config.parse(input);
    } catch {
      throw new RequestError("bad_request", "Those settings are not valid");
    }
    this.hooks.onChange();
  }

  /** Starts the first game, or another one after a game has finished. */
  start(id: PlayerId): void {
    this.#requireLeader(id);
    this.#requireNotPlaying();
    const players = [...this.#members.values()].filter((m) => m.connected && !m.spectating).map((m) => m.id);

    const session = new GameSession(this.#definition, {
      players,
      config: this.#config,
      onChange: () => this.hooks.onChange(),
      onCrash: (error) => {
        this.#crash("onTimer", error);
        this.hooks.onChange();
      },
    });
    this.#endSession(null);
    this.#session = session;
    this.hooks.onChange();
  }

  /** Also lets the leader abandon a game in progress. */
  backToLobby(id: PlayerId): void {
    this.#requireLeader(id);
    this.#endSession(this.status === "playing" ? "The leader ended the game" : null);
    this.hooks.onChange();
  }

  kick(id: PlayerId, target: PlayerId): void {
    this.#requireLeader(id);
    if (id === target || !this.#members.has(target)) {
      throw new RequestError("bad_request", "That player cannot be removed");
    }
    this.remove(target);
  }

  makeLeader(id: PlayerId, target: PlayerId): void {
    this.#requireLeader(id);
    if (!this.#members.get(target)?.connected) {
      throw new RequestError("bad_request", "That player is not connected");
    }
    this.#leaderId = target;
    this.hooks.onChange();
  }

  dispose(): void {
    clearTimeout(this.#leaderTimer);
    this.#endSession(null);
  }

  #requireLeader(id: PlayerId): void {
    if (id !== this.#leaderId) throw new RequestError("not_allowed", "Only the leader can do that");
  }

  #requireNotPlaying(): void {
    if (this.status === "playing") throw new RequestError("not_allowed", "Wait for the current game to end");
  }

  #chooseLeader(): void {
    clearTimeout(this.#leaderTimer);
    this.#leaderTimer = undefined;
    const members = [...this.#members.values()];
    const current = this.#members.get(this.#leaderId);
    this.#leaderId = (members.find((m) => m.connected) ?? current ?? members[0])?.id ?? "";
  }

  #removeFromGame(member: RoomMember): void {
    this.#guard("onLeave", () => {
      if (this.#session?.leave(member.id) === false) {
        this.#endSession(`The game ended because ${member.name} left`);
      }
    });
  }

  /** For changes nobody asked for as a move. If the rules fail here the game cannot carry on. */
  #guard(what: string, run: () => void): void {
    try {
      run();
    } catch (error) {
      this.#crash(what, error);
    }
  }

  #crash(what: string, error: unknown): void {
    this.hooks.logError(`${this.#definition.id} failed in ${what} (room ${this.code})`, error);
    this.#endSession("The game ended because of a bug");
  }

  #endSession(notice: string | null): void {
    this.#session?.dispose();
    this.#session = null;
    this.#notice = notice;
  }
}
