import { expect, it } from "vitest";
import { setup, startGame, until } from "./helpers.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it("reconnects by itself after a silent drop, keeping seat and secret", async () => {
  const { a, b, proxy } = await startGame();
  const before = b.getState().room!.game!.view.secret;
  proxy.drop();
  await a.act(1);
  await until(b, (s) => s.status === "reconnecting");
  expect(b.getState().room).not.toBeNull(); // the screen can stay as it is
  await until(b, (s) => s.status === "online");
  expect(b.getState().room!.game!.view).toEqual({ total: 1, skipped: 0, secret: before });
  await b.act(1);
  await until(a, (s) => s.room?.members.every((m) => m.connected));
});

it("sends a move made during a silent drop, exactly once", async () => {
  const { a, b, proxy } = await startGame();
  await a.act(1);
  await until(b, (s) => s.room?.game?.canAct);
  proxy.drop();
  await b.act(5);
  await until(a, (s) => s.room?.game?.view.total === 6);
});

it("does not repeat a move whose reply was lost", async () => {
  const { a, b, proxy } = await startGame();
  await a.act(1);
  await until(b, (s) => s.room?.game?.canAct);
  proxy.loseReplies(true);
  const move = b.act(5);
  await until(a, (s) => s.room?.game?.view.total === 6); // it did arrive
  await a.act(1); // so it is b's turn again when the move is resent
  proxy.drop();
  proxy.loseReplies(false);
  await move;
  await until(b, (s) => s.room?.game?.view.total === 7 && s.room.game.canAct);
});

it("keeps the game going while someone is offline, and rejects their late move", async () => {
  const { a, b, proxy } = await startGame({ turnMs: 400 });
  await until(b, (s) => s.room?.game?.canAct);
  proxy.block();
  const late = expect(b.act(50)).rejects.toThrow("Too late");
  await until(a, (s) => s.room?.members.some((m) => !m.connected));
  await until(a, (s) => (s.room?.game?.view.skipped ?? 0) >= 4);
  proxy.unblock();
  await late;
  expect(b.getState().room!.game!.view.secret).toContain("secret of");
  expect(b.timeLeft("turn")).toBeLessThanOrEqual(400);
});

it("restores a player who refreshes the page", async () => {
  const { a, b, connect } = await startGame();
  const secret = b.getState().room!.game!.view.secret;
  b.close();
  const refreshed = connect("b");
  await until(refreshed, (s) => s.room?.game?.view.secret === secret);
  await a.act(1);
  await until(refreshed, (s) => s.room?.game?.canAct);
  await refreshed.act(1);
});

it("is not kicked when the old connection is noticed late", async () => {
  const { b, a, proxy, connect } = await startGame();
  proxy.block(); // b's old connection is silent and still open on the server
  const refreshed = connect("b");
  await until(refreshed, (s) => s.room?.status === "playing");
  await sleep(600); // longer than the server needs to give up on the old one
  expect(refreshed.getState().status).toBe("online");
  expect(a.getState().room!.members.every((m) => m.connected)).toBe(true);
  void b;
});

it("pauses the first tab when a second one opens, without a fight", async () => {
  const { b, connect } = await startGame();
  const second = connect("b");
  await until(b, (s) => s.status === "replaced");
  await expect(b.act(1)).rejects.toThrow("another tab");
  await sleep(500);
  expect(b.getState().status).toBe("replaced");
  expect(second.getState().status).toBe("online");
  b.takeOver();
  await until(b, (s) => s.status === "online" && s.room?.status === "playing");
  await until(second, (s) => s.status === "replaced");
});

it("notices a dead connection quickly when the player comes back to the tab", async () => {
  const { b, proxy } = await startGame({}, { pingIntervalMs: 20_000, pingTimeoutMs: 20_000 });
  proxy.drop();
  await sleep(200);
  expect(b.getState().status).toBe("online"); // it has no idea yet
  b.checkConnection();
  await until(b, (s) => s.status === "reconnecting", 1000);
  await until(b, (s) => s.status === "online", 2000);
});

it("retries at once when asked while offline", async () => {
  const { b, proxy } = await startGame();
  proxy.block();
  await until(b, (s) => s.status === "reconnecting");
  proxy.unblock();
  b.checkConnection();
  await until(b, (s) => s.status === "online" && s.room?.status === "playing", 1000);
});

it("tells players when a server restart ended their game", async () => {
  const { a, b, restart } = await startGame();
  const id = a.getState().playerId;
  await restart();
  for (const client of [a, b]) await until(client, (s) => s.status === "online" && s.room === null, 8000);
  expect(a.getState().leftBecause).toBe("none");
  expect(a.getState().playerId).toBe(id);
  await a.createRoom("adding", "Ann");
  expect(a.getState().room!.status).toBe("lobby");
}, 15_000);

it("passes leadership on only after the leader has been gone a while", async () => {
  const { connect, proxy } = await setup({ leaderTimeoutMs: 400 });
  const lead = connect("lead", { viaProxy: true });
  const other = connect("other");
  await lead.createRoom("adding", "Lee");
  await other.joinRoom(lead.getState().room!.code, "Oli");
  proxy.drop();
  await until(other, (s) => s.room?.members.some((m) => !m.connected));
  await until(lead, (s) => s.status === "online");
  await sleep(500);
  expect(other.getState().room!.leaderId).toBe(lead.getState().playerId);
  proxy.block();
  await until(other, (s) => s.room?.leaderId === s.playerId);
});

it("closes a room once everyone has been gone for long enough", async () => {
  const { connect } = await setup({ emptyRoomMs: 200 });
  const a = connect("a");
  await a.createRoom("adding", "Ann");
  const { code } = a.getState().room!;
  a.close();
  await sleep(500);
  await expect(connect("b").joinRoom(code, "Bob")).rejects.toThrow("no room");
});
