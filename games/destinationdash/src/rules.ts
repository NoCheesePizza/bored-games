import { defineGame, RuleError, type GameContext, type PlayerId } from "@bored/engine";
import { z } from "zod";
import {
  canister, crisesIn, DESTINATIONS, fortunesIn, FUEL_CARDS, isCrisis, isFortune, MODELS,
  type DestinationId, type ModelId,
} from "./cards.js";

export const SEATS = 16;
export const HAND_SIZE = 5;
export const ACTIONS = 2;
export const MOST_BY_CHOICE = 6;
const PLANES = 3;
const FIRST_HAND = 4;
const OPEN = 3;
export const GREEDY_HAND = 10;
const SEEN_AHEAD = 5;
const FORTUNE_AS_FUEL = 4;
const RUSTY_EXTRA = 2;
const BLING = 2;

const configSchema = z.object({ dlc: z.boolean() });
export type Config = z.infer<typeof configSchema>;

const card = z.string();
const actionSchema = z.discriminatedUnion("type", [
  /** Avarice: take another card, or stop and face what was drawn. */
  z.object({ type: z.literal("draw") }),
  z.object({ type: z.literal("stop") }),
  /** Resolution phase: let the crisis happen, or ignore it with Crisis Averted. */
  z.object({ type: z.literal("face") }),
  z.object({ type: z.literal("avert") }),
  z.object({ type: z.literal("roll") }),
  /** Wings of Fortune: forgo a result. */
  z.object({ type: z.literal("reroll"), die: z.number().int().min(0).max(1) }),
  /** Accept what the dice show. */
  z.object({ type: z.literal("keep") }),
  /** Fuel Leak: take a canister out of the tank. */
  z.object({ type: z.literal("drain"), card }),
  z.object({ type: z.literal("fuel"), card }),
  z.object({ type: z.literal("play"), card }),
  z.object({ type: z.literal("fly"), destination: card }),
  z.object({ type: z.literal("finish") }),
  z.object({ type: z.literal("discard"), card }),
  /** Answers to a fortune that asks something. */
  z.object({ type: z.literal("choose"), card }),
  z.object({ type: z.literal("passengers"), count: z.number().int().min(0).max(MOST_BY_CHOICE) }),
  z.object({ type: z.literal("order"), cards: z.array(card) }),
]);
export type Action = z.infer<typeof actionSchema>;

interface Die {
  value: number;
  rerolled: boolean;
}

export type Phase =
  /** Avarice: drawing more cards, one at a time. */
  | { name: "draw" }
  /** Facing the first of `crises`. */
  | { name: "crisis" }
  /** Fuel Leak after its dice were rolled. */
  | { name: "leak"; dice: Die[] }
  | { name: "drain"; left: number }
  /** Avarice: back down to a normal hand. */
  | { name: "trim" }
  | { name: "action" }
  /** A fortune is waiting for an answer. */
  | { name: "fortune"; card: "good-riddance" | "reroute" | "garbage-collector" | "crystal-ball" | "2020-vision" }
  /** Nothing was done this turn, so a card has to go. */
  | { name: "discard" }
  | { name: "board"; dice: Die[] }
  | { name: "over"; won: boolean };

interface Slot {
  id: DestinationId;
  /** Turned over by Out of Bounds. */
  closed: boolean;
}

interface State {
  player: PlayerId;
  turn: number;
  phase: Phase;
  planes: number;
  passengers: number;
  hand: string[];
  /** Drawn this turn and not resolved yet. They are part of the hand. */
  crises: string[];
  tank: { card: string; value: number; doubled: boolean }[];
  /** Cards whose effect is not over yet. They go to the Scrapyard afterwards. */
  effects: string[];
  /** The next card to draw is last. */
  boneyard: string[];
  /** How many cards on top of the Boneyard lie face up. */
  faceUp: number;
  /** The newest is last. */
  scrapyard: string[];
  /** The next destination is last. */
  map: DestinationId[];
  /** How many destinations on top of the Map lie face up. */
  mapFaceUp: number;
  itinerary: (Slot | null)[];
  log: DestinationId[];
  /** The model in use is first. Empty without the DLC. */
  hangar: ModelId[];
  actions: number;
  /** Fuel canisters and fortunes played this turn. */
  played: number;
  /** What just happened, if the player might miss it. */
  news: string[];
  /** Everything drawn at the start of this turn, in order. Older saves do not have it. */
  drawn?: string[];
}
type Ctx = GameContext<Config>;

