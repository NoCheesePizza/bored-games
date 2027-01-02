# UI library

Check here before building something for a game. How to add to it is in [AGENTS.md](../../AGENTS.md).

## Blocks

| Name | Use it for |
|---|---|
| `Button` | Any action. `kind`: `primary` or `danger`. Give it an `icon`, and `iconOnly` where space is tight. |
| `UndoButton` | Taking back a move. Show it while the view says so (`canUndo` in `@bored/engine`). |
| `Icon` | Any free Font Awesome icon, imported from `@fortawesome/free-solid-svg-icons`. |
| `Field` | A label around an input, select or textarea. |
| `Panel` | A box with its title on a strip along the top, for one kind of thing each. |
| `Dialog` | A pop-up. Render it to open it. |
| `useToast` | Short messages. Moves refused by the rules already show one. |
| `PlayerBadge` | A player's name and colour, with room for extras such as a score. `teamName` names a team. |
| `PlayerTag` | Only the name, on the player's colour. Every mention of a player outside the 3D table looks like this. `mention` gives the same for use in a sentence: buttons, titles, trays, prompts, chips and toasts show it by themselves, and `Names` (or `withNames`) does it for any other text. Labels on a canvas need the plain `player.name`. |
| `PlayerTags` | The names of everyone in a room or saved game that is not open. |
| `Timer` | Time left on a named timer. The frame already shows every timer in the bar. |
| `Prompt` | Telling a player what to do now, with buttons for their choices. |
| `Tray` | The same, in a strip under a table. The strip is as tall as its words and lies over the table, which stays still while the hand slides up and down. With nothing to say it is gone, so leave everything out when the table already shows it. For games where something is always being asked. On phones it fits two lines and a row of buttons, so keep the title and text under 110 characters together. Much longer ones make the table zoom out. | It turns slightly gold by itself while the game waits for this player, and blinks until their first move, except in single-player games.
| `PictureGrid` | Pictures to look through or choose from, such as a pile of cards. Give them `text` if their small print matters. |
| `Picture` | One picture as large as fits. |
| `ScoreTable` | Where everyone's points came from. Give a row a `color` if the board has one for it, light enough to read. Use it in a game's `Summary`. |
| `AnswerList` | A sheet of numbered questions to type answers to, which turn over one after another at first. It says why an answer does not count, and keeps people off questions a teammate is on. |
| `useAnswerSheet` | Keeping an `AnswerList` in step with the game, for one player or a team filling it in together. |
| `Tabs` | Switching between a few pages of one dialog or board. |
| `Stepper` | A whole number with minus and plus buttons, such as how many cards to trade. |
| `ToggleChips` | Turning any number of short options on or off, all in view, such as letters, or names if it is `wide`. A setting with `many: true` uses it. |
| `SearchBox` | A search field for tight spaces. |
| `CycleList` | A long numbered list where pressing an item goes through a few states, such as on, off and never. Put it in a `Dialog` with `size="full"`. |
| `CycleMark` | The circle that shows one of those states, for explaining them. |
| `useDraft` | Sending what a player is typing every so often, so it survives a crash or running out of time. |
| `Segmented` | Picking one of a few short options, such as a vote. |
| `Heading` | The title of a board made of text, with a badge and a quieter line, which stays in view. |
| `SplitFlap` | One large letter that rattles into place, like a board at an old airport. |
| `TurnOver` | Items of a list that lie face down and turn over one after another. |
| `Stamps` | Small marks that land on something one by one, such as votes, with a large one for a verdict. |
| `Flurry` | Lots of small things flying about behind something, such as confetti. The `ending` of a game uses it. |
| `Points` | A score, such as in `PlayerList`, that hops when it goes up. |
| `PlayerList` | Everyone's name with something after it, for games without a 3D table. Marks whose turn it is, and keeps teams together. |
| `ProgressRing`, `ProgressDots` | How far someone is, as a ring with a number, or with one dot for each step. Put them next to a name in `PlayerList`. |
| `TotalsTable` | Everyone's points over every game since the last reset, from `totals` in `BoardProps`. |
| `useColor` | Turning `player.color` into a colour a canvas or 3D scene understands. |
| `FitBoard` | Keeping a board of a fixed shape as large as possible. |
| `Grid` | A board of square cells that can be tapped, such as tic-tac-toe or chess. |

For a game on a 3D table (cards, pieces, piles, zooming), use [`@bored/table`](../table/README.md).

Small effects are at the end of `src/styles.css`, one rule each. Add `bg-pop` or `bg-fade` to something with a new `key` to
draw attention to a change. None of them plays for people who asked their device for less motion.

Not built yet, so the first game to need one should add it: hex cells.

## Sounds

