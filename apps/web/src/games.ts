import { destinationdashUI } from "@bored/game-destinationdash/ui";
import { jubileeUI } from "@bored/game-jubilee/ui";
import { lostcitiesUI } from "@bored/game-lostcities/ui";
import { scattergoriesUI } from "@bored/game-scattergories/ui";
import { tictactoeUI } from "@bored/game-tictactoe/ui";
import type { GameUI } from "@bored/ui";

/** The screens for every game. The server decides which of them are switched on. */
export const games: GameUI[] = [destinationdashUI, jubileeUI, lostcitiesUI, scattergoriesUI, tictactoeUI];
