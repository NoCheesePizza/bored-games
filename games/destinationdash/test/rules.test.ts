import { seededRandom } from "@bored/engine";
import { expect, it } from "vitest";
import { canister, crisesIn, DESTINATIONS, fortunesIn, FUEL_CARDS, isCrisis, isFortune } from "../src/cards.js";
import { destinationdash as game, flightProblem, type Action, type View } from "../src/rules.js";

type State = ReturnType<typeof game.setup>;

/** A game waiting in the action phase with an empty hand, changed by `set`. */
function table(set: Partial<State> = {}, dlc = false, seed = 1) {
  const ctx = {
    players: ["a"], config: { dlc }, random: seededRandom(seed), now: 0, remembered: [], gamesPlayed: 0,
    team: () => null, setTimer() {}, clearTimer() {},
  };
  const state = game.setup(ctx);
  Object.assign(state, { phase: { name: "action" }, hand: [], crises: [], scrapyard: [], hangar: [] }, set);
  const act = (action: Action) => game.act(state, "a", action, ctx);
  return { state, act, view: () => game.view(state, "a") as View };
}
/** Faces these crises, first one first. */
const facing = (crises: string[], set: Partial<State> = {}, dlc = false) =>
  table({ phase: { name: "crisis" }, crises, ...set }, dlc);
const tank = (...values: number[]) => values.map((value) => ({ card: `fuel-${value}`, value, doubled: false }));
const open = (...ids: (keyof typeof DESTINATIONS)[]) => ids.map((id) => ({ id, closed: false }));
const all = Object.keys(DESTINATIONS) as (keyof typeof DESTINATIONS)[];

it("sets up as the rule book says", () => {
  for (let seed = 0; seed < 20; ++seed) {
    const { state } = table({}, false, seed);
    expect(state).toMatchObject({ planes: 3, passengers: 0, turn: 1 });
    expect(state.itinerary.filter(Boolean)).toHaveLength(3);
    expect(state.map).toHaveLength(5);
  }
  expect([fortunesIn(false).length, crisesIn(false).length, FUEL_CARDS.length]).toEqual([8, 8, 16]);
  expect([fortunesIn(true).length, crisesIn(true).length]).toEqual([10, 10]);
});

it("shuffles crises drawn on the first turn back in, and draws up to five other cards", () => {
  let safe = 0;
  for (let seed = 0; seed < 200; ++seed) {
    const { state } = table({}, seed % 2 === 1, seed);
    const fresh = game.setup({
      players: ["a"], config: { dlc: seed % 2 === 1 }, random: seededRandom(seed), now: 0, remembered: [], gamesPlayed: 0,
      team: () => null, setTimer() {}, clearTimer() {},
    });
    expect(fresh.hand).toHaveLength(5);
    expect(fresh.hand.some(isCrisis)).toBe(false);
    expect(fresh).toMatchObject({ phase: { name: "action" }, crises: [], scrapyard: [], faceUp: 0 });
    expect(state.boneyard.filter(isCrisis)).toHaveLength(seed % 2 === 1 ? 10 : 8);
    expect(fresh.drawn).toEqual(fresh.hand.slice(4));
    if (fresh.news.length > 0) ++safe;
  }
  expect(safe).toBeGreaterThan(20);
  expect(safe).toBeLessThan(180);
});

it("allows two actions, then rolls for passengers and draws up to five cards", () => {
  const { state, act } = table({ hand: ["fuel-3", "fuel-4", "fuel-5"], boneyard: Array(9).fill("fuel-1") });
  act({ type: "fuel", card: "fuel-3" });
  expect(state.phase.name).toBe("action");
  act({ type: "fuel", card: "fuel-4" });
  expect(state.phase).toEqual({ name: "board", dice: [] });
  expect(() => act({ type: "keep" })).toThrow("Roll the die");
  act({ type: "roll" });
  expect(() => act({ type: "reroll", die: 0 })).toThrow("Wings of Fortune");
  const { value } = (state.phase as { dice: { value: number }[] }).dice[0]!;
  act({ type: "keep" });
  expect(state).toMatchObject({ passengers: value, turn: 2, phase: { name: "action" } });
  expect(state.hand).toHaveLength(5);
  expect(game.view(state, "a").fuel).toBe(7);
});

