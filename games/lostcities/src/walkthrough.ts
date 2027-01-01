import { defineWalkthrough, type Chapter } from "@bored/engine";
import { COLORS, EVENT_STONES, lostcities, type Action, type Card, type Color, type Tile, type View } from "./rules.js";

const ROBIN = "practice-robin";

const artifact: Tile = { kind: "artifact" };
const arrow: Tile = { kind: "arrow" };
const points = (value: number): Tile => ({ kind: "points", value });
/** What lies on each path, in the order of `EVENT_STONES`. */
const TILES: Record<Color, Tile[]> = {
  blue: [artifact, points(10), arrow, points(15), artifact],
  yellow: [arrow, artifact, points(10), artifact, points(15)],
  green: [points(5), arrow, artifact, points(10), artifact],
  white: [artifact, arrow, points(10), artifact, arrow],
  red: [arrow, artifact, points(5), arrow, artifact],
};

type State = ReturnType<typeof lostcities.setup>;
const card = (id: string): Card => {
  const [color, value] = id.split("-") as [Color, string];
  return { id, color, value: Number.parseInt(value, 10) };
};

/** Puts exactly these cards in everyone's hands and on top of the deck, soonest first. */
function deal(state: State, me: string, mine: string[], robins: string[], next: string[]): void {
  state.order = [me, ROBIN];
  const used = [...mine, ...robins, ...next];
  const rest = [...state.deck, ...Object.values(state.seats).flatMap((seat) => seat.hand)].filter((c) => !used.includes(c.id));
  state.seats[me]!.hand = mine.map(card);
  state.seats[ROBIN]!.hand = robins.map(card);
  state.deck = [...rest, ...next.toReversed().map(card)];
  state.tiles = COLORS.flatMap((color) => EVENT_STONES[color].map((stone, i) => ({ id: `${color}-${stone}`, color, stone, tile: TILES[color][i]! })));
}

/** Puts an explorer somewhere down a path, as if these cards had been played. They have picked up what they passed. */
function travel(state: State, owner: string, index: number, cards: string[], stone: number): void {
  const { color } = card(cards[0]!);
  Object.assign(state.explorers.find((e) => e.id === `${owner}-${index}`)!, { color, stone });
  const seat = state.seats[owner]!;
  seat.columns[color] = cards.map(card);
  const passed = state.tiles.filter((t) => t.color === color && t.stone <= stone);
  for (const { id, tile } of passed) {
    if (tile.kind === "artifact") seat.artifacts.push(id);
    if (tile.kind === "points") seat.points.push({ tile: id, value: tile.value });
  }
  state.tiles = state.tiles.filter((t) => !(passed.includes(t) && t.tile.kind === "artifact"));
}

