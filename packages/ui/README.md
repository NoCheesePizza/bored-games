# UI library

Check here before building something for a game. How to add to it is in [AGENTS.md](../../AGENTS.md).

## Blocks

| Name | Use it for |
|---|---|
| `Button` | Any action. `kind`: `primary`, `danger` or `quiet`. |
| `Field` | A label around an input, select or textarea. |
| `Dialog` | A pop-up. Render it to open it. |
| `useToast` | Short messages. Moves refused by the rules already show one. |
| `PlayerBadge` | A player's name and colour, with room for extras such as a score. |
| `Timer` | Time left on a named timer. The frame already shows every timer in the bar. |
| `FitBoard` | Keeping a board of a fixed shape as large as possible. |
| `Grid` | A board of square cells that can be tapped, such as tic-tac-toe or chess. |

Not built yet, so the first game to need one should add it: cards and hands, dice, hex cells, tokens,
text answers, voting, pan and zoom.

## Frame

`GameApp` is the whole website: home, saved games, room lobby, status bar, menu, pausing, game over and
connection messages. A game plugs into it with `defineGameUI`:

| Part | Purpose |
|---|---|
| `id` | The same as in the rules |
| `Board` | Draws the game. Its props are described by `BoardProps`. |
| `Settings` | A form for the game's config, shown in the lobby |
| `howToPlay` | Shown in the lobby and the menu |
| `Status` | Replaces "Your turn" in the bar, for example "Round 2 of 5" |
| `theme` | Overrides for the `--bg-*` variables in `src/styles.css` |
| `fullscreen` | Hides the player list to give the board more room |

`act` from `BoardProps` sends a move, explains a refusal to the player, and resolves to whether it worked.
