# 3D table

A table that games put cards and pieces on. Players drag things with a finger or mouse, look around and
zoom, and knock pieces over when bored. Check here before building something for a game. How to add to it
is in [AGENTS.md](../../AGENTS.md). `games/lostcities` is a complete example.

## Parts

| Name | Use it for |
|---|---|
| `Table` | The table, light and camera. `home` is the area that must fit on screen. The table ends just past them, and players cannot zoom out further. If something lies outside, say how much table there is with `field`. `closeUp` floats one card in front of the player, who can turn it in the light, with your buttons to use it under it. `overlay` is flat UI on top. `light` sets the mood, such as a dark night, and fades when it changes, `surface` prints wood or cloth on the table, `sea` turns it into water with an island and slow waves (`Sea` and `Sky` draw these). Say where its `open` water is, and things let go there fall in with a splash and come up again (`Splashes`), and `tilt` leans the camera. `finish` gives all cards a texture, such as linen or foil. |
| `Hand` | The player's cards along the bottom of the screen. Players can sort them, and drag them to a drop zone. The one under the mouse grows until it can be read. In `onTap`, show the card with the table's `closeUp`. Give cards a `tag` if their value is hard to see once they overlap. |
| `Pile` | A deck or discard pile that gets thinner. The top card can be dragged off or tapped, or only played with if it is a `toy`. |
| `OtherHand` | Another player's cards, face down in a row. They hop under the mouse, and nothing else. `cards` turns them face up for people who are only watching. Say where a card they took comes from with `arriving`. |
| `CardThing` | One card on the table. It hops a little under the mouse. Tapping one that lies face up shows it from close by, and one that is face down twirls. `onTap` replaces both, to do something at once or to add buttons with the table's `closeUp`. Let go over nothing, it floats back, and it never bumps into tokens. With `from`, it is drawn slowly (`DRAW_SECONDS`, and each player's own speed), and `wait` deals several one by one (`drawWait`). |
| `DropZone` | A place that accepts things. `accepts` returns true, false, or the reason why not, which the player sees. Give it a `label` such as "Discard". |
| `Highlight` | Makes what the player can use now glow, with a bright edge, and leaves the rest of the table as it is. Give each area's place and size, on top of any pile, and its `shape` if it is round or a hexagon. While something is picked, the places that accept it glow instead. |
| `Ring` | The same around the foot of a piece. `highlight` on a `Piece` draws it. |
| `LessonHighlight` | `Table` draws it. In a walkthrough, the things, pieces and drop zones whose ids are in the lesson's `focus` glow (cards in the hand rise), and `Highlight` stays out of the way. |
| `Piece` | Every token, meeple, coin, chip, house and other solid thing. It can be thrown and knocked over, bumps into others, falls into water, and returns to its place by itself. Give it `solid`, round or a box, if it is made of many parts, `turn` if it does not face forwards, and `from` if it comes from somewhere when it is new. |
| `Thing` | What `CardThing` is made of, and for a tile of the board that players move. It glides when its position changes, and bumps into nothing. Do not use it for tokens. |
| `Lamp` | A light that flickers like a flame, and can swing. Only one lamp should have a `shadow`. |
| `Glow` | A soft pool of light under something, such as a piece to use now. It is only painted, so it can come and go. Real lights must not: the whole table freezes for a moment when their number changes. |
| `Beacons` | A row of small lamps, such as along a runway. They are always there, and `on` lights them. |
| `Mark` | A sign of light lying flat on the table, from any Font Awesome icon, such as a warning. Use this for hints, and `Cutout` only for real pieces. |
| `Trail` | Arrows of light that flow along the table, to show where something is about to go. |
| `Ghost` | A see-through, floating copy of a piece, to show where it will be later. |
| `Motes` | Things always in the air over an area: fireflies, sparks, snow, bubbles, blowing sand or smoke. |
| `Burst` | A puff, splash or shower of sparks each time its `when` changes. |
| `Sheet` | A thin sheet of any outline, such as a torn map. |
| `Grow` | Slowly changes the size of what is in it, such as a plant. |
| `Flyer` | Something that flies along a path, nose first, and leans into its turns. |
| `Dial` | A round gauge with a needle that swings to its value. |
| `Still` | Wrap it around a model made of many shapes that never change, so that phones can draw it quickly. |
| `Pawn` | The body of a standing piece. Goes inside a `Piece`. |
| `Person` | A wooden figure of an ordinary person, with their own clothes, hair, hat, dungarees and luggage. Goes inside a `Piece`. |
| `Finish` | The texture over a card's print, and how it reflects light (`SURFACES`). `CardBody` draws it, as `finish` on the `Table` says. |
| `CardBody` | The body of a card, for use inside a `Thing`. |
| `Die` | A six-sided die, with pips or your own `faces`, that tumbles to the number the rules chose. Throwing it only counts while `onRoll` is set. |
| `Cutout` | A flat wooden token in the shape of any Font Awesome icon. Goes inside a `Piece` or `Thing`. |
| `HexTile` | A thick wooden tile with six sides and a flat top edge. `hexPlace` says where it goes, for the grids made by `hexagon` in `@bored/engine`. |
| `HexBlock` | Lets pieces stand on a `HexTile` and bump into it. |
| `HexGlow` | Lights up a `HexTile` and makes it tappable. A `DropZone` can glow this way with `hex`. |
| `hexShore`, `isOffshore` | The `shore` and `open` water of a `sea` around an island of `HexTile`s. |
| `Dock` | A wooden deck in the water, for everything beside the island. |
| `Spot` | A small place to tap, such as where a road could go, where a `DropZone` has no piece to be dragged to it. |
| `Slab` | A flat piece with rounded corners: a tile, board, plank or name plate. |
| `Block` | Something unseen that pieces bump into. Piles have one already, and a `Slab` can be `solid`. |
| `Disc` | A coin, counter or stepping stone. Set `solid` if pieces stand on it. |
| `Chip` | A poker chip with a number and small stars on top. Goes inside a `Piece`, with `CHIP` for its size. |
| `Nameplate` | A wooden rack with a tile for a player's name, in their colour, with whether it is you, a bot or offline. The rack is brass on their turn. Give it `stats` for numbers that the table does not show already, such as points, each on a tile of bone, and their `area`, which the drawer below looks at. Show each player only once, on their own side. The table's `PlayerDrawer`, the arrow beside the button that resets the view, slides out everyone by itself, with the same numbers and an outline around whoever the game waits for, and is the only place where tapping a name looks at their `area`. |
| `PaperLayers` | A landscape of paper sheets, cut out along lines of the same height and stacked. Give it the `height` of the land at any place. Pieces can stand and lie on it. Lower the table top with `level` on `Table` to make room for it. |
| `useDrag`, `useTable`, `GROUND` | For a toy of a game's own that `Piece` does not cover, such as paper waves that spring back. Name solid things that pieces may lie on `GROUND`. |
| `Label` | Words lying on the table. Give every named place a `note` that says what it is for: a small question mark after the words opens it under the mouse, or with a tap (`NoteSpot`, `NotePopup`). Write counts as `Map: 5` or `Log: 0/8`. |
| `usePicked` | The card or piece the player has tapped, to describe it and offer buttons in the `tray`. |
| `useWide` | Whether the space is wider than tall, to choose a layout. |
| `Watching` | `Table` uses it. Shows people who are only watching what each player points at, looks at up close and drags, with their name on it. |
| `FloatingCard`, `CloseUpScreen` | The two halves of `closeUp`. `Table` uses them itself, so set that instead. |

