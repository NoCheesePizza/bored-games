import { randomUUID } from "node:crypto";
import { GameSession, type GameDefinition, type PlayerId, type SessionSave } from "@bored/engine";
import type { GameInfo, GameRecord, Remembered, RoomMember, RoomSave, RoomSnapshot, RoomStatus, SaveUpdate, Totals } from "@bored/protocol";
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
  #stopped: RoomSave["stopped"] = null;
  /** Resume by itself once every player is back. Off when someone paused on purpose. */
  #autoUnpause = false;

  #record: GameRecord | null = null;
  /** By game id. */
  #totals: Record<string, Totals> = {};
  readonly #shared = new Map<string, GameRecord>();
  /** By game id. What anyone here has had before, longest ago first. */
  readonly #remembered = new Map<string, string[]>();

  #uid: string = randomUUID();
  #epoch = 0;
  #revision = 0;
  #lastSaved = "";
  #restoredFrom: SaveUpdate["restoredFrom"] = null;

  constructor(
    readonly code: string,
    definition: GameDefinition,
    private readonly hooks: RoomHooks,
    private readonly leaderTimeoutMs: number,
  ) {
    this.#definition = definition;
    this.#config = structuredClone(definition.defaultConfig);
  }

  get uid(): string {
    return this.#uid;
  }

  /** Changes whenever there is something new to save. */
  get saveKey(): string {
    this.#updateRevision();
    return `${this.#epoch}.${this.#revision}.${this.#restoredFrom !== null}`;
  }

  save(): SaveUpdate {
    this.#updateRevision();
    const save: RoomSave = {
      ...this.#content(),
      format: 1,
      uid: this.#uid,
      epoch: this.#epoch,
      revision: this.#revision,
      savedAt: Date.now(),
    };
    return { save: structuredClone(save), restoredFrom: this.#restoredFrom };
  }

  /** Whether this save has progress from before the restart that the restored room is missing. */
  isMissing(save: RoomSave): boolean {
    const from = this.#restoredFrom;
    if (!from || save.epoch >= this.#epoch) return false;
    return save.epoch > from.epoch || (save.epoch === from.epoch && save.revision > from.revision);
  }

  /**
   * Become the saved room. People already here stay connected. Throws, changing nothing, if the
   * save does not work with the current rules.
   */
  load(save: RoomSave, definition: GameDefinition, stoppedAt: number): void {
    const config = definition.config.parse(save.config);
    const session = save.session && this.#restoreSession(definition, save.session, Math.max(stoppedAt, save.savedAt));

    this.#session?.dispose();
    this.#session = session;
    this.#autoUnpause = true;
    this.#definition = definition;
    this.#config = config;
    this.#notice = save.notice;
    this.#stopped = save.stopped;
    this.#totals = save.totals ?? {};
    this.#leaderId = save.leaderId;

    const here = new Map(this.#members);
    this.#members.clear();
    for (const { id, name, spectating } of save.members) {
      this.#members.set(id, { id, name, spectating, connected: here.get(id)?.connected ?? false });
    }
    for (const [id, member] of here) if (!this.#members.has(id)) this.#members.set(id, member);

    this.#uid = save.uid;
    this.#epoch = Math.max(this.#epoch, save.epoch + 1);
    this.#revision = save.revision;
    this.#restoredFrom = { epoch: save.epoch, revision: save.revision };
    this.#lastSaved = JSON.stringify(this.#content());

    for (const player of session?.players ?? []) {
      session!.setConnected(player, this.#members.get(player)?.connected ?? false);
    }
    clearTimeout(this.#leaderTimer);
    this.#leaderTimer = undefined;
    if (!this.#members.get(this.#leaderId)?.connected) this.#startLeaderTimer();
    this.#unpauseIfReady();
  }

  has(id: PlayerId): boolean {
    return this.#members.has(id);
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

  /** Everyone's past results, in the order they arrived. */
  get sharedRecords(): GameRecord[] {
    return [...this.#shared.values()];
  }

  shareRecords(records: GameRecord[]): void {
    for (const record of records) if (!this.#shared.has(record.id)) this.#shared.set(record.id, record);
  }

  /** Adds what someone who just arrived has had before. */
  addRemembered(remembered: Remembered): void {
    for (const [gameId, ids] of Object.entries(remembered)) {
      const known = this.#remembered.get(gameId) ?? [];
      this.#remembered.set(gameId, [...new Set([...ids.filter((id) => !known.includes(id)), ...known])]);
    }
  }

  /** What to keep from the game being played, or null if it has nothing to remember. */
  get remembered(): Remembered | null {
    const { id } = this.#definition;
    const ids = this.#session && this.#definition.remember ? this.#remembered.get(id) : null;
    return ids ? { [id]: ids } : null;
  }

  /** The result of the current game. Made once, so it keeps its time and names. */
  #currentRecord(): GameRecord | null {
    const session = this.#session;
    const result = session?.result;
    if (!session || !result) return null;
    const { id } = session.save();
    if (this.#record?.id === id) return this.#record;
    this.#record = {
      id,
      gameId: this.#definition.id,
      finishedAt: Date.now(),
      players: session.players.map((player) => ({
        id: player,
        name: this.#members.get(player)?.name ?? "Someone who left",
        won: result.winners.includes(player),
        ...(result.scores?.[player] !== undefined && { score: result.scores[player] }),
      })),
    };
    this.shareRecords([this.#record]);
    this.#addToTotals(this.#record);
    return this.#record;
  }

  #addToTotals({ id, gameId, players }: GameRecord): void {
    const before = this.#totals[gameId];
    // A finished game that was restored is already in there.
    if (before?.lastId === id) return;
    const lines = new Map((before?.players ?? []).map((line) => [line.id, { ...line, last: null as number | null }]));
    for (const { id, name, won, score } of players) {
      const line = lines.get(id) ?? { id, name, won: 0, points: 0, last: null };
      const last = score ?? Number(won);
      lines.set(id, { id, name, won: line.won + Number(won), points: line.points + last, last });
    }
    this.#totals[gameId] = { games: (before?.games ?? 0) + 1, lastId: id, players: [...lines.values()] };
  }

  resetTotals(id: PlayerId): void {
    this.#requireLeader(id);
    this.#requireNotPlaying();
    // The finished game still on screen must not be added again.
    this.#totals[this.#definition.id] = { games: 0, lastId: this.#record?.id ?? "", players: [] };
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  snapshot(viewer: PlayerId): RoomSnapshot {
    const record = this.#currentRecord();
    const totals = this.#totals[this.#definition.id];
    return {
      code: this.code,
      gameInfo: gameInfo(this.#definition),
      status: this.status,
      leaderId: this.#leaderId,
      members: [...this.#members.values()].map((member) => ({ ...member })),
      config: this.#config,
      game: this.#session?.snapshot(viewer) ?? null,
      notice: this.#notice,
      canContinue: this.#stopped !== null,
      record,
      totals: totals?.games ? totals : null,
    };
  }

  add(id: PlayerId, name: string): void {
    // Someone from a restored game, coming back by typing the code.
    if (this.#members.has(id)) return this.setConnected(id, true);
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
    this.#restoredFrom = null;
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
      this.#startLeaderTimer();
    } else if (id === this.#leaderId) {
      clearTimeout(this.#leaderTimer);
      this.#leaderTimer = undefined;
    } else if (connected && !leader?.connected && !this.#leaderTimer) {
      // The leader's time ran out while nobody else was here to take over.
      this.#chooseLeader();
    }

    this.#guard("onPresence", () => this.#session?.setConnected(id, connected));
    this.#unpauseIfReady();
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
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  /** Anyone can pause, and anyone can carry on without waiting for missing players. */
  setPaused(paused: boolean): void {
    const session = this.#session;
    if (!session || this.status !== "playing") throw new RequestError("not_allowed", "No game is being played");
    this.#autoUnpause = false;
    if (paused) session.pause();
    else this.#guard("onPresence", () => session.unpause());
    this.hooks.onChange();
  }

  /** Undo a game ending early, for example because someone left by accident. */
  continueGame(): void {
    this.#requireNotPlaying();
    const stopped = this.#stopped;
    if (!stopped) throw new RequestError("not_allowed", "There is no game to continue");
    let session: GameSession;
    try {
      session = this.#restoreSession(this.#definition, stopped.session, Date.now());
    } catch (error) {
      this.hooks.logError(`Could not continue ${this.#definition.id} (room ${this.code})`, error);
      throw new RequestError("bad_save", "That game cannot be continued");
    }
    this.#endSession(null);
    this.#session = session;
    this.#autoUnpause = true;
    const names = new Map(stopped.names);
    for (const id of session.players) {
      const member = this.#members.get(id);
      if (!member) this.#members.set(id, { id, name: names.get(id) ?? "?", connected: false, spectating: false });
      session.setConnected(id, member?.connected ?? false);
    }
    this.#unpauseIfReady();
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
    this.#restoredFrom = null;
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
      remembered: this.#remembered.get(this.#definition.id) ?? [],
      gamesPlayed: this.#totals[this.#definition.id]?.games ?? 0,
      ...this.#sessionHooks,
    });
    this.#endSession(null);
    this.#session = session;
    const latest = new Set(session.remember);
    const earlier = (this.#remembered.get(this.#definition.id) ?? []).filter((id) => !latest.has(id));
    this.#remembered.set(this.#definition.id, [...earlier, ...latest]);
    this.hooks.onChange();
  }

  /** Also lets the leader abandon a game in progress. */
  backToLobby(id: PlayerId): void {
    this.#requireLeader(id);
    this.#stopSession(this.status === "playing" ? "The leader ended the game" : null);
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

  readonly #sessionHooks = {
    onChange: () => {
      this.#restoredFrom = null;
      this.hooks.onChange();
    },
    onCrash: (error: unknown) => {
      this.#crash("onTimer", error);
      this.hooks.onChange();
    },
  };

  #restoreSession(definition: GameDefinition, save: SessionSave, stoppedAt: number): GameSession {
    return GameSession.restore(definition, save, stoppedAt, this.#sessionHooks);
  }

  /** Everything worth saving, without the parts that change by themselves. */
  #content(): Omit<RoomSave, "format" | "uid" | "epoch" | "revision" | "savedAt"> {
    this.#currentRecord(); // adds a game that has just finished to the totals
    return {
      code: this.code,
      gameId: this.#definition.id,
      gameName: this.#definition.name,
      gameVersion: this.#definition.saveVersion ?? 1,
      config: this.#config,
      leaderId: this.#leaderId,
      members: [...this.#members.values()].map(({ id, name, spectating }) => ({ id, name, spectating })),
      status: this.status,
      notice: this.#notice,
      session: this.#session?.save() ?? null,
      stopped: this.#stopped,
      totals: this.#totals,
    };
  }

  #updateRevision(): void {
    const content = JSON.stringify(this.#content());
    if (content === this.#lastSaved) return;
    this.#lastSaved = content;
    ++this.#revision;
  }

  #unpauseIfReady(): void {
    const session = this.#session;
    if (!session?.paused || !this.#autoUnpause) return;
    if (!session.players.every((id) => this.#members.get(id)?.connected)) return;
    this.#autoUnpause = false;
    this.#guard("onPresence", () => session.unpause());
  }

  #startLeaderTimer(): void {
    this.#leaderTimer = setTimeout(() => {
      this.#chooseLeader();
      this.hooks.onChange();
    }, this.leaderTimeoutMs);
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
        this.#stopSession(`The game ended because ${member.name} left`, member);
      }
    });
    this.#unpauseIfReady();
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
    this.#stopSession("The game ended because of a bug");
  }

  /** End a game that was not over yet, keeping it so it can be continued. */
  #stopSession(notice: string | null, leaving?: RoomMember): void {
    const session = this.status === "playing" ? this.#session!.save() : null;
    this.#endSession(notice);
    if (!session) return;
    const names = session.players.map((id): [PlayerId, string] => [
      id,
      (this.#members.get(id) ?? (leaving?.id === id ? leaving : undefined))?.name ?? "?",
    ]);
    this.#stopped = { session, names };
  }

  #endSession(notice: string | null): void {
    this.#session?.dispose();
    this.#session = null;
    this.#notice = notice;
    this.#stopped = null;
    this.#restoredFrom = null;
    this.#autoUnpause = false;
  }
}
