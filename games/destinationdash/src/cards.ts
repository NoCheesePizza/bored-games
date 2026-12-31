/** Every card, worded as on the printed ones. The pictures are in `art`, named after `art` or the id. */
export interface Destination {
  name: string;
  fuel: number;
  passengers: [least: number, most: number];
}

export const DESTINATIONS = {
  "sunset-island": { name: "Sunset Island", fuel: 3, passengers: [6, 9] },
  "lonely-hills": { name: "Lonely Hills", fuel: 7, passengers: [1, 4] },
  "outer-fields": { name: "Outer Fields", fuel: 12, passengers: [11, 14] },
  "dizzying-desert": { name: "Dizzying Desert", fuel: 11, passengers: [3, 5] },
  "jurassic-jungle": { name: "Jurassic Jungle", fuel: 5, passengers: [9, 13] },
  "glacial-mirror": { name: "Glacial Mirror", fuel: 9, passengers: [8, 10] },
  "blackheart-moor": { name: "Blackheart Moor", fuel: 10, passengers: [13, 16] },
  "mount-ignis": { name: "Mount Ignis", fuel: 15, passengers: [4, 8] },
} satisfies Record<string, Destination>;
export type DestinationId = keyof typeof DESTINATIONS;

interface Words {
  name: string;
  text: string;
  dlc?: boolean;
}

export const FORTUNES = {
  "good-riddance": { name: "Good Riddance", text: "Lose up to 6 passengers." },
  "crisis-averted": {
    name: "Crisis Averted",
    text: "Ignore the current crisis. This card can only be played during the resolution phase and doing so does not count towards an action.",
  },
  reroute: {
    name: "Reroute",
    text: "Put a card from the Itinerary at the bottom of the Map and open a new destination. If the Map is empty, discard the Fuel Tank and lose all passengers instead.",
  },
  "garbage-collector": { name: "Garbage Collector", text: "Add a fuel canister from the Scrapyard to your hand." },
  overdrive: { name: "Overdrive", text: "You have an unlimited number of actions this turn." },
  "hack-the-system": {
    name: "Hack the System",
    text: "Instead of rolling the die, gain up to 6 passengers at the end of this turn.",
  },
  "crystal-ball": {
    name: "Crystal Ball",
    text: "Look at all of the cards in the Boneyard and pick 1. If it is a crisis, discard it, else add it to your hand. Shuffle the Boneyard.",
  },
  "a-pound-in-flesh": {
    name: "A Pound in Flesh",
    text: "When you play your next fuel canister this turn, double its value and place it sideways, and lose passengers equal to its original value.",
  },
  avarice: {
    name: "Avarice",
    text: "During the draw phase of the next turn, draw until you have up to 10 cards. After the resolution phase, discard as many cards as needed until you have 5 left.",
    dlc: true,
  },
  "2020-vision": {
    name: "20/20 Vision",
    text: "Look at the top 5 cards in the Boneyard. You may reorder them before placing them back face-up.",
    dlc: true,
  },
} satisfies Record<string, Words>;
export type FortuneId = keyof typeof FORTUNES;

export const CRISES = {
  "fuel-leak": {
    name: "Fuel Leak",
    text: "Roll the die twice. Remove fuel from the Fuel Tank equal to or more than the sum of the results.",
  },
  "misguided-bird": { name: "Misguided Bird", text: "Your plane gets destroyed." },
  "attack-on-karen": { name: "Attack on Karen", text: "Double the number of passengers in your plane." },
  sabotaged: { name: "Sabotaged", text: "Discard all cards in your hand (including crises)." },
  "temporal-anomaly": {
    name: "Temporal Anomaly",
    text: "Put the most recently cleared destination onto the top of the Map face-up.",
  },
  "bad-weather": { name: "Bad Weather", text: "You cannot fly this turn." },
  switcheroo: {
    name: "Switcheroo",
    text: "If the Scrapyard is not empty, swap the cards in the Scrapyard and the Boneyard. Place the Boneyard face-down and shuffle it.",
  },
  "out-of-bounds": {
    name: "Out of Bounds",
    text: "If there is more than 1 destination open, flip over the one that requires the most fuel to go to. You cannot fly there until a flight has been made.",
  },
  "forced-contract": {
    name: "Forced Contract",
    text: "At the end of this turn, for every card you played, add the bottommost calamity from the Scrapyard into the Boneyard. Shuffle the Boneyard.",
    dlc: true,
  },
  "fuel-metal-alchemist": {
    name: "Fuel Metal Alchemist",
    text: "Set the number of passengers in your plane to the value of fuel in the Fuel Tank.",
    dlc: true,
  },
} satisfies Record<string, Words>;
export type CrisisId = keyof typeof CRISES;

export const MODELS = {
  "rusty-skybucket": { name: "Rusty Skybucket", text: "All destinations cost 2 more fuel to travel to." },
  "wings-of-fortune": {
    name: "Wings of Fortune",
    text: "Every time you roll a die, you may choose to forgo its result once and roll again.",
  },
  "ultrabling-5000": { name: "Ultrabling 5000", text: "Every time you play a fortune, add 2 passengers to your plane." },
  "neon-stargazer": {
    name: "Neon Stargazer",
    text: "You may use your fortunes as 4 fuel, but doing so will not trigger their effects.",
  },
} satisfies Record<string, Words>;
export type ModelId = keyof typeof MODELS;

const has = <T extends object>(group: T, id: string): id is keyof T & string => Object.hasOwn(group, id);
export const isFortune = (id: string) => has(FORTUNES, id);
export const isCrisis = (id: string) => has(CRISES, id);

/** There are two of each canister, called "fuel-5" and "fuel-5b". */
export const FUEL_CARDS = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((n) => [`fuel-${n}`, `fuel-${n}b`]);
/** The number printed on a canister, or null for other cards. */
export const canister = (id: string): number | null => (id.startsWith("fuel-") && Number.parseInt(id.slice(5), 10)) || null;

const inGame = (group: Record<string, Words>, dlc: boolean) =>
  Object.keys(group).filter((id) => dlc || !group[id]!.dlc);
export const fortunesIn = (dlc: boolean) => inGame(FORTUNES, dlc);
export const crisesIn = (dlc: boolean) => inGame(CRISES, dlc);

export function describe(id: string): { name: string; text: string } {
  const fuel = canister(id);
  if (fuel) return { name: `${fuel} fuel`, text: "Add it to the Fuel Tank." };
  if (has(DESTINATIONS, id)) {
    const { name, fuel, passengers } = DESTINATIONS[id];
    return { name, text: `Needs ${fuel} fuel and ${passengers.join(" to ")} passengers.` };
  }
  const words: Record<string, Words> = { ...FORTUNES, ...CRISES, ...MODELS };
  return words[id]!;
}
