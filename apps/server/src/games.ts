import type { GameDefinition } from "@bored/engine";
import { lostcities } from "@bored/game-lostcities/rules";
import { scattergories } from "@bored/game-scattergories/rules";
import { tictactoe } from "@bored/game-tictactoe/rules";

/** Every game the server can run. ENABLED_GAMES chooses between them without changing code. */
export const games: GameDefinition[] = [lostcities, scattergories, tictactoe];
