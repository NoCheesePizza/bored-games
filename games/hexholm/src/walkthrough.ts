import { defineWalkthrough, seededRandom, type Chapter } from "@bored/engine";
import { chances, GOODS, GRIDS, makeIsland, type Land, type Tile } from "./map.js";
import { countGoods, emptyBag, hexholm, type Action, type Bag, type View } from "./rules.js";

type State = ReturnType<typeof hexholm.setup>;
const [ALEX, SAM] = ["practice-alex", "practice-sam"];

/** The island of every lesson, tile by tile. */
const TILES: Tile[] = (
  [
    ["barren", null], ["wool", 4], ["timber", 3], ["stone", 9], ["grain", 6], ["clay", 10], ["grain", 8], ["wool", 10], ["timber", 4], ["stone", 3],
    ["wool", 5], ["timber", 11], ["clay", 8], ["grain", 9], ["timber", 6], ["clay", 5], ["stone", 11], ["wool", 2], ["grain", 12],
  ] as [Land, number | null][]
).map(([land, number]) => ({ land, number }));
const { ports: PORTS } = makeIsland("small", seededRandom(1));
/** The player's own villages, and a good place for a third one between them. */
const [SOUTH, NORTH, MIDDLE] = [33, 29, 31];
/** From the south to the middle, and on to the north. */
const [OUT, LAST, FIRST, BACK] = [44, 39, 41, 36];
/** Any of these makes that road longer. */
const LONGER = [38, 50, 42, 57];

const some = (goods: Partial<Bag>): Bag => ({ ...emptyBag(), ...goods });
const ids = (me: string, goods: Partial<Bag>) => GOODS.flatMap((good) => Array.from({ length: goods[good] ?? 0 }, (_, i) => `${me}:${good}-${i}`));

/** The same island with everyone's first pieces on it, and these cards in their hands. */
function lay(state: State, me: string, phase: "roll" | "build", hands: { mine: Partial<Bag>; alex?: Partial<Bag>; sam?: Partial<Bag> }): void {
  Object.assign(state, {
    tiles: TILES, ports: PORTS, bandit: 0, order: [me, ALEX, SAM], turn: me, actor: me, moment: 5, founding: [], phase: { name: phase }, rolls: 4, dice: [3, 1], nextId: 100, news: [],
    buildings: {
      [SOUTH]: { owner: me, town: false }, [NORTH]: { owner: me, town: false },
      19: { owner: ALEX, town: false }, 22: { owner: ALEX, town: false },
      41: { owner: SAM, town: false }, 11: { owner: SAM, town: false },
    },
    roads: { [OUT]: me, [BACK]: me, 22: ALEX, 30: ALEX, 63: SAM, 11: SAM },
  } satisfies Partial<State>);
  for (const [id, goods] of [[me, hands.mine], [ALEX, hands.alex ?? {}], [SAM, hands.sam ?? {}]] as const) {
    state.seats[id]!.goods = some(goods);
    state.guesses[id] = some(goods);
    for (const good of GOODS) state.supply[good] -= goods[good] ?? 0;
  }
}

const worth = (corner: number) => GRIDS.small.corners[corner]!.tiles.reduce((sum, tile) => sum + chances(TILES[tile]!.number), 0);
const kinds = (corner: number) => new Set(GRIDS.small.corners[corner]!.tiles.map((tile) => TILES[tile]!.land)).size;
type Build = Extract<Action, { type: "build" }>;
const builds = (what: Build["what"], good: (at: number) => boolean) => (action: Action) => action.type === "build" && action.what === what && good(action.at);
const spots = (what: Build["what"], at: readonly number[]) => at.map((place) => `spot-${what}-${place}`);

/** Placing a first road, which can be changed until the player is done. The village belongs to the lesson before. */
const roadAndDone = {
  allow: (action: Action, { phase }: View) => builds("road", () => true)(action) || (phase.name === "found" && phase.road !== undefined && (action.type === "undo" || action.type === "end")),
  until: (_: View, action: Action) => action.type === "end",
};

