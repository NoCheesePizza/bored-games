import { seededRandom } from "@bored/engine";
import { printIcon, printParagraph, printText, type Face } from "@bored/table";
import {
  faAnchor, faCity, faCubes, faGem, faHatCowboy, faHouse, faLandmark, faPeopleGroup, faRoad, faSackDollar, faScroll, faShieldHalved, faStar, faTree, faTrowelBricks,
  faWheatAwn, faCloud, type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { chances, GOODS, type Good, type Harbour, type Land } from "./map.js";
import { COSTS, type Card } from "./rules.js";
import type { Plate } from "./layout.js";

const SANS = "system-ui, sans-serif";
export const PAPER = "#f1e5c8";
export const INK = "#33241a";

/** Of each good: what it looks like on a card, and its sign. */
export const GOOD_LOOK: Record<Good, { icon: IconDefinition; color: string; dark: string; bright: string }> = {
  timber: { icon: faTree, color: "#4f8a4a", dark: "#1f4424", bright: "#8fd08a" },
  clay: { icon: faCubes, color: "#c0643c", dark: "#5f2712", bright: "#f09a72" },
  wool: { icon: faCloud, color: "#f3d3e1", dark: "#7d4361", bright: "#ffdcea" },
  grain: { icon: faWheatAwn, color: "#e6b53e", dark: "#6b4604", bright: "#f5d172" },
  stone: { icon: faGem, color: "#8e99aa", dark: "#323c4c", bright: "#c3cedf" },
};
export const LAND: Record<Land, { ground: string; spots: [string, string]; side: string }> = {
  timber: { ground: "#43713b", spots: ["#386231", "#4f8045"], side: "#2f5130" },
  clay: { ground: "#b9683f", spots: ["#a65933", "#c97a50"], side: "#874526" },
  wool: { ground: "#f0cfe2", spots: ["#e4b5d0", "#fbe8f4"], side: "#b98ba6" },
  grain: { ground: "#ddb045", spots: ["#cf9f34", "#e9c262"], side: "#a67c22" },
  stone: { ground: "#87909d", spots: ["#78818f", "#98a1ae"], side: "#5f6773" },
  barren: { ground: "#dcc690", spots: ["#cfb77e", "#e8d6a8"], side: "#b09a66" },
};

/** Ground with soft patches, always the same for the same tile. */
export const groundFace = (land: Land, seed: number): Face => ({
  key: `hexholm ground ${land} ${seed}`,
  pixels: 256,
  draw: (c, w, h) => {
    const random = seededRandom(seed * 7 + 1);
    const { ground, spots } = LAND[land];
    c.fillStyle = ground;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; ++i) {
      c.globalAlpha = 0.3;
      c.fillStyle = spots[i % 2]!;
      c.beginPath();
      c.ellipse(random.int(w), random.int(Math.round(h)), 8 + random.int(26), 5 + random.int(14), random.int(300) / 100, 0, Math.PI * 2);
      c.fill();
    }
    if (land === "grain") {
      c.globalAlpha = 0.28;
      c.strokeStyle = "#a87818";
      c.lineWidth = 3;
      for (let y = -w; y < h + w; y += 13) {
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(w, y + (seed % 2 ? w * 0.35 : -w * 0.35));
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  },
});

const RED = "#b3261e";
/** A number, with a dot for each of the 36 throws that bring it. */
export const numberFace = (number: number): Face => ({
  key: `hexholm number ${number}`,
  pixels: 192,
  draw: (c, w, h) => {
    const busy = chances(number) === 5;
    c.fillStyle = PAPER;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = busy ? RED : "#b59d6c";
    c.lineWidth = w * 0.035;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.455, 0, Math.PI * 2);
    c.stroke();
    printText(c, `${number}`, { x: w / 2, y: h * 0.43, size: h * 0.56, maxWidth: w * 0.74, color: busy ? RED : INK });
    c.fillStyle = busy ? RED : INK;
    const count = chances(number);
    for (let i = 0; i < count; ++i) {
      c.beginPath();
      c.arc(w / 2 + (i - (count - 1) / 2) * w * 0.095, h * 0.8, w * 0.035, 0, Math.PI * 2);
      c.fill();
    }
  },
});

/** What a harbour takes for one of anything. */
export const portFace = (harbour: Harbour): Face => ({
  key: `hexholm port ${harbour}`,
  pixels: 192,
  draw: (c, w, h) => {
    const look = harbour === "any" ? null : GOOD_LOOK[harbour];
    c.fillStyle = look?.color ?? "#f4ecd8";
    c.fillRect(0, 0, w, h);
    const ink = look?.dark ?? "#26445a";
    printIcon(c, look?.icon ?? faAnchor, { x: w / 2, y: h * 0.34, size: w * 0.4, color: ink });
    printText(c, harbour === "any" ? "3:1" : "2:1", { x: w / 2, y: h * 0.73, size: h * 0.31, maxWidth: w * 0.7, color: ink });
  },
});

// ---- Cards

function frame(c: CanvasRenderingContext2D, w: number, h: number, paper: string, line: string) {
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = line;
  c.lineWidth = w * 0.02;
  c.beginPath();
  c.roundRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1, w * 0.05);
  c.stroke();
}

