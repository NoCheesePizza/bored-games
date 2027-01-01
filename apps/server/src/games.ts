import type { GameDefinition } from "@bored/engine";
import { destinationdash } from "@bored/game-destinationdash/rules";
import { jubilee } from "@bored/game-jubilee/rules";
import { lostcitiesWithBots } from "@bored/game-lostcities/bots";
import { scattergories } from "@bored/game-scattergories/rules";
import { thegang } from "@bored/game-thegang/rules";

/** Every game the server can run. ENABLED_GAMES chooses between them without changing code. */
export const games: GameDefinition[] = [destinationdash, jubilee, lostcitiesWithBots, scattergories, thegang];
