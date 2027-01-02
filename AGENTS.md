# Working in this repo

One server and one website run many turn-based games for a small group of friends. Read this before
adding or changing a game. [README.md](README.md) covers the rules API, saves and settings, and
[packages/ui/README.md](packages/ui/README.md) and [packages/table/README.md](packages/table/README.md)
list the UI pieces that already exist.

## Where code goes

Ask these in order and stop at the first yes.

1. **Is it about connections, rooms, players, saving, pausing or restoring?** It belongs in
   `packages/server`, `packages/client` or `packages/protocol`, never in a game. If a game needs
   something new here, build it for every game and add a test in `packages/client/test`.
2. **Is it about how rules run (turns, timers, randomness, hidden information)?** It belongs in
   `packages/engine`, with a test in `packages/engine/test`.
3. **Is it something players see that another game could plausibly use?** See "Building UI" below.
4. **Otherwise** it is specific to one game: `games/<id>`.

A game contains only its rules and its board. It must not open connections, call the server, store
saves, or import `@bored/client`, `@bored/server` or `socket.io`. `test/boundaries.test.ts` checks
this. If a check gets in the way, the missing feature probably belongs in a package.

## Building UI

A game that would be a physical board or card game goes on the 3D table in `packages/table`. Word games,
quizzes and other games made of text use the flat blocks in `packages/ui`. On the table, make things
physical where you can: drag cards and pieces, print values on them, and let players look closer instead
of opening a panel. Fall back to flat UI over the table when that would be awkward.

Only cards (`CardThing`, `Hand`, `Pile`) move like cards. Every token, house, coin, chip and figure is a `Piece`, so that
it is solid, can be thrown and falls into water. Cards float back when they are let go over nothing. Tapping a card that
lies face up shows it up close, and one that is face down twirls, also on a deck, unless a tap does something there. Draw cards with `from` set to
the deck, which gives every game the same slow speed. Players can change it for all games in their own settings.

Never leave players guessing what to do. Every place that takes a card or piece is marked on the table
and has a `label`. Whenever a player must do something specific, use `Highlight` to make it glow and
`Prompt` to say what it is. Shared places must look different from a player's own.

For each thing the board needs:

1. **Look for it** in the README of `packages/ui` or `packages/table`. Use it if it fits.
2. **Nearly fits?** Extend the shared one with an optional prop. Existing games must look the same.
3. **Missing, but generic** (cards, hands, dice, hex cells, voting, text answers, pan and zoom)?
   Build a generic version in `packages/ui/src/blocks` or `packages/table/src` first, then customise it from the game.
4. **Only makes sense in this game?** Keep it in the game. Move the common part to the library when a
   second game wants it.

What makes a block generic:

- It handles layout, sizing and input. The game decides meaning and appearance, usually through a
  render function: a hand of cards takes a list and `renderCard`, and does not know what a card is.
- It never mentions a specific game, and takes only what it needs through props.
- Only build what the current game uses. Do not add options in case they are useful one day.
- Colours, radii and fonts come from the `--bg-*` variables in `styles.css`, so games can restyle it.
- It works by touch, mouse and keyboard, and has a label for screen readers.
- It meets WCAG 2.2 AA. See Accessibility and colours in `packages/ui/README.md`.
- Buttons have an icon, and actions make a sound. See Sounds in `packages/ui/README.md`.
- It is exported from the package's `index.ts` and listed in its README.

The frame already has the main menu (rooms and names) and the room (game picker, settings, how to play, totals), and shows whose turn it is, timers, players, scores, pausing, reconnecting, resuming
and game over. Do not rebuild these in a board. If every game would benefit from a change to them,
change the frame.

## Adding a game

Copy `games/scattergories` for a flat game with typing and voting, `games/lostcities` for one on the 3D table,
or `games/destinationdash` for a single-player one on the table with picture cards, dice and a text strip (`Tray`) underneath. `games/hexholm` has pieces on the corners and edges of hexes, trading, and dialogs with steppers, and `games/jubilee` is a single-player one on a hex grid
(`hexagon` and friends in `@bored/engine`, `HexTile` in `@bored/table`) where a move is tried out before it is sent.

1. **Agree on the rules** with the user first: player count, turn order, hidden information, timers,
   how it ends, and what happens if someone leaves.
2. **Write `src/rules.ts`** with no UI or networking. Test it in `test/` using `GameSession`,
   including illegal moves, every way the game can end, and that `view` hides what it should.