it("remembers in which order the cards of this turn were drawn", () => {
  const { act, view } = table({ hand: ["fuel-3"], phase: { name: "board", dice: [{ value: 1, rerolled: false }] }, boneyard: ["fuel-1", "fuel-2", "switcheroo", "fuel-4", "sabotaged"] });
  act({ type: "keep" });
  expect(view()).toMatchObject({ turn: 2, hand: ["fuel-3", "fuel-4", "fuel-2"], crises: ["sabotaged", "switcheroo"] });
  expect(view().drawn).toEqual(["sabotaged", "fuel-4", "switcheroo", "fuel-2"]);
});

it("makes you discard a card after doing nothing", () => {
  const { state, act } = table({ hand: ["fuel-3"] });
  act({ type: "finish" });
  expect(() => act({ type: "roll" })).toThrow("Discard");
  act({ type: "discard", card: "fuel-3" });
  expect(state.scrapyard).toEqual(["fuel-3"]);
  expect(state.phase.name).toBe("board");
  const empty = table();
  empty.act({ type: "finish" });
  expect(empty.state.phase.name).toBe("board");
});

it("flies when the fuel and passengers are right, and opens the next destination", () => {
  const { state, act, view } = table({ itinerary: open("sunset-island", "lonely-hills"), map: ["mount-ignis"], tank: tank(2), passengers: 5 });
  const problem = () => flightProblem(view(), "sunset-island");
  expect(problem()).toBe("Needs 1 more fuel");
  state.tank = tank(8);
  expect(problem()).toBe("Needs 1 more passenger");
  state.passengers = 10;
  expect(problem()).toBe("1 passenger too many");
  expect(() => act({ type: "fly", destination: "mount-ignis" })).toThrow("not open");
  state.passengers = 9;
  act({ type: "fly", destination: "sunset-island" });
  expect(state).toMatchObject({ passengers: 0, tank: [], log: ["sunset-island"], map: [], scrapyard: ["fuel-8"] });
  expect(state.itinerary[0]).toEqual({ id: "mount-ignis", closed: false });
});

it("is won with all eight destinations and lost with the last plane", () => {
  const won = table({ itinerary: [...open("sunset-island"), null, null], map: [], log: all.slice(1), tank: tank(3), passengers: 6 });
  won.act({ type: "fly", destination: "sunset-island" });
  expect(game.result(won.state)?.winners).toEqual(["a"]);
  const lost = facing(["misguided-bird", "bad-weather"], { planes: 1 });
  lost.act({ type: "face" });
  expect(game.result(lost.state)).toMatchObject({ winners: [], reason: "No planes left after 0 destinations" });
  expect(game.activePlayers(lost.state)).toEqual([]);
});

it("destroys a plane with more than 16 passengers", () => {
  const fine = facing(["attack-on-karen"], { passengers: 8 });
  fine.act({ type: "face" });
  expect(fine.state).toMatchObject({ passengers: 16, planes: 3 });
  const { state, act } = facing(["attack-on-karen"], { passengers: 9, tank: tank(4), hangar: ["rusty-skybucket", "neon-stargazer"] });
  act({ type: "face" });
  expect(state).toMatchObject({ passengers: 0, planes: 2, tank: [], hangar: ["neon-stargazer", "rusty-skybucket"] });
  expect(state.news.join(" ")).toContain("18 passengers are too many");
});

it("lets Crisis Averted ignore a crisis without using an action", () => {
  const { state, act } = facing(["misguided-bird"], { hand: ["crisis-averted"] });
  act({ type: "avert" });
  expect(state).toMatchObject({ planes: 3, actions: 0, played: 1, phase: { name: "action" } });
  expect(state.scrapyard).toEqual(["misguided-bird", "crisis-averted"]);
  const late = table({ hand: ["crisis-averted"] });
  expect(() => late.act({ type: "play", card: "crisis-averted" })).toThrow("against a crisis");
});

it("leaks at least as much fuel as the dice show", () => {
  const { state, act } = facing(["fuel-leak"], { tank: tank(8, 7, 6) });
  act({ type: "face" });
  (state.phase as any).dice = [{ value: 3, rerolled: false }, { value: 4, rerolled: false }];
  act({ type: "keep" });
  act({ type: "drain", card: "fuel-6" });
  expect(state.phase).toEqual({ name: "drain", left: 1 });
  act({ type: "drain", card: "fuel-8" });
  expect(state.tank.map((t) => t.value)).toEqual([7]);
  expect(state.phase.name).toBe("action");

  const little = facing(["fuel-leak"], { tank: tank(1) });
  little.act({ type: "face" });
  little.act({ type: "keep" });
  expect(little.state).toMatchObject({ tank: [], phase: { name: "action" } });
});

