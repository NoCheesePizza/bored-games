import { expect, it } from "vitest";
import { loadLast, adding, setup, startGame, until, type Client } from "./helpers.js";

const total = (client: Client) => client.getState().room?.game?.view.total;
const lost = (client: Client) => until(client, (s) => s.status === "online" && s.room === null, 8000);

it("brings everyone back after a crash when one player restores", async () => {
  const { a, b, proxy, stop, start } = await startGame({}, { saveIntervalMs: 0 });
  await a.act(4);
  await until(b, (s) => s.room?.game?.canAct);
  const { game } = b.getState().room!;
  await until(b, (s) => s.saves[0]?.status === "playing");
  await new Promise((r) => setTimeout(r, 30));
  proxy.cut();
  await stop();
  await start();
  await lost(a);
  await lost(b);
  expect(a.getState().leftBecause).toBe("none");
  expect(a.getState().saves[0]).toMatchObject({ gameName: "Adding", players: ["Ann", "Bob"], hasGame: true });

  await loadLast(a);
  await until(b, (s) => s.room?.game?.canAct && !s.room.game.paused);
  expect(b.getState().room!.code).toBe(a.getState().room!.code);
  expect(b.getState().room!.game!.view).toEqual(game!.view);
  await b.act(1);
  await until(a, () => total(a) === 5);
  await a.backToLobby(); // still the host
}, 15_000);

it("gives the usual value to settings that a save does not have yet", async () => {
  const { a } = await startGame({ target: 50 });
  await a.act(4);
  await until(a, (s) => s.saves[0]?.status === "playing");
  const save = JSON.parse(a.exportSave(a.getState().saves[0]!.uid)!);
  delete save.config.turnMs;
  await a.backToLobby();
  await a.loadSave(a.importSave(JSON.stringify(save)));
  await until(a, (s) => s.room?.game?.view.total === 4);
  expect(a.getState().room!.config).toEqual({ target: 50, turnMs: 0 });
}, 15_000);

it("waits for missing players without running their clock, unless told to go on", async () => {
  const { a, b, proxy, restart } = await startGame({ turnMs: 3000 });
  proxy.block();
  await restart();
  await lost(a);
  await loadLast(a);
  expect(a.getState().room!.game!.paused).toBe(true);
  expect(a.getState().room!.members.map((m) => m.connected)).toEqual([true, false]);
  await expect(a.act(1)).rejects.toThrow("paused");
  const left = a.timeLeft("turn")!;
  expect(left).toBeGreaterThan(1000);
  await new Promise((r) => setTimeout(r, 200));
  expect(a.timeLeft("turn")).toBe(left);

  await a.setPaused(false);
  await a.act(1);
  proxy.unblock();
  await until(b, (s) => s.room?.game?.view.total === 1, 8000);
}, 15_000);

it("prefers the newest save when an outdated one is restored first", async () => {
  const { a, b, proxy, stop, start } = await startGame();
  await until(b, (s) => s.saves[0]?.status === "playing");
  proxy.block();
  await a.act(7); // b never hears of this
  await until(a, () => total(a) === 7);
  await stop();
  await start();
  await lost(a);
  proxy.unblock();
  await lost(b);
  await loadLast(b);
  await until(a, () => total(a) === 7);
  await until(b, () => total(b) === 7);
  await until(b, (s) => s.room?.game?.canAct && !s.room.game.paused);
  await b.act(1);
  await until(a, () => total(a) === 8);
}, 15_000);

it("keeps moves made since restoring, even if a newer old save turns up", async () => {
  const { a, b, proxy, stop, start, connect } = await startGame();
  await a.act(1);
  await until(b, (s) => s.room?.game?.canAct && s.saves[0]?.status === "playing");
  await new Promise((r) => setTimeout(r, 100));
  proxy.block();
  await a.rename("Anna");
  await until(a, (s) => s.saves[0]?.players.includes("Anna"));
  a.close();
  await stop();
  await start();
  proxy.unblock();
  await lost(b);
  await loadLast(b);
  await b.setPaused(false);
  await b.act(1);
  const again = connect("a");
  await until(again, () => total(again) === 2);
  await new Promise((r) => setTimeout(r, 200));
  expect(total(b)).toBe(2);
  expect(again.getState().room!.members[0]!.name).toBe("Ann");
}, 15_000);

it("copes with everyone loading it at the same moment, and with crashing twice", async () => {
  const { a, b, restart } = await startGame();
  await a.act(2);
  for (let i = 0; i < 2; ++i) {
    await restart();
    await lost(a);
    await lost(b);
    const results = await Promise.allSettled([loadLast(a), loadLast(b)]);
    const [first, second] = results[0]!.status === "fulfilled" ? [a, b] : [b, a];
    expect(results.map((r) => (r.status === "rejected" ? r.reason.message : "")).join("")).toMatch(
      // The second is for somebody who was brought into the game before asking for a room.
      /^(That game is still going in room \w+|Only the host can do that)/,
    );
    await second.joinRoom(first.getState().room!.code, "Late");
    await until(a, (s) => s.room?.game && !s.room.game.paused);
    expect(a.getState().room!.code).toBe(b.getState().room!.code);
    await (i === 0 ? b : a).act(1);
  }
  await until(b, () => total(b) === 4);
}, 25_000);

