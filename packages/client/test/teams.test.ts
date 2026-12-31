import { expect, it } from "vitest";
import { adding, setup, until, type Client } from "./helpers.js";

const teams = (client: Client) => client.getState().room!.members.map(({ name, team }) => [name, team]);

it("spreads people over teams, and lets them switch between games", async () => {
  const inTeams = { ...adding, teams: () => true, setup: (ctx) => ({ ...adding.setup(ctx), secrets: Object.fromEntries(ctx.players.map((id) => [id, `team ${ctx.team(id)}`])) }) } as typeof adding;
  const { connect } = await setup({ games: [inTeams] });
  const [a, b, c] = [connect("a"), connect("b"), connect("c")];
  await a.createRoom("adding", "Ann");
  const { code } = a.getState().room!;
  await b.joinRoom(code, "Bob");
  await c.joinRoom(code, "Cat");
  await until(a, (s) => s.room?.members.length === 3);
  expect(a.getState().room!.teams).toBe(true);
  expect(teams(a)).toEqual([["Ann", 0], ["Bob", 1], ["Cat", 0]]);

  const id = (client: Client) => client.getState().playerId!;
  await expect(b.setTeam(id(a), 1)).rejects.toThrow("leader");
  await b.setTeam(id(b), 4);
  await a.setTeam(id(c), 4);
  expect(teams(a)).toEqual([["Ann", 0], ["Bob", 4], ["Cat", 4]]);

  // Back in the same team after leaving.
  await c.leaveRoom();
  await c.joinRoom(code, "Cat");
  expect(teams(c).at(-1)).toEqual(["Cat", 4]);

  await a.start();
  await until(b, (s) => s.room?.status === "playing");
  expect(b.getState().room!.game!.view.secret).toBe("team 4");
  await expect(b.setTeam(id(b), 0)).rejects.toThrow("current game");
});

it("keeps teams through a server restart", async () => {
  const { connect, restart } = await setup();
  const a = connect("a");
  await a.createRoom("adding", "Ann");
  expect(a.getState().room!.teams).toBe(false);
  await a.setTeam(a.getState().playerId!, 3);
  await until(a, (s) => s.saves[0]);
  await new Promise((r) => setTimeout(r, 100));
  await restart();
  await until(a, (s) => s.status === "online" && s.room === null, 8000);
  await a.restore(a.getState().saves[0]!.uid);
  expect(teams(a)).toEqual([["Ann", 3]]);
}, 20_000);