it("applies the other crises", () => {
  const sabotaged = facing(["sabotaged", "misguided-bird"], { hand: ["fuel-1", "reroute"] });
  sabotaged.act({ type: "face" });
  expect(sabotaged.state).toMatchObject({ hand: [], crises: [], planes: 3, phase: { name: "action" } });

  const anomaly = facing(["temporal-anomaly"], { log: ["outer-fields", "mount-ignis"], map: ["lonely-hills"] });
  anomaly.act({ type: "face" });
  expect(anomaly.view().map).toEqual({ count: 2, top: "mount-ignis" });

  const weather = facing(["bad-weather"], { itinerary: open("sunset-island"), tank: tank(8), passengers: 7 });
  weather.act({ type: "face" });
  expect(() => weather.act({ type: "fly", destination: "sunset-island" })).toThrow("weather");
  weather.act({ type: "finish" });
  weather.act({ type: "roll" });
  weather.act({ type: "keep" });
  expect(weather.state.effects).toEqual([]);

  const swap = facing(["switcheroo"], { boneyard: ["fuel-1"], scrapyard: ["fuel-2", "fuel-3"] });
  swap.act({ type: "face" });
  expect([swap.state.boneyard.toSorted(), swap.state.scrapyard]).toEqual([["fuel-2", "fuel-3"], ["fuel-1", "switcheroo"]]);
  const noSwap = facing(["switcheroo"], { boneyard: ["fuel-1"] });
  noSwap.act({ type: "face" });
  expect(noSwap.state.boneyard).toEqual(["fuel-1"]);
});

it("closes the furthest destination until another flight", () => {
  const { state, act } = facing(["out-of-bounds"], { itinerary: open("sunset-island", "mount-ignis"), map: [], tank: tank(8, 7), passengers: 6 });
  act({ type: "face" });
  expect(() => act({ type: "fly", destination: "mount-ignis" })).toThrow("Closed");
  expect(state.effects).toEqual(["out-of-bounds"]);
  act({ type: "fly", destination: "sunset-island" });
  expect(state.itinerary[1]).toEqual({ id: "mount-ignis", closed: false });
  expect(state.scrapyard).toContain("out-of-bounds");
});

it("applies the fortunes", () => {
  const riddance = table({ hand: ["good-riddance"], passengers: 9 });
  riddance.act({ type: "play", card: "good-riddance" });
  expect(() => riddance.act({ type: "finish" })).toThrow("Finish playing");
  riddance.act({ type: "passengers", count: 4 });
  expect(riddance.state).toMatchObject({ passengers: 5, actions: 1, scrapyard: ["good-riddance"] });

  const reroute = table({ hand: ["reroute"], itinerary: open("sunset-island", "mount-ignis"), map: ["outer-fields", "lonely-hills"] });
  reroute.act({ type: "play", card: "reroute" });
  reroute.act({ type: "choose", card: "mount-ignis" });
  expect(reroute.state.itinerary).toEqual(open("sunset-island", "lonely-hills"));
  expect(reroute.state.map).toEqual(["mount-ignis", "outer-fields"]);
  const noMap = table({ hand: ["reroute"], map: [], tank: tank(5), passengers: 5 });
  noMap.act({ type: "play", card: "reroute" });
  expect(noMap.state).toMatchObject({ tank: [], passengers: 0, planes: 3, actions: 1 });

  const garbage = table({ hand: ["garbage-collector"], scrapyard: ["fuel-8", "sabotaged"] });
  garbage.act({ type: "play", card: "garbage-collector" });
  expect(garbage.view().choices).toEqual(["fuel-8"]);
  expect(() => garbage.act({ type: "choose", card: "sabotaged" })).toThrow("canister");
  garbage.act({ type: "choose", card: "fuel-8" });
  expect(garbage.state.hand).toEqual(["fuel-8"]);

  const ball = table({ hand: ["crystal-ball"], boneyard: ["sabotaged", "fuel-8", "fuel-1"] });
  ball.act({ type: "play", card: "crystal-ball" });
  expect(ball.view().choices).toEqual(["fuel-1", "fuel-8", "sabotaged"]);
  ball.act({ type: "choose", card: "sabotaged" });
  expect(ball.state).toMatchObject({ hand: [], scrapyard: ["sabotaged", "crystal-ball"] });

  const overdrive = table({ hand: ["overdrive", "fuel-1", "fuel-2", "fuel-3"] });
  for (const card of ["fuel-1"]) overdrive.act({ type: "fuel", card });
  overdrive.act({ type: "play", card: "overdrive" });
  overdrive.act({ type: "fuel", card: "fuel-2" });
  overdrive.act({ type: "fuel", card: "fuel-3" });
  expect(overdrive.state.phase.name).toBe("action");

  const hack = table({ hand: ["hack-the-system"] });
  hack.act({ type: "play", card: "hack-the-system" });
  hack.act({ type: "finish" });
  hack.act({ type: "passengers", count: 6 });
  expect(hack.state).toMatchObject({ passengers: 6, turn: 2, effects: [] });
});

