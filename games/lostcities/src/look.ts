import type { Draw, Face } from "@bored/table";
import { printText } from "@bored/table";
import type { Card, Color, Tile } from "./rules.js";

export const PAINT: Record<Color, string> = {
  blue: "#3f83dd",
  yellow: "#e3a72f",
  green: "#3aa565",
  white: "#dcdccf",
  red: "#d34e4a",
};
const DARK: Record<Color, string> = {
  blue: "#17447f",
  yellow: "#7a5200",
  green: "#14603a",
  white: "#55554b",
  red: "#8a2320",
};
export const PARCHMENT = "#efe4c8";
export const INK = "#22312c";
export const BRASS = "#c9a227";

/** A symbol for each path, so colours are never the only way to tell them apart. */
const SYMBOLS: Record<Color, Draw> = {
  blue: (c, w) => {
    for (const y of [-0.22, 0.05, 0.32]) {
      c.beginPath();
      c.moveTo(-w * 0.45, y * w);
      c.bezierCurveTo(-w * 0.2, (y - 0.3) * w, 0, (y + 0.3) * w, w * 0.45, (y - 0.05) * w);
      c.stroke();
    }
  },
  yellow: (c, w) => {
    c.beginPath();
    c.arc(0, 0, w * 0.2, 0, 7);
    c.fill();
    for (let i = 0; i < 8; ++i) {
      const a = (i * Math.PI) / 4;
      c.beginPath();
      c.moveTo(Math.cos(a) * w * 0.29, Math.sin(a) * w * 0.29);
      c.lineTo(Math.cos(a) * w * 0.46, Math.sin(a) * w * 0.46);
      c.stroke();
    }
  },
  green: (c, w) => {
    c.beginPath();
    c.moveTo(0, -w * 0.46);
    c.bezierCurveTo(w * 0.5, -w * 0.15, w * 0.25, w * 0.35, 0, w * 0.4);
    c.bezierCurveTo(-w * 0.25, w * 0.35, -w * 0.5, -w * 0.15, 0, -w * 0.46);
    c.fill();
  },
  white: (c, w) => {
    c.beginPath();
    c.moveTo(-w * 0.48, w * 0.36);
    c.lineTo(-w * 0.12, -w * 0.4);
    c.lineTo(w * 0.1, 0);
    c.lineTo(w * 0.22, -w * 0.18);
    c.lineTo(w * 0.48, w * 0.36);
    c.fill();
  },
  red: (c, w) => {
    c.beginPath();
    c.moveTo(0, -w * 0.48);
    c.bezierCurveTo(w * 0.08, -w * 0.15, w * 0.38, -w * 0.05, w * 0.3, w * 0.22);
    c.bezierCurveTo(w * 0.24, w * 0.5, -w * 0.24, w * 0.5, -w * 0.3, w * 0.22);
    c.bezierCurveTo(-w * 0.34, 0, -w * 0.1, -w * 0.05, 0, -w * 0.48);
    c.fill();
  },
};

function symbol(c: CanvasRenderingContext2D, color: Color, x: number, y: number, size: number, paint: string) {
  c.save();
  c.translate(x, y);
  c.fillStyle = c.strokeStyle = paint;
  c.lineWidth = size * 0.11;
  c.lineCap = "round";
  SYMBOLS[color](c, size, size);
  c.restore();
}

export const cardFace = ({ color, value }: Card): Face => ({
  key: `lostcities card ${color} ${value}`,
  draw: (c, w, h) => {
    c.fillStyle = PARCHMENT;
    c.fillRect(0, 0, w, h);
    c.fillStyle = PAINT[color];
    c.fillRect(0, 0, w, h * 0.3);
    c.fillRect(0, h * 0.93, w, h * 0.07);
    // The number is in the corner too, to be readable when other cards cover the rest.
    printText(c, `${value}`, { x: w * 0.22, y: h * 0.155, size: h * 0.23, maxWidth: w * 0.36, color: "#14201c" });
    symbol(c, color, w * 0.76, h * 0.15, w * 0.24, DARK[color]);
    printText(c, `${value}`, { x: w / 2, y: h * 0.61, size: h * 0.42, maxWidth: w * 0.8, color: INK });
  },
});