`cluster` spreads out several pieces that share one spot.

## How it works

- **Units:** a card is 1.26 wide and 1.76 tall. `x` goes right, `y` goes up, and `z` comes towards the player.
- **Ids:** give a thing the same `id` wherever it appears, and it flies from a hand to a pile by itself. Use
  `from` for something new, such as a card coming from the deck.
- **Card shape:** give `Table` a `cardWidth` if yours are not poker cards.
- **What to do now:** use `overlay` for something asked now and then, and `tray` if there is always something to say.
- **Playing cards:** `playingFace` and `playingBack` print ordinary playing cards, for the ids made by `playingCards` in `@bored/engine`. That package also ranks poker hands with `bestHand` and `compareHands`, and `handScore` does it much faster for bots. `printSuit` draws a suit anywhere else.
- **Pictures:** `picture(url)` is a face made from an image file. Otherwise a `Face` draws onto a canvas. Its `key` must be different for every different picture. `printText`, `printParagraph`, `printIcon` and `printEdge`, for borders as round as the card, help with drawing, and `faceImage` gives the image for use in a `Picture`.
- **Playing is separate from the game:** throwing a piece around changes nothing. Only a `DropZone` or
  `onTap` sends an action. If the game refuses it, the thing goes back.
- **Input:** dragging a thing moves it, dragging the table looks around, and pinching or scrolling zooms.
  Tapping a card shows it up close, or calls `onTap`, which should show it with buttons to use it. Tapping anything
  else picks it, and then tapping a glowing place puts it there. Double-tapping looks closer.
- **Mouse:** cards only react to a real mouse, never to a finger. So hovering is an extra: anything it shows must
  also be there after a tap.
- **Watching:** things are found by their `id`, so use the same one on every player's table. If a player is watched in
  another seat than the one they see themselves in, say where their drop zones are with the table's `seatOf`.
- **Colours:** use `useColor` from `@bored/ui` for `player.color`.

Not built yet: tokens shared between hands. Moves need touch or a mouse for now, not a
keyboard. Only people watching can see you playing with pieces, not the other players.
