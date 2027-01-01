import { defineWalkthrough, type Chapter } from "@bored/engine";
import { cardOf, COLORS, type CalamityId, type Color, type Kind } from "./cards.js";
import { harmful, jubilee, MIDDLE, neighbours, walks, type Action, type View } from "./rules.js";

type State = ReturnType<typeof jubilee.setup>;

/** The island, column by column. Every walk in the lessons has been checked on this one. */
const MAP = "GYYGYYGBBCYGBGGBBYB";
const KINDS: Record<string, Kind> = { G: "leaf", Y: "sun", B: "water", C: "camp" };
/** Ready for the summer. One of them is next to three water tiles. */
const PLANTS = [13, 0, 3, 6];
const LOCUSTS = [8, 18, 7];
const tiles = (cells: readonly number[]) => cells.map((cell) => `cell ${cell}`);

function lay(state: State, plants: readonly number[]): void {
  const made: Partial<Record<Kind, number>> = {};
  state.layout = [...MAP].map((letter) => {
    const kind = KINDS[letter]!;
    const number = made[kind] ?? 0;
    made[kind] = number + 1;
    return { id: kind === "camp" ? "camp" : `${kind}-${number}`, kind };
  });
  state.tiles = state.layout.map((tile, cell) => ({ ...tile, plant: plants.includes(cell), locust: null }));
}

const calamity = (number: number, id: CalamityId, direction: number | null = null, shown = true) => ({ key: `calamity-${number}`, id, shown, direction, tile: null });
const use = (state: State, ...ids: string[]) => {
  state.hand = state.hand.filter((id) => !ids.includes(id));
  state.used = ids;
};

type Walk = Extract<Action, { type: "walk" }>;
const isWalk = (action: Action): action is Walk => action.type === "walk";
/** Any walk from the hand that works for the lesson. */
const find = (good: (walk: Walk, view: View) => boolean) => (view: View): Action[] => [
  view.hand.flatMap((card) => walks(view, card).map((path): Walk => ({ type: "walk", card, path }))).find((walk) => good(walk, view))!,
];
const lesson = (good: (walk: Walk, view: View) => boolean) => ({
  allow: (action: Action, view: View) => isWalk(action) && good(action, view),
  example: find(good),
});

const plants = (view: View) => view.tiles.filter((tile) => tile.plant).length;
const green = (card: string) => cardOf(card).color === "leaf";
const idols = (...names: ("lesser" | "greater")[]) => COLORS.flatMap((color: Color) => names.map((name) => `idol ${color} ${name}`));

