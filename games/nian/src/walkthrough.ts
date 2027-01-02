import { defineWalkthrough, type Chapter } from "@bored/engine";
import { ANIMALS, nian, type Action, type Animal, type Land, type View } from "./rules.js";

const [ROBIN, WREN] = ["practice-robin", "practice-wren"];
type State = ReturnType<typeof nian.setup>;

/** Puts exactly these lands on the table, in everyone's hands and on top of the deck, soonest first. */
function lay(state: State, { near, far, next, owned = {} }: { near: string[]; far: string[]; next: string[]; owned?: Record<string, string[]> }): void {
  const all = [...state.near, ...state.far, ...state.deck];
  const find = (id: string) => all.find((card) => card.id === id)!;
  const used = [...near, ...far, ...next, ...Object.values(owned).flat()];
  state.near = near.map(find);
  state.far = far.map(find);
  state.deck = [...all.filter(({ id }) => !used.includes(id)), ...next.toReversed().map(find)];
  for (const [player, ids] of Object.entries(owned)) {
    state.seats[player]!.lands = ids.map(find).map(({ id, kind, worth }): Land => ({ id, kind, worth }));
  }
}

/** Gives somebody these animals, and draws the others later in this order. */
function hold(state: State, player: string, hand: Animal[], used: Animal[] = []): void {
  const rest = ANIMALS.filter((animal) => !hand.includes(animal) && !used.includes(animal));
  Object.assign(state.seats[player]!, { hand: [...hand], used: [...used], deck: rest.toReversed() });
}

const seat = (state: State, me: string) => {
  state.order = [me, ROBIN, WREN];
  for (const card of [...state.near, ...state.far, ...state.deck]) card.lanterns = [WREN, me, ROBIN];
};
const pick = (player: string, animal: Animal): { player: string; action: Action } => ({ player, action: { type: "pick", animal } });
const take = (player: string, land: string): { player: string; action: Action } => ({ player, action: { type: "take", land } });

