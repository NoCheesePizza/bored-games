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

const calamity = (key: string, id: CalamityId, direction: number | null = null, shown = true) => ({ key, id, shown, direction, tile: null });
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
        state.calamities = [calamity("calamity-2", "everlasting", null, false), calamity("calamity-1", "advance", 2)];
      },
      lessons: [
        {
          title: "Locusts!",
          text: "A calamity happens after every turn in summer. This one moves all locusts along their arrows, and they eat the plants marked in red. Stepping on a locust kills it, so walk over one.",
          focus: ["calamity-1", ...tiles(LOCUSTS)],
          ...lesson(({ path }, view) => path.some((cell) => view.tiles[cell]!.locust)),
          hint: "Step on a locust along the way",
        },
        {
          title: "Or stay put",
          text: "You do not have to use a card. Staying where you are lets the calamity happen. Once they have all happened, summer is over. Press Stay here.",
          focus: ["calamity-2"],
          moves: [{ type: "stay" }],
          hint: "Save your card this time, and press Stay here",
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
          text: "Plants that survived the summer are ready. Walk over at least one with any card to earn its gold. Plants with a yellow flower stand next to three water tiles, and give two.",
          focus: tiles(PLANTS),
          ...lesson(({ path }, view) => path.some((cell) => view.tiles[cell]!.plant)),
          hint: "Step on a tile with a plant",
        },
        {
          title: "Winter is coming",
          text: "You can keep harvesting for as long as you have cards, but you need a few to survive the winter. Press Go to winter.",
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
        state.calamities = [calamity("calamity-1", "home")];
      },
      lessons: [
        {
          title: "Find shelter",
          text: "Winter calamities hurt you, and losing all three hearts ends the game. This one strikes every tile with a red edge. Use a card to walk somewhere safe.",
          focus: ["calamity-1", ...tiles([MIDDLE, ...neighbours(MIDDLE)])],
          ...lesson(({ path }, view) => !harmful(view.tiles, "home", null).includes(path.at(-1)!)),
          hint: "You would still get hurt there. End on a tile without a red edge",
        },
        {
          title: "Spend your gold",
          text: "You made it, and the market opens at the end of the year. A lesser idol lets you end a walk on any colour of its cards. Drag a coin to the lesser leaf idol, or use the button.",
          focus: ["idol leaf lesser", "buy leaf", "coin 0", "coin 1", "coin 2", "coin 3", "coin 4"],
          moves: [{ type: "buy", color: "leaf", idol: "lesser" }],
          hint: "Good choice too, but buy the lesser leaf idol this time",
        },
        {
          title: "Wake the greater idol",
          text: "The greater idol unlocks the powers on your cards of that colour. They cost 3 gold, and you have just enough. Buy the greater leaf idol.",
          focus: ["idol leaf greater", "buy leaf", "coin 0", "coin 1", "coin 2"],
          moves: [{ type: "buy", color: "leaf", idol: "greater" }],
          hint: "Buy the greater leaf idol first",
        },
        {
          title: "Two to go",
          text: "Do the same for sun and water before the sixth year ends, and you win. Every spring you get all your cards back, and your plants are gone. Good luck!",
          focus: idols("greater"),
        },
      ],
    },
  ],
});