/** Marks a place for cards. Paths are bright and discard piles are dull, so they cannot be mixed up. */
export const slotFace = (color: Color, use: "PLAY" | "DISCARD"): Face => ({
  key: `lostcities slot ${color} ${use}`,
  draw: (c, w, h) => {
    const play = use === "PLAY";
    c.fillStyle = play ? PAINT[color] : "#1a2422";
    c.fillRect(0, 0, w, h);
    c.strokeStyle = play ? PARCHMENT : "#5b6b66";
    c.lineWidth = w * 0.03;
    c.setLineDash([w * 0.08, w * 0.05]);
    c.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
    c.setLineDash([]);
    symbol(c, color, w / 2, h * 0.38, w * (play ? 0.5 : 0.34), play ? DARK[color] : PAINT[color]);
    printText(c, use, { x: w / 2, y: h * 0.75, size: h * 0.15, maxWidth: w * 0.74, color: play ? "#14201c" : "#aebbb6" });
  },
});

export const stoneFace = (points: number, color: Color): Face => ({
  key: `lostcities stone ${points} ${color}`,
  draw: (c, w, h) => {
    c.fillStyle = points < 0 ? "#b9ad8f" : PARCHMENT;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = PAINT[color];
    c.lineWidth = w * 0.1;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.45, 0, 7);
    c.stroke();
    const text = points < 0 ? `\u2212${-points}` : `${points}`;
    printText(c, text, { x: w / 2, y: h / 2, size: h * 0.44, maxWidth: w * 0.72, color: points < 0 ? "#8a1f1b" : INK });
  },
});

export const crestFace = (color: Color): Face => ({
  key: `lostcities crest ${color}`,
  draw: (c, w, h) => {
    c.fillStyle = PAINT[color];
    c.fillRect(0, 0, w, h);
    symbol(c, color, w / 2, h / 2, Math.min(w, h) * 0.75, DARK[color]);
  },
});

export const tileFace = (tile: Tile): Face => ({
  key: `lostcities tile ${JSON.stringify(tile)}`,
  draw: (c, w, h) => {
    c.fillStyle = { artifact: "#8fc06a", arrow: "#e2b98a", points: "#8fb6e6" }[tile.kind];
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "rgba(0,0,0,.35)";
    c.lineWidth = w * 0.06;
    c.strokeRect(0, 0, w, h);
    if (tile.kind === "points") {
      printText(c, `${tile.value}`, { x: w / 2, y: h / 2, size: h * 0.62, maxWidth: w * 0.8, color: "#14315c" });
    } else if (tile.kind === "arrow") {
      c.fillStyle = "#a3231d";
      c.beginPath();
      c.moveTo(w * 0.5, h * 0.12);
      c.lineTo(w * 0.86, h * 0.52);
      c.lineTo(w * 0.63, h * 0.52);
      c.lineTo(w * 0.63, h * 0.88);
      c.lineTo(w * 0.37, h * 0.88);
      c.lineTo(w * 0.37, h * 0.52);
      c.lineTo(w * 0.14, h * 0.52);
      c.fill();
    } else {
      c.fillStyle = "#1f4a22";
      c.beginPath();
      c.arc(w * 0.5, h * 0.32, w * 0.2, 0, 7);
      c.fill();
      c.fillRect(w * 0.3, h * 0.5, w * 0.4, h * 0.28);
      c.fillRect(w * 0.2, h * 0.8, w * 0.6, h * 0.09);
      c.fillStyle = "#8fc06a";
      c.fillRect(w * 0.4, h * 0.27, w * 0.07, h * 0.07);
      c.fillRect(w * 0.53, h * 0.27, w * 0.07, h * 0.07);
    }
  },
});

export const coinFace = (value: number): Face => ({
  key: `lostcities coin ${value}`,
  draw: (c, w, h) => {
    c.fillStyle = "#e8c25a";
    c.fillRect(0, 0, w, h);
    printText(c, `${value}`, { x: w / 2, y: h / 2, size: h * 0.55, maxWidth: w * 0.7, color: "#3a2c06" });
  },
});