export const walkthrough = defineWalkthrough({
  rules: hexholm,
  // Opening the window for deals is no move.
  anytime: (action) => (action as Action).type === "prepare",
  others: [{ id: ALEX, name: "Alex" }, { id: SAM, name: "Sam" }],
  chapters: (me): Chapter<State, Action, View>[] => [
    {
      title: "Settling down",
      prepare: (state) => {
        lay(state, me, "build", { mine: {} });
        Object.assign(state, { founding: [me, me], phase: { name: "found", village: null }, rolls: 0, dice: null } satisfies Partial<State>);
        for (const at of [SOUTH, NORTH]) delete state.buildings[at];
        for (const at of [OUT, BACK]) delete state.roads[at];
      },
      lessons: [
        {
          title: "Your goal",
          text: "Be the first to have 10 points. A village is worth 1, and a town 2. Tiles make the goods you need to build them, whenever somebody throws their number.",
        },
        {
          title: "Your first village",
          text: "A village gets goods from all three tiles around it. The dots show how often a number comes up, and red ones are the best. Tap a good corner, then press Build it.",
          allow: builds("village", (at) => worth(at) >= 10),
          example: () => [{ type: "build", what: "village", at: SOUTH }],
          hint: "There are better places. Look for three tiles with at least 10 dots together",
        },
        {
          title: "Your first road",
          text: "Every new village later on has to be on one of your roads, and at least two roads away from any other. So point this one somewhere useful. Then press Done, or Undo to change it.",
          ...roadAndDone,
          example: () => [{ type: "build", what: "road", at: OUT }, { type: "end" }],
        },
        {
          title: "A second village",
          text: "You start with two villages. This one also brings your first goods, one from each tile around it. Choose three different ones, and add goods your first village does not get.",
          allow: builds("village", (at) => GRIDS.small.corners[at]!.tiles.length === 3 && kinds(at) === 3),
          example: () => [{ type: "build", what: "village", at: NORTH }],
          hint: "Choose a corner between three tiles of different kinds",
        },
        {
          title: "And its road",
          text: "Place your last free road and press Done to get your first goods. After this, everything has a price.",
          ...roadAndDone,
          example: () => [{ type: "build", what: "road", at: BACK }, { type: "end" }],
        },
      ],
    },
    {
      title: "Your turn",
      seed: 5,
      prepare: (state) => lay(state, me, "roll", { mine: { timber: 2, clay: 1, grain: 1 }, alex: { wool: 1, stone: 1 }, sam: { grain: 2 } }),
      lessons: [
        {
          title: "Throw the dice",
          text: "Every turn starts with the dice, and everyone with a village at a tile with that number gets goods, even on other players' turns. Tap the dice, or press the button.",
          focus: ["die-0", "die-1"],
          moves: [{ type: "roll" }],
        },
        {
          title: "Build a road",
          text: "A 5 brings you wool and clay. The boards show what things cost, and light up if you can pay. Drag a road from there to a glowing edge between your two roads, or tap it first.",
          focus: ["plate-road", ...spots("road", [LAST, FIRST])],
          allow: builds("road", (at) => at === LAST || at === FIRST),
          example: () => [{ type: "build", what: "road", at: FIRST }],
          hint: "Close the gap between your two roads, in the middle of the island",
        },
        {
          title: "A third village",
          text: "The corner in the middle is two roads away from every other village, and now your road leads there. Build a village on it for another point, and more goods each turn.",
          focus: ["plate-village", ...spots("village", [MIDDLE])],
          moves: [{ type: "build", what: "village", at: MIDDLE }],
        },
        {
          title: "Your turn is over",
          text: "You can build as much as you can pay for. Once nothing is left to do, press Done, and the next player throws the dice.",
          moves: [{ type: "end" }],
        },
      ],
    },
    {
      title: "Trading",
      prepare: (state) => lay(state, me, "build", { mine: { timber: 1, wool: 4, grain: 1, stone: 2 }, alex: { stone: 2, clay: 1 }, sam: { grain: 1, wool: 1 } }),
      lessons: [
        {
          title: "Ask the others",
          text: "A town costs 3 stone and 2 grain, so you need one more of each. Press the arrows, set stone to get 1, and press Offer. An offer is only talk, and you can make one at any time.",
          allow: (action) => action.type === "idea" && countGoods(action.give) === 0 && action.want.stone === 1 && countGoods(action.want) === 1,
          example: () => [{ type: "idea", to: null, give: some({}), want: some({ stone: 1 }) }],
          hint: "Make an offer that only asks for 1 stone",
        },
        {
          title: "Make it a trade",
          first: [
            { player: SAM, action: { type: "reply", to: me, idea: 100, say: "no" } },
            { player: ALEX, action: { type: "reply", to: me, idea: 100, say: { give: some({ stone: 1 }), want: some({ timber: 1 }) } } },
          ],
          text: "Alex would give 1 stone for 1 timber. To make that real, press Trade this. Trades are always with whoever has the turn, and now that is you.",
          allow: (action) => action.type === "offer" && action.give.timber === 1 && countGoods(action.give) === 1 && action.want.stone === 1 && countGoods(action.want) === 1,
          example: () => [{ type: "offer", to: [ALEX], give: some({ timber: 1 }), want: some({ stone: 1 }) }],
          hint: "Trade 1 timber for the stone of Alex",
        },
        {
          title: "Close the deal",
          first: [
            { player: ALEX, action: { type: "answer", offer: 103, yes: true } },
          ],
          text: "Alex says yes! If several people do, you choose one of them. They can also answer with another trade. Open the deals, and trade with Alex.",
          allow: (action) => action.type === "trade" && action.with === ALEX,
          example: (view) => [{ type: "trade", with: ALEX, reply: view.replies[ALEX]!.id }],
        },
        {
          title: "Trade with the supply",
          text: "Now for the grain. The supply always gives you one card for four of a kind. Trade again, give all 4 wool for 1 grain, and press Swap with the supply.",
          focus: ["supply", ...ids(me, { wool: 4 })],
          moves: [{ type: "market", give: "wool", take: "grain" }],
          hint: "Swap your 4 wool for 1 grain",
        },
        {
          title: "Harbours",
          text: "The rafts around the island are harbours. With a village next to one, the supply takes only three of a kind, or two of the good shown on the raft.",
        },
        {
          title: "Build a town",
          text: "You have everything! A town takes the place of a village, counts 2 points, and gets two goods each time instead of one. Turn one of your villages into a town.",
          focus: ["plate-town", ...spots("town", [SOUTH, NORTH])],
          allow: builds("town", () => true),
          example: () => [{ type: "build", what: "town", at: SOUTH }],
        },
      ],
    },
    {
      title: "Robin the outlaw",
      seed: 41,
      prepare: (state) => lay(state, me, "roll", { mine: { timber: 3, clay: 1, wool: 3, grain: 1 }, alex: { stone: 2, clay: 1 }, sam: { grain: 2, wool: 1 } }),
      lessons: [
        {
          title: "Too many cards",
          text: "You have 8 cards, which is risky. 7 is the most common number, and it makes nothing. Instead, everyone with more than seven cards loses half of them. Throw the dice.",
          focus: ["die-0", "die-1"],
          moves: [{ type: "roll" }],
        },
        {
          title: "Give up half",
          text: "Bad luck, a 7! Choose the four cards that you need the least. Next time, build or trade before you have that many.",
          allow: (action) => action.type === "discard",
          example: () => [{ type: "discard", goods: some({ timber: 2, wool: 2 }) }],
        },
        {
          title: "Move Robin",
          text: "Whoever throws a 7 moves Robin, the outlaw. His tile makes nothing, and you steal a card from somebody beside it. Tap a tile with a village of Alex or Sam, and choose who to rob.",
          focus: ["bandit"],
          allow: (action, view) => action.type === "bandit" && action.victim !== null && !touches(view, me, action.tile),
          example: () => [{ type: "bandit", tile: 4, victim: ALEX }],
          hint: "Choose a tile with a village of Alex or Sam, but none of your own",
        },
      ],
    },
    {
      title: "Cards and awards",
      prepare: (state) => {
        lay(state, me, "build", { mine: { timber: 1, clay: 1, wool: 1, grain: 1, stone: 1 }, alex: { stone: 2, clay: 1 }, sam: { grain: 2, wool: 1 } });
        state.buildings[SOUTH]!.town = true;
        state.buildings[NORTH]!.town = true;
        state.buildings[MIDDLE] = { owner: me, town: false };
        for (const at of [LAST, FIRST]) state.roads[at] = me;
        Object.assign(state.seats[me]!, { guards: 2, cards: [{ card: "guard", bought: 1 }] });
        state.deck = [...state.deck.filter((card) => card !== "landmark"), "landmark"];
      },
      lessons: [
        {
          title: "Play a card",
          text: "We skipped ahead: you have 5 points. You also have a card, and can play one each turn. Tap the Guard in your hand and play it. It moves Robin, like a 7.",
          focus: [`${me}:secret-guard-0`],
          moves: [{ type: "play", card: "guard" }],
        },
        {
          title: "The biggest guard",
          text: "That was your third guard, and the most of everyone, which is worth 2 points until somebody has more. Now move Robin, and steal a card again.",
          focus: ["bandit", "award-guard"],
          allow: (action) => action.type === "bandit" && action.victim !== null,
          example: () => [{ type: "bandit", tile: 4, victim: ALEX }],
          hint: "Choose a tile with a village of Alex or Sam",
        },
        {
          title: "Buy a card",
          text: "Most cards are guards, but some bring roads or goods, and a few are worth a point. You can only play them from your next turn on. Drag one to your hand, then press Buy it.",
          focus: ["plate-card", "deck"],
          moves: [{ type: "buy" }],
        },
        {
          title: "The longest road",
          text: "A Landmark, a secret point! That makes 8. Your road is four long, and the longest one from five on is worth 2 points. Make either end of it longer to win the game!",
          focus: ["plate-road", "award-road", ...spots("road", LONGER)],
          allow: builds("road", (at) => LONGER.includes(at)),
          example: () => [{ type: "build", what: "road", at: LONGER[0]! }],
          hint: "A side road does not count. Go on from one of the two ends",
        },
      ],
    },
  ],
});

const touches = (view: View, player: string, tile: number) =>
  Object.entries(view.buildings).some(([at, { owner }]) => owner === player && GRIDS[view.size].corners[Number(at)]!.tiles.includes(tile));
