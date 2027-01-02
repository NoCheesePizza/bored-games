import { printIcon, printParagraph, printEdge, printText, type Area, type Face } from "@bored/table";
import { faCoins, faDroplet, faFire, faLeaf, faMound, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { Color, SRGBColorSpace } from "three";
import { paintAnimal, paintLand } from "./papercut.js";
import { numberOf, type Animal, type Kind, type Land } from "./rules.js";

export const RED = "#c2281f";
export const DEEP_RED = "#7d1512";
export const PAPER = "#f8ecd2";
export const GOLD = "#e0b14a";
const INK = "#2a1512";

/** Every player is one of the five elements. It is only a symbol, so that colours are never the only way to tell them apart. */
export const ELEMENTS: { name: string; icon: IconDefinition }[] = [
  { name: "Fire", icon: faFire },
  { name: "Water", icon: faDroplet },
  { name: "Wood", icon: faLeaf },
  { name: "Metal", icon: faCoins },
  { name: "Earth", icon: faMound },
];

/** The paper a player's cards are cut from: a dark and a light shade of their colour, and their element. */
export interface Paper {
  ink: string;
  light: string;
  icon: IconDefinition;
}
export function paperOf(color: string, icon: IconDefinition): Paper {
  const { h, s, l } = new Color(color).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  // Nearly white ones would turn into a strong colour.
  const ink = new Color().setHSL(h, l > 0.85 ? s * 0.25 : Math.min(s, 0.8), 0.36, SRGBColorSpace);
  return { ink: `#${ink.getHexString()}`, light: color, icon };
}

export const nameOf = (animal: Animal) => `${animal[0]!.toUpperCase()}${animal.slice(1)}`;

/** What each animal does, short enough for a card. */
export const POWERS: Record<Animal, string> = {
  rat: "Everyone who still has their Rat in hand gains 1.",
  ox: "Another player gains 2. You choose who.",
  tiger: "Gain 3 if you go before your neighbours.",
  rabbit: "Gain 2 for each neighbour who played an odd number.",
  dragon: "Gain 3 for each bamboo forest you have.",
  snake: "Steal 2 from whoever went just before you.",
  horse: "Swap a land in either row with the top of the deck.",
  goat: "Take a used animal back into your hand.",
  monkey: "Swap two lands between the two rows.",
  rooster: "Gain 5 if you go after your neighbours.",
  dog: "Swap a land of yours for the deck's bottom one, and score it.",
  pig: "The land you take now scores double.",
};

export interface LandLook {
  name: string;
  /** More than one. */
  plural: string;
  text: string;
  /** At the bottom of the card, in at most two lines. Words with \\u00a0 between them stay on one line. */
  short: string;
  sky: [string, string];
  /** For the slot under the cards. */
  paint: string;
}
export const LAND: Record<Kind, LandLook> = {
  terrace: { name: "Rice terrace", plural: "terraces", text: "2 for each rice terrace you have, counting this one.", short: "2 per terrace", sky: ["#f2c868", "#e08f3c"], paint: "#d99a35" },
  grass: { name: "Grassland", plural: "grasslands", text: "1 for each grassland that you and your neighbours have, counting this one.", short: "1\u00a0per\u00a0grassland, also\u00a0neighbours'", sky: ["#cfe08a", "#8fb84e"], paint: "#8fb84e" },
  bamboo: { name: "Bamboo forest", plural: "bamboo", text: "As much as it says. The Dragon likes these.", short: "", sky: ["#a9dcc0", "#3f9a78"], paint: "#3f9a78" },
  town: { name: "Water town", plural: "towns", text: "2 for each different kind of land you have, counting this one.", short: "2\u00a0per\u00a0kind of\u00a0land", sky: ["#f3b7a2", "#d4705a"], paint: "#d4705a" },
  peak: { name: "Stone peaks", plural: "peaks", text: "10 for your 2nd one, and 20 more for your 4th. The others bring nothing.", short: "10\u00a0for\u00a02nd, 20\u00a0for\u00a04th", sky: ["#d9c8ec", "#8d76b8"], paint: "#8d76b8" },
  river: { name: "River", plural: "rivers", text: "Your animal's number, at most 6, for each river you have, counting this one.", short: "Animal's\u00a0number per\u00a0river", sky: ["#a8d4f0", "#3f7fc0"], paint: "#3f7fc0" },
};

const SANS = "ui-rounded, 'Segoe UI', system-ui, sans-serif";

/** A thin line with notched corners, as on old paper. */
function frame(c: CanvasRenderingContext2D, w: number, h: number, inset: number, color: string) {
  const [a, n] = [inset, w * 0.06];
  c.strokeStyle = color;
  c.lineWidth = w * 0.014;
  c.beginPath();
  c.moveTo(a + n, a);
  c.lineTo(w - a - n, a);
  c.lineTo(w - a - n, a + n);
  c.lineTo(w - a, a + n);
  c.lineTo(w - a, h - a - n);
  c.lineTo(w - a - n, h - a - n);
  c.lineTo(w - a - n, h - a);
  c.lineTo(a + n, h - a);
  c.lineTo(a + n, h - a - n);
  c.lineTo(a, h - a - n);
  c.lineTo(a, a + n);
  c.lineTo(a + n, a + n);
  c.closePath();
  c.stroke();
}

export const animalFace = (animal: Animal, { ink }: Paper): Face => ({
  key: `nian animal ${animal} ${ink}`,
  pixels: 384,
  draw: (c, w, h) => {
    c.fillStyle = PAPER;
    c.fillRect(0, 0, w, h);
    frame(c, w, h, w * 0.04, ink);
    // The corner is what still shows when other cards lie on top.
    c.fillStyle = ink;
    c.beginPath();
    c.roundRect(-w * 0.1, -w * 0.1, w * 0.38, w * 0.38, w * 0.08);
    c.fill();
    printText(c, `${numberOf(animal)}`, { x: w * 0.14, y: w * 0.145, size: w * 0.23, maxWidth: w * 0.23, color: PAPER });
    printText(c, nameOf(animal), { x: w * 0.6, y: w * 0.155, size: w * 0.145, maxWidth: w * 0.54, color: ink });
    c.save();
    c.translate(w / 2, h * 0.455);
    paintAnimal(c, animal, w * 0.3, ink, PAPER);
    c.restore();
    printParagraph(c, POWERS[animal], { x: w / 2, y: h * 0.71, width: w * 0.84, height: h * 0.24, size: h * 0.067, color: INK, font: SANS, weight: 600 });
  },
});

/** Only the number and the face, for cards that are very small. */
export const smallAnimalFace = (animal: Animal, { ink }: Paper): Face => ({
  key: `nian small animal ${animal} ${ink}`,
  pixels: 160,
  draw: (c, w, h) => {
    c.fillStyle = PAPER;
    c.fillRect(0, 0, w, h);
    c.fillStyle = ink;
    c.fillRect(0, 0, w, h * 0.42);
    printText(c, `${numberOf(animal)}`, { x: w / 2, y: h * 0.21, size: h * 0.36, maxWidth: w * 0.85, color: PAPER });
    c.translate(w / 2, h * 0.71);
    paintAnimal(c, animal, w * 0.38, ink, PAPER);
  },
});

export const landFace = ({ kind, worth }: Pick<Land, "kind" | "worth">): Face => ({
  key: `nian land ${kind} ${worth}`,
  pixels: 384,
  draw: (c, w, h) => {
    const look = LAND[kind];
    const picture = h * 0.62;
    c.save();
    c.beginPath();
    c.rect(0, 0, w, picture);
    c.clip();
    paintLand(c, kind, w, picture, look.sky);
    c.restore();
    c.fillStyle = PAPER;
    c.fillRect(0, picture, w, h - picture);
    c.fillStyle = DEEP_RED;
    c.fillRect(0, picture, w, h * 0.012);
    printText(c, look.name, { x: w / 2, y: h * 0.685, size: h * 0.07, maxWidth: w * 0.88, color: DEEP_RED });
    if (kind === "bamboo") printText(c, `${worth}`, { x: w / 2, y: h * 0.84, size: h * 0.2, maxWidth: w * 0.88, color: INK, font: SANS });
    else printParagraph(c, look.short, { x: w / 2, y: h * 0.735, width: w * 0.88, height: h * 0.225, size: h * 0.092, color: INK, font: SANS, weight: 700 });
    c.strokeStyle = PAPER;
    c.lineWidth = w * 0.05;
    printEdge(c, w, h);
  },
});

/** The same card with its whole rule, for a close look. */
export const landDetail = ({ kind, worth }: Pick<Land, "kind" | "worth">): Face => ({
  key: `nian land detail ${kind} ${worth}`,
  pixels: 512,
  draw: (c, w, h) => {
    const look = LAND[kind];
    const picture = h * 0.56;
    paintLand(c, kind, w, picture, look.sky);
    c.fillStyle = PAPER;
    c.fillRect(0, picture, w, h - picture);
    c.fillStyle = DEEP_RED;
    c.fillRect(0, picture, w, h * 0.012);
    printText(c, look.name, { x: w / 2, y: h * 0.635, size: h * 0.075, maxWidth: w * 0.86, color: DEEP_RED });
    printParagraph(c, kind === "bamboo" ? `${worth} points. The Dragon likes bamboo.` : look.text, { x: w / 2, y: h * 0.7, width: w * 0.84, height: h * 0.25, size: h * 0.066, color: INK, font: SANS, weight: 600 });
    c.strokeStyle = PAPER;
    c.lineWidth = w * 0.05;
    printEdge(c, w, h);
  },
});

/** Where a player's lands of one kind go. */
export const slotFace = (kind: Kind): Face => ({
  key: `nian slot ${kind}`,
  draw: (c, w, h) => {
    paintLand(c, kind, w, h, LAND[kind].sky);
    c.fillStyle = "rgba(6,22,24,.72)";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = LAND[kind].paint;
    c.lineWidth = w * 0.03;
    c.setLineDash([w * 0.08, w * 0.05]);
    printEdge(c, w, h, w * 0.06);
  },
});

/** An empty place for a used animal. */
export const numberSlot = (number: number): Face => ({
  key: `nian number ${number}`,
  pixels: 96,
  draw: (c, w, h) => {
    c.fillStyle = "#0e2223";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#4d7a72";
    c.lineWidth = w * 0.05;
    printEdge(c, w, h, w * 0.05);
    printText(c, `${number}`, { x: w / 2, y: h / 2, size: h * 0.42, maxWidth: w * 0.8, color: "#b4d2c6" });
  },
});

/** The back of a player's animals, with their element in the middle of a lantern. */
export const animalBack = ({ ink, light, icon }: Paper): Face => ({
  key: `nian animal back ${ink} ${icon.iconName}`,
  draw: (c, w, h) => {
    c.fillStyle = ink;
    c.fillRect(0, 0, w, h);
    frame(c, w, h, w * 0.06, light);
    c.strokeStyle = c.fillStyle = light;
    c.lineWidth = w * 0.02;
    for (const r of [0.36, 0.3]) {
      c.beginPath();
      c.arc(w / 2, h / 2, w * r, 0, 7);
      c.stroke();
    }
    for (let i = 0; i < 16; ++i) {
      const a = (i * Math.PI) / 8;
      c.beginPath();
      c.arc(w / 2 + Math.cos(a) * w * 0.33, h / 2 + Math.sin(a) * w * 0.33, w * 0.014, 0, 7);
      c.fill();
    }
    printIcon(c, icon, { x: w / 2, y: h / 2, size: w * 0.34, color: light });
  },
});

/** The back of a land: everyone's lanterns in the order that settles ties. */
export const landBack = (lanterns: readonly { color: string; icon: IconDefinition }[]): Face => ({
  key: `nian land back ${lanterns.map(({ color, icon }) => color + icon.iconName).join()}`,
  draw: (c, w, h) => {
    c.fillStyle = "#1c2450";
    c.fillRect(0, 0, w, h);
    frame(c, w, h, w * 0.06, GOLD);
    const step = (h * 0.8) / 5;
    lanterns.forEach(({ color, icon }, i) => {
      const y = h / 2 + (i - (lanterns.length - 1) / 2) * step;
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(w * 0.6, y, step * 0.52, step * 0.43, 0, 0, 7);
      c.fill();
      printIcon(c, icon, { x: w * 0.6, y, size: step * 0.5, color: "#1d1712" });
      printText(c, `${i + 1}`, { x: w * 0.27, y, size: step * 0.62, maxWidth: w * 0.2, color: GOLD });
    });
  },
});

/** Where a player's chosen animal starts. */
export const startFace = (color: string, icon: IconDefinition): Face => ({
  key: `nian start ${color} ${icon.iconName}`,
  draw: (c, w, h) => {
    c.fillStyle = "#0e2223";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = color;
    c.lineWidth = w * 0.045;
    printEdge(c, w, h, w * 0.05);
    c.globalAlpha = 0.8;
    printIcon(c, icon, { x: w / 2, y: h / 2, size: w * 0.42, color });
  },
});

/** Hills at night, in layers of paper like the river. They are dark and calm, so that the cards stand out. */
export const tableFace = (wide: boolean, { left, right, far, near }: Area): Face => ({
  key: `nian hills ${[wide, left, right, far, near].join()}`,
  pixels: 1536,
  draw: (c, w, h) => {
    const unit = w / (right - left);
    const sky = ["#2b6672", "#2f7274", "#307568", "#2e6d5b", "#2a624e", "#265643"];
    c.fillStyle = sky[0]!;
    c.fillRect(0, 0, w, h);
    const step = 1.15 * unit;
    for (let i = 0; i * step < h + step; ++i) {
      const top = (x: number) => i * step + (Math.sin(x / (1.9 * unit) + i * 2.4) * 0.4 + Math.sin(x / (0.83 * unit) + i * 4.1) * 0.13) * unit;
      const hill = () => {
        c.beginPath();
        c.moveTo(-unit, h + unit);
        for (let x = -unit; x <= w + unit; x += unit / 12) c.lineTo(x, top(x));
        c.lineTo(w + unit, h + unit);
        c.closePath();
      };
      hill();
      c.save();
      c.shadowColor = "rgba(0,10,12,.85)";
      c.shadowBlur = unit * 0.42;
      c.shadowOffsetY = -unit * 0.08;
      c.fillStyle = sky[Math.min(sky.length - 1, Math.floor((i * step * sky.length) / h))]!;
      c.fill();
      c.restore();
      // The cut edge of the paper.
      c.strokeStyle = "rgba(214,240,214,.55)";
      c.lineWidth = unit * 0.03;
      c.stroke();
    }
    c.strokeStyle = GOLD;
    c.lineWidth = unit * 0.045;
    c.beginPath();
    c.roundRect(unit * 0.12, unit * 0.12, w - unit * 0.24, h - unit * 0.24, unit * 0.3);
    c.stroke();
  },
});
