import { ACE, readCard, valueLetter, type Suit } from "@bored/engine";
import type { Face } from "./face.js";

/**
 * The fronts and back of ordinary playing cards, for the ids made by `playingCards` in `@bored/engine`.
 * Everything is drawn on a card of 126 by 176, and then stretched to the canvas.
 */
const WIDTH = 126;
const HEIGHT = 176;
const MIDDLE = { x: WIDTH / 2, y: HEIGHT / 2 };
/** Enough to keep the faces of the court sharp when a card is held up close. */
const PIXELS = 504;

interface Look {
  /** Every suit has its own colour, so nobody takes a spade for a club. */
  ink: string;
  pale: string;
  hair: string;
}
const LOOKS: Record<Suit, Look> = {
  spades: { ink: "#1f2633", pale: "#e3e5ea", hair: "#3a2c28" },
  hearts: { ink: "#c22f38", pale: "#f8e0dc", hair: "#a8562a" },
  diamonds: { ink: "#2763b5", pale: "#dde8f6", hair: "#c98f3c" },
  clubs: { ink: "#22784a", pale: "#deeee0", hair: "#5b3a26" },
};
const NO_SUIT: Look = { ink: "#6a4a8c", pale: "#ebe3f3", hair: "#4a3a3a" };
const GOLD = "#e0ac45";
const SKIN = "#f3d3b0";
const LINE = "#2a2420";
const PAPER = "#fbf7ec";
const FONT = "'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif";

type Canvas = CanvasRenderingContext2D;
interface Ink {
  fill?: string;
  line?: string;
  thick?: number;
}

function print(c: Canvas, path: string, { fill, line, thick = 1.1 }: Ink): void {
  const shape = new Path2D(path);
  if (fill) {
    c.fillStyle = fill;
    c.fill(shape);
  }
  if (!line) return;
  c.strokeStyle = line;
  c.lineWidth = thick;
  c.lineJoin = c.lineCap = "round";
  c.stroke(shape);
}
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
const box = (x: number, y: number, width: number, height: number, round: number) =>
  `M${x + round} ${y}h${width - round * 2}q${round} 0 ${round} ${round}v${height - round * 2}q0 ${round} ${-round} ${round}h${round * 2 - width}q${-round} 0 ${-round} ${-round}v${round * 2 - height}q0 ${-round} ${round} ${-round}Z`;

/** Each suit around the middle, one unit tall. */
const STALK = "M-.03 0Q-.02 .38-.2 .48L.2 .48Q.02 .38 .03 0Z";
const SHAPES: Record<Suit, string[]> = {
  spades: ["M0-.473C-.132-.301-.47-.146-.47 .086C-.47 .387-.075 .404 0 .146C.075 .404 .47 .387 .47 .086C.47-.146 .132-.301 0-.473Z", STALK],
  hearts: ["M0 .48C-.14 .28-.5 .1-.5-.17C-.5-.52-.08-.54 0-.24C.08-.54 .5-.52 .5-.17C.5 .1 .14 .28 0 .48Z"],
  diamonds: ["M0-.5Q.16-.2 .38 0Q.16 .2 0 .5Q-.16 .2-.38 0Q-.16-.2 0-.5Z"],
  clubs: [dot(0, -0.25, 0.225), dot(-0.235, 0.09, 0.225), dot(0.235, 0.09, 0.225), "M-.1-.1h.2v.25h-.2Z", STALK],
};

/** Prints a suit with its middle at `x`, `y`. */
export function printSuit(
  c: Canvas,
  suit: Suit,
  { x, y, size, color = LOOKS[suit].ink, turned = false }: { x: number; y: number; size: number; color?: string; /** Upside down. */ turned?: boolean },
): void {
  c.save();
  c.translate(x, y);
  c.scale(turned ? -size : size, turned ? -size : size);
  for (const shape of SHAPES[suit]) print(c, shape, { fill: color });
  c.restore();
}

