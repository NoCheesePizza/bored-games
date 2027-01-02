import { randomUUID } from "node:crypto";
import { GameSession, markName, replaceInSave, RuleError, secureRandom, type GameDefinition, type BotLevel, type BotSeat, type PlayerId, type PracticeStep, type SessionSave } from "@bored/engine";
import type { GameInfo, Remembered, RoomListing, RoomMember, RoomSave, RoomSnapshot, RoomStatus, SaveUpdate, Totals } from "@bored/protocol";
import { RequestError } from "./errors.js";

export interface RoomHooks {
  /** Something changed, so members may need a new snapshot. */
  onChange(): void;
  logError(message: string, error: unknown): void;
}

export function gameInfo({ id, name, minPlayers, maxPlayers, onSkip, onLeave, bots = [] }: GameDefinition): GameInfo {
  return { id, name, minPlayers, maxPlayers, canSkip: !!onSkip, canLeave: !!onLeave, bots: bots.map(({ id, name }) => ({ id, name })) };
}

const inChapter = (chapter: number) => ({
  chapter,
  last: false,
  done: new Set<PlayerId>(),
  skipped: new Set<PlayerId>(),
  steps: new Map<PlayerId, PracticeStep[]>(),
});

type Member = Omit<RoomMember, "seatOpen">;

const BOT_NAMES = ["Biscuit", "Pickle", "Noodle", "Waffle", "Dumpling", "Pretzel", "Radish", "Crumpet", "Gherkin", "Muffin"];
/** A bot has to answer after thinking this long. */
const THINK_MS = 4000;
/** How long a bot thinks before the server gets to do something else. */
const THINK_SLICE_MS = 10;
const BOT_TRIES = 3;
/** How often a bot thinks again because someone else moved first, before it moves anyway. */
const BOT_RETHINKS = 5;
/** With several bots at work, each waits this much longer than the one before, compared with `botPauseMs`. */
const BOT_STAGGER = 0.35;

/** A bot working on its next move. */
interface BotJob {
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Something changed since it started. */
  outdated: boolean;
  /** It knows what to do, and waits for people to catch up. */
  ready: boolean;
  tries: number;
}

/** People, seats and the host role around one game at a time. Knows nothing about sockets. */
export class Room {
  /** In seat order. */
  readonly #members = new Map<PlayerId, Member>();
  /** Everyone's team, including people who left, so they get it back if they return. */
  readonly #teams = new Map<PlayerId, number>();
  /** Names of people who lost their place to someone else, for when they come back as a newcomer. */
  readonly #replaced = new Map<PlayerId, string>();
  /** Running for everyone who is disconnected, until someone else may take their place. */
  readonly #seatTimers = new Map<PlayerId, ReturnType<typeof setTimeout>>();
  readonly #openSeats = new Set<PlayerId>();
  private readonly hooks: RoomHooks;
  #definition: GameDefinition;
  #config: unknown;
  #session: GameSession | null = null;
  #hostId: PlayerId = "";
  #hostTimer: ReturnType<typeof setTimeout> | undefined;
  #notice: string | null = null;
  #stopped: RoomSave["stopped"] = null;
  /** Who has to be back for a paused game to resume by itself. Nobody can do that if someone paused on purpose. */
  #resumeWhen: "all" | "any" | null = null;

  #walkthrough: ReturnType<typeof inChapter> | null = null;
  readonly #botJobs = new Map<PlayerId, BotJob>();

