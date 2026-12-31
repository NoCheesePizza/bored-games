import { defineGame } from "@bored/engine";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import type { GameClient } from "../src/index.js";
import { setup, startGame, until, type Client } from "./helpers.js";

const ids = (client: Client) => client.getState().records.map((r) => r.id);

/** Plays a one-player game and leaves. */
async function playAlone(client: Client, name: string) {
  await client.createRoom("adding", name);
  await client.setConfig({ target: 5, turnMs: 0 });
  await client.start();
  await client.act(5);
  await until(client, (s) => s.room?.record);
  const { id } = client.getState().room!.record!;
  await client.leaveRoom();
  return id;
}

it("records a finished game once for everyone, with names and winners", async () => {
  const { a, b } = await startGame({ target: 5 });
  expect(a.getState().room!.record).toBeNull();
  await a.act(5);
  await until(b, (s) => s.records.length === 1);
  expect(b.getState().records).toEqual(a.getState().records);
  expect(b.getState().records[0]).toMatchObject({
    gameId: "adding",
    players: [
      { name: "Ann", won: true },
      { name: "Bob", won: false },
    ],
  });
  await a.start();
  await until(b, (s) => s.room?.status === "playing");
  await a.act(5);
  await until(b, (s) => s.records.length === 2);
  expect(a.getState().records).toHaveLength(2);
});

it("does not record a game that was ended early", async () => {
  const { a, b } = await startGame();
  await a.act(1);
  await a.backToLobby();
  await until(b, (s) => s.room?.status === "lobby");
  expect([...ids(a), ...ids(b)]).toEqual([]);
});

it("swaps past results when friends meet, including through someone who has left", async () => {
  const { connect } = await setup();
  const [a, b, c] = [connect("a"), connect("b"), connect("c")];
  const one = await playAlone(a, "Ann");
  const two = await playAlone(b, "Bob");
  const three = await playAlone(c, "Cat");

  await a.createRoom("adding", "Ann");
  const { code } = a.getState().room!;
  await b.joinRoom(code, "Bob");
  await until(a, (s) => s.records.length === 2);
  await until(b, (s) => s.records.length === 2);
  await a.leaveRoom();
  await c.joinRoom(code, "Cat");
  await until(c, (s) => s.records.length === 3);
  await until(b, (s) => s.records.length === 3);
  expect(ids(b).sort()).toEqual([one, two, three].sort());
  // Still there after closing the page.
  c.close();
  expect(ids(connect("c"))).toHaveLength(3);
});

it("catches up on results shared while disconnected", async () => {
  const { b, proxy, connect, a } = await startGame();
  proxy.block();
  await until(b, (s) => s.status === "reconnecting");
  const c = connect("c");
  const id = await playAlone(c, "Cat");
  await c.joinRoom(a.getState().room!.code, "Cat");
  await until(a, (s) => s.records.length === 1);
  proxy.unblock();
  await until(b, (s) => s.records[0]?.id === id, 8000);
}, 15_000);

it("counts a finished game once even after the server restarts and it is restored", async () => {
  const { a, b, restart } = await startGame({ target: 5 });
  await a.act(5);
  await until(b, (s) => s.records.length === 1 && s.saves[0]?.status === "finished");
  const before = a.getState().records;
  await restart();
  await until(a, (s) => s.status === "online" && s.room === null, 8000);
  await a.restore(a.getState().saves[0]!.uid);
  await until(b, (s) => s.room?.record, 8000);
  expect(a.getState().records).toEqual(before);
  expect(b.getState().records).toEqual(before);
}, 20_000);

it("remembers what players had in earlier games, even in another room or on another server", async () => {
  const game = defineGame({
    id: "quiz",
    name: "Quiz",
    minPlayers: 1,
    maxPlayers: 2,
    defaultConfig: {},
    config: z.object({}),
    action: z.number(),
    setup: ({ remembered }) => ({ had: [...remembered], question: `q${remembered.length + 1}` }),
    activePlayers: () => [],
    remember: (s) => [s.question],
    act: () => {},
    view: (s) => s,
    result: () => ({ winners: [] }),
  });
  const { connect, restart } = await setup({ games: [game] });
  const [a, b] = [connect("a"), connect("b")] as unknown as GameClient<{ had: string[] }>[];
  const had = (client: GameClient<{ had: string[] }>) => client.getState().room?.game?.view.had;
  await a!.createRoom("quiz", "Ann");
  await a!.start();
  await a!.start();
  expect(had(a!)).toEqual(["q1"]);
  await a!.leaveRoom();
  await restart();

  await b!.createRoom("quiz", "Bob");
  await a!.joinRoom(b!.getState().room!.code, "Ann");
  await vi.waitFor(async () => {
    await b!.start();
    expect(had(b!)).toContain("q2"); // only Ann had this one
  });
}, 15_000);