const model = (state: State): ModelId | undefined => state.hangar[0];
const inEffect = (state: State, id: string) => state.effects.includes(id);
export const fuelIn = (tank: State["tank"]) => tank.reduce((sum, { value }) => sum + value, 0);
const remove = <T>(list: T[], item: T) => void list.splice(list.indexOf(item), 1);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function emptyPlane(state: State): void {
  state.scrapyard.push(...state.tank.map((t) => t.card));
  state.tank = [];
  state.passengers = 0;
}

function destroyPlane(state: State, reason: string): void {
  emptyPlane(state);
  --state.planes;
  state.news.push(`${reason} Your plane was destroyed.`);
  if (state.planes === 0) {
    state.phase = { name: "over", won: false };
  } else if (state.hangar.length > 0) {
    state.hangar.push(state.hangar.shift()!);
    state.news.push(`Your new plane is the ${MODELS[model(state)!].name}.`);
  }
}

function setPassengers(state: State, count: number): void {
  state.passengers = Math.max(0, count);
  if (state.passengers > SEATS) destroyPlane(state, `${state.passengers} passengers are too many.`);
}

function shuffleBoneyard(state: State, ctx: Ctx): void {
  state.boneyard = ctx.random.shuffle(state.boneyard);
  state.faceUp = 0;
}

function drawCards(state: State, ctx: Ctx, most: number): void {
  while (state.hand.length + state.crises.length < most) {
    if (state.boneyard.length === 0) {
      state.boneyard = state.scrapyard;
      state.scrapyard = [];
      shuffleBoneyard(state, ctx);
    }
    const drawn = state.boneyard.pop();
    if (!drawn) return;
    state.faceUp = Math.max(0, state.faceUp - 1);
    (isCrisis(drawn) ? state.crises : state.hand).push(drawn);
    (state.drawn ??= []).push(drawn);
  }
}

function openDestination(state: State): void {
  const slot = state.itinerary.indexOf(null);
  const id = slot < 0 ? undefined : state.map.pop();
  if (!id) return;
  state.itinerary[slot] = { id, closed: false };
  state.mapFaceUp = Math.max(0, state.mapFaceUp - 1);
}

/** The first turn is safe: crises are passed over until the hand is full, then go back into the Boneyard. */
function drawSafely(state: State, ctx: Ctx): void {
  const drawn: string[] = [];
  do {
    drawn.push(...state.crises.splice(0));
    drawCards(state, ctx, HAND_SIZE);
  } while (state.crises.length > 0);
  if (drawn.length === 0) return;
  state.drawn = state.drawn!.filter((id) => !drawn.includes(id));
  state.boneyard.push(...drawn);
  shuffleBoneyard(state, ctx);
  state.news.push(`You drew ${drawn.length === 1 ? "a crisis" : `${drawn.length} crises`}, but your first turn is safe. Back into the Boneyard!`);
}

/** Discards cards whose effect has just ended. */
function endEffects(state: State, ids: readonly string[]): void {
  for (const id of ids) {
    if (!inEffect(state, id)) continue;
    remove(state.effects, id);
    state.scrapyard.push(id);
  }
}

function beginTurn(state: State, ctx: Ctx): void {
  ++state.turn;
  state.actions = 0;
  state.played = 0;
  state.drawn = [];
  if (state.turn === 1) drawSafely(state, ctx);
  else drawCards(state, ctx, HAND_SIZE);
  if (inEffect(state, "avarice")) drawOrStop(state);
  else nextCrisis(state);
}

/** Avarice lets the player go on drawing, as long as there is something to draw. */
function drawOrStop(state: State): void {
  const drawn = state.hand.length + state.crises.length;
  if (drawn < GREEDY_HAND && state.boneyard.length + state.scrapyard.length > 0) state.phase = { name: "draw" };
  else nextCrisis(state);
}

function nextCrisis(state: State): void {
  if (state.phase.name === "over") return;
  if (state.crises.length > 0) state.phase = { name: "crisis" };
  else if (inEffect(state, "avarice") && state.hand.length > HAND_SIZE) state.phase = { name: "trim" };
  else {
    endEffects(state, ["avarice"]);
    state.phase = { name: "action" };
  }
}