it("doubles the next canister for a pound in flesh", () => {
  const { state, act } = table({ hand: ["a-pound-in-flesh", "fuel-7"], passengers: 3 });
  act({ type: "play", card: "a-pound-in-flesh" });
  act({ type: "fuel", card: "fuel-7" });
  expect(state).toMatchObject({ passengers: 0, tank: [{ value: 14, doubled: true }], effects: [] });
});

it("applies the DLC crises and fortunes", () => {
  const alchemist = facing(["fuel-metal-alchemist"], { tank: tank(8, 3), passengers: 2 }, true);
  alchemist.act({ type: "face" });
  expect(alchemist.state.passengers).toBe(11);

  const contract = facing(["forced-contract"], { hand: ["fuel-1", "fuel-2"], boneyard: Array(9).fill("fuel-3"), scrapyard: ["sabotaged", "fuel-4", "bad-weather", "switcheroo"] }, true);
  contract.act({ type: "face" });
  contract.act({ type: "fuel", card: "fuel-1" });
  contract.act({ type: "fuel", card: "fuel-2" });
  contract.act({ type: "roll" });
  contract.act({ type: "keep" });
  const { state } = contract;
  expect(state.scrapyard).toEqual(["fuel-4", "switcheroo", "forced-contract"]);
  expect([...state.boneyard, ...state.crises]).toEqual(expect.arrayContaining(["sabotaged", "bad-weather"]));

  const vision = table({ hand: ["2020-vision"], boneyard: ["fuel-8", "fuel-1", "fuel-2", "fuel-3", "fuel-4", "fuel-5"] }, true);
  vision.act({ type: "play", card: "2020-vision" });
  expect(vision.view().choices).toEqual(["fuel-5", "fuel-4", "fuel-3", "fuel-2", "fuel-1"]);
  const order = ["fuel-1", "fuel-2", "fuel-3", "fuel-4", "fuel-5"];
  expect(() => vision.act({ type: "order", cards: ["fuel-1"] })).toThrow("all of the cards");
  vision.act({ type: "order", cards: order });
  expect(vision.view().boneyard).toEqual({ count: 6, faceUp: order });

  const avarice = table({ hand: ["avarice"], boneyard: Array(20).fill("fuel-3") }, true);
  avarice.act({ type: "play", card: "avarice" });
  avarice.act({ type: "finish" });
  avarice.act({ type: "roll" });
  avarice.act({ type: "keep" });
  expect(avarice.state).toMatchObject({ phase: { name: "draw" }, hand: Array(5).fill("fuel-3") });
  for (let i = 0; i < 5; ++i) avarice.act({ type: "draw" });
  expect(avarice.state).toMatchObject({ phase: { name: "trim" }, hand: Array(10).fill("fuel-3") });
  for (let i = 0; i < 5; ++i) avarice.act({ type: "discard", card: "fuel-3" });
  expect(avarice.state).toMatchObject({ phase: { name: "action" }, effects: [] });
  expect(avarice.state.scrapyard.at(-1)).toBe("avarice");
});

