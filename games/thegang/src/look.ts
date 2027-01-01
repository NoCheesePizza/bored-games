import { CARD_HEIGHT, CARD_WIDTH, playingBack, printIcon, printParagraph, printText, type Face } from "@bored/table";
import {
  faBolt, faBroom, faCalculator, faCarSide, faDumbbell, faEarListen, faEye, faFan, faFingerprint, faHatWizard, faLaptopCode, faPeopleArrows,
  faPersonRunning, faPersonWalking, faSackDollar, faStopwatch, faUserNinja, faUserSecret, faVideo, faVolumeHigh, type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { CHALLENGES, SPECIALISTS } from "./cards.js";

/** White, yellow, orange and red. */
export const CHIPS = ["#bfbcb2", "#e9b62d", "#e0701f", "#c02a2c"];
/** For a chip that cannot change hands. */
export const DARK_CHIP = "#25272d";
export const PAPER = "#e9dfc6";
export const INK = "#221c18";
export const BACK = playingBack("#23324a", "#d0ae62");

const SANS = "system-ui, sans-serif";
const CHALLENGE_ICONS: Record<number, IconDefinition> = {
  1: faStopwatch, 2: faVolumeHigh, 3: faPersonWalking, 4: faEye, 5: faPersonRunning,
  6: faFan, 7: faBolt, 8: faBroom, 9: faFingerprint, 10: faVideo,
};
const SPECIALIST_ICONS: Record<number, IconDefinition> = {
  1: faEarListen, 2: faCarSide, 3: faSackDollar, 4: faUserSecret, 5: faLaptopCode,
  6: faPeopleArrows, 7: faUserNinja, 8: faCalculator, 9: faHatWizard, 10: faDumbbell,
};
export type Kind = "challenge" | "specialist";
const KINDS = {
  challenge: { cards: CHALLENGES, icons: CHALLENGE_ICONS, color: "#8f2b27", light: "#f0b9a0" },
  specialist: { cards: SPECIALISTS, icons: SPECIALIST_ICONS, color: "#205b59", light: "#a9dccb" },
};
export const jobCard = (kind: Kind, id: number) => KINDS[kind].cards[id]!;

/** A page from the gang's file: a taped photo on top, and what it means below. */
export function jobFace(kind: Kind, id: number): Face {
  const { cards, icons, color, light } = KINDS[kind];
  const { name, text } = cards[id]!;
  return {
    key: `job ${kind} ${id}`,
    pixels: 560,
    draw: (c, w, h) => {
      c.fillStyle = PAPER;
      c.fillRect(0, 0, w, h);
      const photo = { x: w * 0.09, y: h * 0.065, w: w * 0.82, h: h * 0.42 };
      const shade = c.createLinearGradient(0, photo.y, 0, photo.y + photo.h);
      shade.addColorStop(0, color);
      shade.addColorStop(1, "#14161b");
      c.fillStyle = shade;
      c.fillRect(photo.x, photo.y, photo.w, photo.h);
      // A torch beam from the corner.
      const beam = c.createLinearGradient(photo.x, photo.y, photo.x + photo.w, photo.y + photo.h);
      beam.addColorStop(0, "rgba(255, 240, 200, .5)");
      beam.addColorStop(1, "rgba(255, 240, 200, 0)");
      c.fillStyle = beam;
      c.beginPath();
      c.moveTo(photo.x, photo.y);
      c.lineTo(photo.x + photo.w, photo.y + photo.h * 0.35);
      c.lineTo(photo.x + photo.w * 0.6, photo.y + photo.h);
      c.fill();
      const middle = { x: w / 2, y: photo.y + photo.h / 2, size: w * 0.34 };
      printIcon(c, icons[id]!, { ...middle, x: middle.x + w * 0.018, y: middle.y + w * 0.022, color: "rgba(0, 0, 0, .55)" });
      printIcon(c, icons[id]!, { ...middle, color: light });
      c.fillStyle = "rgba(250, 244, 220, .6)";
      for (const [x, turn] of [[0.12, -0.5], [0.88, 0.5]] as const) {
        c.save();
        c.translate(w * x, photo.y + h * 0.01);
        c.rotate(turn);
        c.fillRect(-w * 0.085, -h * 0.016, w * 0.17, h * 0.032);
        c.restore();
      }
      c.fillStyle = color;
      c.fillRect(0, h * 0.515, w, h * 0.105);
      printText(c, name, { x: w / 2, y: h * 0.568, size: h * 0.068, maxWidth: w * 0.9, color: "#fff8e6" });
      printParagraph(c, text, { x: w / 2, y: h * 0.645, width: w * 0.88, height: h * 0.325, size: h * 0.056, color: INK, font: SANS });
    },
  };
}

/** The back of the file. */
export const jobBack = (kind: Kind): Face => ({
  key: `job back ${kind}`,
  draw: (c, w, h) => {
    c.fillStyle = KINDS[kind].color;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = KINDS[kind].light;
    c.lineWidth = w * 0.02;
    c.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
    printIcon(c, kind === "challenge" ? faVideo : faUserSecret, { x: w / 2, y: h / 2, size: w * 0.42, color: KINDS[kind].light });
  },
});

/** Dark boards with a soft worn middle. */
export const deskFace = (wide: boolean, { left, right, far, near }: { left: number; right: number; far: number; near: number }): Face => ({
  key: `gang desk ${wide} ${[left, right, far, near].map((v) => v.toFixed(1)).join()}`,
  pixels: 1400,
  draw: (c, w, h) => {
    const unit = w / (right - left);
    c.fillStyle = "#33231b";
    c.fillRect(0, 0, w, h);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const board = unit * 1.35;
    for (let y = 0, i = 0; y < h; y += board, ++i) {
      c.fillStyle = `rgba(${i % 2 ? "255, 190, 130" : "0, 0, 0"}, ${0.03 + random() * 0.07})`;
      c.fillRect(0, y, w, board);
      for (let k = 0; k < 26; ++k) {
        const at = y + random() * board;
        const from = random() * w;
        const long = w * (0.1 + random() * 0.5);
        c.strokeStyle = `rgba(15, 6, 2, ${0.08 + random() * 0.16})`;
        c.lineWidth = unit * (0.008 + random() * 0.02);
        c.beginPath();
        c.moveTo(from, at);
        c.bezierCurveTo(from + long * 0.3, at + unit * (random() - 0.5) * 0.25, from + long * 0.7, at + unit * (random() - 0.5) * 0.25, from + long, at);
        c.stroke();
      }
      c.fillStyle = "rgba(0, 0, 0, .5)";
      c.fillRect(0, y, w, unit * 0.025);
    }
  },
});

/** The plan of the bank, with a place for every shared card in the colour of the round that brings it. */
export const planFace: Face = {
  key: "gang plan",
  pixels: 1500,
  draw: (c, w, h) => {
    const unit = w / 8.1;
    c.fillStyle = "#1f4468";
    c.beginPath();
    c.roundRect(unit * 0.04, unit * 0.04, w - unit * 0.08, h - unit * 0.08, unit * 0.06);
    c.fill();
    c.save();
    c.clip();
    c.strokeStyle = "rgba(190, 220, 245, .1)";
    c.lineWidth = unit * 0.01;
    for (let i = 0; i * unit * 0.3 < w; ++i) {
      c.beginPath();
      c.moveTo(i * unit * 0.3, 0);
      c.lineTo(i * unit * 0.3, h);
      c.moveTo(0, i * unit * 0.3);
      c.lineTo(w, i * unit * 0.3);
      c.stroke();
    }
    // Folds.
    for (const x of [0.25, 0.5, 0.75]) {
      const fold = c.createLinearGradient(w * x - unit * 0.12, 0, w * x + unit * 0.12, 0);
      fold.addColorStop(0, "rgba(0, 0, 0, 0)");
      fold.addColorStop(0.48, "rgba(0, 0, 0, .22)");
      fold.addColorStop(0.52, "rgba(255, 255, 255, .13)");
      fold.addColorStop(1, "rgba(255, 255, 255, 0)");
      c.fillStyle = fold;
      c.fillRect(0, 0, w, h);
    }
    // Walls and doors around the free chips.
    c.strokeStyle = "rgba(205, 230, 250, .42)";
    c.lineWidth = unit * 0.035;
    const line = (...points: [number, number][]) => {
      c.beginPath();
      points.forEach(([x, y]) => c.lineTo(x * unit, y * unit));
      c.stroke();
    };
    line([0.25, 0.22], [7.85, 0.22], [7.85, 3.38], [0.25, 3.38], [0.25, 0.22]);
    line([0.25, 2.3], [1.3, 2.3]);
    line([2.0, 2.3], [3.5, 2.3]);
    line([4.6, 2.3], [6.1, 2.3]);
    line([6.8, 2.3], [7.85, 2.3]);
    c.lineWidth = unit * 0.02;
    for (const [x, turn] of [[1.3, 0], [3.5, 0], [6.1, 0]] as const) {
      c.beginPath();
      c.arc(x * unit, 2.3 * unit, unit * 0.7, turn, turn + Math.PI / 2);
      c.stroke();
    }
    c.restore();
    for (let i = 0; i < 5; ++i) {
      const x = w / 2 + (i - 2) * 1.46 * unit;
      const y = h / 2 - 0.52 * unit;
      c.fillStyle = "rgba(8, 24, 42, .34)";
      c.strokeStyle = CHIPS[i < 3 ? 1 : i - 1]!;
      c.lineWidth = unit * 0.045;
      c.setLineDash([unit * 0.16, unit * 0.09]);
      c.beginPath();
      c.roundRect(x - (CARD_WIDTH / 2) * unit, y - (CARD_HEIGHT / 2) * unit, CARD_WIDTH * unit, CARD_HEIGHT * unit, unit * 0.1);
      c.fill();
      c.stroke();
    }
    c.setLineDash([]);
  },
};
