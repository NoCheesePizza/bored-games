# Bored Games

> This project is completely vibe coded. A human had the ideas, Claude wrote the code. 🎲

One server for many turn-based games. The shared packages handle rooms, turns, timers, reconnecting
and saving, so a game only needs its rules and a UI.

| Package | What it does |
|---|---|
| `packages/engine` | Runs a game's rules. No networking, so solo games can use it in the browser. |
| `packages/server` | Rooms, players and connections (Socket.IO). |
| `packages/client` | Keeps a browser connected. No UI, works with any framework. |
| `packages/protocol` | Message types shared by the server and client. |
| `packages/ui` | The screens around every game, and pieces to build boards from (React). |
| `packages/table` | A 3D table with cards and pieces to pick up (Three.js). |
| `games/*` | One folder per game: its rules and its board. |
| `apps/server`, `apps/web` | The one server and the one website, which load every game. |

```
npm install
npm run dev     # server on :8080, website on :5173
npm run check   # type check, tests and build
```

Open the website twice, once with `?player=2`, to play against yourself. A phone on the same Wi-Fi
can open the network address that `npm run dev` prints.

**Adding a game?** Start with [AGENTS.md](AGENTS.md). `games/tictactoe` is a small complete example.

**Changing the Scattergories questions?** Edit the Google Docs, run `npm run bank -w @bored/game-scattergories`,
then commit and deploy.

## Settings

[DEPLOY.md](DEPLOY.md) explains how to put it online.

| Where | Name | Meaning |
|---|---|---|
| Server | `ENABLED_GAMES` | Comma-separated game ids to run. Unset runs all of them. |
| Server | `ORIGINS` | Comma-separated websites allowed to connect. Unset allows any. |
| Server | `PORT` | Defaults to 8080. |
| Website build | `VITE_SERVER_URL` | Address of the server, such as `https://example.onrender.com`. |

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
| Time limits | `ctx.setTimer` and `onTimer`. Start the name with `_` to hide the timer. |
| Something that changes from game to game | Use `ctx.gamesPlayed` in `setup` |
| Questions that should not repeat | Return their ids from `remember`, and avoid `ctx.remembered` in `setup` |
| Rounds where players stay active | Return the round number from `step`, so late moves are rejected |
| Players leaving part way | Write `onLeave`, otherwise the game ends |
| Players joining part way | Write `onJoin`, otherwise they watch |

State must be plain data, because it is saved after every change. Maps and Sets are allowed in
state, but not in views. Refer to things by id instead of pointing at the same object twice.

If an update changes the shape of a game's state, raise its `saveVersion` so old saves are refused.

The rest of this page is about using the packages directly. Games in this repo do not need it,
because `apps/server`, `apps/web` and the UI frame already do all of it.

## Running a server

```ts
import { createGameServer } from "@bored/server";

const server = createGameServer({ games: [nim], origins: ["https://example.github.io"] });
await server.listen(Number(process.env.PORT ?? 8080));

// Sends everyone a final save before Render stops the server.
process.on("SIGTERM", () => void server.close().then(() => process.exit()));
```

`GET /health` and `GET /games` are also available.

## Connecting without the UI frame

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

## Saves

Rooms live in the server's memory, so every player's browser also keeps a copy of the whole room,
updated after each change. Games get this for free, and `packages/ui` already has these controls:

| Situation | Show | Call |
|---|---|---|
| `room` is null and `saves` is not empty, for example after a server restart | "Resume" for each save | `restore(uid)` |
| `room.game.paused` | Who is missing, and "Carry on" | `setPaused(false)` |
| `room.canContinue`, after someone left by accident or a bug ended the game | "Continue last game" | `continueGame()` |
| Someone returned on another device | "That's me" next to a disconnected player | `claimSeat(playerId)` |
| Moving a save between devices | Export and import | `exportSave(uid)`, `importSave(text)` |

Only one player needs to press Resume. Everyone else is brought back when they are online, and the
game stays paused, with its timers stopped, until all its players have returned or someone chooses
to carry on. If the restored save was out of date, a player with a newer one sends it automatically,
as long as nobody has moved yet.

## Totals

A room adds up everyone's `scores` (or wins) from one game to the next, separately for each kind of game, until
the leader calls `resetTotals()`. They are in `room.totals`, and are part of saves.

## Leaderboard

Every finished game is recorded in the browsers of everyone in the room, using the `winners` and
`scores` from its `result`. When friends meet in a room, their browsers swap all the results they know,
so everyone ends up with the same list. Games that were ended early do not count, and each game counts once,
even if it was restored. `getState().records` has the results, and the UI adds them up by player name, so
someone who uses two devices should type the same name on both. The server keeps nothing for good.

Browsers also keep the ids of questions their player has had, for games that use `remember`. Everyone in
a room adds theirs, so a new game starts with questions nobody there has seen, then the ones from longest ago.

## Good to know

- Dropped connections are noticed after about 7 seconds, or sooner when returning to the tab.
- Moves made while offline are sent on reconnecting, unless the game has moved on.
- Players are trusted. Saves contain everyone's hidden cards, and ids work like passwords that all
  players in a room can see. Do not use this for games between strangers.
- A device keeps its five most recent rooms. Leaving a room on purpose deletes its save.