  /** By game id. */
  #totals: Record<string, Totals> = {};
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
    hooks: RoomHooks,
    private readonly hostTimeoutMs: number,
    private readonly seatHoldMs: number,
    private readonly botPauseMs: number,
  ) {
    this.hooks = {
      ...hooks,
      onChange: () => {
        this.#wakeBots();
        hooks.onChange();
      },
    };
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

  requireCanLoad(id: PlayerId): void {
    this.#requireHost(id);
    this.#requireNotPlaying();
  }

  /**
   * Become the saved room, but keep the code, the host and everyone already here. Throws, changing
   * nothing, if the save does not work with the current rules.
   */
  load(save: RoomSave, definition: GameDefinition, stoppedAt: number): void {
    // A save from before a setting was added gets the usual value for it.
    const config = definition.config.parse({ ...(definition.defaultConfig as object), ...(save.config as object) });
    const session = save.session && this.#restoreSession(definition, save.session, Math.max(stoppedAt, save.savedAt));

    // Going back to an earlier point of this same game is on purpose, so newer saves should not undo it.
    const goingBack = save.uid === this.#uid && !this.isMissing(save);

    this.#session?.dispose();
    this.#stopBots();
    this.#session = session;
    this.#resumeWhen = "all";
    this.#definition = definition;
    this.#config = config;
    this.#notice = save.notice;
    this.#stopped = save.stopped;
    this.#totals = save.totals ?? {};
    this.#walkthrough = typeof save.walkthrough === "number" ? inChapter(save.walkthrough) : null;

    const here = new Map(this.#members);
    this.#members.clear();
    for (const { id, name, spectating, team, color, bot } of save.members) {
      const { name: newName = name, connected = !!bot } = here.get(id) ?? {};
      this.#members.set(id, { id, name: newName, spectating, team, connected, color: this.#colorFor(color), bot });
      this.#teams.set(id, team);
    }
    for (const [id, member] of here) {
      if (this.#members.has(id) || member.bot) continue;
      this.#members.set(id, { ...member, color: this.#colorFor(member.color) });
    }

    this.#uid = save.uid;
    this.#epoch = Math.max(this.#epoch, save.epoch + 1);
    this.#revision = save.revision;
    this.#restoredFrom = goingBack ? null : { epoch: save.epoch, revision: save.revision };
    this.#lastSaved = JSON.stringify(this.#content());

    for (const id of this.#members.keys()) this.#holdSeat(id);
    for (const player of session?.players ?? []) {
      session!.setConnected(player, this.#members.get(player)?.connected ?? false);
    }
    this.#unpauseIfReady();
    this.#wakeBots();
  }

  has(id: PlayerId): boolean {
    return this.#members.has(id);
  }

  get status(): RoomStatus {
    if (!this.#session) return "lobby";
    return this.#session.result ? "finished" : "playing";
  }

  /** Everyone but the bots. */
  get peopleIds(): PlayerId[] {
    return this.#people.map((member) => member.id);
  }

  get hasConnectedPeople(): boolean {
    return this.#people.some((member) => member.connected);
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

  /** Adds the current game to the totals once it has finished. Safe to call any number of times. */
  #countResult(): void {
    const session = this.#session;
    const result = session?.result;
    if (!session || !result) return;
    const { id } = session.save();
    const before = this.#totals[this.#definition.id];
    if (before?.lastId === id) return;
    const lines = new Map((before?.players ?? []).map((line) => [line.id, { ...line, last: null as number | null }]));
    for (const id of session.players) {
      const won = Number(result.winners.includes(id));
      const last = result.scores?.[id] ?? won;
      const line = lines.get(id) ?? { won: 0, points: 0, name: "Someone who left" };
      const name = this.#members.get(id)?.name ?? line.name;
      lines.set(id, { id, name, won: line.won + won, points: line.points + last, last });
    }
    this.#totals[this.#definition.id] = { games: (before?.games ?? 0) + 1, lastId: id, players: [...lines.values()] };
  }

  resetTotals(id: PlayerId): void {
    this.#requireHost(id);
    this.#requireNotPlaying();
    // The finished game still on screen must not be added again.
    const { id: gameId } = this.#definition;
    this.#totals[gameId] = { games: 0, lastId: this.#totals[gameId]?.lastId ?? "", players: [] };
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  get listing(): RoomListing {
    const members = this.#people.sort(
      (a, b) => Number(b.id === this.#hostId) - Number(a.id === this.#hostId),
    );
    return {
      uid: this.#uid,
      code: this.code,
      gameId: this.#definition.id,
      gameName: this.#definition.name,
      status: this.status,
      host: members[0]?.name ?? "",
      members: members.map((m) => m.name),
      colors: members.map((m) => this.#colorOf(m)),
      connected: members.filter((m) => m.connected).length,
    };
  }

  /** Whether one person gets to see what another is doing. In a walkthrough, only those who chose to watch do. */
  canWatch(watcher: PlayerId, player: PlayerId): boolean {
    if (this.#walkthrough) return watcher !== player && this.#members.get(watcher)!.spectating;
    const players = this.#session?.players ?? [];
    return players.includes(player) && !players.includes(watcher);
  }

  #colorOf({ team, color }: Member): number {
    return this.#hasTeams ? team : color;
  }

  #mention(member: Member): string {
    return markName(member.name, this.#colorOf(member));
  }

  snapshot(viewer: PlayerId): RoomSnapshot {
    this.#countResult();
    const totals = this.#totals[this.#definition.id];
    return {
      uid: this.#uid,
      code: this.code,
      gameInfo: gameInfo(this.#definition),
      status: this.status,
      hostId: this.#hostId,
      members: [...this.#members.values()].map((member) => ({ ...member, seatOpen: this.#openSeats.has(member.id) || !!member.bot })),
      config: this.#config,
      teams: this.#hasTeams,
      game: this.#session?.snapshot(viewer) ?? null,
      walkthrough: this.#walkthrough && {
        chapter: this.#walkthrough.chapter,
        done: [...this.#walkthrough.done],
        skipped: [...this.#walkthrough.skipped],
        waitingFor: this.#learners,
        steps: this.#members.get(viewer)?.spectating ? Object.fromEntries(this.#walkthrough.steps) : {},
      },
      notice: this.#notice,
      canContinue: this.#stopped !== null,
      totals: totals?.games ? totals : null,
    };
  }

  add(id: PlayerId, name: string): void {
    // Someone from a restored game, coming back by typing the code.
    if (this.#members.has(id)) return this.setConnected(id, true);
    this.#members.set(id, { id, name, connected: true, spectating: false, team: this.#teamFor(id), color: this.#colorFor() });
    if (!this.#hostId) this.#hostId = id;
    this.#replaced.delete(id);
    this.hooks.onChange();
  }

  remove(id: PlayerId): void {
    const member = this.#members.get(id);
    if (!member) return;
    this.#members.delete(id);
    this.#holdSeat(id);
    this.#restoredFrom = null;
    if (id === this.#hostId) this.#chooseHost();
    this.#removeFromGame(member);
    this.#nextChapterIfReady();
    this.hooks.onChange();
  }

  setConnected(id: PlayerId, connected: boolean): void {
    const lostSeat = this.#replaced.get(id);
    if (connected && lostSeat !== undefined) return this.add(id, lostSeat);
    const member = this.#members.get(id);
    if (!member || member.connected === connected) return;
    member.connected = connected;
    this.#holdSeat(id);

    const host = this.#members.get(this.#hostId);
    if (id === this.#hostId && !connected) {
      this.#startHostTimer();
    } else if (id === this.#hostId) {
      clearTimeout(this.#hostTimer);
      this.#hostTimer = undefined;
    } else if (connected && !host?.connected && !this.#hostTimer) {
      // The host's time ran out while nobody else was here to take over.
      this.#chooseHost();
    }

    this.#guard("onPresence", () => this.#session?.setConnected(id, connected));
    this.#unpauseIfReady();
    this.#pauseIfDeserted();
    this.hooks.onChange();
  }

  /** Take the place of a bot, or of someone who is disconnected, for good. They come back as a newcomer. */
  takeSeat(id: PlayerId, target: PlayerId): void {
    const me = this.#members.get(id)!;
    const seat = this.#members.get(target);
    if (!seat || id === target) throw new RequestError("bad_request", "That player is not in this room");
    if (seat.connected && !seat.bot) throw new RequestError("not_allowed", `${this.#mention(seat)} is back, so their seat is taken`);
    if (!seat.bot && !this.#openSeats.has(target)) {
      throw new RequestError("not_allowed", `${this.#mention(seat)} may still come back. Try again in a minute.`);
    }
    const session = this.#session;
    if (this.status === "playing") {
      if (session!.players.includes(id)) throw new RequestError("not_allowed", "You already have a seat in this game");
      if (!session!.players.includes(target)) throw new RequestError("bad_request", "That player is not in this game");
    }
    if (session?.players.includes(target) && !session.players.includes(id)) session.replacePlayer(target, id);
    if (this.#stopped) {
      const { session, names, bots } = this.#stopped;
      if (session.players.includes(target) && !session.players.includes(id)) {
        this.#stopped = {
          session: replaceInSave(session, target, id),
          names: names.map((entry) => (entry[0] === target ? [id, me.name] : entry)),
          bots,
        };
      }
    }
    for (const { players } of Object.values(this.#totals)) {
      if (seat.bot) break; // it keeps what it won itself
      if (players.some((line) => line.id === id)) continue;
      const line = players.find((line) => line.id === target);
      if (line) Object.assign(line, { id, name: me.name });
    }

    const members = [...this.#members.values()].filter((member) => member !== me);
    this.#members.clear();
    for (const member of members) {
      const next = member === seat ? { ...me, spectating: false, team: seat.team, color: seat.color } : member;
      this.#members.set(next.id, next);
    }
    this.#teams.set(id, seat.team);
    this.#teams.delete(target);
    if (!seat.bot) this.#replaced.set(target, seat.name);
    this.#holdSeat(target);
    if (this.#hostId === target) {
      clearTimeout(this.#hostTimer);
      this.#hostTimer = undefined;
      this.#hostId = id;
    }
    this.#restoredFrom = null;
    this.#guard("onPresence", () => session?.setConnected(id, true));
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
    this.#nextChapterIfReady();
    this.hooks.onChange();
  }

  setTeam(id: PlayerId, target: PlayerId, team: number): void {
    if (id !== target) this.#requireHost(id);
    this.#requireNotPlaying();
    const member = this.#members.get(target);
    if (!member) throw new RequestError("bad_request", "That player is not in this room");
    member.team = team;
    this.#teams.set(target, team);
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  /** RuleErrors reach the player. Any other error leaves the game exactly as it was. */
  act(id: PlayerId, action: unknown, stamp: string): void {
    if (!this.#session) throw new RequestError("not_allowed", "No game is being played");
    this.#session.act(id, action, stamp);
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  /** Move on without waiting for a player, usually because they are gone. */
  skipTurn(id: PlayerId, target: PlayerId): void {
    this.#requireHost(id);
    if (!this.#session) throw new RequestError("not_allowed", "No game is being played");
    this.#session.skip(target);
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  /** Anyone can pause, and anyone can carry on without waiting for missing players. */
  setPaused(paused: boolean): void {
    const session = this.#session;
    if (!session || this.status !== "playing") throw new RequestError("not_allowed", "No game is being played");
    this.#resumeWhen = null;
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
    this.#resumeWhen = "all";
    const names = new Map(stopped.names);
    for (const id of session.players) {
      const member = this.#members.get(id);
      const bot = stopped.bots?.[id];
      if (!member) {
        this.#members.set(id, { id, name: names.get(id) ?? "?", connected: !!bot, spectating: false, team: this.#teamFor(id), color: this.#colorFor(), bot });
      }
      this.#holdSeat(id);
      session.setConnected(id, member?.connected ?? !!bot);
    }
    this.#unpauseIfReady();
    this.hooks.onChange();
  }

  setGame(id: PlayerId, definition: GameDefinition): void {
    this.#requireHost(id);
    this.#requireNotPlaying();
    this.#endSession(null);
    this.#definition = definition;
    this.#config = structuredClone(definition.defaultConfig);
    const bots = [...this.#members.values()].filter((member) => member.bot);
    if (!definition.bots?.length && bots.length > 0) {
      for (const { id } of bots) this.#members.delete(id);
      this.#notice = `The bots left, because they cannot play ${definition.name}`;
    }
    for (const member of bots) member.bot = this.#botLevel(member.bot!)?.id;
    this.hooks.onChange();
  }

  setConfig(id: PlayerId, input: unknown): void {
    this.#requireHost(id);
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
    this.#requireHost(id);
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

  addBot(id: PlayerId, level: string): void {
    this.#requireHost(id);
    this.#requireNotPlaying();
    this.#requireLevel(level);
    const members = [...this.#members.values()];
    if (members.filter((m) => !m.spectating).length >= this.#definition.maxPlayers) {
      throw new RequestError("not_allowed", "There is no room for another player");
    }
    const botId = `bot-${randomUUID()}`;
    const name = BOT_NAMES.find((name) => !members.some((m) => m.name === name)) ?? "Bot";
    this.#members.set(botId, { id: botId, name, connected: true, spectating: false, team: this.#teamFor(botId), color: this.#colorFor(), bot: level });
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  setBotLevel(id: PlayerId, target: PlayerId, level: string): void {
    this.#requireHost(id);
    this.#requireLevel(level);
    const member = this.#members.get(target);
    if (!member?.bot) throw new RequestError("bad_request", "That bot is not in this room");
    member.bot = level;
    this.#restoredFrom = null;
    this.hooks.onChange();
  }

  startWalkthrough(id: PlayerId): void {
    this.#requireHost(id);
    this.#requireNotPlaying();
    this.#walkthrough = inChapter(0);
    this.hooks.onChange();
  }

  endWalkthrough(id: PlayerId): void {
    this.#requireHost(id);
    this.#walkthrough = null;
    this.hooks.onChange();
  }

  finishChapter(id: PlayerId, { chapter, last, everyone }: { chapter: number; last: boolean; everyone: boolean }): void {
    if (everyone) this.#requireHost(id);
    const walkthrough = this.#walkthrough;
    // The room may have gone on meanwhile.
    if (!walkthrough || walkthrough.chapter !== chapter) return;
    walkthrough.last = last;
    walkthrough.done.add(id);
    if (everyone) this.#nextChapter();
    else this.#nextChapterIfReady();
    this.hooks.onChange();
  }

  shareSteps(id: PlayerId, chapter: number, steps: PracticeStep[]): void {
    if (this.#walkthrough?.chapter !== chapter) return;
    this.#walkthrough.steps.set(id, steps);
    this.hooks.onChange();
  }

  skipWalkthrough(id: PlayerId, skip: boolean): void {
    if (!this.#walkthrough) return;
    this.#walkthrough.steps.delete(id);
    if (skip) this.#walkthrough.skipped.add(id);
    else this.#walkthrough.skipped.delete(id);
    this.#nextChapterIfReady();
    this.hooks.onChange();
  }

  /** Everyone the walkthrough still waits for. People who only watch can join in, but nobody waits for them. */
  get #learners(): PlayerId[] {
    const { done, skipped } = this.#walkthrough!;
    const here = this.#people.filter((m) => !this.#openSeats.has(m.id) && !skipped.has(m.id));
    const players = here.filter((m) => !m.spectating);
    return (players.length > 0 ? players : here).map((m) => m.id).filter((id) => !done.has(id));
  }

  #nextChapterIfReady(): void {
    const walkthrough = this.#walkthrough;
    if (!walkthrough || this.#learners.length > 0) return;
    if (walkthrough.done.size > 0) this.#nextChapter();
    else this.#walkthrough = null; // everyone left it
  }

  #nextChapter(): void {
    const { chapter, last, skipped } = this.#walkthrough!;
    this.#walkthrough = last ? null : { ...inChapter(chapter + 1), skipped };
    if (last) this.#notice = "That was the walkthrough. Ready for a real game?";
    else if (this.#learners.length === 0) this.#walkthrough = null; // the rest skipped it
  }

  /** Also lets the host abandon a game in progress. */
  backToLobby(id: PlayerId): void {
    this.#requireHost(id);
    this.#stopSession(this.status === "playing" ? "The host ended the game" : null);
    this.hooks.onChange();
  }

  kick(id: PlayerId, target: PlayerId): void {
    this.#requireHost(id);
    if (id === target || !this.#members.has(target)) {
      throw new RequestError("bad_request", "That player cannot be removed");
    }
    this.remove(target);
  }

  makeHost(id: PlayerId, target: PlayerId): void {
    this.#requireHost(id);
    const member = this.#members.get(target);
    if (!member?.connected || member.bot) {
      throw new RequestError("bad_request", "That player is not connected");
    }
    this.#hostId = target;
    this.hooks.onChange();
  }

  dispose(): void {
    clearTimeout(this.#hostTimer);
    for (const timer of this.#seatTimers.values()) clearTimeout(timer);
    this.#endSession(null);
  }

  get #people(): Member[] {
    return [...this.#members.values()].filter((member) => !member.bot);
  }

  get #hasTeams(): boolean {
    return this.#definition.teams?.(this.#config) ?? false;
  }

  /** The team someone had before, or else the smallest one. */
  #teamFor(id: PlayerId): number {
    let team = this.#teams.get(id);
    if (team === undefined) {
      const sizes = new Map<number, number>();
      for (const m of this.#members.values()) sizes.set(m.team, (sizes.get(m.team) ?? 0) + Number(!m.spectating));
      for (let empty = 0; sizes.size < 2; ++empty) if (!sizes.has(empty)) sizes.set(empty, 0);
      team = [...sizes].reduce((a, b) => (b[1] < a[1] || (b[1] === a[1] && b[0] < a[0]) ? b : a))[0];
      this.#teams.set(id, team);
    }
    return team;
  }

  /** The wanted colour if nobody has it, or else the first free one. */
  #colorFor(wanted = -1): number {
    const used = new Set([...this.#members.values()].map((m) => m.color));
    if (wanted >= 0 && !used.has(wanted)) return wanted;
    let color = 0;
    while (used.has(color)) ++color;
    return color;
  }

  readonly #sessionHooks = {
    team: (id: PlayerId) => (this.#hasTeams ? (this.#teams.get(id) ?? null) : null),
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
    this.#countResult();
    return {
      code: this.code,
      gameId: this.#definition.id,
      gameName: this.#definition.name,
      gameVersion: this.#definition.saveVersion ?? 1,
      config: this.#config,
      members: [...this.#members.values()].map(({ connected, ...member }) => member),
      status: this.status,
      notice: this.#notice,
      session: this.#session?.save() ?? null,
      stopped: this.#stopped,
      totals: this.#totals,
      walkthrough: this.#walkthrough?.chapter ?? null,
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
    if (!session?.paused || !this.#resumeWhen) return;
    if (!this.#isAttended(session)) return;
    if (this.#resumeWhen === "all" && !session.players.every((id) => this.#members.get(id)?.connected)) return;
    this.#resumeWhen = null;
    this.#guard("onPresence", () => session.unpause());
  }

  /** Stops the clock while none of the players are here. The first one back starts it again. */
  #pauseIfDeserted(): void {
    const session = this.#session;
    if (!session || session.paused || session.result) return;
    if (this.#isAttended(session)) return;
    session.pause();
    this.#resumeWhen = "any";
  }

  /** Whether anyone is there to play. If only bots are playing, whether anyone is there to see it. */
  #isAttended(session: GameSession): boolean {
    const people = this.#people;
    const players = people.filter((m) => session.players.includes(m.id));
    const gone = session.players.some((id) => !this.#members.has(id));
    return (players.length > 0 || gone ? players : people).some((m) => m.connected);
  }

  /** The closest thing to a level that may come from another game or an older version. */
  #botLevel(id: string): BotLevel | undefined {
    const levels = this.#definition.bots ?? [];
    return levels.find((level) => level.id === id) ?? levels[0];
  }

  #requireLevel(id: string): void {
    if (this.#botLevel(id)?.id !== id) throw new RequestError("bad_request", "This game has no bots like that");
  }

  /** Makes every bot that can do something start on its next move, and stops the others. */
  #wakeBots(): void {
    const session = this.#session;
    for (const { id, bot } of this.#members.values()) {
      if (!bot) continue;
      const job = this.#botJobs.get(id);
      const canAct = !!session && !session.paused && session.players.includes(id) && session.snapshot(id).canAct;
      if (!canAct) this.#stopBot(id);
      else if (job) job.outdated = true;
      else this.#startBot(session, id, 0);
    }
    for (const id of this.#botJobs.keys()) if (!this.#members.has(id)) this.#stopBot(id);
  }

  #stopBot(id: PlayerId): void {
    clearTimeout(this.#botJobs.get(id)?.timer);
    this.#botJobs.delete(id);
  }

  #stopBots(): void {
    for (const id of this.#botJobs.keys()) this.#stopBot(id);
  }

  /** Thinks in small pieces, waits for people to catch up, and then moves. */
  #startBot(session: GameSession, id: PlayerId, tries: number): void {
    const job: BotJob = { timer: undefined, outdated: false, ready: false, tries };
    this.#botJobs.set(id, job);
    const begun = Date.now();
    let started = begun;
    let rethinks = 0;
    let { view, stamp } = session.snapshot(id);
    const seat: BotSeat = {
      me: id,
      get view() {
        return view;
      },
      config: session.config,
      random: secureRandom,
      people: session.players.filter((player) => !this.#members.get(player)?.bot),
      get hurry() {
        return Date.now() - started > THINK_MS;
      },
    };
    const next = (run: () => void, ms: number) => {
      job.timer = setTimeout(() => {
        try {
          run();
        } catch (error) {
          this.#botFailed(session, id, job, error);
        }
      }, ms);
    };
    const move = (action: unknown) => {
      // In games where everyone moves at once, the plan may not make sense any more.
      if (job.outdated && rethinks++ < BOT_RETHINKS) {
        job.outdated = false;
        ({ view, stamp } = session.snapshot(id));
        started = Date.now();
        thinking = undefined;
        think();
        return;
      }
      if (action === null) {
        this.#stopBot(id);
        // Otherwise the next change wakes it up.
        if (job.outdated) this.#startBot(session, id, 0);
        return;
      }
      session.act(id, action, stamp);
      this.#stopBot(id);
      this.#restoredFrom = null;
      this.hooks.onChange();
    };
    let thinking: ReturnType<BotLevel["choose"]> | undefined;
    const think = () => {
      thinking ??= this.#botLevel(this.#members.get(id)!.bot!)!.choose(seat);
      const until = Date.now() + THINK_SLICE_MS;
      let step = thinking.next();
      while (!step.done && Date.now() < until) step = thinking.next();
      if (!step.done) return next(think, 0);
      const action = step.value;
      // Those with nothing to do do not keep the others waiting.
      if (action === null) return move(null);
      const before = [...this.#botJobs.values()].filter((other) => other !== job && other.ready).length;
      job.ready = true;
      next(() => move(action), Math.max(0, begun + this.botPauseMs * (1 + BOT_STAGGER * before) - Date.now()));
    };
    next(think, 0);
  }

  /** The game may have changed while it was thinking, so it gets a few more tries before its turn is skipped. */
  #botFailed(session: GameSession, id: PlayerId, { tries }: BotJob, error: unknown): void {
    this.#stopBot(id);
    if (error instanceof RuleError && tries + 1 < BOT_TRIES) return this.#startBot(session, id, tries + 1);
    this.hooks.logError(`A bot for ${this.#definition.id} failed (room ${this.code})`, error);
    this.#guard("onSkip", () => session.skip(id));
    this.hooks.onChange();
  }

  /** Keeps the place of someone who is disconnected for a while. For anyone else, forgets that it was open. */
  #holdSeat(id: PlayerId): void {
    clearTimeout(this.#seatTimers.get(id));
    this.#seatTimers.delete(id);
    this.#openSeats.delete(id);
    if (this.#members.get(id)?.connected !== false) return;
    const open = () => {
      this.#seatTimers.delete(id);
      this.#openSeats.add(id);
      this.#nextChapterIfReady();
      this.hooks.onChange();
    };
    this.#seatTimers.set(id, setTimeout(open, this.seatHoldMs));
  }

  #startHostTimer(): void {
    this.#hostTimer = setTimeout(() => {
      this.#chooseHost();
      this.hooks.onChange();
    }, this.hostTimeoutMs);
  }

  #requireHost(id: PlayerId): void {
    if (id !== this.#hostId) throw new RequestError("not_allowed", "Only the host can do that");
  }

  #requireNotPlaying(): void {
    if (this.status === "playing") throw new RequestError("not_allowed", "Wait for the current game to end");
  }

  #chooseHost(): void {
    clearTimeout(this.#hostTimer);
    this.#hostTimer = undefined;
    const members = this.#people;
    const current = this.#members.get(this.#hostId);
    this.#hostId = (members.find((m) => m.connected) ?? current ?? members[0])?.id ?? "";
  }

  #removeFromGame(member: Member): void {
    this.#guard("onLeave", () => {
      if (this.#session?.leave(member.id) === false) {
        this.#stopSession(`The game ended because ${this.#mention(member)} left`, member);
      }
    });
    this.#unpauseIfReady();
    this.#pauseIfDeserted();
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
  #stopSession(notice: string | null, leaving?: Member): void {
    const session = this.status === "playing" ? this.#session!.save() : null;
    this.#endSession(notice);
    if (!session) return;
    const names = session.players.map((id): [PlayerId, string] => [
      id,
      (this.#members.get(id) ?? (leaving?.id === id ? leaving : undefined))?.name ?? "?",
    ]);
    const bots = session.players.flatMap((id) => {
      const bot = (leaving?.id === id ? leaving : this.#members.get(id))?.bot;
      return bot ? [[id, bot]] : [];
    });
    this.#stopped = { session, names, bots: Object.fromEntries(bots) };
  }

  #endSession(notice: string | null): void {
    this.#session?.dispose();
    this.#stopBots();
    this.#session = null;
    this.#notice = notice;
    this.#stopped = null;
    this.#restoredFrom = null;
    this.#resumeWhen = null;
    this.#walkthrough = null;
  }
}