/** Where the suits of a number card go: how far across, and how far down from 0 to 1. */
const pairs = (...rows: number[]) => rows.flatMap((y) => [[44, y], [82, y]] as const);
const between = (...rows: number[]) => rows.map((y) => [MIDDLE.x, y] as const);
const SPOTS: Record<number, (readonly [x: number, down: number])[]> = {
  2: between(0, 1),
  3: between(0, 0.5, 1),
  4: pairs(0, 1),
  5: [...pairs(0, 1), ...between(0.5)],
  6: pairs(0, 0.5, 1),
  7: [...pairs(0, 0.5, 1), ...between(0.25)],
  8: [...pairs(0, 0.5, 1), ...between(0.25, 0.75)],
  9: [...pairs(0, 1 / 3, 2 / 3, 1), ...between(0.5)],
  10: [...pairs(0, 1 / 3, 2 / 3, 1), ...between(1 / 6, 5 / 6)],
};

/** The same again upside down, so that a card can be read from both ends. */
function bothEnds(c: Canvas, draw: () => void): void {
  draw();
  c.save();
  c.translate(WIDTH, HEIGHT);
  c.rotate(Math.PI);
  draw();
  c.restore();
}

const BODY = "M33 90Q34 70 52 66L74 66Q92 70 93 90Z";

function face(c: Canvas): void {
  print(c, dot(63, 52, 10.5), { fill: SKIN, line: LINE });
  for (const x of [59, 67]) print(c, dot(x, 51.5, 1.1), { fill: LINE });
}
const smile = (c: Canvas) => print(c, "M60 57Q63 59.4 66 57", { line: LINE });

/** From the head down to the middle of the card. */
const COURT: Record<number, (c: Canvas, look: Look) => void> = {
  11: (c, { ink, hair }) => {
    print(c, "M50 44H76V62Q76 66 72 66H54Q50 66 50 62Z", { fill: hair, line: LINE });
    print(c, BODY, { fill: ink, line: LINE });
    print(c, "M51 66L63 78L75 66L70 63H56Z", { fill: PAPER, line: LINE });
    print(c, "M63 78V90", { line: LINE });
    face(c);
    smile(c);
    print(c, "M51.5 48Q57 47 63 44Q69 47 74.5 48L75 42H51Z", { fill: hair, line: LINE });
    print(c, "M47 43Q48 31 62 31Q78 31 79 43Q63 38 47 43Z", { fill: ink, line: LINE });
    print(c, "M74 35Q80 24 89 27Q88 36 77 39Z", { fill: GOLD, line: LINE });
    print(c, "M76 37L86 29", { line: LINE });
  },
  12: (c, { ink, hair }) => {
    print(c, "M63 37Q46 37 47 56Q47 68 42 74L84 74Q79 68 79 56Q80 37 63 37Z", { fill: hair, line: LINE });
    print(c, BODY, { fill: ink, line: LINE });
    print(c, "M53 66Q63 82 73 66Z", { fill: SKIN, line: LINE });
    print(c, "M53 67Q63 84 73 67", { line: GOLD, thick: 2.4 });
    print(c, dot(63, 77, 2.6), { fill: GOLD, line: LINE });
    face(c);
    smile(c);
    print(c, "M52.5 50Q55 43 63 42Q71 43 73.5 50Q76 38 63 37Q50 38 52.5 50Z", { fill: hair, line: LINE });
    print(c, "M52 40Q51 34 50 31L57.5 35L63 27L68.5 35L76 31Q75 34 74 40Q63 35.5 52 40Z", { fill: GOLD, line: LINE });
  },
  13: (c, { ink, hair }) => {
    print(c, BODY, { fill: ink, line: LINE });
    print(c, "M49 90L52 66L74 66L77 90Z", { fill: PAPER, line: LINE });
    for (const [x, y] of [[57, 81], [69, 81], [63, 85]] as const) print(c, dot(x, y, 1.3), { fill: ink });
    face(c);
    print(c, "M52.3 51Q51 72 63 76Q75 72 73.7 51Q71 57 67 56Q63 54 59 56Q55 57 52.3 51Z", { fill: hair, line: LINE });
    print(c, "M60.5 60Q63 62 65.5 60", { line: SKIN, thick: 1.3 });
    print(c, "M50.5 44L48 28L56 35L63 25L70 35L78 28L75.5 44Z", { fill: GOLD, line: LINE });
    print(c, "M51 40H75", { line: LINE });
    print(c, dot(63, 35.5, 1.9), { fill: ink });
  },
};

