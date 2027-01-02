import { decide, GameSession, seededRandom, type PlayerId } from "@bored/engine";
import { nianWithBots as game } from "../src/bots.js";
import type { View } from "../src/rules.js";

export const level = (id: string) => game.bots!.find((bot) => bot.id === id)!;

/** Lets bots play a whole game through the real session. */
export function play(ids: string[], seed: number) {
  const random = seededRandom(seed);
  const config = game.defaultConfig;
  const players = ids.map((_, i) => `p${i}`);
  const session = new GameSession(game, { players, config, random });
  for (let moves = 0; !session.result; ++moves) {
    if (moves > 300) throw new Error("The bots never finished");
    const me = session.snapshot(null).active[0]!;
    session.act(me, decide(level(ids[players.indexOf(me)]!), { me, view: session.snapshot(me).view as View, config, random }));
  }
  return { result: session.result, view: session.snapshot(null).view as View };
}

export function wins(ids: string[], seeds: number): number[] {
  const won = new Map<PlayerId, number>();
  for (let seed = 0; seed < seeds; ++seed) for (const id of play(ids, seed).result.winners) won.set(id, (won.get(id) ?? 0) + 1);
  return ids.map((_, i) => won.get(`p${i}`) ?? 0);
}
