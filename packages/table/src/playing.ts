import { readCard, valueLetter, type Suit } from "@bored/engine";
import { faChessKing, faChessKnight, faChessQueen } from "@fortawesome/free-solid-svg-icons";
import { printIcon, printText, type Draw, type Face } from "./face.js";

/** The fronts and back of ordinary playing cards, for the ids made by `playingCards` in `@bored/engine`. */

/** Every suit has its own colour, so nobody takes a spade for a club. */
const COLORS: Record<Suit, string> = { spades: "#1b2029", hearts: "#c3262f", diamonds: "#2160b4", clubs: "#1d7a45" };
const NO_SUIT = "#6a4a8c";
const COURT = { 11: faChessKnight, 12: faChessQueen, 13: faChessKing };

/** Draws a suit around the middle, one unit tall. */
const SHAPES: Record<Suit, (c: CanvasRenderingContext2D) => void> = {
  hearts: (c) => heart(c),
  spades: (c) => {
    c.save();
    c.translate(0, -0.06);
    c.rotate(Math.PI);
    c.scale(0.94, 0.86);
    heart(c);
    c.restore();
    stalk(c);
  },
  diamonds: (c) => {
    c.beginPath();
    c.moveTo(0, -0.5);
    c.quadraticCurveTo(0.16, -0.2, 0.38, 0);
    c.quadraticCurveTo(0.16, 0.2, 0, 0.5);
    c.quadraticCurveTo(-0.16, 0.2, -0.38, 0);
    c.quadraticCurveTo(-0.16, -0.2, 0, -0.5);
    c.fill();
  },
  clubs: (c) => {
    for (const [x, y] of [[0, -0.25], [-0.235, 0.09], [0.235, 0.09]] as const) {
      c.beginPath();
      c.arc(x, y, 0.225, 0, Math.PI * 2);
      c.fill();
    }
    c.fillRect(-0.1, -0.1, 0.2, 0.25);
    stalk(c);
  },
};

function heart(c: CanvasRenderingContext2D): void {
  c.beginPath();
  c.moveTo(0, 0.48);
  c.bezierCurveTo(-0.14, 0.28, -0.5, 0.1, -0.5, -0.17);
  c.bezierCurveTo(-0.5, -0.52, -0.08, -0.54, 0, -0.24);
  c.bezierCurveTo(0.08, -0.54, 0.5, -0.52, 0.5, -0.17);
  c.bezierCurveTo(0.5, 0.1, 0.14, 0.28, 0, 0.48);
  c.fill();
}

function stalk(c: CanvasRenderingContext2D): void {
  c.beginPath();
  c.moveTo(-0.03, 0);
  c.quadraticCurveTo(-0.02, 0.38, -0.2, 0.48);
  c.lineTo(0.2, 0.48);
  c.quadraticCurveTo(0.02, 0.38, 0.03, 0);
  c.fill();
}

/** Prints a suit with its middle at `x`, `y`. */
export function printSuit(c: CanvasRenderingContext2D, suit: Suit, { x, y, size, color = COLORS[suit] }: { x: number; y: number; size: number; color?: string }): void {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.fillStyle = color;
  SHAPES[suit](c);
  c.restore();
}

/** The front of a playing card, with large corners that can be read on a phone. */
export function playingFace(id: string): Face {
  const { value, suit } = readCard(id);
  const color = suit ? COLORS[suit] : NO_SUIT;
  const letter = valueLetter(value);
  return {
    key: `playing card ${id}`,
    draw: (c, w, h) => {
      c.fillStyle = "#f6f1e4";
      c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(60, 45, 20, .28)";
      c.lineWidth = w * 0.012;
      c.strokeRect(w * 0.035, w * 0.035, w * 0.93, h - w * 0.07);
      const corner = () => {
        printText(c, letter, { x: w * 0.2, y: h * 0.145, size: w * 0.35, maxWidth: w * 0.31, color });
        if (suit) printSuit(c, suit, { x: w * 0.2, y: h * 0.315, size: w * 0.21 });
      };
      corner();
      c.save();
      c.translate(w, h);
      c.rotate(Math.PI);
      corner();
      c.restore();
      const court = COURT[value as 11 | 12 | 13];
      const middle = { x: w * 0.56, y: h * 0.5 };
      if (court) {
        printIcon(c, court, { ...middle, size: w * 0.56, color });
        // Shines through the figure.
        if (suit) printSuit(c, suit, { x: middle.x, y: h * 0.53, size: w * 0.14, color: "#f6f1e4" });
      } else if (suit) printSuit(c, suit, { ...middle, size: w * (value === 14 ? 0.62 : 0.5) });
    },
  };
}

const diamonds = (size: number): Draw => (c, w, h) => {
  const step = w * size;
  for (let y = 0; y * step < h + step; ++y)
    for (let x = 0; x * step < w + step; ++x) {
      c.save();
      c.translate((x + (y % 2) / 2) * step, (y * step) / 1.4);
      c.scale(step * 0.3, step * 0.42);
      c.rotate(Math.PI / 4);
      c.strokeRect(-0.5, -0.5, 1, 1);
      c.restore();
    }
};

/** The back of a playing card, in any two colours. */
export const playingBack = (color = "#26324d", light = "#c9b37a"): Face => ({
  key: `playing back ${color} ${light}`,
  draw: (c, w, h) => {
    c.fillStyle = "#f1ead8";
    c.fillRect(0, 0, w, h);
    const edge = w * 0.075;
    c.save();
    c.beginPath();
    c.rect(edge, edge, w - edge * 2, h - edge * 2);
    c.clip();
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = light;
    c.globalAlpha = 0.6;
    c.lineWidth = 0.09;
    diamonds(0.17)(c, w, h);
    c.globalAlpha = 1;
    c.fillStyle = color;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.2, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = light;
    c.lineWidth = w * 0.018;
    c.stroke();
    SUIT_ROW.forEach((suit, i) => printSuit(c, suit, { x: w / 2 + (i % 2 ? 1 : -1) * w * 0.065, y: h / 2 + (i < 2 ? -1 : 1) * w * 0.07, size: w * 0.1, color: light }));
    c.restore();
    c.strokeStyle = light;
    c.lineWidth = w * 0.014;
    c.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  },
});
const SUIT_ROW = ["spades", "hearts", "diamonds", "clubs"] as const;
