import { expect, it, vi } from "vitest";
import { loadLast, setup, startGame, until, type Client } from "./helpers.js";

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const gone = (watching: Client, id: string) =>
  until(watching, (s) => s.room?.members.some((m) => m.id === id && !m.connected));

it("keeps the seat of someone who is only gone for a moment", async () => {
  const { a, b, proxy, connect } = await startGame({}, { seatHoldMs: 1000 });
  const bob = b.getState().playerId!;
  const c = connect("c");
  await c.joinRoom(a.getState().room!.code, "Cat");
  proxy.block();
  await gone(c, bob);
  await expect(c.takeSeat(bob)).rejects.toThrow("may still come back");
  proxy.unblock();
  await until(b, (s) => s.status === "online");
  await nap(1100);
  expect(c.getState().room!.members.some((m) => m.seatOpen)).toBe(false);
  b.close();
  await until(c, (s) => s.room?.members.some((m) => m.id === bob && m.seatOpen));
  await c.takeSeat(bob);
}, 15_000);

it("stops the clock while no player is here, and goes on with the first one back", async () => {
  const { a, b, connect } = await startGame({ turnMs: 400 });
  a.close();
  b.close();
  await nap(1500);
  const back = connect("a");
  await until(back, (s) => s.room?.game);
  expect(back.getState().room!.game).toMatchObject({ paused: false, view: { skipped: 0 } });
  await until(back, (s) => s.room?.game?.view.skipped);
}, 15_000);

it("saves the very last move when a room closes or its last player leaves", async () => {
  const { a, b, connect } = await startGame({}, { saveIntervalMs: 60_000 });
  await a.act(4);
  await a.closeRoom(a.getState().room!.code);
  await until(b, (s) => !s.room);
  await loadLast(a);
  await until(b, (s) => s.room?.game?.view.total === 4);
  const solo = connect("solo");
  await solo.createRoom("adding", "Solo");
  await solo.start();
  await solo.act(4);
  await solo.act(5);
  await solo.leaveRoom();
  await loadLast(solo);
  expect(solo.getState().room!.game!.view.total).toBe(9);
}, 15_000);

it("explains what happened to the room, even after reopening the page", async () => {
  const { a, b, connect, restart } = await startGame();
  const bob = b.getState().playerId!;
  const { code } = a.getState().room!;
  b.close();
  await gone(a, bob);
  await a.kick(bob);
  const second = connect("b");
  await until(second, (s) => s.leftBecause === "kicked");
  const cat = connect("cat");
  await cat.joinRoom(code, "Cat");
  await second.joinRoom(code, "Bob");
  const colors = () => a.getState().room!.members.map((m) => [m.name, m.color]);
  // Ann hears about others a moment after they do.
  const members = (count: number) => until(a, (s) => s.room?.members.length === count);
  await members(3);
  expect(colors()).toEqual([["Ann", 0], ["Cat", 1], ["Bob", 2]]);
  await cat.leaveRoom();
  await members(2);
  expect(colors()).toEqual([["Ann", 0], ["Bob", 2]]); // nobody changes colour
  second.close();
  await gone(a, bob);
  await a.closeRoom(code);
  const third = connect("b");
  await until(third, (s) => s.leftBecause === "closed");
  await third.createRoom("adding", "Bob");
  third.close();
  await restart();
  const fourth = connect("b");
  await until(fourth, (s) => s.leftBecause === "none");
  fourth.close();
  const fifth = connect("b");
  await until(fifth, (s) => s.status === "online");
  expect(fifth.getState().leftBecause).toBeNull(); // only said once
}, 15_000);

it("waits while the website and server have different versions", async () => {
  const { connect, stop, start } = await setup({ version: "1" });
  const onOutdated = vi.fn();
  const options = { version: "2", onOutdated, outdatedRetryMs: 50 };
  const old = connect("old", { version: "1" });
  await old.createRoom("adding", "Old");
  const b = connect("b", options);
  await until(b, (s) => s.status === "updating" && onOutdated.mock.calls.length > 1);
  const created = b.createRoom("adding", "Bob"); // sent once it can be
  await stop();
  await start({ version: undefined }); // a server from before versions existed
  await nap(300);
  expect(b.getState()).toMatchObject({ status: "updating", room: null });
  await stop();
  await start({ version: "2" });
  await created;
  expect(b.getState().status).toBe("online");
  await until(old, (s) => s.status === "updating");
}, 15_000);

it("lets only the host skip a turn, and only of whoever has to act", async () => {
  const { a, b } = await startGame();
  const [ann, bob] = [a.getState().playerId!, b.getState().playerId!];
  await expect(b.skipTurn(ann)).rejects.toThrow("Only the host");
  await expect(a.skipTurn(bob)).rejects.toThrow("not their turn");
  await a.act(1);
  await a.skipTurn(bob);
  await until(a, (s) => s.room?.game?.canAct);
  await a.act(2);
  await until(b, (s) => s.room?.game?.view.total === 3 && s.room.game.canAct);
  await b.act(1);
}, 15_000);