export const NAMES: Record<Good, string> = { timber: "Timber", clay: "Clay", wool: "Wool", grain: "Grain", stone: "Stone" };

/** A little landscape in the colours of the good, with its sign in the sky. */
export const goodFace = (good: Good): Face => ({
  key: `hexholm good ${good}`,
  pixels: 420,
  draw: (c, w, h) => {
    const { icon, color, dark } = GOOD_LOOK[good];
    const random = seededRandom(GOODS.indexOf(good) + 5);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, w, h);
    c.save();
    c.beginPath();
    c.roundRect(w * 0.07, w * 0.07, w * 0.86, h * 0.76, w * 0.05);
    c.clip();
    const sky = c.createLinearGradient(0, 0, 0, h * 0.8);
    sky.addColorStop(0, "#9fc7d6");
    sky.addColorStop(1, "#f2e3b8");
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    // Hills, each a little nearer and darker.
    for (let layer = 0; layer < 3; ++layer) {
      const y = h * (0.5 + layer * 0.11);
      c.fillStyle = layer === 2 ? dark : color;
      c.globalAlpha = [0.5, 0.85, 0.9][layer]!;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 24) c.lineTo(x, y + Math.sin((x / w) * (4 + layer) + layer * 2 + GOODS.indexOf(good)) * h * 0.035 + (good === "stone" ? random.int(20) : 0));
      c.lineTo(w, h);
      c.fill();
    }
    c.globalAlpha = 1;
    c.restore();
    c.fillStyle = PAPER;
    c.beginPath();
    c.arc(w / 2, h * 0.42, w * 0.285, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = dark;
    c.lineWidth = w * 0.014;
    c.stroke();
    printIcon(c, icon, { x: w / 2, y: h * 0.42, size: w * 0.34, color: good === "wool" ? "#d98fb0" : color });
    for (const [x, y] of [[0.17, 0.125], [0.83, 0.125]] as const) printIcon(c, icon, { x: w * x, y: h * y, size: w * 0.13, color: dark });
    printText(c, NAMES[good], { x: w / 2, y: h * 0.9, size: h * 0.088, maxWidth: w * 0.8, color: INK });
  },
});

