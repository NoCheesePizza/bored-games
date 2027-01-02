import { printIcon, printParagraph, printText, type Face } from "@bored/table";
import {
  faArrowUp, faArrowsLeftRight, faBan, faCampground, faDroplet, faFlag, faHeart, faIgloo, faLeaf, faLocust, faLock, faPersonFallingBurst,
  faRadiation, faRainbow, faRotate, faSeedling, faSkullCrossbones, faSnowflake, faStar, faSun, faTornado, faUtensils, faWheatAwn, faWind,
  faHillAvalanche, faHurricane, faEye, faMoon, faWandMagicSparkles, type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { calamityOf, cardOf, COLORS, type CalamityId, type Color, type Kind, type Step } from "./cards.js";
import type { Idols } from "./rules.js";

export const WOOD: Record<Kind, string> = { leaf: "#6f9d55", sun: "#dda63c", water: "#4b8cc0", camp: "#94623f" };
const CARVED: Record<Kind, string> = { leaf: "#2c4a20", sun: "#74480a", water: "#153f66", camp: "#42240f" };
export const ICONS: Record<Step | "camp", IconDefinition> = { leaf: faLeaf, sun: faSun, water: faDroplet, wild: faStar, camp: faCampground };
const PALE = "#ecd9b4";
export const INK = "#2f1f12";
/** The wood of every sign with words. */
export const PLAQUE = "#e2c48d";
const FONT = "Georgia, 'Times New Roman', serif";

/** Fine wavy lines, always the same for the same piece of wood. */
function grain(c: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  c.lineWidth = h * 0.006;
  for (let i = 0; i < 26; ++i) {
    const y = ((i + ((seed * 7 + i * 13) % 10) / 10) / 26) * h;
    const wave = h * 0.02 * Math.sin(seed + i * 1.7);
    c.strokeStyle = i % 3 === 0 ? "rgba(40,20,5,.2)" : "rgba(40,20,5,.1)";
    c.beginPath();
    c.moveTo(0, y);
    c.bezierCurveTo(w * 0.3, y + wave * 2, w * 0.7, y - wave * 2, w, y + wave);
    c.stroke();
  }
}

/** An icon cut into something: light catches its lower edge. */
function carve(c: CanvasRenderingContext2D, icon: IconDefinition, x: number, y: number, size: number, dark: string) {
  const depth = size * 0.035;
  printIcon(c, icon, { x: x + depth * 0.4, y: y + depth, size, color: "rgba(255,245,215,.6)" });
  printIcon(c, icon, { x, y, size, color: dark });
}

function hexPath(c: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  c.beginPath();
  for (let i = 0; i < 6; ++i) c.lineTo(x + Math.cos((i * Math.PI) / 3) * radius, y + Math.sin((i * Math.PI) / 3) * radius);
  c.closePath();
}

const seedOf = (id: string) => [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7);

/** The top of a tile. Frozen tiles hurt when the next calamity happens. */
export const tileFace = (id: string, kind: Kind, frozen: boolean): Face => ({
  key: `jubilee tile ${id} ${frozen}`,
  pixels: 384,
  draw: (c, w, h) => {
    c.fillStyle = WOOD[kind];
    c.fillRect(0, 0, w, h);
    grain(c, w, h, seedOf(id));
    c.lineWidth = w * 0.014;
    for (const [shift, color] of [[w * 0.008, "rgba(255,245,215,.5)"], [0, CARVED[kind]]] as const) {
      c.strokeStyle = color;
      hexPath(c, w / 2, h / 2 + shift, w * 0.42);
      c.stroke();
    }
    carve(c, ICONS[kind], w / 2, h / 2, w * 0.36, CARVED[kind]);
    if (!frozen) return;
    c.fillStyle = "rgba(225,240,255,.62)";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#b3231d";
    c.lineWidth = w * 0.05;
    hexPath(c, w / 2, h / 2, w * 0.45);
    c.stroke();
    printIcon(c, faSkullCrossbones, { x: w / 2, y: h * 0.8, size: w * 0.17, color: "#9c1c17" });
  },
});

export const nameOf = (id: string) => {
  const { power, color } = cardOf(id);
  return power?.name ?? `Wild ${color}`;
};

const POWER_ICONS: Record<string, IconDefinition> = {
  fountain: faHeart, growth: faSeedling, reap: faWheatAwn, rainbows: faRainbow, irradiate: faRadiation,
  "clear-skies": faEye, laminar: faWind, rejuvenate: faRotate, sands: faArrowsLeftRight,
};

const LOCKED = { strip: "#6f6a62", step: "#a39d92", paper: "#c9c4bb", line: "#8b857a", ink: "#57524a" };
/** At the bottom of a box that cannot be used now. */
function printLocked(c: CanvasRenderingContext2D, text: string, w: number, h: number) {
  printIcon(c, faLock, { x: w * 0.42, y: h * 0.905, size: h * 0.06, color: LOCKED.ink });
  printText(c, text, { x: w * 0.69, y: h * 0.905, size: h * 0.055, maxWidth: w * 0.44, color: LOCKED.ink, font: "system-ui, sans-serif" });
}

/** The four steps go down the left edge, which stays in view when other cards cover the rest. A locked card cannot be used at all. */
export const cardFace = (id: string, { lesser, greater }: Idols, locked = false): Face => ({
  key: `jubilee card ${id} ${lesser} ${greater} ${locked}`,
  pixels: 560,
  draw: (c, w, h) => {
    const { steps, color, power } = cardOf(id);
    c.fillStyle = locked ? LOCKED.paper : PALE;
    c.fillRect(0, 0, w, h);
    c.fillStyle = locked ? LOCKED.strip : CARVED[color];
    c.fillRect(0, 0, w * 0.29, h);
    steps.forEach((step, i) => {
      const [x, y] = [w * 0.145, h * (0.125 + i * 0.222)];
      const wild = step === "wild";
      c.fillStyle = wild ? "#f4ead2" : locked ? LOCKED.step : WOOD[step];
      hexPath(c, x, y, w * 0.125);
      c.fill();
      // The lock is where it can be seen in a hand full of cards.
      if (wild && locked) printIcon(c, faLock, { x, y, size: w * 0.14, color: "#b3231d" });
      else printIcon(c, ICONS[step], { x, y, size: w * 0.125, color: wild ? "#7a2f8f" : locked ? LOCKED.ink : CARVED[step] });
      // The walk has to end here. The flag is on the side that stays in view when other cards cover the rest.
      if (i === steps.length - 1 && !lesser) {
        c.save();
        c.translate(w * 0.063, y - w * 0.104);
        c.rotate(-0.26);
        printIcon(c, faFlag, { x: 0, y: 0, size: w * 0.098, color: "#fffaf0" });
        c.restore();
      }
    });
    const middle = w * 0.645;
    if (!power && locked) {
      c.beginPath();
      c.roundRect(w * 0.325, h * 0.035, w * 0.64, h * 0.93, w * 0.04);
      c.strokeStyle = LOCKED.line;
      c.lineWidth = w * 0.012;
      c.setLineDash([w * 0.035, w * 0.025]);
      c.stroke();
      c.setLineDash([]);
      printIcon(c, CALAMITY_ICONS.slope, { x: middle, y: h * 0.25, size: w * 0.3, color: LOCKED.line });
      printParagraph(c, "Slippery Slope: no wildcards for the rest of winter", { x: middle, y: h * 0.45, width: w * 0.58, height: h * 0.38, size: h * 0.068, color: LOCKED.ink });
      printLocked(c, "Card locked", w, h);
      return;
    }
    if (!power) {
      printIcon(c, ICONS.wild, { x: middle, y: h * 0.36, size: w * 0.34, color: "#7a2f8f" });
      printParagraph(c, "One step on any colour", { x: middle, y: h * 0.6, width: w * 0.6, height: h * 0.3, size: h * 0.075, color: INK, font: FONT });
      return;
    }
    printParagraph(c, power.name, { x: middle, y: h * 0.045, width: w * 0.64, height: h * 0.19, size: h * 0.082, color: INK, font: FONT, weight: 700 });
    // The power has a box of its own. Only that is greyed out and locked, as the walk can always be used.
    const [left, top, width, height] = [w * 0.325, h * 0.25, w * 0.64, h * 0.715];
    c.beginPath();
    c.roundRect(left, top, width, height, w * 0.04);
    c.fillStyle = greater ? "#fff6dc" : LOCKED.paper;
    c.fill();
    c.strokeStyle = greater ? CARVED[color] : LOCKED.line;
    c.lineWidth = w * 0.012;
    if (!greater) c.setLineDash([w * 0.035, w * 0.025]);
    c.stroke();
    c.setLineDash([]);
    printIcon(c, POWER_ICONS[id]!, { x: middle, y: h * 0.35, size: w * 0.22, color: greater ? CARVED[color] : LOCKED.line });
    printParagraph(c, power.text, { x: middle, y: h * 0.455, width: width * 0.9, height: h * (greater ? 0.48 : 0.37), size: h * 0.06, color: greater ? INK : LOCKED.ink });
    if (!greater) printLocked(c, "Power locked", w, h);
  },
});

/** Marks an empty place for cards. */
export const SLOT: Face = {
  key: "jubilee slot",
  draw: (c, w, h) => {
    c.fillStyle = "#2b2018";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#b39a72";
    c.lineWidth = w * 0.025;
    c.setLineDash([w * 0.07, w * 0.05]);
    c.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
    c.setLineDash([]);
  },
};

export const CARD_BACK: Face = {
  key: "jubilee back",
  draw: (c, w, h) => {
    c.fillStyle = "#6b4226";
    c.fillRect(0, 0, w, h);
    carve(c, faCampground, w / 2, h / 2, w * 0.5, "#331a0a");
  },
};

const CALAMITY_ICONS: Record<CalamityId, IconDefinition> = {
  advance: faLocust, wings: faWind, appetite: faUtensils, infestation: faCampground, everlasting: faSun,
  blizzard: faSnowflake, avalanche: faHillAvalanche, tornado: faTornado, hurricane: faHurricane, silent: faMoon,
  slope: faPersonFallingBurst, home: faIgloo, toxic: faSkullCrossbones,
};
const SEASONAL = { summer: { dark: "#7c2d12", light: "#ffd9a8" }, winter: { dark: "#1f3f63", light: "#dcebf8" } };

export const calamityFace = (id: CalamityId, season: "summer" | "winter", direction: number | null, tile: Color | null): Face => ({
  key: `jubilee calamity ${id} ${direction} ${tile}`,
  pixels: 560,
  draw: (c, w, h) => {
    const { dark, light } = SEASONAL[season];
    const { name, text } = calamityOf(id);
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
    c.fillStyle = dark;
    c.fillRect(0, 0, w, h * 0.23);
    printParagraph(c, name, { x: w / 2, y: h * 0.035, width: w * 0.9, height: h * 0.18, size: h * 0.08, color: "#fff", font: FONT, weight: 700 });
    const rolled = direction !== null || tile !== null;
    printIcon(c, CALAMITY_ICONS[id], { x: w * (rolled ? 0.29 : 0.5), y: h * 0.42, size: w * 0.36, color: dark });
    if (direction !== null) printIcon(c, faArrowUp, { x: w * 0.7, y: h * 0.42, size: w * 0.38, color: "#b3231d", turn: (direction * Math.PI) / 3 });
    if (tile) {
      c.fillStyle = WOOD[tile];
      hexPath(c, w * 0.7, h * 0.42, w * 0.22);
      c.fill();
      printIcon(c, ICONS[tile], { x: w * 0.7, y: h * 0.42, size: w * 0.22, color: CARVED[tile] });
      if (id === "avalanche") printIcon(c, faBan, { x: w * 0.7, y: h * 0.42, size: w * 0.42, color: "#b3231d" });
    }
    printParagraph(c, text, { x: w / 2, y: h * 0.62, width: w * 0.86, height: h * 0.34, size: h * 0.068, color: INK });
  },
});

export const calamityBack = (season: "summer" | "winter"): Face => ({
  key: `jubilee ${season} back`,
  draw: (c, w, h) => {
    c.fillStyle = SEASONAL[season].dark;
    c.fillRect(0, 0, w, h);
    printIcon(c, season === "summer" ? faSun : faSnowflake, { x: w / 2, y: h / 2, size: w * 0.52, color: SEASONAL[season].light });
  },
});

/** The die for tile types has each one on two sides. */
export const TILE_DIE: Face[] = [0, 1, 2, 3, 4, 5].map((side) => {
  const kind = COLORS[side % 3]!;
  return {
    key: `jubilee die ${kind}`,
    pixels: 128,
    draw: (c, w, h) => {
      c.fillStyle = WOOD[kind];
      c.fillRect(0, 0, w, h);
      printIcon(c, ICONS[kind], { x: w / 2, y: h / 2, size: w * 0.62, color: CARVED[kind] });
    },
  };
});
export const POWER_ICON = faWandMagicSparkles;
