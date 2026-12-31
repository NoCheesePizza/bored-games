import { GameSession, seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { games } from "../apps/server/src/games.js";

// Someone new can take over any player's place, which only works if games store whole player ids.
it.each(games.map((game) => [game.id, game] as const))("gives a player's place to someone new: %s", (_id, game) => {
  const players = Array.from({ length: game.minPlayers }, (_, i) => `player-${i}-long-id`);
  const [old] = players as [string];
  const session = new GameSession(game, { players, config: game.defaultConfig, random: seededRandom(1) });
  const before = JSON.stringify(session.snapshot(old));
  session.replacePlayer(old, "newcomer-long-id");
  expect(JSON.stringify(session.save())).not.toContain(`"${old}"`);
  expect(JSON.stringify(session.snapshot("newcomer-long-id"))).toBe(before.replaceAll(`"${old}"`, '"newcomer-long-id"'));
  expect(session.snapshot(old).canAct).toBe(false);
  session.dispose();
});