`playSound(name)` plays a shared sound, and `useSoundWhen(name, value)` plays one when a number goes up or
a condition becomes true. The names are in `src/sound.ts`: `click`, `pick`, `card`, `flick`, `place`, `steps`, `knock`, `splash`, `coin`,
`chime`, `clink`, `alarm`, `crash`, `rumble`, `takeoff`, `stamp`, `verdict`, `turn`, `join`, `refuse`, `fanfare`, `wind`, `sputter`, `win` and `end`. Sounds are described as notes, so add new ones there
instead of audio files. Players can turn sound off in the bar or in their settings.

These already play by themselves: buttons, grid cells, refused moves, someone joining, your turn, the end of
a game, and cards and pieces on the 3D table. A game only adds sounds for its own events.

## Frame

`GameApp` is the whole website: the main menu with everyone's rooms, the room with its game picker,
saved games, status bar, pausing, game over and connection messages. A game plugs into it with `defineGameUI`:

| Part | Purpose |
|---|---|
| `id` | The same as in the rules |
| `icon` | Shown beside the game's name in the list of rooms |
| `cover` | A 16 by 10 picture of the game being played, about 640 pixels wide, shown when choosing a game |
| `Board` | Draws the game. Its props are described by `BoardProps`. |
| `settings` | Yes or no choices, drop-down lists (`options`), whole numbers (`range`, which can depend on how many are playing) and toggles (`options` with `many`) for the game's config. The room draws them, the host changes them, everyone sees them. |
| `looks` | Cosmetic choices that each player makes for themselves, such as the texture of cards (`CARD_TEXTURE`, which every game with cards should offer). They appear in the player's own settings, and reach `Board` as `looks`. |
| `Settings` | Your own form, shown below `settings`, for anything it cannot draw |
| `howToPlay` | Shown in the room and during a game |
| `walkthrough` | Loads the lessons that teach the game by playing it, made with `defineWalkthrough` from `@bored/engine`. The host starts them from the room. |
| `Status` | Replaces "Your turn" in the bar, for example "Round 2 of 5" |
| `ending` | What to change about the screen that says how and why the game ended, which each player closes with a button, to look at the final table or the scores: its `icon`, `title`, `text`, `sound`, `flurry` and `lights`. Without it, winners get a trophy and confetti. The `reason` comes from the rules. |
| `Summary` | Score details, which open after that |
| `theme` | Overrides for the `--bg-*` variables in `src/styles.css` |
| `edgeToEdge` | Lets the board touch the edges, for a 3D table |
| `endsInRoom` | Goes straight back to the room when the game ends, for games with no final board worth looking at |

The frame has no list of players, so the board shows them: with `Nameplate` from `@bored/table` on a 3D table, or `PlayerList` on a flat page.
Only add numbers that are not on the board already.

The room looks the same for every game apart from its `cover` and `theme`.

If the group has to move on together, such as to the next question, only show that button when `hosts` from
`BoardProps` is true, and tell everyone else they are waiting for `host`.

Points add up from game to game in the room and the Scores window, until the host presses Reset. A game only
needs to return `scores` from its `result`. Without scores, each win is one point.

Teams are built in too. If a game's rules have `teams`, the room shows a team picker while it returns true, teammates
share a colour (`player.color`) and stand together in `PlayerList`, and `player.team` is the team's number.

There are two kinds of settings. A game's rules are its `settings`, chosen by the host in the room. Personal
choices for one game are its `looks`. Those for all games, such as sound, simple graphics and how fast cards are drawn, are in `src/prefs.ts`. Read
them with `usePrefs()`, and add new ones there and in `PersonalSettings.tsx`.

In a walkthrough, `Board` gets the same props but plays a practice game. Elements with a `data-lesson` that the lesson
names in `focus` get an outline. `useLessonFocus()` returns those ids, or null in a real game.

A board that is `edgeToEdge` starts behind "Setting up the table...", and so does every part of its walkthrough. `Table` from
`@bored/table` takes that away once it has been drawn. Another slow board can do the same with `useCurtain()`.

`act` from `BoardProps` sends a move, explains a refusal to the player, and resolves to whether it worked.

## Accessibility and colours

The UI follows [WCAG 2.2](https://www.w3.org/WAI/WCAG22/quickref/) level AA. Two tests check what a computer can:

- `test/contrast.test.ts` measures every pair of colours the frame uses, in the light theme, the dark theme and
  every game's `theme`. Text needs 4.5 to 1, and the edges of things to press or type in need 3 to 1.
- `packages/ui/test/frame.test.tsx` runs [axe](https://github.com/dequelabs/axe-core) on the main screens. Do the
  same for new ones.

By hand, check that:

- things to press are at least 24 pixels in both directions, and 44 for the main ones on a phone;
- nothing is said by colour alone;
- lines of text that belong together are in `.bg-lines`, so they are not cramped;
- everything still fits at 320 pixels wide.

Text inputs, drop-down lists and scroll bars are styled in `styles.css` for every game.