/** The current crisis is over, or stays beside the table until its effect is. */
function endCrisis(state: State, lasts = false): void {
  // Sabotaged throws away the others, and itself last.
  const id = state.crises.shift()!;
  (lasts ? state.effects : state.scrapyard).push(id);
  nextCrisis(state);
}

function faceCrisis(state: State, ctx: Ctx): void {
  switch (state.crises[0]) {
    case "fuel-leak":
      if (state.tank.length === 0) {
        state.news.push("The Fuel Tank was empty, so nothing leaked.");
        return endCrisis(state);
      }
      state.phase = { name: "leak", dice: [roll(ctx), roll(ctx)] };
      return;
    case "misguided-bird":
      destroyPlane(state, "The bird flew into your engine.");
      return endCrisis(state);
    case "attack-on-karen":
      setPassengers(state, state.passengers * 2);
      return endCrisis(state);
    case "fuel-metal-alchemist":
      setPassengers(state, fuelIn(state.tank));
      return endCrisis(state);
    case "sabotaged":
      state.scrapyard.push(...state.hand, ...state.crises.splice(1));
      state.hand = [];
      return endCrisis(state);
    case "temporal-anomaly": {
      const id = state.log.pop();
      if (id) {
        state.map.push(id);
        ++state.mapFaceUp;
        state.news.push(`${DESTINATIONS[id].name} is back on the Map.`);
      } else state.news.push("You have not cleared a destination yet, so nothing happened.");
      return endCrisis(state);
    }
    case "switcheroo":
      if (state.scrapyard.length > 0) {
        [state.boneyard, state.scrapyard] = [state.scrapyard, state.boneyard.toReversed()];
        shuffleBoneyard(state, ctx);
      } else state.news.push("The Scrapyard was empty, so nothing happened.");
      return endCrisis(state);
    case "out-of-bounds": {
      const open = state.itinerary.filter((slot): slot is Slot => !!slot && !slot.closed);
      if (open.length < 2) {
        state.news.push("Only 1 destination is open, so nothing happened.");
        return endCrisis(state);
      }
      open.sort((a, b) => DESTINATIONS[b.id].fuel - DESTINATIONS[a.id].fuel)[0]!.closed = true;
      return endCrisis(state, true);
    }
    default: // Bad Weather and Forced Contract
      return endCrisis(state, true);
  }
}

const roll = (ctx: Ctx): Die => ({ value: ctx.random.die(), rerolled: false });

/** A fortune has done its work. */
function endFortune(state: State, id: string, lasts = false): void {
  (lasts ? state.effects : state.scrapyard).push(id);
  if (model(state) === "ultrabling-5000") setPassengers(state, state.passengers + BLING);
}

function afterAction(state: State): void {
  if (state.phase.name === "over") return;
  state.phase = { name: "action" };
  if (!inEffect(state, "overdrive") && state.actions >= ACTIONS) startBoarding(state);
}

const startBoarding = (state: State) => void (state.phase = { name: "board", dice: [] });

function playFortune(state: State, id: string, ctx: Ctx): void {
  const ask = () => {
    state.phase = { name: "fortune", card: id as Extract<Phase, { name: "fortune" }>["card"] };
  };
  const done = (lasts = false) => {
    endFortune(state, id, lasts);
    afterAction(state);
  };
  const nothing = (why: string) => {
    state.news.push(`${why}, so nothing happened.`);
    done();
  };
  switch (id) {
    case "crisis-averted":
      throw new RuleError("Crisis Averted can only be played against a crisis");
    case "good-riddance":
      return state.passengers > 0 ? ask() : nothing("Your plane was empty");
    case "reroute":
      if (state.map.length > 0) return ask();
      emptyPlane(state);
      state.news.push("The Map is empty, so you lost your fuel and passengers.");
      return done();
    case "garbage-collector":
      return state.scrapyard.some(canister) ? ask() : nothing("There was no fuel in the Scrapyard");
    case "crystal-ball":
      return state.boneyard.length > 0 ? ask() : nothing("The Boneyard was empty");
    case "2020-vision":
      if (state.boneyard.length === 0) return nothing("The Boneyard was empty");
      // Known from now on, even if the player leaves them in this order.
      state.faceUp = Math.max(state.faceUp, Math.min(SEEN_AHEAD, state.boneyard.length));
      return ask();
    default: // Overdrive, Hack the System, A Pound in Flesh and Avarice
      return done(true);
  }
}

