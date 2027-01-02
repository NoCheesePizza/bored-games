import type { GameDefinition } from "@bored/engine";
import { destinationdash } from "@bored/game-destinationdash/rules";
import { hexholmWithBots } from "@bored/game-hexholm/bots";
import { jubilee } from "@bored/game-jubilee/rules";
import { lostcitiesWithBots } from "@bored/game-lostcities/bots";
import { nianWithBots } from "@bored/game-nian/bots";
import { thegangWithBots } from "@bored/game-thegang/bots";
import { scattergories } from "@bored/game-scattergories/rules";

/** Every game the server can run. ENABLED_GAMES chooses between them without changing code. */
export const games: GameDefinition[] = [thegangWithBots, destinationdash, hexholmWithBots, jubilee, lostcitiesWithBots, nianWithBots, scattergories];
