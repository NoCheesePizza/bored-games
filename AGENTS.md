# Working in this repo

One server and one website run many turn-based games for a small group of friends. Read this before
adding or changing a game. [README.md](README.md) covers the rules API, saves and settings, and
[packages/ui/README.md](packages/ui/README.md) lists the UI pieces that already exist.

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

For each thing the board needs:

1. **Look for it** in [packages/ui/README.md](packages/ui/README.md). Use it if it fits.
2. **Nearly fits?** Extend the shared one with an optional prop. Existing games must look the same.
3. **Missing, but generic** (cards, hands, dice, hex cells, voting, text answers, pan and zoom)?
   Build a generic version in `packages/ui/src/blocks` first, then customise it from the game.
4. **Only makes sense in this game?** Keep it in the game. Move the common part to the library when a
   second game wants it.

What makes a block generic:

- It handles layout, sizing and input. The game decides meaning and appearance, usually through a
  render function: a hand of cards takes a list and `renderCard`, and does not know what a card is.
- It never mentions a specific game, and takes only what it needs through props.
- Only build what the current game uses. Do not add options in case they are useful one day.
- Colours, radii and fonts come from the `--bg-*` variables in `styles.css`, so games can restyle it.
- It works by touch, mouse and keyboard, and has a label for screen readers.
- It is exported from `packages/ui/src/index.ts` and listed in `packages/ui/README.md`.

The frame already shows whose turn it is, timers, players, scores, pausing, reconnecting, resuming
and game over. Do not rebuild these in a board. If every game would benefit from a change to them,
change the frame.

## Adding a game

Copy `games/tictactoe`, which is a complete example.

1. **Agree on the rules** with the user first: player count, turn order, hidden information, timers,
   how it ends, and what happens if someone leaves.
2. **Write `src/rules.ts`** with no UI or networking. Test it in `test/` using `GameSession`,
   including illegal moves, every way the game can end, and that `view` hides what it should.
3. **Write `src/ui.tsx`** with a `Board`. Add `Settings` and `howToPlay` if they apply.
4. **Register it** in `apps/server/src/games.ts` and `apps/web/src/games.ts`, and add the package to
   the `dependencies` of both apps. Then run `npm install`.
5. **Play it** with `npm run dev`, in two tabs, the second with `?player=2`. Check a phone in portrait
   and landscape, and a desktop window. Refresh one tab mid-game, and restart the server and resume.
6. **Run `npm run check`.**

### Rules to get right

- `view(state, null)` is what spectators and a shared TV see. Never put secrets in it.
- Return everyone who may act from `activePlayers`, including people who may react out of turn.
- If players stay active from one round to the next, return the round from `step`. Otherwise a move
  delayed by a bad connection can land in the wrong round.
- State must be plain data. Use `ctx.random` and `ctx.now`, not `Math.random` or `Date.now`.
- Use `ctx.setTimer`, not `setTimeout`, so timers survive pausing and restarts.
- For long typed answers, send drafts as an action while the player types, so they survive a crash.
- After changing the shape of the state of a released game, raise its `saveVersion`.

### Boards on any screen

The board gets whatever space is left, which can be tall, wide or tiny. Use the size of that area, not
the device. Choose one approach:

- **Fixed shape:** wrap it in `FitBoard`, or use `Grid`.
- **Text or lists:** let it reflow. The board area scrolls by itself.
- **Needs all the space:** set `fullscreen: true`.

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
- Keep this file and `packages/ui/README.md` up to date when you change how things work.