it("restores after everyone closed the page and the room expired", async () => {
  const { a, b, connect, storages } = await startGame({}, { emptyRoomMs: 100 });
  await a.act(3);
  await until(b, () => total(b) === 3);
  // Saves are sent a moment after the move, and closing before that would leave only an older one.
  await until(a, () => [...storages.get("a")!.values()].some((saved) => /total\\*":3/.test(saved)));
  a.close();
  b.close();
  await new Promise((r) => setTimeout(r, 400));
  const later = connect("a");
  await until(later, (s) => s.status === "online" && s.saves.length === 1);
  expect(later.getState().room).toBeNull();
  await loadLast(later);
  const friend = connect("b"); // just opens the page
  await until(friend, (s) => s.room?.game?.canAct && !s.room.game.paused);
});

it("gives a disconnected player's seat to a newcomer for good", async () => {
  const { a, b, connect, proxy, restart } = await startGame({ target: 8 });
  const bob = b.getState().playerId!;
  const secret = b.getState().room!.game!.view.secret;
  const { code } = a.getState().room!;
  const c = connect("c");
  await c.joinRoom(code, "Cat");
  expect(c.getState().room!.game!.players).toHaveLength(2); // only watching
  await expect(c.takeSeat(bob)).rejects.toThrow("is back");
  proxy.block();
  await until(c, (s) => s.room?.members.some((m) => m.id === bob && m.seatOpen));
  await expect(a.takeSeat(bob)).rejects.toThrow("already have a seat");
  await c.takeSeat(bob);
  expect(c.getState().room!.game!.view.secret).toBe(secret);
  expect(c.getState().room!.members.map((m) => m.name)).toEqual(["Ann", "Cat"]);
  await a.act(4);
  await until(c, (s) => s.room?.game?.canAct);

  // Bob comes back as a newcomer, and can take Ann's seat once she is gone.
  proxy.unblock();
  await until(b, (s) => s.status === "online" && s.room?.members.length === 3, 8000);
  expect(b.getState().room!.game!.canAct).toBe(false);
  expect(b.getState().room!.game!.view.secret).toBeNull();
  const ann = a.getState().playerId!;
  await expect(b.takeSeat(ann)).rejects.toThrow("is back");
  a.close();
  await until(b, (s) => s.room?.members.some((m) => m.id === ann && m.seatOpen));
  await b.takeSeat(ann);
  expect(b.getState().room!.hostId).toBe(bob); // Ann was the host
  await c.act(1);
  await until(b, (s) => s.room?.game?.canAct);
  await new Promise((r) => setTimeout(r, 100));

  // It stays that way in the save.
  await restart();
  await lost(b);
  await loadLast(b);
  await until(b, (s) => s.room?.game && !s.room.game.paused, 8000);
  await b.act(3);
  await until(c, (s) => s.room?.totals);
  expect(c.getState().room!.totals!.players.map((p) => p.name)).toEqual(["Host", "Cat"]);
}, 25_000);

it("lets a newcomer into a loaded game that is waiting for someone", async () => {
  const { a, b, proxy, restart, connect } = await startGame({ turnMs: 60_000 });
  const bob = b.getState().playerId!;
  proxy.block();
  await restart();
  await lost(a);
  await loadLast(a);
  const c = connect("c");
  await c.joinRoom(a.getState().room!.code, "Cat");
  expect(c.getState().room!.game!.paused).toBe(true);
  await until(c, (s) => s.room?.members.some((m) => m.id === bob && m.seatOpen));
  await c.takeSeat(bob);
  expect(c.getState().room!.game!.paused).toBe(false);
}, 15_000);

it("moves a save to a device that was never in the game", async () => {
  const { a, connect, restart } = await startGame();
  await a.act(6);
  await until(a, (s) => s.room?.game?.canAct === false && s.saves[0]);
  await new Promise((r) => setTimeout(r, 50));
  const text = a.exportSave(a.getState().saves[0]!.uid)!;
  await restart();
  const other = connect("other");
  await until(other, (s) => s.status === "online");
  expect(() => other.importSave("{}")).toThrow("not a saved game");
  await other.createRoom("adding", "Other");
  await other.loadSave(other.importSave(text));
  expect(total(other)).toBe(6);
});

it("undoes a game ending because someone left by accident", async () => {
  const { a, b } = await startGame();
  await a.act(9);
  const { code } = a.getState().room!;
  await b.leaveRoom();
  await until(a, (s) => s.room?.status === "lobby" && s.room.canContinue);
  expect(b.getState().saves).toMatchObject([{ hasGame: true }]);
  await a.continueGame();
  expect(a.getState().room!.game!.paused).toBe(true);
  await b.joinRoom(code, "Bob");
  await until(b, (s) => s.room?.game?.canAct && !s.room.game.paused && s.room.game.view.total === 9);
});

it("keeps a game that a bug interrupted, so it can continue once fixed", async () => {
  const { a } = await startGame({ turnMs: 1 });
  await until(a, (s) => s.room?.status === "lobby" && s.room.notice?.includes("bug") && s.room.canContinue);
});

it("refuses saves it cannot use, and still works afterwards", async () => {
  const { a, stop, start, errors } = await startGame();
  const { uid } = a.getState().saves[0]!;
  await stop();
  await start({ games: [{ ...adding, saveVersion: 2 }] });
  await lost(a);
  await expect(loadLast(a)).rejects.toThrow("has been updated");
  await stop();
  await start({ games: [{ ...adding, id: "other" }] });
  await lost(a);
  await a.createRoom("other", "Ann");
  await expect(a.loadSave(uid)).rejects.toThrow("not available");
  await stop();
  await start();
  await lost(a);
  const broken = a.exportSave(uid)!.replace(/"state":"/, '"state":"oops');
  a.deleteSave(uid);
  await a.createRoom("adding", "Ann");
  await expect(a.loadSave(uid)).rejects.toThrow("no longer exists");
  await expect(a.loadSave(a.importSave(broken))).rejects.toThrow("could not be loaded");
  expect(errors).toHaveLength(1);
  await a.start();
}, 20_000);

it("works when the browser has no storage", async () => {
  const { port, connect } = await setup();
  void connect;
  const { GameClient } = await import("../src/index.js");
  const fail = () => {
    throw new Error("blocked");
  };
  const client: Client = new GameClient({
    url: `http://127.0.0.1:${port}`,
    storage: { getItem: fail, setItem: fail, removeItem: fail },
  });
  await client.createRoom("adding", "Ann");
  await until(client, (s) => s.saves.length === 1);
  client.close();
});

it("sends a final save when the server is asked to stop", async () => {
  const { a, restart } = await startGame({}, { saveIntervalMs: 60_000 });
  await a.act(8); // too soon after the last save for this one to be sent normally
  await restart();
  await lost(a);
  await loadLast(a);
  expect(total(a)).toBe(8);
}, 15_000);

it("lets only the host load a save, into the room everyone is already in", async () => {
  const { a, b, connect, restart } = await startGame();
  await a.act(3);
  await until(b, (s) => s.room?.game?.canAct);
  await new Promise((r) => setTimeout(r, 50));
  await restart();
  await lost(a);
  await lost(b);
  const c = connect("c");
  await c.createRoom("adding", "Cat");
  const { code } = c.getState().room!;
  const mine = a.getState().saves[0]!.uid;
  await a.joinRoom(code, "Annie");
  await expect(a.loadSave(mine)).rejects.toThrow("Only the host");
  await c.makeHost(a.getState().playerId!);
  await a.loadSave(mine);
  await until(b, (s) => s.room?.game?.canAct && !s.room.game.paused); // was in the main menu
  await until(c, () => total(c) === 3);
  expect(c.getState().room).toMatchObject({ code, hostId: a.getState().playerId });
  expect(c.getState().room!.members.map((m) => m.name)).toEqual(["Annie", "Bob", "Cat"]);
  await expect(a.loadSave(mine)).rejects.toThrow("current game");
  await until(c, (s) => s.saves.length === 1); // the room it was before had nothing worth keeping
}, 15_000);

it("does not take a game away from people still playing it, and can go back to an older file", async () => {
  const { a, b, connect } = await startGame();
  await until(b, (s) => s.saves[0]?.status === "playing");
  const text = b.exportSave(b.getState().saves[0]!.uid)!;
  const c = connect("c");
  await c.createRoom("adding", "Cat");
  await expect(c.loadSave(c.importSave(text))).rejects.toThrow(`still going in room ${a.getState().room!.code}`);
  await a.act(5);
  await until(b, () => total(b) === 5);
  await a.backToLobby();
  await a.loadSave(a.importSave(text));
  await new Promise((r) => setTimeout(r, 200));
  expect([total(a), total(b)]).toEqual([0, 0]);
}, 15_000);

it("keeps somebody in the game who asks for a new room just as a friend loads the save", async () => {
  const { a, b, proxy, restart } = await startGame();
  await a.act(2);
  await until(a, (s) => s.saves[0]?.status === "playing");
  await restart();
  await lost(a);
  await lost(b);
  proxy.loseReplies(true); // so Bob still sees the main menu
  await loadLast(a);
  const asked = b.createRoom("adding", "Bob");
  await new Promise((r) => setTimeout(r, 50));
  proxy.loseReplies(false);
  proxy.cut();
  await asked;
  await until(b, (s) => s.room?.game && !s.room.game.paused);
  expect(b.getState().room!.code).toBe(a.getState().room!.code);
  expect(a.getState().room!.notice).toBeNull();
  expect(total(a)).toBe(2);
}, 15_000);
