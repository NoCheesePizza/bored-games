import net from "node:net";
import { defineGame, RuleError, type PlayerId } from "@bored/engine";
import { createGameServer, type GameServer, type GameServerOptions } from "@bored/server";
import { onTestFinished, vi } from "vitest";
import { z } from "zod";
import { GameClient, type ClientState, type GameClientOptions } from "../src/index.js";

/** Players take turns adding to a total. Each has a secret, and a timer can skip slow players. */
export const adding = defineGame({
  id: "adding",
  name: "Adding",
  minPlayers: 1,
  maxPlayers: 3,
  defaultConfig: { target: 100, turnMs: 0 },
  config: z.object({ target: z.number().int(), turnMs: z.number() }),
  action: z.number(),
  setup: (ctx) => {
    if (ctx.config.turnMs) ctx.setTimer("turn", ctx.config.turnMs);
    return {
      order: [...ctx.players],
      turn: 0,
      total: 0,
      skipped: 0,
      target: ctx.config.target,
      secrets: Object.fromEntries(ctx.players.map((id) => [id, `secret of ${id}`])) as Record<PlayerId, string>,
    };
  },
  activePlayers: (s) => [s.order[s.turn % s.order.length]!],
  act: (s, _player, amount, ctx) => {
    if (amount === 13) throw new Error("bug in the rules");
    if (amount < 1) throw new RuleError("Add at least 1");
    s.total += amount;
    ++s.turn;
    if (ctx.config.turnMs) ctx.setTimer("turn", ctx.config.turnMs);
  },
  onTimer: (s, _name, ctx) => {
    ++s.skipped;
    ++s.turn;
    if (s.skipped === 50) throw new Error("bug in the timer");
    ctx.setTimer("turn", ctx.config.turnMs);
  },
  onSkip: (s) => void ++s.turn,
  view: (s, viewer) => ({
    total: s.total,
    skipped: s.skipped,
    secret: viewer ? (s.secrets[viewer] ?? null) : null,
  }),
  result: (s) => (s.total >= s.target ? { winners: [s.order[0]!] } : null),
});

export type View = ReturnType<typeof adding.view>;
export type Client = GameClient<View, number, { target: number; turnMs: number }>;

/** Forwards traffic, and can go silent without closing anything, like a phone losing signal. */
export class Proxy {
  port = 0;
  target = 0;
  #blocked = false;
  #links = new Set<{ dead: boolean; up: net.Socket; down: net.Socket }>();
  #dropReplies = false;
  #server = net.createServer((down) => {
    const link = { dead: this.#blocked, down, up: net.connect(this.target, "127.0.0.1") };
    this.#links.add(link);
    down.on("data", (data) => link.dead || link.up.write(data));
    link.up.on("data", (data) => link.dead || this.#dropReplies || down.write(data));
    for (const [from, to] of [[down, link.up], [link.up, down]] as const) {
      from.on("error", () => {});
      from.on("close", () => link.dead || to.destroy());
    }
  });

  async listen(target: number) {
    this.target = target;
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
    this.port = (this.#server.address() as net.AddressInfo).port;
  }
  /** Existing connections go silent. New ones work. */
  drop() {
    for (const link of this.#links) link.dead = true;
  }
  block() {
    this.#blocked = true;
    this.drop();
  }
  unblock() {
    this.#blocked = false;
  }
  /** The server still hears the client, but its answers get lost. */
  loseReplies(lose: boolean) {
    this.#dropReplies = lose;
  }
  /** Break every connection at once, as if the server had crashed. */
  cut() {
    for (const { up, down } of this.#links) {
      up.destroy();
      down.destroy();
    }
    this.#links.clear();
  }
  close() {
    for (const { up, down } of this.#links) {
      up.destroy();
      down.destroy();
    }
    this.#server.close();
  }
}

export async function setup(options: Partial<GameServerOptions> = {}) {
  const errors: string[] = [];
  const create = (overrides: Partial<GameServerOptions> = {}) =>
    createGameServer({
      games: [adding],
      origins: "*",
      pingIntervalMs: 100,
      pingTimeoutMs: 200,
      saveIntervalMs: 20,
      seatHoldMs: 50,
      botPauseMs: 5,
      logError: (message) => errors.push(message),
      ...options,
      ...overrides,
    });
  let server: GameServer = create();
  const port = await server.listen(0);
  const proxy = new Proxy();
  await proxy.listen(port);
  const clients: Client[] = [];
  const storages = new Map<string, Map<string, string>>();

  onTestFinished(async () => {
    for (const client of clients) client.close();
    proxy.close();
    await server.close();
  });

  return {
    port,
    proxy,
    errors,
    /** The same name is the same player, as if using the same browser. */
    connect(name: string, { viaProxy = false, ...more }: { viaProxy?: boolean } & Partial<GameClientOptions> = {}): Client {
      const saved = storages.get(name) ?? new Map<string, string>();
      storages.set(name, saved);
      const client: Client = new GameClient({
        url: `http://127.0.0.1:${viaProxy ? proxy.port : port}`,
        storage: {
          getItem: (key) => saved.get(key) ?? null,
          setItem: (key, value) => void saved.set(key, value),
          removeItem: (key) => void saved.delete(key),
        },
        probeTimeoutMs: 100,
        connectTimeoutMs: 500,
        ...more,
      });
      clients.push(client);
      return client;
    },
    storages,
    async stop() {
      await server.close();
    },
    async start(overrides: Partial<GameServerOptions> = {}) {
      server = create(overrides);
      await server.listen(port);
    },
    async restart() {
      await server.close();
      server = create();
      await server.listen(port);
    },
  };
}

export function until(client: Client, check: (state: ClientState<View, any>) => unknown, timeout = 5000) {
  return vi.waitFor(
    () => {
      if (!check(client.getState())) throw new Error(`Still waiting: ${JSON.stringify(client.getState())}`);
    },
    { timeout, interval: 10 },
  );
}

/** Carries on with a client's newest save, as the host of a new room if it is not in one. */
export async function loadLast(client: Client, gameId = "adding") {
  const { uid } = client.getState().saves[0]!;
  if (!client.getState().room) await client.createRoom(gameId, "Host");
  await client.loadSave(uid);
}

/** Two players in a started game. `a` hosts and `b` goes through the proxy. */
export async function startGame(config: { target?: number; turnMs?: number } = {}, options: Partial<GameServerOptions> = {}) {
  const env = await setup(options);
  const a = env.connect("a", { viaProxy: options.saveIntervalMs === 0 });
  const b = env.connect("b", { viaProxy: true });
  await a.createRoom("adding", "Ann");
  await b.joinRoom(a.getState().room!.code, "Bob");
  await a.setConfig({ target: 100, turnMs: 0, ...config });
  await a.start();
  await until(b, (s) => s.room?.status === "playing");
  return { ...env, a, b };
}
