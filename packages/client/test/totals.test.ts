import { expect, it } from "vitest";
import { startGame, until, type Client } from "./helpers.js";

const lines = (client: Client) =>
  client.getState().room!.totals?.players.map(({ name, won, points, last }) => [name, won, points, last]);

it("adds up results until the leader resets them", async () => {
  const { a, b, connect } = await startGame({ target: 5 });
  expect(a.getState().room!.totals).toBeNull();
  await expect(a.resetTotals()).rejects.toThrow("current game");
  await a.act(5);
  await until(b, (s) => s.room?.totals?.games === 1);
  expect(lines(b)).toEqual([["Ann", 1, 1, 1], ["Bob", 0, 0, 0]]);

  // Someone new, and someone who sits one out.
  const c = connect("c");
  await c.joinRoom(a.getState().room!.code, "Cat");
  await b.setSpectating(true);
  await a.start();
  await a.act(5);
  await until(c, (s) => s.room?.totals?.games === 2);
  expect(lines(c)).toEqual([["Ann", 2, 2, 1], ["Bob", 0, 0, null], ["Cat", 0, 0, 0]]);

  await expect(b.resetTotals()).rejects.toThrow("leader");
  await a.resetTotals();
  expect(a.getState().room!.totals).toBeNull();
  await a.backToLobby();
  expect(a.getState().room!.totals).toBeNull();
  await a.start();
  await a.act(5);
  expect(a.getState().room!.totals!.games).toBe(1);
  expect(a.getState().records).toHaveLength(3); // the leaderboard keeps everything
});

it("keeps totals through a server restart without adding a game twice", async () => {
  const { a, b, restart } = await startGame({ target: 5 });
  await a.act(5);
  await until(b, (s) => s.saves[0]?.status === "finished");
  await until(a, (s) => s.saves[0]?.status === "finished");
  await restart();
  await until(a, (s) => s.status === "online" && s.room === null, 8000);
  await a.restore(a.getState().saves[0]!.uid);
  await until(b, (s) => s.room?.totals, 8000);
  expect(lines(a)).toEqual([["Ann", 1, 1, 1], ["Bob", 0, 0, 0]]);
  await a.start();
  await a.act(5);
  await until(b, (s) => s.room?.totals?.games === 2);
}, 20_000);
