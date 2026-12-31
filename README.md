# Bored Games

One server for many turn-based games. The shared packages handle rooms, turns, timers and
reconnecting, so a game only needs its rules and a UI.

| Package | What it does |
|---|---|
| `packages/engine` | Runs a game's rules. No networking, so solo games can use it in the browser. |
| `packages/server` | Rooms, players and connections (Socket.IO). |
| `packages/client` | Keeps a browser connected. No UI, works with any framework. |
| `packages/protocol` | Message types shared by the server and client. |

```
npm install
npm run check   # type check and tests
```

## Writing a game's rules

```ts
import { defineGame, RuleError } from "@bored/engine";
import { z } from "zod";

export const nim = defineGame({
  id: "nim",
  name: "Nim",
  minPlayers: 2,
  maxPlayers: 2,
  defaultConfig: { sticks: 21 },
  config: z.object({ sticks: z.number().int().min(5).max(50) }),
  action: z.object({ take: z.number().int().min(1).max(3) }),

  setup: ({ players, config }) => ({ players: [...players], turn: 0, sticks: config.sticks }),
  activePlayers: (state) => [state.players[state.turn % 2]!],
  act: (state, player, { take }) => {
    if (take > state.sticks) throw new RuleError("There are not that many sticks left");
    state.sticks -= take;
    ++state.turn;
  },
  view: (state) => ({ sticks: state.sticks }),
  result: (state) => (state.sticks === 0 ? { winners: [state.players[(state.turn - 1) % 2]!] } : null),
});
```

Change `state` directly. If `act` throws, the move is undone completely.

| Your game has | Do this |
|---|---|
| Ordinary turns | Return one player from `activePlayers` |
| Everyone choosing at once | Return everyone who has not chosen yet |
| Reactions or blocking | Return the players who may respond |
| Several moves per turn | Keep returning the same player |
| Hidden cards or roles | Leave them out of `view` for other viewers (`null` is a spectator) |
| Secretly acting players | Also write `visibleActive` |
| Dice or shuffling | Use `ctx.random`, never `Math.random` |
| Time limits | `ctx.setTimer` and `onTimer` |
| Rounds where players stay active | Return the round number from `step`, so late moves are rejected |
| Players leaving part way | Write `onLeave`, otherwise the game ends |
| Players joining part way | Write `onJoin`, otherwise they watch |

State must be plain data. Maps and Sets are allowed in state, but not in views.

## Running a server

```ts
import { createGameServer } from "@bored/server";

await createGameServer({ games: [nim], origins: ["https://example.github.io"] }).listen(8080);
```

`GET /health` and `GET /games` are also available.

## Connecting from a browser

```ts
import { GameClient } from "@bored/client";

const client = new GameClient<View, Action, Config>({ url: "https://example.onrender.com" });
client.subscribe(() => draw(client.getState()));

await client.createRoom("nim", "Ann"); // or joinRoom(code, name)
await client.start();
await client.act({ take: 2 });         // rejects with a message to show if not allowed
```

Always draw from `getState()`. The server sends everything a player may see after each change, so
reconnecting, refreshing and spectating need no extra code in a game.

To be several players in one browser while testing, give each client a different `profile`.

## Good to know

- Dropped connections are noticed after about 7 seconds, or sooner when returning to the tab.
- Moves made while offline are sent on reconnecting, unless the game has moved on.
- A player's secret token stays in their browser. Other players only see an id made from it.
- Rooms live in memory, so restarting the server ends every game in progress.