it("lets Avarice stop drawing at any time, and only then brings the crises", () => {
  // The next card is last, and the first five are drawn anyway.
  const boneyard = ["fuel-8", "fuel-7", "misguided-bird", "fuel-2", "fuel-1", "fuel-1", "attack-on-karen", "fuel-1", "fuel-1"];
  const { state, act } = table({ phase: { name: "board", dice: [{ value: 1, rerolled: false }] }, effects: ["avarice"], boneyard }, true);
  act({ type: "keep" });
  expect(state).toMatchObject({ phase: { name: "draw" }, crises: ["attack-on-karen"], passengers: 1 });
  expect(() => act({ type: "face" })).toThrow("stop drawing");
  act({ type: "draw" });
  act({ type: "draw" });
  expect(state).toMatchObject({ phase: { name: "draw" }, crises: ["attack-on-karen", "misguided-bird"], planes: 3 });
  act({ type: "stop" });
  expect(state.phase.name).toBe("crisis");
  act({ type: "face" });
  expect(state.passengers).toBe(2);
  act({ type: "face" });
  expect(state).toMatchObject({ planes: 2, phase: { name: "action" }, effects: [], hand: { length: 5 } });
});

it("handles cards that have little or nothing to work on", () => {
  const anomaly = facing(["temporal-anomaly"], { map: ["lonely-hills"] });
  anomaly.act({ type: "face" });
  expect(anomaly.view()).toMatchObject({ map: { count: 1, top: null }, phase: { name: "action" }, scrapyard: ["temporal-anomaly"] });
  expect(anomaly.state.news.join()).toContain("nothing happened");

  const bounds = facing(["out-of-bounds"], { itinerary: [...open("sunset-island"), null, null] });
  bounds.act({ type: "face" });
  expect(bounds.state).toMatchObject({ itinerary: [{ closed: false }, null, null], effects: [], scrapyard: ["out-of-bounds"] });

  const garbage = table({ hand: ["garbage-collector", "fuel-1"], scrapyard: ["sabotaged"] });
  garbage.act({ type: "play", card: "garbage-collector" });
  expect(garbage.state).toMatchObject({ hand: ["fuel-1"], actions: 1, phase: { name: "action" } });
  for (const card of ["garbage-collector", "crystal-ball", "good-riddance", "2020-vision"]) {
    const wasted = table({ hand: [card, "fuel-1"], boneyard: [] }, true);
    wasted.act({ type: "play", card });
    expect(wasted.state.news.join()).toContain("nothing happened");
  }

  const karen = facing(["attack-on-karen"]);
  karen.act({ type: "face" });
  expect(karen.state).toMatchObject({ passengers: 0, planes: 3 });
});

it("adds a normal card picked with Crystal Ball to the hand", () => {
  const { state, act } = table({ hand: ["crystal-ball"], boneyard: ["fuel-8", "sabotaged", "fuel-1"], faceUp: 2 });
  act({ type: "play", card: "crystal-ball" });
  act({ type: "choose", card: "fuel-8" });
  expect(state).toMatchObject({ hand: ["fuel-8"], scrapyard: ["crystal-ball"], faceUp: 0 });
  expect(state.boneyard.toSorted()).toEqual(["fuel-1", "sabotaged"]);
});

it("counts fortunes, Crisis Averted and fuel for Forced Contract, but not flying", () => {
  const { state, act } = facing(["bad-weather", "forced-contract"], {
    hand: ["crisis-averted", "overdrive", "fuel-3"], boneyard: Array(9).fill("fuel-1"), passengers: 6, itinerary: open("sunset-island"), map: [],
    scrapyard: ["sabotaged", "switcheroo", "misguided-bird", "fuel-leak"],
  }, true);
  act({ type: "avert" });
  act({ type: "face" });
  act({ type: "play", card: "overdrive" });
  act({ type: "fuel", card: "fuel-3" });
  act({ type: "fly", destination: "sunset-island" });
  act({ type: "finish" });
  act({ type: "roll" });
  act({ type: "keep" });
  // Three cards were played, so the bottom three crises go back.
  expect(state.scrapyard.filter(isCrisis)).toEqual(["fuel-leak", "bad-weather", "forced-contract"]);
});

it("opens a new destination when the closed one is rerouted", () => {
  const { state, act } = facing(["out-of-bounds"], { hand: ["reroute"], itinerary: open("sunset-island", "mount-ignis"), map: ["lonely-hills"] });
  act({ type: "face" });
  act({ type: "play", card: "reroute" });
  act({ type: "choose", card: "mount-ignis" });
  expect(state).toMatchObject({ itinerary: open("sunset-island", "lonely-hills"), map: ["mount-ignis"], effects: [] });
  expect(state.scrapyard).toContain("out-of-bounds");
});