export const walkthrough = defineWalkthrough({
  rules: lostcities,
  others: [{ id: ROBIN, name: "Robin" }],
  chapters: (me): Chapter<State, Action, View>[] => [
    {
      title: "Your first path",
      prepare: (state) =>
        deal(
          state,
          me,
          ["blue-2a", "blue-5a", "yellow-3a", "yellow-9a", "green-10a", "white-7a", "red-9a", "red-1a"],
          ["blue-6a", "red-4a", "red-7a", "green-3a", "green-5a", "white-2a", "white-8a", "yellow-6a"],
          ["green-4a", "white-5a", "yellow-4a"],
        ),
      lessons: [
        {
          title: "Your goal",
          text: "Send explorers down the five paths. At the end, each one scores the stone it stands on. The first three cost you points, so only start a path you can follow far. The others cost nothing.",
        },
        {
          title: "Start a path",
          text: "Cards go from 0 to 10. On each path, yours have to stay the same or go up, so start low. Drag your blue 2 onto the blue Play space, or tap it and choose Play.",
          focus: ["blue-2a", "lane-blue"],
          moves: [{ type: "play", card: "blue-2a" }],
        },
        {
          title: "Choose who goes",
          text: "The big explorer is your researcher, who counts double, both for good and bad stones. You have only one. Blue looks promising, so send your researcher.",
          focus: [`${me}-0`],
          moves: [{ type: "move", explorer: `${me}-0` }],
          hint: "An adventurer would work too, but try your researcher this time",
        },
        {
          title: "Draw a card",
          text: "Every turn ends with drawing a card, so you always hold eight. Tap the deck.",
          focus: ["deck"],
          moves: [{ type: "draw", from: "deck" }],
        },
        {
          title: "Keep climbing",
          text: "Robin throws away a blue 6, and then it is your turn again. Play your blue 5. Skipping numbers is fine, but every card moves your explorer just one stone.",
          first: [
            { player: ROBIN, action: { type: "discard", card: "blue-6a" } },
            { player: ROBIN, action: { type: "draw", from: "deck" } },
          ],
          focus: ["blue-5a", "lane-blue"],
          moves: [{ type: "play", card: "blue-5a" }],
        },
        {
          title: "You found an artifact!",
          text: "The first to reach a statue keeps it. Ending without any costs 20 points, but five are worth 50. Now draw again: that blue 6 fits your path, and anyone may take the top of a discard pile.",
          focus: ["blue-6a"],
          moves: [{ type: "draw", from: "blue" }],
          hint: "The deck would work too, but take the blue 6 this time",
        },
      ],
    },
    {
      title: "Surprises on the way",
      prepare: (state) => {
        deal(
          state,
          me,
          ["blue-8a", "yellow-5a", "yellow-9a", "green-10a", "white-7a", "red-0a", "red-9a", "green-4a"],
          ["red-7a", "green-3a", "green-5a", "white-2a", "white-8a", "yellow-6a", "red-8a", "blue-1a"],
          ["white-9a", "yellow-4a", "yellow-10a"],
        );
        travel(state, me, 0, ["blue-2a", "blue-3a", "blue-5a", "blue-6a", "blue-6b"], 5);
        travel(state, me, 1, ["yellow-1a", "yellow-2a", "yellow-3a"], 3);
        travel(state, ROBIN, 1, ["red-4a", "red-5a"], 2);
      },
      lessons: [
        {
          title: "A few turns later",
          text: "Your researcher is halfway down the blue path, and the next stone has an arrow on it. Play your blue 8 to get there.",
          focus: ["blue-8a", "lane-blue", "blue-6"],
          moves: [{ type: "play", card: "blue-8a" }],
        },
        {
          title: "A free step",
          text: "A red arrow moves any one of your explorers a step for free, and it gets whatever is there, even another arrow. There are coins waiting for your yellow explorer, so tap it.",
          focus: [`${me}-1`, "yellow-4"],
          moves: [{ type: "move", explorer: `${me}-1` }],
          hint: "Your researcher is next to the bridge. Move your yellow explorer this time",
        },
        {
          title: "Coins!",
          text: "The blue numbers are coins: points you keep right away. Unlike artifacts, they stay on the path for everyone who comes after you. Draw a card to end your turn.",
          focus: ["deck"],
          moves: [{ type: "draw", from: "deck" }],
        },
        {
          title: "Nothing to play?",
          text: "Your red 0 is no use this late. You can throw away a card instead of playing one. Drag it onto the red discard pile, or tap it and choose Discard. Careful: Robin may pick it up.",
          first: [
            { player: ROBIN, action: { type: "play", card: "red-7a" } },
            { player: ROBIN, action: { type: "draw", from: "deck" } },
          ],
          focus: ["red-0a", "discard-red"],
          moves: [{ type: "discard", card: "red-0a" }],
        },
        {
          title: "And draw",
          text: "Discarding still ends with drawing a card. You cannot win with discards, but sometimes waiting for the right card is worth it.",
          focus: ["deck"],
          moves: [{ type: "draw", from: "deck" }],
        },
      ],
    },
    {
      title: "How it ends",
      prepare: (state) => {
        deal(
          state,
          me,
          ["blue-9a", "yellow-5a", "yellow-9a", "green-10a", "white-7a", "red-9a", "green-4a", "white-9a"],
          ["green-3a", "green-5a", "white-2a", "white-8a", "yellow-6a", "red-8a", "blue-1a", "white-10a"],
          ["yellow-4a"],
        );
        travel(state, me, 0, ["blue-2a", "blue-3a", "blue-5a", "blue-6a", "blue-6b", "blue-8a"], 6);
        travel(state, me, 1, ["yellow-1a", "yellow-2a", "yellow-3a"], 7);
        travel(state, me, 2, ["green-0a", "green-1a"], 7);
        travel(state, ROBIN, 1, ["red-4a", "red-5a", "red-7a"], 8);
        travel(state, ROBIN, 2, ["white-0a", "white-1a"], 7);
        state.crossings = [ROBIN, me, me, ROBIN];
      },
      lessons: [
        {
          title: "The last bridge",
          text: "Stepping onto the 30 crosses a bridge. The fifth crossing, no matter whose, ends the game before anyone picks up what lies there. So does an empty deck. Four are done, so play your blue 9!",
          focus: ["blue-9a", "lane-blue", `${me}-0`],
          moves: [{ type: "play", card: "blue-9a" }],
        },
        {
          title: "Count your points",
          text: "Your researcher stands on 30, which counts double. Add your other explorers, your coins and your artifacts, and the most points wins.",
        },
        {
          title: "You are ready",
          text: "One last thing: when an explorer is already at the end of a path, more cards of that colour move another one instead. Tap a question mark on the table if you forget something. Good luck!",
        },
      ],
    },
  ],
});