export const walkthrough = defineWalkthrough({
  rules: jubilee,
  chapters: (): Chapter<State, Action, View>[] => [
    {
      title: "Spring",
      prepare: (state) => lay(state, []),
      lessons: [
        {
          title: "Your goal",
          text: "You have six years to buy all three greater idols, and you pay for them by growing plants. Every year goes through four seasons, and in spring you plant.",
          focus: idols("lesser", "greater"),
        },
        {
          title: "Walk with a card",
          text: "Tap Reap What You Sow and choose Walk with this. Its left edge shows the tiles to step on. The order is up to you, but end on the one with the flag. Then press Walk.",
          focus: ["reap"],
          cards: ["reap"],
          ...lesson(({ card }) => card === "reap"),
          hint: "Any card would work, but try Reap What You Sow first",
        },
        {
          title: "Your first seed",
          text: "Ending on a leaf tile in spring plants a seed there. Plant one more: pick any card with a green edge, and end on another leaf tile. A star is a step on any colour.",
          focus: ["fountain", "growth", "wild-leaf"],
          cards: ["fountain", "growth", "wild-leaf"],
          ...lesson(({ card, path }, view) => green(card) && !view.tiles[path.at(-1)!]!.plant),
          until: (view) => plants(view) >= 2,
          hint: "Use a green card, and end on a leaf tile without a plant",
        },
        {
          title: "Finding your way",
          text: "The tiles you can step on light up. You can never walk on the camp, or on the same tile twice in one walk. Coming back to where you started is fine.",
        },
        {
          title: "Save some cards",
          text: "Each card works only once a year, so keep enough for the other seasons. You can go on whenever you like. Press Go to summer.",
          moves: [{ type: "nextSeason" }],
          hint: "You could plant more, but save your cards and go on to summer",
        },
      ],
    },
    {
      title: "Summer",
      prepare: (state) => {
        lay(state, PLANTS);
        state.season = "summer";
        state.at = 9;
        use(state, "fountain", "reap", "growth");
        for (const [i, cell] of LOCUSTS.entries()) state.tiles[cell]!.locust = `locust-${i}`;
        state.calamities = [
          calamity(5, "infestation", null, false),
          calamity(4, "appetite", null, false),
          calamity(3, "advance", null, false),
          calamity(2, "wings", null, false),
          calamity(1, "advance", 2),
        ];
        state.calamityDeck = ["advance", "everlasting", "advance"];
      },
      lessons: [
        {
          title: "Locusts!",
          text: "Summer has five calamities, one after each turn. This one moves all locusts along the arrows. They eat every plant they fly over or land on. Red signs warn you, and change while you plan a walk.",
          focus: ["calamity-1", ...tiles(LOCUSTS)],
        },
        {
          title: "Fight back",
          text: "Stepping on a locust kills it. One that flies into you dies too, so you can guard a plant by ending on it, but only from flying ones. Use any card to walk over a locust.",
          focus: tiles(LOCUSTS),
          ...lesson(({ path }, view) => path.some((cell) => view.tiles[cell]!.locust)),
          hint: "Step on a locust along the way",
        },
        {
          title: "Or stay put",
          text: "You do not have to use a card. Staying where you are also ends your turn, and then the calamity happens. Press Stay here.",
          focus: ["calamity-2"],
          moves: [{ type: "stay" }],
          hint: "Save your card this time, and press Stay here",
        },
        {
          title: "Three more to go",
          text: "You would face the others the same way. Some last all summer, and one brings two more. After the last one, summer ends. Let's skip ahead to autumn, and say that your plants made it.",
          focus: ["calamity-3", "calamity-4", "calamity-5"],
        },
      ],
    },
    {
      title: "Autumn",
      prepare: (state) => {
        lay(state, PLANTS);
        state.season = "autumn";
        state.at = 9;
        state.gold = 3;
        use(state, "fountain", "reap", "growth", "clear-skies");
      },
      lessons: [
        {
          title: "Harvest time",
          text: "Summer is over, and the surviving plants are ready. Walk over at least one with any card to earn its gold. Those with a yellow flower are next to three water tiles, and give two.",
          focus: tiles(PLANTS),
          ...lesson(({ path }, view) => path.some((cell) => view.tiles[cell]!.plant)),
          hint: "Step on a tile with a plant",
        },
        {
          title: "Winter is coming",
          text: "You could keep harvesting, but save about five cards for the winter. Different flags are best, as you never know which colour will be safe. Press Go to winter.",
          moves: [{ type: "nextSeason" }],
          hint: "You could harvest more, but save your cards and go on to winter",
        },
      ],
    },
    {
      title: "Winter and the market",
      prepare: (state) => {
        lay(state, []);
        state.season = "winter";
        state.at = 1;
        state.gold = 5;
        use(state, "fountain", "reap", "growth", "clear-skies", "irradiate", "laminar");
        state.calamities = [calamity(5, "home")];
        state.past = [calamity(1, "tornado"), calamity(2, "hurricane"), calamity(3, "toxic"), { ...calamity(4, "blizzard"), tile: "water" }];
        state.calamityDeck = ["slope", "avalanche", "silent"];
      },
      lessons: [
        {
          title: "Winter is here",
          text: "Winter has five calamities too, sometimes more, and these hurt you instead of your plants. Losing all three hearts ends the game. We skipped ahead: you already made it through four.",
          focus: ["heart 0", "heart 1", "heart 2"],
        },
        {
          title: "Find shelter",
          text: "This is the fifth and last one. It strikes every tile with a red edge after your turn. Use a card to walk somewhere safe.",
          focus: ["calamity-5", ...tiles([MIDDLE, ...neighbours(MIDDLE)])],
          ...lesson(({ path }, view) => !harmful(view.tiles, "home", null).includes(path.at(-1)!)),
          hint: "You would still get hurt there. End on a tile without a red edge",
        },
        {
          title: "Spend your gold",
          text: "You made it! Now the market opens. With the lesser leaf idol, your leaf cards, which have a green flag tile, can end on any of their colours. Drag a coin to it, or use the button.",
          focus: ["idol leaf lesser", "buy leaf", "coin 0", "coin 1", "coin 2", "coin 3", "coin 4"],
          moves: [{ type: "buy", color: "leaf", idol: "lesser" }],
          hint: "Good choice too, but buy the lesser leaf idol this time",
        },
        {
          title: "Wake the greater idol",
          text: "The greater idol unlocks the powers of your leaf cards. They happen when you walk with the card, or have their own button if they say instead of moving. Buy it with your last 3 gold.",
          focus: ["idol leaf greater", "buy leaf", "coin 0", "coin 1", "coin 2"],
          moves: [{ type: "buy", color: "leaf", idol: "greater" }],
          hint: "Buy the greater leaf idol first",
        },
        {
          title: "Two to go",
          text: "Do the same for sun and water before the sixth year ends, and you win. In spring all your cards come back. You keep your gold and idols, but lost hearts stay lost. Good luck!",
          focus: idols("greater"),
        },
      ],
    },
  ],
});
