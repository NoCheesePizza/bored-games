import { destinationdashUI } from "@bored/game-destinationdash/ui";
import { hexholmUI } from "@bored/game-hexholm/ui";
import { jubileeUI } from "@bored/game-jubilee/ui";
import { lostcitiesUI } from "@bored/game-lostcities/ui";
import { nianUI } from "@bored/game-nian/ui";
import { scattergoriesUI } from "@bored/game-scattergories/ui";
import { thegangUI } from "@bored/game-thegang/ui";
import type { GameUI } from "@bored/ui";

/** The screens for every game. The server decides which of them are switched on. */
export const games: GameUI[] = [thegangUI, destinationdashUI, hexholmUI, jubileeUI, lostcitiesUI, nianUI, scattergoriesUI];