3. **Write `src/ui.tsx`** with a `Board`. Add `settings` (yes or no choices,
   drop-down lists and toggles the room draws for you), `howToPlay` and `Summary` if they apply.
   Show the players and their points on the board itself (`Nameplate` or `PlayerList`), without repeating what is already there.
   On a 3D table, names and points are real things (`Nameplate`), while words and hints are plain print (`Label`, `Mark`).
4. **Register it** in `apps/server/src/games.ts` and `apps/web/src/games.ts`, and add the package to
   the `dependencies` of both apps. Then run `npm install`.
5. **Write `src/walkthrough.ts`** so that people can learn it by playing. See "Teaching a game" below.
6. **Play it** with `npm run dev`, in two tabs, the second with `?player=2`. Check a phone in portrait
   and landscape, and a desktop window. Take a picture of it for `cover`. Refresh one tab mid-game, and restart the server and load the save.
7. **Consider bots**, in `src/bots.ts`. See Bots in the README, and copy `games/lostcities/src/bots.ts`. Show that each
   level beats the one below it by letting them play many games.
8. **Run `npm run check`.**

### Rules to get right

- Return `winners` from `result`, and `scores` if the game has them. The running totals use both. Do not
  build several rounds into a game just to add up points: players start another game from the room, and the room adds them up.
- `view(state, null)` is for people who are only watching. They see every hand, and what each player points at and drags,
  so draw the hands for them too (`me` is null). Never show a hand to the other players.
- Return everyone who may act from `activePlayers`, including people who may react out of turn.
- If players stay active from one round to the next, return the round from `step`. Otherwise a move
  delayed by a bad connection can land in the wrong round.
- State must be plain data. Use `ctx.random` and `ctx.now`, not `Math.random` or `Date.now`.
- Use `ctx.setTimer`, not `setTimeout`, so timers survive pausing and restarts.
- For long typed answers, send drafts as an action while the player types, so they survive a crash.
- Let players take back moves that showed them nothing new, with `keepUndo`, `undo` and `dropUndos`. Undoing may only
  restore what other players cannot change meanwhile, and `undos` must stay out of the view.
- In a game with turns, write `onSkip`. With more players than `minPlayers` possible, write `onLeave`. Test both in
  the middle of a turn too, and check that `turn` still points at the right player.
- After changing the shape of the state of a released game, raise its `saveVersion`.

### Teaching a game

The host can press "Learn by playing" in the room. Everyone then goes through the same lessons, each in a practice
game of their own in the browser, and the room waits for everyone at the end of each chapter. All of that is in the
packages. A game only writes its lessons with `defineWalkthrough` from `@bored/engine`, and loads them with
`walkthrough` in `src/ui.tsx`. Copy `games/lostcities/src/walkthrough.ts`.

- Players learn by doing: nearly every lesson asks for a move. Only the goal and the goodbye are just for reading.
- Teach the goal and the common moves, not every case. Two to four chapters of two to six lessons is enough.
- `prepare` sets up the state so that the lesson always works. It has to be a state that could really happen.
- Keep `text` under 190 characters, or it does not fit on a phone.
- `focus` makes things glow by id. Point at the few that matter, not at everything that can be used. In a flat game, put `data-lesson` on the element.
- List the `cards` to use if players plan a move before sending it, so that a wrong card is refused right away.
- Give a `hint` where another legal move is tempting, and say why not now.
- If a chapter skips ahead, say so: how much was left at the end of one, and what has happened at the start of the next.
- Test it with `rehearse`, which plays every lesson with the real rules. If you change a rule, this tells you which lesson broke.

### Boards on any screen

The board gets whatever space is left, which can be tall, wide or tiny. Use the size of that area, not
the device. Choose one approach:

- **Fixed shape:** wrap it in `FitBoard`, or use `Grid`.
- **Text or lists:** let it reflow. The board area scrolls by itself.
- **3D table:** put what to do now in a `Tray`, which moves beside the table on a phone on its side, and is gone when it has nothing to say. Set `edgeToEdge: true`, load the board with `lazy`, and use `useWide` to lay it out
  differently for tall and wide screens.

Asking players to rotate their phone is a last resort.

## Conventions

- TypeScript throughout, with no build step for packages: they export their source.
- Players are trusted friends. Do not add security measures, but do handle mistakes and lost
  connections.
- Error messages thrown as `RuleError` are shown to players, so write them for players.
- `render.yaml` lists the folders that restart the server when they change. If the server starts using a
  new package, add it there.
- Commit whenever you think it makes sense, without asking. Run `npm run check` first, and keep each
  commit to one finished piece of work. Ask before pushing, since that can update the live site.
- Keep this file and the package READMEs up to date when you change how things work.
