import { defineWalkthrough, type Chapter } from "@bored/engine";
import { type DestinationId } from "./cards.js";
import { destinationdash, type Action, type View } from "./rules.js";

type State = ReturnType<typeof destinationdash.setup>;

interface Start {
  hand: string[];
  /** The next cards to draw, soonest first. */
  next: string[];
  open: DestinationId[];
  crises?: string[];
  log?: DestinationId[];
}

function arrange(state: State, { hand, next, open, crises = [], log = [] }: Start): void {
  const cards = [...state.hand, ...state.boneyard].filter((id) => ![...hand, ...next, ...crises].includes(id));
  const map = [...state.map, ...state.itinerary.flatMap((slot) => (slot ? [slot.id] : []))];
  state.hand = hand;
  state.crises = crises;
  state.boneyard = [...cards, ...next.toReversed()];
  state.itinerary = open.map((id) => ({ id, closed: false }));
  state.log = log;
  state.map = map.filter((id) => !open.includes(id) && !log.includes(id));
  state.phase = { name: crises.length > 0 ? "crisis" : "action" };
  state.news = [];
  state.drawn = [];
}

export const walkthrough = defineWalkthrough({
  rules: destinationdash,
  chapters: (): Chapter<State, Action, View>[] => [
    {
      title: "Your first flight",
      seed: 2,
      prepare: (state) =>
        arrange(state, {
          hand: ["fuel-5", "fuel-3", "good-riddance", "garbage-collector", "fuel-2"],
          next: ["fuel-1", "fuel-4"],
          open: ["lonely-hills", "mount-ignis", "blackheart-moor"],
        }),
      lessons: [
        {
          title: "Your goal",
          text: "Visit all eight destinations before you lose your three planes. The three open ones are your Itinerary. Each shows how much fuel a flight needs, and how many passengers must be on board.",
          focus: ["fly lonely-hills", "fly mount-ignis", "fly blackheart-moor", "plane 0", "plane 1", "plane 2"],
        },
        {
          title: "Fill her up",
          text: "Lonely Hills needs 7 fuel. Drag your 5 fuel to the Fuel Tank, or tap it and choose Add fuel.",
          focus: ["fuel-5", "tank", "fly lonely-hills"],
          moves: [{ type: "fuel", card: "fuel-5" }],
        },
        {
          title: "A little more",
          text: "You have two actions each turn. Use the second one to add your 3 fuel. Having more than you need is fine.",
          focus: ["fuel-3", "tank"],
          moves: [{ type: "fuel", card: "fuel-3" }],
        },
        {
          title: "Time to board",
          text: "Every turn ends with 1 to 6 passengers getting on, whether you want them or not. The die decides how many. Press Roll.",
          focus: ["die 0"],
          allow: ({ type }) => type === "roll" || type === "keep",
          until: ({ turn }) => turn > 1,
          example: () => [{ type: "roll" }, { type: "keep" }],
        },
        {
          title: "Take off!",
          text: "3 passengers got on, and Lonely Hills wants 1 to 4. Fewer or more could not fly. The runway lights are on, so drag your plane to Lonely Hills, or press the button.",
          focus: ["fly lonely-hills", "plane 0"],
          moves: [{ type: "fly", destination: "lonely-hills" }],
        },
        {
          title: "One down, seven to go",
          text: "Flying uses an action, all of your fuel and every passenger. If you cannot fly yet, they stay on board for your next turns, so you can prepare a long flight bit by bit.",
        },
      ],
    },
    {
      title: "When things go wrong",
      prepare: (state) => {
        arrange(state, {
          hand: ["crisis-averted", "good-riddance", "fuel-2", "fuel-4"],
          crises: ["attack-on-karen", "misguided-bird"],
          next: ["fuel-1", "fuel-6", "overdrive"],
          open: ["sunset-island", "mount-ignis", "blackheart-moor"],
          log: ["lonely-hills"],
        });
        state.turn = 4;
        state.passengers = 5;
        state.tank = [{ card: "fuel-3", value: 3, doubled: false }];
        state.boneyard = state.boneyard.filter((id) => id !== "fuel-3");
      },
      lessons: [
        {
          title: "A few turns later",
          text: "Each turn starts with drawing back up to five cards. Any crises among them come first, one by one, before you can do anything else. You just drew two!",
          focus: ["attack-on-karen", "misguided-bird"],
        },
        {
          title: "Crisis!",
          text: "This one doubles your passengers. More than 16 would destroy the plane, but you have only 5. Press Face it.",
          focus: ["attack-on-karen"],
          moves: [{ type: "face" }],
          hint: "Save Crisis Averted for something worse, and face this one",
        },
        {
          title: "This one is serious",
          text: "The other one is a Misguided Bird, which costs you a plane, with all of its fuel and passengers. Luckily you hold Crisis Averted, which cancels any crisis without using an action. Play it!",
          focus: ["misguided-bird", "crisis-averted", "play"],
          moves: [{ type: "avert" }],
          hint: "That would cost you a plane. Use Crisis Averted",
        },
        {
          title: "Play a fortune",
          text: "You have 10 passengers now, and Sunset Island takes only 6 to 9. Good Riddance gets rid of some. Drag it to the Play space, or tap it and choose Play.",
          focus: ["good-riddance", "play", "fly sunset-island"],
          moves: [{ type: "play", card: "good-riddance" }],
        },
        {
          title: "Who has to go?",
          text: "Choose how many passengers leave, so that 6 to 9 stay on board.",
          focus: ["fly sunset-island"],
          allow: (action) => action.type === "passengers" && action.count >= 1 && action.count <= 4,
          example: () => [{ type: "passengers", count: 2 }],
          hint: "Sunset Island takes 6 to 9 passengers, so 1 to 4 have to go",
        },
        {
          title: "Fly again",
          text: "Playing a fortune was your first action. You have 3 fuel, which is just enough, so use the second one to fly to Sunset Island.",
          focus: ["fly sunset-island", "plane 0"],
          moves: [{ type: "fly", destination: "sunset-island" }],
        },
        {
          title: "Where cards go",
          text: "Used cards go to the Scrapyard. When the Boneyard, your draw pile, is empty, they are shuffled and come back. Each place has a small question mark that tells you what it is for.",
          focus: ["scrapyard"],
        },
        {
          title: "You are ready",
          text: "Your first turn is always safe from crises. If you do nothing in a turn, you have to discard a card. Tap any card to read what it does. Good luck, captain!",
        },
      ],
    },
  ],
});