/** Handles the answer to a fortune that asked something. */
function answer(state: State, id: string, action: Action, ctx: Ctx): void {
  const wrong = () => new RuleError("Finish playing your fortune first");
  switch (id) {
    case "good-riddance":
      if (action.type !== "passengers") throw wrong();
      setPassengers(state, state.passengers - action.count);
      break;
    case "reroute": {
      if (action.type !== "choose") throw wrong();
      const slot = state.itinerary.findIndex((s) => s?.id === action.card);
      if (slot < 0) throw new RuleError("Choose a destination from the Itinerary");
      const { id: away, closed } = state.itinerary[slot]!;
      state.itinerary[slot] = null;
      openDestination(state);
      state.map.unshift(away);
      if (closed && !state.itinerary.some((s) => s?.closed)) endEffects(state, ["out-of-bounds"]);
      break;
    }
    case "garbage-collector":
      if (action.type !== "choose") throw wrong();
      if (!canister(action.card) || !state.scrapyard.includes(action.card)) {
        throw new RuleError("Choose a fuel canister from the Scrapyard");
      }
      remove(state.scrapyard, action.card);
      state.hand.push(action.card);
      break;
    case "crystal-ball":
      if (action.type !== "choose") throw wrong();
      if (!state.boneyard.includes(action.card)) throw new RuleError("Choose a card from the Boneyard");
      remove(state.boneyard, action.card);
      (isCrisis(action.card) ? state.scrapyard : state.hand).push(action.card);
      shuffleBoneyard(state, ctx);
      break;
    case "2020-vision": {
      if (action.type !== "order") throw wrong();
      const seen = topCards(state, SEEN_AHEAD);
      if ([...seen].sort().join() !== [...action.cards].sort().join()) throw new RuleError("Put all of the cards back");
      state.boneyard.splice(-seen.length, seen.length, ...action.cards.toReversed());
      break;
    }
  }
  endFortune(state, id);
  afterAction(state);
}

/** The next cards to be drawn, soonest first. */
const topCards = (state: State, count: number) => state.boneyard.slice(-count).reverse();

/** Why the plane cannot fly there now, or null if it can. */
export function flightProblem(
  view: Pick<View, "itinerary" | "effects" | "passengers"> & { fuel: number; hangar: readonly string[] },
  id: string,
): string | null {
  const slot = view.itinerary.find((s) => s?.id === id);
  if (!slot) return "That destination is not open";
  if (view.effects.includes("bad-weather")) return "You cannot fly in this weather";
  if (slot.closed) return "Closed until you fly somewhere else";
  const { passengers: [least, most] } = DESTINATIONS[slot.id];
  const need = fuelNeeded(slot.id, view.hangar);
  if (view.fuel < need) return `Needs ${need - view.fuel} more fuel`;
  if (view.passengers < least) return `Needs ${plural(least - view.passengers, "more passenger")}`;
  if (view.passengers > most) return `${plural(view.passengers - most, "passenger")} too many`;
  return null;
}

export const fuelNeeded = (id: DestinationId, hangar: readonly string[]): number =>
  DESTINATIONS[id].fuel + (hangar[0] === "rusty-skybucket" ? RUSTY_EXTRA : 0);

function fly(state: State, id: string): void {
  const problem = flightProblem({ ...state, fuel: fuelIn(state.tank) }, id);
  if (problem) throw new RuleError(problem);
  const slot = state.itinerary.findIndex((s) => s?.id === id);
  state.log.push(state.itinerary[slot]!.id);
  state.itinerary[slot] = null;
  emptyPlane(state);
  for (const other of state.itinerary) if (other) other.closed = false;
  endEffects(state, ["out-of-bounds"]);
  openDestination(state);
  if (state.log.length === Object.keys(DESTINATIONS).length) state.phase = { name: "over", won: true };
}

function endTurn(state: State, ctx: Ctx): void {
  if (state.phase.name === "over") return;
  if (inEffect(state, "forced-contract")) {
    for (let i = 0; i < state.played; ++i) {
      const crisis = state.scrapyard.find(isCrisis);
      if (!crisis) break;
      remove(state.scrapyard, crisis);
      state.boneyard.push(crisis);
    }
    shuffleBoneyard(state, ctx);
  }
  // Avarice lasts into the next turn, and Out of Bounds until a flight.
  endEffects(state, state.effects.filter((id) => id !== "out-of-bounds" && id !== "avarice"));
  beginTurn(state, ctx);
}