it("applies the models", () => {
  const rusty = table({ hangar: ["rusty-skybucket"], itinerary: open("sunset-island"), tank: tank(4), passengers: 6 }, true);
  expect(flightProblem(rusty.view(), "sunset-island")).toBe("Needs 1 more fuel");

  const wings = table({ hangar: ["wings-of-fortune"] }, true);
  wings.act({ type: "finish" });
  wings.act({ type: "roll" });
  wings.act({ type: "reroll", die: 0 });
  expect(() => wings.act({ type: "reroll", die: 0 })).toThrow("once");

  // The two board after the effect, so this is safe.
  const bling = table({ hangar: ["ultrabling-5000", "neon-stargazer"], hand: ["good-riddance", "overdrive"], passengers: 16 }, true);
  bling.act({ type: "play", card: "good-riddance" });
  bling.act({ type: "passengers", count: 1 });
  expect(bling.state).toMatchObject({ planes: 2, passengers: 0, hangar: ["neon-stargazer", "ultrabling-5000"] });
  bling.act({ type: "fuel", card: "overdrive" });
  expect(bling.state.tank).toEqual([{ card: "overdrive", value: 4, doubled: false }]);
  expect(bling.state.effects).toEqual([]);
});

it("never gets stuck or loses a card, whatever is pressed", () => {
  let wins = 0;
  for (let seed = 0; seed < 400; ++seed) {
    const dlc = seed % 2 === 1;
    const { state, act, view } = (() => {
      const t = table({}, dlc, seed);
      const ctx = { players: ["a"], config: { dlc }, random: seededRandom(seed), now: 0, remembered: [], gamesPlayed: 0, team: () => null, setTimer() {}, clearTimer() {} };
      Object.assign(t.state, game.setup(ctx));
      return t;
    })();
    const random = seededRandom(seed + 1000);
    const cards = () =>
      [...state.hand, ...state.crises, ...state.tank.map((t) => t.card), ...state.effects, ...state.boneyard, ...state.scrapyard,
        ...(state.phase.name === "fortune" ? [state.phase.card] : [])].sort();
    const places = () => [...state.map, ...state.log, ...state.itinerary.flatMap((s) => s?.id ?? [])].sort();
    const deck = [...FUEL_CARDS, ...fortunesIn(dlc), ...crisesIn(dlc)].sort();
    let moves = 0;
    while (!game.result(state)) {
      if (++moves > 3000) throw new Error(`Game ${seed} does not end`);
      act(random.pick(sensible(view())));
      expect(cards()).toEqual(deck);
      expect(places()).toEqual([...all].sort());
      expect(state.passengers).toBeLessThanOrEqual(16);
    }
    if (game.result(state)!.winners.length > 0) ++wins;
  }
  expect(wins).toBeGreaterThan(0);
});

/** Legal moves, leaving out finishing early when there is something better to do. */
function sensible(view: View): Action[] {
  const { phase } = view;
  const counts = (most: number): Action[] => Array.from({ length: most + 1 }, (_, count) => ({ type: "passengers", count }));
  switch (phase.name) {
    case "draw":
      return [{ type: "draw" }, { type: "stop" }];
    case "crisis":
      return [{ type: view.hand.includes("crisis-averted") ? "avert" : "face" }];
    case "leak":
      return [{ type: "keep" }];
    case "drain":
      return view.tank.map(({ card }) => ({ type: "drain", card }));
    case "trim":
    case "discard":
      return view.hand.map((card) => ({ type: "discard", card }));
    case "action": {
      const flights = view.itinerary.flatMap((s): Action[] => (s && !flightProblem(view, s.id) ? [{ type: "fly", destination: s.id }] : []));
      if (flights.length > 0) return flights;
      const plays = view.hand.flatMap((card): Action[] =>
        canister(card) ? [{ type: "fuel", card }] : isFortune(card) && card !== "crisis-averted" ? [{ type: "play", card }] : [],
      );
      return [...plays, { type: "finish" }];
    }
    case "fortune":
      if (phase.card === "good-riddance") return counts(6);
      if (phase.card === "reroute") return view.itinerary.flatMap((s): Action[] => (s ? [{ type: "choose", card: s.id }] : []));
      if (phase.card === "2020-vision") return [{ type: "order", cards: view.choices.toSorted() }];
      return view.choices.map((card) => ({ type: "choose", card }));
    case "board":
      if (view.effects.includes("hack-the-system")) return counts(6);
      return [{ type: phase.dice.length > 0 ? "keep" : "roll" }];
    default:
      return [];
  }
}
