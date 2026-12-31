import { lostcitiesUI } from "@bored/game-lostcities/ui";
import { tictactoeUI } from "@bored/game-tictactoe/ui";
import type { GameUI } from "@bored/ui";

/** The screens for every game. The server decides which of them are switched on. */
export const games: GameUI[] = [lostcitiesUI, tictactoeUI];
