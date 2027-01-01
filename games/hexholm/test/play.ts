import { decide, GameSession, seededRandom } from "@bored/engine";
import { hexholmWithBots as game } from "../src/bots.js";
import type { Action, View } from "../src/rules.js";

export const level = (id: string) => game.bots!.find((bot) => bot.id === id)!;

/** Lets bots play through the real session, everyone in turn, and says who won and what they did. */
export function play(ids: string[], seed: number) {
  const random = seededRandom(seed);
  const config = { goal: 10 };
  const players = ids.map((_, i) => `p${i}`);
  const session = new GameSession(game, { players, config, random });
  const actions = new Set<string>();
  for (let turn = 0, idle = 0; !session.result; ++turn) {
    const me = players[turn % players.length]!;
    const { view, active } = session.snapshot(me);
    const action = active.includes(me) ? (decide(level(ids[turn % ids.length]!), { me, view: view as View, config, random }) as Action | null) : null;
    idle = action ? 0 : idle + 1;
    // If nobody wants to do anything, a room with these bots would be stuck.
    if (idle > 3 * players.length || turn > 40_000) throw new Error(`Stuck in ${(view as View).phase.name}`);
    if (!action) continue;
    actions.add(action.type);
    session.act(me, action);
  }
  return { winner: players.indexOf(session.result.winners[0]!), actions };
}
