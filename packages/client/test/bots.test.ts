import { withBots, type BotLevel } from "@bored/engine";
import { expect, it } from "vitest";
import { adding, loadLast, setup, until, type Client, type View } from "./helpers.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Adds the same number each time, after looking at its own secret and nobody else's. */
const adds = (id: string, amount: number): BotLevel<View, number> => ({
  id,
  name: id,
  *choose({ me, view }) {
    yield;
    if (view.secret !== `secret of ${me}`) throw new Error("This is not its own view");
    return amount;
  },
});
const withLevels = (...levels: BotLevel<View, number>[]) => ({ games: [withBots(adding, levels), { ...adding, id: "other", name: "Other" }] });

const room = (client: Client) => client.getState().room!;
const bots = (client: Client) => room(client).members.filter((m) => m.bot);
const total = (client: Client) => room(client).game!.view.total;

async function withBot(...levels: BotLevel<View, number>[]) {
  const env = await setup(withLevels(...levels));
  const a = env.connect("a");
  await a.createRoom("adding", "Ann");
  await a.addBot(levels[0]!.id);
  return { ...env, a };
}

it("plays with bots, which the host adds, changes and removes", async () => {
  const { a, connect, errors } = await withBot(adds("easy", 1), adds("hard", 20));
  const b = connect("b");
  await b.joinRoom(room(a).code, "Bob");
  await expect(b.addBot("easy")).rejects.toThrow("host");
  await expect(a.addBot("genius")).rejects.toThrow("no bots like that");
  await expect(a.makeHost(bots(a)[0]!.id)).rejects.toThrow();
  await expect(a.addBot("easy")).rejects.toThrow("no room");
  await b.leaveRoom();
  await a.addBot("easy");
  await a.kick(bots(a)[1]!.id);
  expect(bots(a)).toMatchObject([{ bot: "easy", connected: true }]);
  await a.setBotLevel(bots(a)[0]!.id, "hard");

  await a.start();
  await a.act(1);
  await until(a, () => total(a) === 21);
  await a.act(1);
  await until(a, () => total(a) === 42);
  await expect(a.addBot("easy")).rejects.toThrow("current game");
  await a.act(58);
  expect(room(a).status).toBe("finished");
  expect(room(a).totals!.players).toHaveLength(2);
  expect(errors).toEqual([]);
});

it("does nothing while the game is paused or nobody is there", async () => {
  const { a, connect } = await withBot(adds("easy", 1));
  await a.setConfig({ target: 1000, turnMs: 0 });
  await a.addBot("easy");
  await a.setSpectating(true);
  await a.start();
  await until(a, () => total(a) > 3);
  await a.setPaused(true);
  const paused = total(a);
  await sleep(50);
  expect(total(a)).toBe(paused);
  await a.setPaused(false);
  await until(a, () => total(a) > paused);

  a.close();
  await sleep(50);
  const back = connect("a");
  await until(back, (s) => s.room);
  const before = total(back);
  await until(back, () => total(back) > before);
  // It had 50 ms to play ten times or so without anyone watching.
  expect(before - paused).toBeLessThan(30);
});

it("closes the room when only bots are left", async () => {
  const { a, connect } = await withBot(adds("easy", 1));
  await a.start();
  const b = connect("b");
  await until(b, (s) => s.rooms?.length === 1 && s.rooms[0]!.members.length === 1);
  await a.leaveRoom();
  await until(b, (s) => s.rooms?.length === 0);
});

it("lets a newcomer take over from a bot", async () => {
  const { a, connect } = await withBot(adds("easy", 1));
  await a.start();
  const b = connect("b");
  await b.joinRoom(room(a).code, "Bob");
  const bot = bots(a)[0]!.id;
  await b.takeSeat(bot);
  await until(a, () => bots(a).length === 0);
  await a.act(1);
  await until(b, (s) => s.room?.game?.canAct);
  // With everything the bot had.
  expect(room(b).game!.view.secret).toBe(`secret of ${bot}`);
  await sleep(40);
  expect(total(a)).toBe(1);
});

it("keeps bots through a restart, and when continuing a game they were removed from", async () => {
  const { a, restart } = await withBot(adds("easy", 1));
  await a.start();
  await a.act(1);
  await until(a, () => total(a) === 2);
  await sleep(100);
  await restart();
  await until(a, (s) => s.status === "online" && s.room === null, 8000);
  await loadLast(a);
  await until(a, () => room(a).status === "playing" && !room(a).game!.paused);
  await a.act(1);
  await until(a, () => total(a) === 4);

  await a.kick(bots(a)[0]!.id);
  expect(room(a)).toMatchObject({ status: "lobby", canContinue: true });
  await a.continueGame();
  await a.act(1);
  await until(a, () => total(a) === 6);
}, 20_000);

it("removes bots from a game they cannot play", async () => {
  const { a } = await withBot(adds("easy", 1));
  await a.setGame("other");
  expect(bots(a)).toEqual([]);
  expect(room(a).notice).toContain("The bots left");
});

it("skips a bot that makes a mess of its turn", async () => {
  const cheat = { ...adds("cheat", 0), id: "cheat" };
  const broken: BotLevel<View, number> = {
    id: "broken",
    name: "Broken",
    *choose() {
      throw new Error("bug in the bot");
    },
  };
  const { a, errors } = await withBot(cheat, broken);
  await a.addBot("broken");
  await a.start();
  await a.act(1);
  await until(a, (s) => s.room?.game?.canAct);
  expect(total(a)).toBe(1);
  expect(errors).toHaveLength(2);
});

it("waits when a bot has nothing to do, until something changes", async () => {
  let asked = 0;
  const patient: BotLevel<View, number> = {
    id: "patient",
    name: "Patient",
    *choose({ view }) {
      ++asked;
      return view.skipped > 0 ? 7 : null;
    },
  };
  const { a } = await withBot(patient);
  await a.start();
  await a.act(1);
  await sleep(50);
  expect(asked).toBe(1);
  await a.rename("Anna");
  await sleep(50);
  expect(asked).toBe(2);
});

it("thinks again if someone else moved first, when everyone can move at once", async () => {
  const wrong: number[] = [];
  const counting = {
    ...adding,
    activePlayers: (s: { order: string[] }) => s.order,
    act: (s: { total: number }, _player: string, amount: number) => {
      if (amount !== s.total + 1) wrong.push(amount);
      ++s.total;
    },
  } as typeof adding;
  const counts: BotLevel<View, number> = {
    id: "counts",
    name: "Counts",
    *choose({ view }) {
      return view.total + 1;
    },
  };
  const { connect, errors } = await setup({ games: [withBots(counting, [counts])], botPauseMs: 20 });
  const a = connect("a");
  await a.createRoom("adding", "Ann");
  await a.addBot("counts");
  await a.addBot("counts");
  await a.setConfig({ target: 12, turnMs: 0 });
  await a.start();
  await until(a, (s) => s.room?.status === "finished");
  expect([wrong, errors]).toEqual([[], []]);
});
