import type { Random } from "./random.js";
import type { GameDefinition, PlayerId } from "./types.js";

/** What a bot has to go on: the same as a person in its seat would see. */
export interface BotSeat<View = any, Config = any> {
  me: PlayerId;
  view: View;
  config: Config;
  random: Random;
  /** Everyone in the game who is not a bot. Missing when bots play each other without a room. */
  people?: PlayerId[];
  /** Becomes true when it is time to answer with the best move found so far. Look at it after each `yield`. */
  readonly hurry: boolean;
}

/** One difficulty of a game's bots. */
export interface BotLevel<View = any, Action = any, Config = any> {
  /** Saved with the room, so keep it the same. */
  id: string;
  name: string;
  /**
   * Returns a move, or null to wait until something in the game changes. Bots that think for more than a few
   * milliseconds should `yield` often, because the server does everything else in between.
   */
  choose(seat: BotSeat<View, Config>): Generator<void, Action | null, void>;
}

/** Adds bots to a game, easiest first. The rules stay apart from them, so that bots can use the rules to think ahead. */
export function withBots<State extends object, Action, View, Config>(
  game: GameDefinition<State, Action, View, Config>,
  bots: BotLevel<View, Action, Config>[],
): GameDefinition<State, Action, View, Config> {
  return { ...game, bots };
}

/** Lets a bot think until it is done, for tests and for playing bots against each other. */
export function decide<View, Action, Config>(
  bot: BotLevel<View, Action, Config>,
  seat: Omit<BotSeat<View, Config>, "hurry">,
): Action | null {
  const thinking = bot.choose({ ...seat, hurry: false });
  for (;;) {
    const { done, value } = thinking.next();
    if (done) return value;
  }
}
