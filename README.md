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

**Adding a game?** Start with [AGENTS.md](AGENTS.md). `games/scattergories` is a complete example to start from.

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
| Hidden cards or roles | Leave them out of `view` for other players. `null` is someone only watching, who may see every hand |
| Secretly acting players | Also write `visibleActive` |
| Dice or shuffling | Use `ctx.random`, never `Math.random` |
| Time limits | `ctx.setTimer` and `onTimer`. Start the name with `_` to hide the timer. |
| Something that changes from game to game | Use `ctx.gamesPlayed` in `setup` |
| Questions that should not repeat | Return their ids from `remember`, and avoid `ctx.remembered` in `setup` |
| Rounds where players stay active | Return the round number from `step`, so late moves are rejected |
| Things players can do at any time, like talking | Everyone in `activePlayers`, who the game waits for in `visibleActive`, and `timeless` for moves that are never late |
| Teams | Return true from `teams(config)`, and look up each player's team with `ctx.team(id)` in `setup` |
| Players leaving or being removed part way | Write `onLeave`, otherwise the game ends. It also ends with fewer than `minPlayers` left. |
| Turns the host can skip | Write `onSkip`. Finish or drop what the player was doing, then move on. |

Store player ids as whole values or keys, never inside a longer string that you take apart again. That is
how someone new can take over a disconnected player's place without any code in the game.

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
| The host is in a room with no game going, for example after a server restart | "Load" for each save where `hasGame` is true | `loadSave(uid)` |
| `room.game.paused` | Who is missing, and "Carry on" | `setPaused(false)` |
| `room.canContinue`, after someone left by accident or a bug ended the game | "Continue last game" | `continueGame()` |
| Someone without a seat is in a room with a game going | "Take over" for each bot and disconnected player, or watch | `takeSeat(playerId)` |
| Moving a save between devices | Export and import | `exportSave(uid)`, `importSave(text)` |

Saves are loaded from inside a room, and only by its host. The room becomes the saved one but keeps its
code and host. The game's other players are brought in from the main menu, now or when they come online,
and the game stays paused, with its timers stopped, until they are all back or someone chooses to carry on.
A game that people are still playing in another room cannot be loaded. If the restored save was out of date, a player with a newer one sends it automatically,
as long as nobody has moved yet.

### What happens when people disconnect

| Who is gone | What happens |
|---|---|
| One player | Their seat is kept, and the game carries on. Opening the page again puts them straight back in. If it is their turn, the host can skip it (`skipTurn(playerId)`). |
| The host | The same. After a minute, someone who is connected becomes the host, and stays the host. |
| Everyone playing | The game pauses until the first of them is back. |
| Everyone in the room | The room waits 10 minutes (`emptyRoomMs`), and anyone who opens the page is put straight back in. After that, load the save. |
| The server | Everyone is sent to the main menu. The host of a new room loads the save, which brings everyone back. |

Once a player has been gone for a minute (`seatHoldMs`, shown as `member.seatOpen`), someone who joins during the
game can take over their seat, with their cards, points and totals. Otherwise they watch until the next game. The new player keeps the seat for good. When the original player comes
back they are a newcomer too, and can take another disconnected player's seat or watch. This is also how
someone comes back on another device.

The host can remove anyone with `kick(playerId)`. The game carries on without them if it has `onLeave` and enough
players are left. Otherwise it ends, and can be continued if they come back.

If the website and server were built from different code (`version.ts`), the page says that the games are being
updated, and reloads or connects by itself once they match.

## Walkthrough

The host calls `startWalkthrough()` between games. `room.walkthrough` then has the `chapter` everyone is in and who it is
`waitingFor`. Each player calls `finishChapter(chapter, last)`, and the room goes on when everyone connected has, or when
the host passes `everyone`. Use `skipWalkthrough(true)` to leave it, and `false` to join in again. The lessons run in the
browser with `Practice` from `@bored/engine`, so the server only knows the chapter. Learners call `shareSteps` with what they did, and people who chose to watch get
it in `steps`, to repeat it on their own screen.

## Bots

A game can have computer players, in one or more difficulties. Write them in `src/bots.ts` and add them with `withBots`, then
register the result with the server instead of the plain rules:

```ts
export const nimWithBots = withBots(nim, [
  {
    id: "easy",
    name: "Easy",
    *choose({ view, me, config, random }) {
      return { take: 1 + random.int(Math.min(3, view.left)) };
    },
  },
]);
```

A bot only gets the `view` of its own seat, so it cannot know more than a person would, and `people`, who are not bots. It returns an action, or null to wait
until something changes. One that thinks for longer has to `yield` every few milliseconds, because the server runs every
room in between, and should answer once `hurry` is true (after 4 seconds). Everything else is taken care of:

- The host adds bots in the room (`addBot(level)`), changes how good they are (`setBotLevel(playerId, level)`) and removes them (`kick`).
  `gameInfo.bots` lists the levels, and `member.bot` is the level of a bot.
- In games where everyone can move at once, they go one after another, and think again if someone else moved first. Two bots
  that want the same thing need a reason to stop, such as how often it changed hands (see `games/thegang/src/bots.ts`).
- They wait a moment before each move (`botPauseMs`), and stop while the game is paused or nobody is there.
- They are saved with the room, and never become the host. Someone who joins during a game can take over from one.
- If the host only watches, bots can play among themselves.
- A bot with a bug in it has its turn skipped, or ends the game if turns cannot be skipped.

`decide(level, seat)` runs one until it has an answer, to play difficulties against each other in a test.

## Totals

A room adds up everyone's `scores` (or wins) from one game to the next, separately for each kind of game, until
the host calls `resetTotals()`. They are in `room.totals`, and are part of saves.

## Teams

While a game's `teams(config)` returns true, `room.teams` is true and players choose a team with `setTeam(playerId, team)`.
The host can move anyone. New people start in the smallest team. Teams stay the same from game to game, and nobody
can switch during one.

## Remembering questions

Browsers keep the ids of questions their player has had, for games that use `remember`. Everyone in
a room adds theirs, so a new game starts with questions nobody there has seen, then the ones from longest ago.

## Good to know

- Dropped connections are noticed after about 7 seconds, or sooner when returning to the tab.
- Moves made while offline are sent on reconnecting, unless the game has moved on.
- Players are trusted. Saves contain everyone's hidden cards, and ids work like passwords that all
  players in a room can see. Do not use this for games between strangers.
- A device keeps its five most recent rooms. Rooms where nothing was played are not kept.
