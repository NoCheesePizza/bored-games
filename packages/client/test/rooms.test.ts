import { markName } from "@bored/engine";
import { expect, it } from "vitest";
import { loadLast, setup, startGame, until } from "./helpers.js";

it("plays a full game, then another", async () => {
  const { a, b } = await startGame({ target: 3 });
  await expect(b.act(1)).rejects.toThrow("not your turn");
  await expect(a.act(0)).rejects.toThrow("Add at least 1");
  await a.act(1);
  await until(b, (s) => s.room?.game?.canAct);
  await b.act(2);
  await until(a, (s) => s.room?.status === "finished");
  expect(a.getState().room!.game!.result!.winners).toEqual([a.getState().playerId]);
  await a.start();
  await until(b, (s) => s.room?.status === "playing" && s.room.game?.view.total === 0);
});

it("keeps secrets from other players", async () => {
  const { a, b } = await startGame();
  expect(JSON.stringify(a.getState())).not.toContain(`secret of ${b.getState().playerId}`);
  expect(b.getState().room!.game!.view.secret).toBe(`secret of ${b.getState().playerId}`);
});

it("only lets the host run the room", async () => {
  const { a, b } = await startGame();
  await expect(b.backToLobby()).rejects.toThrow("Only the host");
  await expect(b.kick(a.getState().playerId!)).rejects.toThrow("Only the host");
  await expect(a.setConfig({ target: 1, turnMs: 0 })).rejects.toThrow("Wait for the current game");
  await a.backToLobby();
  await until(b, (s) => s.room?.status === "lobby" && s.room.notice === "The host ended the game");
  await expect(a.setConfig({ target: "x" } as any)).rejects.toThrow("settings are not valid");
  await a.makeHost(b.getState().playerId!);
  await b.kick(a.getState().playerId!);
  await until(a, (s) => s.room === null && s.leftBecause === "kicked");
});

it("lets latecomers watch, and play the next game", async () => {
  const { a, connect } = await startGame();
  const c = connect("c");
  await c.joinRoom(a.getState().room!.code.toLowerCase(), "Cat");
  expect(c.getState().room!.game!.view.secret).toBeNull();
  await expect(c.act(1)).rejects.toThrow("not playing");
  await a.backToLobby();
  await a.start();
  await until(c, (s) => s.room?.game?.view.secret);
});

it("ends the game when a needed player leaves, and passes on the host role", async () => {
  const { a, b } = await startGame();
  await a.leaveRoom();
  expect(a.getState().leftBecause).toBe("left");
  await until(b, (s) => s.room?.status === "lobby" && s.room.hostId === s.playerId);
  expect(b.getState().room!.notice).toBe(`The game ended because ${markName("Ann", 0)} left`);
});

it("supports solo games", async () => {
  const { connect } = await setup();
  const a = connect("a");
  await a.createRoom("adding", "Ann");
  await a.start();
  await a.act(5);
  await a.act(5);
  expect(a.getState().room!.game!.view.total).toBe(10);
});

it("survives bugs in a game without affecting it or other rooms", async () => {
  const { a, connect, errors } = await startGame();
  const other = connect("other");
  await other.createRoom("adding", "Oli");
  await expect(a.act(13)).rejects.toThrow("Something went wrong");
  expect(errors).toHaveLength(1);
  await a.act(1); // still a's turn, so the failed move changed nothing
  expect(other.getState().room).not.toBeNull();
});

it("ends only the game when a timer crashes", async () => {
  const { a, errors } = await startGame({ turnMs: 1 });
  await until(a, (s) => s.room?.status === "lobby" && s.room.notice?.includes("bug"));
  expect(errors[0]).toContain("onTimer");
  await a.setConfig({ target: 5, turnMs: 0 });
  await a.start();
});

it("rejects bad names, codes and games", async () => {
  const { connect } = await setup({ maxRooms: 1 });
  const a = connect("a");
  await expect(a.createRoom("adding", "  ")).rejects.toThrow("not valid");
  await expect(a.createRoom("nope", "Ann")).rejects.toThrow("not available");
  await expect(a.joinRoom("ZZZZ", "Ann")).rejects.toThrow("no room");
  await a.createRoom("adding", "Ann");
  await expect(connect("b").createRoom("adding", "Bob")).rejects.toThrow("full");
});

it("refuses other websites", async () => {
  const { port } = await setup({ origins: ["https://good.example"] });
  const status = async (origin: string) =>
    (await fetch(`http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`, { headers: { origin } })).status;
  expect(await status("https://good.example")).toBe(200);
  expect(await status("https://evil.example")).toBe(403);
  const games = await fetch(`http://127.0.0.1:${port}/games`);
  expect(await games.json()).toEqual([{ id: "adding", name: "Adding", minPlayers: 1, maxPlayers: 3, canSkip: true, canLeave: false, bots: [] }]);
});

it("lists rooms to people outside, and lets anyone close one without losing the game", async () => {
  const { a, b, connect } = await startGame();
  await a.act(5);
  await until(a, (s) => s.saves[0]?.status === "playing");
  const c = connect("c");
  await until(c, (s) => s.rooms?.length === 1);
  const { code } = a.getState().room!;
  expect(c.getState().rooms![0]).toMatchObject({
    code, gameName: "Adding", status: "playing", host: "Ann", members: ["Ann", "Bob"], colors: [0, 1], connected: 2,
  });

  await c.closeRoom(code);
  await until(a, (s) => s.room === null && s.leftBecause === "closed");
  await until(b, (s) => s.room === null);
  await until(c, (s) => s.rooms?.length === 0);
  await c.closeRoom(code); // already gone

  await loadLast(a);
  await until(b, (s) => s.room?.game?.view.total === 5);
  await until(c, (s) => s.rooms?.length === 1);
});
