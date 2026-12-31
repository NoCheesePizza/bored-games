import type { GameDefinition } from "@bored/engine";
import { destinationdash } from "@bored/game-destinationdash/rules";
import { jubilee } from "@bored/game-jubilee/rules";
import { lostcities } from "@bored/game-lostcities/rules";
import { scattergories } from "@bored/game-scattergories/rules";
import { tictactoe } from "@bored/game-tictactoe/rules";

/** Every game the server can run. ENABLED_GAMES chooses between them without changing code. */
export const games: GameDefinition[] = [destinationdash, jubilee, lostcities, scattergories, tictactoe];