export const walkthrough = defineWalkthrough({
  rules: nian,
  others: [{ id: ROBIN, name: "Robin" }, { id: WREN, name: "Wren" }],
  chapters: (me): Chapter<State, Action, View>[] => [
    {
      title: "Your first race",
      prepare: (state) => {
        seat(state, me);
        lay(state, { near: ["terrace-0", "bamboo-2", "river-0"], far: ["grass-0", "peak-0", "terrace-1"], next: ["town-0", "river-1", "grass-1"] });
        hold(state, me, ["tiger", "dragon", "goat", "rooster", "pig"]);
        hold(state, ROBIN, ["dog", "ox", "pig", "rat", "snake"]);
        hold(state, WREN, ["dragon", "rooster", "horse", "rat", "monkey"]);
      },
      lessons: [
        {
          title: "Your goal",
          text: "Twelve animals race across the river, and whoever arrives first chooses the best land. After nine rounds, the most points wins.",
        },
        {
          title: "Choose an animal",
          text: "Everyone chooses in secret. Low numbers go first, and every animal has a power. Your Tiger gains 3 if it goes before both neighbours. Drag it to your side, or tap it and press Play.",
          first: [pick(ROBIN, "dog"), pick(WREN, "rooster")],
          focus: [`${me}-tiger`, "play"],
          moves: [{ type: "pick", animal: "tiger" }],
        },
        {
          title: "Take a land",
          text: "You are first, so the Tiger brought you 3 points. Now choose one of this round's lands. Each scores once, as you take it. The bamboo forest brings 5, so tap it and take it.",
          focus: ["bamboo-2"],
          moves: [{ type: "take", land: "bamboo-2" }],
          hint: "That works too, but take the bamboo forest this time",
        },
        {
          title: "Used animals",
          text: "Your Tiger now lies with your used animals, and you have drawn a new one. You have each animal only once. Everyone can see what is used, so you can work out what the others still have.",
          first: [take(WREN, "terrace-0"), take(ROBIN, "river-0")],
        },
        {
          title: "Use what you have",
          text: "The next row has moved down, and you can already see the one after it. Your Dragon gains 3 for each bamboo forest you have. Play it.",
          first: [pick(ROBIN, "pig"), pick(WREN, "dragon")],
          focus: [`${me}-dragon`, "play"],
          moves: [{ type: "pick", animal: "dragon" }],
        },
        {
          title: "Lanterns settle ties",
          text: "Wren played a Dragon too, and Wren's lantern hangs higher, so Wren went first. New lanterns come up every round. Take the rice terrace: each one you have makes the next worth 2 more.",
          first: [take(WREN, "peak-0")],
          focus: ["terrace-1"],
          moves: [{ type: "take", land: "terrace-1" }],
          hint: "That works too, but take the rice terrace this time",
        },
      ],
    },
    {
      title: "Clever moves",
      prepare: (state) => {
        seat(state, me);
        lay(state, {
          near: ["terrace-0", "grass-0", "town-0"], far: ["peak-1", "river-1", "grass-1"], next: ["terrace-5", "bamboo-4", "town-4"],
          owned: { [me]: ["bamboo-0", "peak-0", "river-0", "terrace-1", "bamboo-1"], [ROBIN]: ["grass-2", "grass-3", "town-1", "river-2", "terrace-2"], [WREN]: ["peak-2", "terrace-3", "bamboo-2", "town-2", "river-3"] },
        });
        state.round = 6;
        hold(state, me, ["monkey", "pig", "ox", "dog", "rat"], ["tiger", "dragon", "rabbit", "goat", "snake"]);
        hold(state, ROBIN, ["rooster", "rat", "ox", "dog", "horse"], ["tiger", "pig", "rabbit", "goat", "snake"]);
        hold(state, WREN, ["dog", "tiger", "pig", "rat", "horse"], ["ox", "dragon", "rabbit", "goat", "rooster"]);
        state.seats[me]!.tally = { start: 2, animals: 9, bamboo: 7, river: 3, terrace: 2 };
      },
      lessons: [
        {
          title: "Plan ahead",
          text: "A few rounds later, you have one of the stone peaks. The first is worth nothing, but the second brings 10! There is one in the next row. Play your Monkey to get it now.",
          first: [pick(ROBIN, "rooster"), pick(WREN, "dog")],
          focus: [`${me}-monkey`, "peak-1"],
          moves: [{ type: "pick", animal: "monkey" }],
        },
        {
          title: "Swap two lands",
          text: "The Monkey swaps a land of this round with one of the next. Tap the peaks and the water town, so that they trade places.",
          focus: ["peak-1", "town-0"],
          moves: [{ type: "trade", near: "town-0", far: "peak-1" }],
          hint: "Swap the peaks with the water town this time",
        },
        {
          title: "Two peaks",
          text: "Now take them for 10 points. A third would bring nothing again, but a fourth is worth 20.",
          focus: ["peak-1"],
          moves: [{ type: "take", land: "peak-1" }],
          hint: "Take the stone peaks",
        },
        {
          title: "High numbers are strong",
          text: "A river brings your animal's number, at most 6, for each river you have. This one will be your second, and the Pig doubles your land. It goes last, so hope that the river is still there!",
          first: [take(ROBIN, "grass-0"), { player: WREN, action: { type: "swap", land: "terrace-3" } }, take(WREN, "terrace-0"), pick(ROBIN, "ox"), pick(WREN, "tiger")],
          focus: [`${me}-pig`, "river-1"],
          moves: [{ type: "pick", animal: "pig" }],
        },
        {
          title: "24 points!",
          text: "The others wanted something else. 6 times 2 rivers, doubled by the Pig, makes 24. Take it!",
          first: [{ player: ROBIN, action: { type: "help", to: WREN } }, take(ROBIN, "grass-1"), take(WREN, "town-0")],
          focus: ["river-1"],
          moves: [{ type: "take", land: "river-1" }],
        },
        {
          title: "Grasslands and neighbours",
          text: "Robin took a grassland: 1 for each that Robin and both neighbours had then. It never scores again. Neighbours sit to your left and right, so with three players that is everyone.",
          focus: ["grass-1"],
        },
      ],
    },
    {
      title: "The last round",
      prepare: (state) => {
        seat(state, me);
        lay(state, {
          near: ["town-0", "terrace-0", "grass-0"], far: ["peak-4", "river-4", "grass-1"], next: [],
          owned: {
            [me]: ["bamboo-0", "peak-0", "river-0", "terrace-1", "bamboo-1", "peak-1", "river-1", "grass-4"],
            [ROBIN]: ["grass-2", "grass-3", "town-1", "river-2", "terrace-2", "bamboo-3", "town-3", "terrace-4"],
            [WREN]: ["peak-2", "terrace-3", "bamboo-2", "town-2", "river-3", "peak-3", "bamboo-4", "town-4"],
          },
        });
        state.round = 9;
        const rest = (hand: Animal[]) => ANIMALS.filter((animal) => !hand.includes(animal));
        hold(state, me, ["ox", "dog", "rat", "horse"], rest(["ox", "dog", "rat", "horse"]));
        hold(state, ROBIN, ["rooster", "rat", "ox", "horse"], rest(["rooster", "rat", "ox", "horse"]));
        hold(state, WREN, ["pig", "monkey", "rat", "horse"], rest(["pig", "monkey", "rat", "horse"]));
        state.seats[me]!.tally = { start: 2, animals: 9, bamboo: 7, river: 27, terrace: 2, peak: 10, grass: 4 };
        state.seats[ROBIN]!.tally = { start: 2, animals: 18, bamboo: 6, river: 4, terrace: 12, town: 18, grass: 7 };
        state.seats[WREN]!.tally = { start: 2, animals: 14, bamboo: 10, river: 6, terrace: 2, town: 18, peak: 10 };
      },
      lessons: [
        {
          title: "One of each",
          text: "You have five of the six kinds of land. At the end, all six are worth 10 points, and five are worth 5. Only a water town is missing, so go early. Play your Rat.",
          first: [pick(ROBIN, "rooster"), pick(WREN, "pig")],
          focus: [`${me}-rat`, "town-0"],
          moves: [{ type: "pick", animal: "rat" }],
        },
        {
          title: "Every power counts",
          text: "You have to use your animal's power, even if it helps the others: they still have their Rats, so they gained 1 each. Now take the water town, for 2 points for each kind you have.",
          focus: ["town-0"],
          moves: [{ type: "take", land: "town-0" }],
          hint: "Take the water town",
        },
        {
          title: "You are ready",
          text: "The others take the last lands, and everyone's points are revealed. Tap any card to read it, or the arrow in the corner and then a name to see that player's side.",
          first: [take(ROBIN, "terrace-0"), take(WREN, "grass-0")],
        },
      ],
    },
  ],
});
