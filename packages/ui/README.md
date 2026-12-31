# UI library

Check here before building something for a game. How to add to it is in [AGENTS.md](../../AGENTS.md).

## Blocks

| Name | Use it for |
|---|---|
| `Button` | Any action. `kind`: `primary` or `danger`. Give it an `icon`, and `iconOnly` where space is tight. |
| `Icon` | Any free Font Awesome icon, imported from `@fortawesome/free-solid-svg-icons`. |
| `Field` | A label around an input, select or textarea. |
| `Dialog` | A pop-up. Render it to open it. |
| `useToast` | Short messages. Moves refused by the rules already show one. |
| `PlayerBadge` | A player's name and colour, with room for extras such as a score. `teamName` names a team. |
| `Timer` | Time left on a named timer. The frame already shows every timer in the bar. |
| `Prompt` | Telling a player what to do now, with buttons for their choices. |
| `Tray` | The same, in a strip of a fixed height under a table. For games where something is always being asked. |
| `PictureGrid` | Pictures to look through or choose from, such as a pile of cards. Give them `text` if their small print matters. |
| `Picture` | One picture as large as fits. |
| `ScoreTable` | Where everyone's points came from. Use it in a game's `Summary`. |
| `AnswerList` | A sheet of numbered questions to type answers to, which says why an answer does not count, and keeps people off questions a teammate is on. |
| `useAnswerSheet` | Keeping an `AnswerList` in step with the game, for one player or a team filling it in together. |
| `useDraft` | Sending what a player is typing every so often, so it survives a crash or running out of time. |
| `Segmented` | Picking one of a few short options, such as a vote. |
| `TotalsTable` | Everyone's points over every game since the last reset, from `totals` in `BoardProps`. |
| `useColor` | Turning `player.color` into a colour a canvas or 3D scene understands. |
| `FitBoard` | Keeping a board of a fixed shape as large as possible. |
| `Grid` | A board of square cells that can be tapped, such as tic-tac-toe or chess. |

For a game on a 3D table (cards, pieces, piles, zooming), use [`@bored/table`](../table/README.md).

Not built yet, so the first game to need one should add it: hex cells.

## Sounds

`playSound(name)` plays a shared sound, and `useSoundWhen(name, value)` plays one when a number goes up or
a condition becomes true. The names are in `src/sound.ts`: `click`, `pick`, `card`, `place`, `knock`, `coin`,
`chime`, `crash`, `turn`, `join`, `refuse`, `win` and `end`. Sounds are described as notes, so add new ones there
instead of audio files. Players can turn sound off in the bar or in their settings.

These already play by themselves: buttons, grid cells, refused moves, someone joining, your turn, the end of
a game, and cards and pieces on the 3D table. A game only adds sounds for its own events.

## Frame

`GameApp` is the whole website: the list of games, each game's main menu, saved games, room lobby, status bar, menu, pausing, game over and
connection messages. A game plugs into it with `defineGameUI`:

| Part | Purpose |
|---|---|
| `id` | The same as in the rules |
| `icon` | Shown beside the game's name in the list of games |
| `Board` | Draws the game. Its props are described by `BoardProps`. |
| `settings` | Yes or no choices and drop-down lists (`options`) for the game's config. The lobby draws them, the leader changes them, everyone sees them. |
| `Settings` | Your own form, shown below `settings`, for anything it cannot draw |
| `howToPlay` | Shown in the main menu, the lobby and during a game |
| `Status` | Replaces "Your turn" in the bar, for example "Round 2 of 5" |
| `PlayerStatus` | Shown next to each player's name, such as their score |
| `Summary` | Score details, which open when the game ends |
| `theme` | Overrides for the `--bg-*` variables in `src/styles.css` |
| `edgeToEdge` | Lets the board touch the edges, for a 3D table |
| `fullscreen` | Hides the player list to give the board more room |

The main menu looks the same for every game apart from its `icon` and `theme`, and needs nothing from the game.

Points add up from game to game in the lobby and the Scores window, until the leader presses Reset. A game only
needs to return `scores` from its `result`. Without scores, each win is one point.

Teams are built in too. If a game's rules have `teams`, the lobby shows a team picker while it returns true, teammates
share a colour (`player.color`) and stand together in the player list, and `player.team` is the team's number.

There are two kinds of settings. A game's rules are its `settings`, chosen by the leader in the lobby. Personal
choices, such as sound and simple graphics, are in `src/prefs.ts` and apply to every game on that device. Read
them with `usePrefs()`, and add new ones there and in `PersonalSettings.tsx`.

`act` from `BoardProps` sends a move, explains a refusal to the player, and resolves to whether it worked.