function takeAction(state: State, action: Action, ctx: Ctx): void {
  switch (action.type) {
    case "fuel": {
      if (!state.hand.includes(action.card)) throw new RuleError("That card is not in your hand");
      const printed = canister(action.card);
      if (!printed && model(state) !== "neon-stargazer") throw new RuleError("Only fuel canisters go in the Fuel Tank");
      remove(state.hand, action.card);
      const doubled = !!printed && inEffect(state, "a-pound-in-flesh");
      const value = printed ?? FORTUNE_AS_FUEL;
      state.tank.push({ card: action.card, value: doubled ? value * 2 : value, doubled });
      if (doubled) {
        setPassengers(state, state.passengers - value);
        endEffects(state, ["a-pound-in-flesh"]);
      }
      ++state.played;
      ++state.actions;
      return afterAction(state);
    }
    case "play":
      if (!state.hand.includes(action.card)) throw new RuleError("That card is not in your hand");
      if (!isFortune(action.card)) throw new RuleError("Fuel goes in the Fuel Tank");
      remove(state.hand, action.card);
      ++state.played;
      ++state.actions;
      return playFortune(state, action.card, ctx);
    case "fly":
      fly(state, action.destination);
      ++state.actions;
      return afterAction(state);
    case "finish":
      if (state.actions === 0 && state.hand.length > 0) state.phase = { name: "discard" };
      else startBoarding(state);
      return;
    default:
      throw new RuleError("Play a card, fly or finish your turn");
  }
}

function discard(state: State, id: string): void {
  if (!state.hand.includes(id)) throw new RuleError("That card is not in your hand");
  remove(state.hand, id);
  state.scrapyard.push(id);
}

function reroll(state: State, dice: Die[], index: number, ctx: Ctx): void {
  const die = dice[index];
  if (!die) throw new RuleError("Roll the die first");
  if (model(state) !== "wings-of-fortune") throw new RuleError("Only Wings of Fortune can roll again");
  if (die.rerolled) throw new RuleError("You can only roll again once");
  dice[index] = { ...roll(ctx), rerolled: true };
}

function act(state: State, action: Action, ctx: Ctx): void {
  state.news = [];
  const { phase } = state;
  switch (phase.name) {
    case "draw":
      if (action.type === "stop") return nextCrisis(state);
      if (action.type !== "draw") throw new RuleError("Draw a card, or stop drawing");
      drawCards(state, ctx, state.hand.length + state.crises.length + 1);
      return drawOrStop(state);
    case "crisis":
      if (action.type === "avert") {
        if (!state.hand.includes("crisis-averted")) throw new RuleError("You do not have Crisis Averted");
        remove(state.hand, "crisis-averted");
        ++state.played;
        // The crisis goes first, so that it is out of the way if the extra passengers are too many.
        state.scrapyard.push(state.crises.shift()!);
        endFortune(state, "crisis-averted");
        return nextCrisis(state);
      }
      if (action.type !== "face") throw new RuleError("Deal with the crisis first");
      return faceCrisis(state, ctx);
    case "leak": {
      if (action.type === "reroll") return reroll(state, phase.dice, action.die, ctx);
      if (action.type !== "keep") throw new RuleError("Deal with the fuel leak first");
      const left = phase.dice.reduce((sum, die) => sum + die.value, 0);
      if (left < fuelIn(state.tank)) {
        state.phase = { name: "drain", left };
        return;
      }
      state.scrapyard.push(...state.tank.splice(0).map((t) => t.card));
      state.news.push("All of your fuel leaked out.");
      return endCrisis(state);
    }
    case "drain": {
      const index = action.type === "drain" ? state.tank.findIndex((t) => t.card === action.card) : -1;
      if (index < 0) throw new RuleError("Choose a card in the Fuel Tank");
      const [{ card, value }] = state.tank.splice(index, 1) as [State["tank"][number]];
      state.scrapyard.push(card);
      phase.left -= value;
      if (phase.left <= 0) endCrisis(state);
      return;
    }
    case "trim":
      if (action.type !== "discard") throw new RuleError(`Discard down to ${HAND_SIZE} cards first`);
      discard(state, action.card);
      return nextCrisis(state);
    case "action":
      return takeAction(state, action, ctx);
    case "fortune":
      return answer(state, phase.card, action, ctx);
    case "discard":
      if (action.type !== "discard") throw new RuleError("Discard a card first");
      discard(state, action.card);
      return startBoarding(state);
    case "board":
      if (inEffect(state, "hack-the-system")) {
        if (action.type !== "passengers") throw new RuleError("Choose how many passengers board");
        setPassengers(state, state.passengers + action.count);
        return endTurn(state, ctx);
      }
      if (action.type === "roll" && phase.dice.length === 0) return void phase.dice.push(roll(ctx));
      if (action.type === "reroll") return reroll(state, phase.dice, action.die, ctx);
      if (action.type !== "keep" || phase.dice.length === 0) throw new RuleError("Roll the die");
      setPassengers(state, state.passengers + phase.dice[0]!.value);
      return endTurn(state, ctx);
  }
}

