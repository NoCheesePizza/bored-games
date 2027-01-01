export const COLORS = ["leaf", "sun", "water"] as const;
export type Color = (typeof COLORS)[number];
export type Kind = Color | "camp";
export type Step = Color | "wild";

const LETTERS: Record<string, Step> = { G: "leaf", Y: "sun", B: "water", W: "wild" };

export interface Card {
  id: string;
  /** The last one is the card's colour. */
  steps: Step[];
  color: Color;
  wild: boolean;
  /** Cards with a wildcard have none. */
  power: {
    name: string;
    text: string;
    /** Used in place of the card's movement, so the player has to ask for it. */
    instead: boolean;
  } | null;
}

const card = (id: string, letters: string, name?: string, text?: string, instead = false): Card => {
  const steps = [...letters].map((letter) => LETTERS[letter]!);
  return {
    id,
    steps,
    color: steps.at(-1) as Color,
    wild: steps.includes("wild"),
    power: name && text ? { name, text, instead } : null,
  };
};

export const CARDS = [
  card("fountain", "BGGG", "Fountain of Youth", "Recover 1 health."),
  card("growth", "YYGG", "Growth Formula", "Plant on the leaf tile you end on and every leaf tile next to it. Harvested plants get their gold back."),
  card("reap", "BYGG", "Reap What You Sow", "Harvests give twice as much gold during this move."),
  card("wild-leaf", "WBBG"),
  card("rainbows", "GYYY", "Sunshine and Rainbows", "Instead of moving, ignore the next two calamities.", true),
  card("irradiate", "BGYY", "Irradiate", "Kill all locusts next to the tile you end on."),
  card("clear-skies", "BBYY", "Clear Skies", "Reveal every calamity left this season."),
  card("wild-sun", "WGGY"),
  card("laminar", "YBBB", "Laminar Flow", "Instead of moving, jump to any tile except the camp.", true),
  card("rejuvenate", "GYBB", "Rejuvenate", "After moving, take another card you have used this year back into your hand."),
  card("sands", "GGBB", "Shifting Sands", "After moving, you may swap any two tiles and everything on them."),
  card("wild-water", "WYYB"),
];
export const CARD_IDS = CARDS.map((c) => c.id);
export const cardOf = (id: string): Card => CARDS.find((c) => c.id === id)!;

export interface Calamity {
  id: string;
  name: string;
  text: string;
  copies: number;
  /** What is rolled when it is revealed. */
  roll?: "direction" | "tile";
}

export const SUMMER = [
  { id: "advance", name: "Advancing Locusts", text: "All locusts move one tile in the direction shown, and come back in on the other side.", copies: 4, roll: "direction" },
  { id: "wings", name: "Evolved Wings", text: "Locusts move 2 tiles at a time for the rest of summer.", copies: 1 },
  { id: "appetite", name: "Ravenous Appetite", text: "Locusts eat every plant next to them.", copies: 1 },
  { id: "infestation", name: "Infestation", text: "For the rest of summer, a locust appears on the camp after each calamity if none is there.", copies: 1 },
  { id: "everlasting", name: "Everlasting Summer", text: "Two more calamities are drawn.", copies: 1 },
] as const satisfies Calamity[];

export const WINTER = [
  { id: "blizzard", name: "Blizzard", text: "Every tile of the type shown is harmful.", copies: 1, roll: "tile" },
  { id: "avalanche", name: "Avalanche", text: "Every tile that is not of the type shown is harmful.", copies: 1, roll: "tile" },
  { id: "tornado", name: "Tornado", text: "The 2nd and 4th columns are harmful.", copies: 1 },
  { id: "hurricane", name: "Hurricane", text: "The 1st, 3rd and 5th columns are harmful.", copies: 1 },
  { id: "silent", name: "Silent Nights", text: "Two more calamities are drawn.", copies: 1 },
  { id: "slope", name: "Slippery Slope", text: "Cards with a wildcard cannot be used for the rest of winter.", copies: 1 },
  { id: "home", name: "Home Sweet Home", text: "The outer ring is harmful.", copies: 1 },
  { id: "toxic", name: "Toxic Influence", text: "The inner ring is harmful.", copies: 1 },
] as const satisfies Calamity[];

export type CalamityId = (typeof SUMMER | typeof WINTER)[number]["id"];
export const seasonOf = (id: CalamityId) => (SUMMER.some((c) => c.id === id) ? "summer" : "winter");
export const calamityOf = (id: CalamityId): Calamity => [...SUMMER, ...WINTER].find((c) => c.id === id)!;