/** The figure in its frame, twice, with a gold band where the two meet. */
function printCourt(c: Canvas, value: number, suit: Suit | null, look: Look): void {
  const frame = box(33, 20, 60, 136, 4);
  print(c, frame, { fill: look.pale });
  bothEnds(c, () => {
    c.save();
    c.beginPath();
    c.rect(33, 20, 60, 68);
    c.clip();
    COURT[value]!(c, look);
    c.restore();
    if (suit) printSuit(c, suit, { x: 40.5, y: 29.5, size: 10 });
  });
  print(c, "M33 85.5h60v5h-60Z", { fill: GOLD, line: LINE, thick: 0.8 });
  print(c, frame, { line: look.ink, thick: 1.5 });
}

/** The value in the corner, squeezed to fit whatever font the device has. */
function printCorner(c: Canvas, value: number, suit: Suit | null, ink: string): void {
  const text = valueLetter(value);
  c.save();
  c.translate(17, 31);
  c.font = `700 33px ${FONT}`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = ink;
  c.scale(Math.min(1, 28 / c.measureText(text).width), 1);
  c.fillText(text, 0, 0);
  c.restore();
  // The tails of J and Q reach lower.
  if (suit) printSuit(c, suit, { x: 17, y: value === 11 || value === 12 ? 51 : 46, size: 18 });
}

/** The front of a playing card, with large corners that can be read on a phone. */
export function playingFace(id: string): Face {
  const { value, suit } = readCard(id);
  const look = suit ? LOOKS[suit] : NO_SUIT;
  return {
    key: `playing card ${id}`,
    pixels: PIXELS,
    draw: (c, w, h) => {
      c.save();
      c.scale(w / WIDTH, h / HEIGHT);
      c.fillStyle = PAPER;
      c.fillRect(0, 0, WIDTH, HEIGHT);
      if (COURT[value]) printCourt(c, value, suit, look);
      else if (value === ACE) {
        print(c, dot(MIDDLE.x, MIDDLE.y, 33), { fill: look.pale });
        print(c, dot(MIDDLE.x, MIDDLE.y, 29.5), { line: GOLD, thick: 1.3 });
        if (suit) printSuit(c, suit, { ...MIDDLE, size: 42 });
      } else if (suit) for (const [x, down] of SPOTS[value]!) printSuit(c, suit, { x, y: 32 + down * 112, size: 20, turned: down > 0.5 });
      bothEnds(c, () => printCorner(c, value, suit, look.ink));
      c.restore();
    },
  };
}

const COLUMNS = 8;
const ROWS = 12;

/** The back of a playing card. The `tiles` are two shades a little lighter than `color`. */
export const playingBack = ({ color = "#23324f", tiles = ["#2a3b5e", "#31446b"], light = GOLD }: { color?: string; tiles?: [string, string]; light?: string } = {}): Face => ({
  key: `playing back ${color} ${tiles.join(" ")} ${light}`,
  pixels: PIXELS,
  draw: (c, w, h) => {
    c.save();
    c.scale(w / WIDTH, h / HEIGHT);
    c.fillStyle = PAPER;
    c.fillRect(0, 0, WIDTH, HEIGHT);
    const frame = box(9, 9, 108, 158, 3);
    print(c, frame, { fill: color });
    const [wide, tall] = [108 / COLUMNS, 158 / ROWS];
    for (let row = 0; row < ROWS; ++row)
      for (let column = 0; column < COLUMNS; ++column) {
        const [x, y] = [9 + (column + 0.5) * wide, 9 + (row + 0.5) * tall];
        print(c, `M${x} ${y - tall / 2}L${x + wide / 2} ${y}L${x} ${y + tall / 2}L${x - wide / 2} ${y}Z`, { fill: tiles[(row + column) % 2]! });
        print(c, dot(x, y, 1.3), { fill: light });
      }
    print(c, frame, { line: light, thick: 1.5 });
    print(c, dot(MIDDLE.x, MIDDLE.y, 25), { fill: color, line: light, thick: 1.5 });
    for (const [suit, x, y] of [["spades", 53, 78], ["hearts", 73, 78], ["diamonds", 53, 98], ["clubs", 73, 98]] as const)
      printSuit(c, suit, { x, y, size: 15, color: light });
    c.restore();
  },
});