/** Cards the player is choosing from. Sorted, so that they do not give away the order of the Boneyard. */
function choices(state: State): string[] {
  if (state.phase.name !== "fortune") return [];
  switch (state.phase.card) {
    case "garbage-collector":
      return state.scrapyard.filter(canister).sort();
    case "crystal-ball":
      return [...state.boneyard].sort();
    case "2020-vision":
      return topCards(state, SEEN_AHEAD);
    default:
      return [];
  }
}

export const destinationdash = defineGame({
  id: "destinationdash",
  name: "Destination Dash",
  minPlayers: 1,
  maxPlayers: 1,
  defaultConfig: { dlc: false },
  config: configSchema,
  action: actionSchema,

  setup(ctx): State {
    const { players, random, config: { dlc } } = ctx;
    const deck = random.shuffle([...FUEL_CARDS, ...fortunesIn(dlc)]);
    const state: State = {
      player: players[0]!,
      turn: 0,
      phase: { name: "action" },
      planes: PLANES,
      passengers: 0,
      hand: deck.splice(0, FIRST_HAND),
      crises: [],
      tank: [],
      effects: [],
      boneyard: random.shuffle([...deck, ...crisesIn(dlc)]),
      faceUp: 0,
      scrapyard: [],
      map: random.shuffle(Object.keys(DESTINATIONS) as DestinationId[]),
      mapFaceUp: 0,
      itinerary: Array(OPEN).fill(null),
      log: [],
      hangar: dlc ? random.shuffle(Object.keys(MODELS) as ModelId[]) : [],
      actions: 0,
      played: 0,
      news: [],
    };
    for (let i = 0; i < OPEN; ++i) openDestination(state);
    beginTurn(state, ctx);
    return state;
  },

  activePlayers: (state) => (state.phase.name === "over" ? [] : [state.player]),
  act: (state, _player, action, ctx) => act(state, action, ctx),

  // A second press on a button must not decide the next crisis or roll as well.
  step: ({ turn, phase, crises, hand }) =>
    [turn, phase.name, crises.length, phase.name === "draw" ? hand.length : "", "dice" in phase ? phase.dice.map((d) => `${d.value}${d.rerolled}`) : ""].join(),

  view: (state) => ({
    turn: state.turn,
    phase: state.phase,
    planes: state.planes,
    passengers: state.passengers,
    hand: state.hand,
    crises: state.crises,
    tank: state.tank,
    fuel: fuelIn(state.tank),
    effects: state.effects,
    boneyard: { count: state.boneyard.length, faceUp: topCards(state, state.faceUp).slice(0, state.faceUp) },
    scrapyard: state.scrapyard,
    map: { count: state.map.length, top: state.mapFaceUp ? (state.map.at(-1) ?? null) : null },
    itinerary: state.itinerary,
    log: state.log,
    hangar: state.hangar.slice(0, 1),
    /** Null when unlimited. */
    actionsLeft: inEffect(state, "overdrive") ? null : ACTIONS - state.actions,
    actions: state.actions,
    choices: choices(state),
    news: state.news,
    drawn: state.drawn ?? [],
  }),

  result: ({ phase, player, log }) => {
    if (phase.name !== "over") return null;
    return phase.won
      ? { winners: [player], reason: "You reached all 8 destinations" }
      : { winners: [], reason: `No planes left after ${plural(log.length, "destination")}` };
  },
});

export type View = ReturnType<typeof destinationdash.view>;