const back = (key: string, base: string, line: string, icon: IconDefinition): Face => ({
  key: `hexholm back ${key}`,
  draw: (c, w, h) => {
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = line;
    c.globalAlpha = 0.35;
    c.lineWidth = w * 0.012;
    const r = w * 0.11;
    for (let row = -1; row * r * 0.87 * 2 < h + r * 2; ++row) {
      for (let col = -1; col * r * 1.5 < w + r; ++col) {
        const [x, y] = [col * r * 1.5, (row + (col % 2 ? 0.5 : 0)) * r * Math.sqrt(3)];
        c.beginPath();
        for (let k = 0; k < 6; ++k) c.lineTo(x + Math.cos((k * Math.PI) / 3) * r, y + Math.sin((k * Math.PI) / 3) * r);
        c.closePath();
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    c.fillStyle = base;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.27, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = w * 0.025;
    c.stroke();
    printIcon(c, icon, { x: w / 2, y: h / 2, size: w * 0.28, color: line });
    c.strokeRect(w * 0.055, w * 0.055, w * 0.89, h - w * 0.11);
  },
});
export const GOODS_BACK = back("goods", "#2c5a66", "#e8cf94", faSackDollar);
export const CARD_BACK = back("cards", "#5a2c4c", "#ecc98a", faScroll);

export const CARD_LOOK: Record<Card, { name: string; icon: IconDefinition; color: string; text: string }> = {
  guard: { name: "Guard", icon: faShieldHalved, color: "#8c3b32", text: "Chase the bandit to another tile, and steal a card from someone there." },
  crew: { name: "Road Crew", icon: faTrowelBricks, color: "#8a6a2d", text: "Build two roads for free." },
  harvest: { name: "Good Harvest", icon: faWheatAwn, color: "#5f7d2e", text: "Take any two goods from the supply." },
  collector: { name: "Tax Collector", icon: faHatCowboy, color: "#4a4f8c", text: "Name a good. Everyone gives you all they have of it." },
  landmark: { name: "Landmark", icon: faLandmark, color: "#2f7772", text: "1 point, which stays a secret until you win." },
};
export const cardFace = (card: Card, waits = false): Face => ({
  key: `hexholm card ${card} ${waits}`,
  pixels: 480,
  draw: (c, w, h) => {
    const { name, icon, color, text } = CARD_LOOK[card];
    frame(c, w, h, waits ? "#cfc8b8" : PAPER, color);
    c.fillStyle = color;
    c.globalAlpha = waits ? 0.55 : 1;
    c.beginPath();
    c.roundRect(w * 0.09, w * 0.09, w * 0.82, h * 0.43, w * 0.04);
    c.fill();
    printIcon(c, icon, { x: w / 2, y: h * 0.28, size: w * 0.42, color: PAPER });
    c.globalAlpha = 1;
    printText(c, name, { x: w / 2, y: h * 0.575, size: h * 0.075, maxWidth: w * 0.82, color: INK });
    printParagraph(c, text, { x: w / 2, y: h * 0.635, width: w * 0.8, height: h * (waits ? 0.2 : 0.29), size: h * 0.06, color: INK, font: SANS });
    if (waits) printText(c, "From your next turn on", { x: w / 2, y: h * 0.9, size: h * 0.052, maxWidth: w * 0.8, color: "#7a2018", font: SANS });
  },
});

// ---- Things on the docks

export const PLATE_LOOK: Record<Plate, { name: string; icon: IconDefinition }> = {
  road: { name: "Road", icon: faRoad },
  village: { name: "Village", icon: faHouse },
  town: { name: "Town", icon: faCity },
  card: { name: "Card", icon: faScroll },
};
/** A wooden board with what something costs, and how many are left. */
export const plateFace = (plate: Plate, left: number, able: boolean): Face => ({
  key: `hexholm plate ${plate} ${left} ${able}`,
  pixels: 256,
  draw: (c, w, h) => {
    c.fillStyle = able ? "#e9d6a8" : "#a8977a";
    c.fillRect(0, 0, w, h);
    printText(c, PLATE_LOOK[plate].name, { x: w * (plate === "card" ? 0.5 : 0.4), y: h * 0.12, size: h * 0.13, maxWidth: w * 0.62, color: INK });
    if (plate !== "card") {
      c.fillStyle = INK;
      c.beginPath();
      c.arc(w * 0.83, h * 0.125, w * 0.115, 0, Math.PI * 2);
      c.fill();
      printText(c, `${left}`, { x: w * 0.83, y: h * 0.125, size: h * 0.12, maxWidth: w * 0.17, color: PAPER, font: SANS });
    }
    const cost = GOODS.flatMap((good) => Array.from({ length: COSTS[plate][good] }, () => good));
    const pitch = Math.min(0.225, 0.94 / cost.length);
    cost.forEach((good, i) => {
      const x = w * (0.5 + (i - (cost.length - 1) / 2) * pitch);
      c.fillStyle = GOOD_LOOK[good].color;
      c.globalAlpha = able ? 1 : 0.7;
      c.beginPath();
      c.arc(x, h * 0.87, w * pitch * 0.47, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;
      printIcon(c, GOOD_LOOK[good].icon, { x, y: h * 0.87, size: w * pitch * 0.58, color: good === "wool" || good === "grain" ? GOOD_LOOK[good].dark : "#fff8e6" });
    });
  },
});

/** Points, guards and the longest road of somebody, in one line. */
export const statsFace = (points: number, guards: number, road: number): Face => ({
  key: `hexholm stats ${points} ${guards} ${road}`,
  pixels: 384,
  draw: (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const entries = [[faStar, points, "#f5cd5c"], [faShieldHalved, guards, "#f0a79a"], [faRoad, road, "#d6c7a4"]] as const;
    entries.forEach(([icon, count, color], i) => {
      const x = w * (0.1 + i * 0.335);
      printIcon(c, icon, { x, y: h / 2, size: h * 0.62, color });
      printText(c, `${count}`, { x: x + w * 0.145, y: h / 2, size: h * 0.78, maxWidth: w * 0.16, color: "#f6ecd2", font: SANS });
    });
  },
});
export const AWARDS = {
  road: { name: "Longest road", icon: faRoad, color: "#b0762c", note: "2 points for the longest road, from 5 in a row. Only a longer one takes it away." },
  guard: { name: "Biggest guard", icon: faPeopleGroup, color: "#8c3b32", note: "2 points for the most guards played, from 3 on. Only somebody with more takes it away." },
} as const;
export const awardFace = (award: keyof typeof AWARDS): Face => ({
  key: `hexholm award ${award}`,
  pixels: 160,
  draw: (c, w, h) => {
    const { icon, color } = AWARDS[award];
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#f5cd5c";
    c.lineWidth = w * 0.05;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.43, 0, Math.PI * 2);
    c.stroke();
    printIcon(c, icon, { x: w / 2, y: h * 0.42, size: w * 0.42, color: "#fff3d2" });
    printText(c, "+2", { x: w / 2, y: h * 0.76, size: h * 0.24, maxWidth: w * 0.5, color: "#f5cd5c", font: SANS });
  },
});
