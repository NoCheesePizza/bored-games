import type { Color } from "./rules.js";

/**
 * The journey down each path, painted as one long picture that starts in the wild on the left and ends at
 * the lost city on the right. Every card is a window onto it. Pictures are 100 units high.
 */
type Canvas = CanvasRenderingContext2D;
const HEIGHT = 100;
/** How much of a card's width shows when the next card lies on top, so that neighbours join up. */
export const STRIP = 0.36;
const HIGHEST = 10;
/** Where the middle of the city is: the middle of the last card. */
const CITY = 293;

/** The same "random" numbers every time, so a scene always looks the same. */
export function dice(seed: number): (from?: number, to?: number) => number {
  let state = seed * 7919 + 1;
  return (from = 0, to = 1) => {
    state = (state * 48271) % 2147483647;
    return from + (state / 2147483647) * (to - from);
  };
}

function sky(c: Canvas, width: number, colors: string[]) {
  const fill = c.createLinearGradient(0, 0, 0, HEIGHT * 0.8);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  c.fillStyle = fill;
  c.fillRect(0, 0, width, HEIGHT);
}

export function glow(c: Canvas, x: number, y: number, radius: number, color: string, strength = 1) {
  const fill = c.createRadialGradient(x, y, 0, x, y, radius);
  fill.addColorStop(0, color);
  fill.addColorStop(1, `${color}00`);
  c.save();
  c.globalAlpha = strength;
  c.fillStyle = fill;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  c.restore();
}

function shape(c: Canvas, color: string, points: [number, number][]) {
  c.fillStyle = color;
  c.beginPath();
  points.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
  c.closePath();
  c.fill();
}

type Ground = (x: number) => number;

/** Rolling hills. */
const soft = (base: number, tall: number, stretch: number, seed: number): Ground => (x) => {
  const t = x / stretch + seed * 13.7;
  return base - tall * (0.5 + 0.28 * Math.sin(t) + 0.16 * Math.sin(t * 2.3 + seed) + 0.06 * Math.sin(t * 5.1));
};
/** Mountains with sharp tops. */
const sharp = (base: number, tall: number, stretch: number, seed: number): Ground => (x) => {
  const peak = (t: number) => 1 - Math.abs((((t % 2) + 2) % 2) - 1);
  const t = x / stretch + seed * 3.3;
  return base - tall * (0.6 * peak(t) + 0.28 * peak(t * 2.17 + seed) + 0.12 * peak(t * 5.3));
};

function land(c: Canvas, width: number, color: string, ground: Ground) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, HEIGHT);
  for (let x = 0; x <= width; x += 0.5) c.lineTo(x, ground(x));
  c.lineTo(width, HEIGHT);
  c.fill();
}

const circle = (c: Canvas, x: number, y: number, r: number) => {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
};

/** Lights left by those who went before, all the way to the city. */
function trail(c: Canvas, ground: Ground, color: string) {
  for (let x = 14; x < CITY - 14; x += 9 - x / 60) {
    const y = ground(x) + 3 + Math.sin(x / 9) * 1.6;
    glow(c, x, y, 3.4, color, 0.75);
    c.fillStyle = "#fffbe6";
    circle(c, x, y, 0.5);
  }
}

function pillar(c: Canvas, x: number, foot: number, tall: number, wide: number, color: string, broken: boolean) {
  c.fillStyle = color;
  c.fillRect(x - wide / 2, foot - tall, wide, tall + 2);
  c.fillRect(x - wide * 0.75, foot - 1, wide * 1.5, 3);
  if (broken) shape(c, color, [[x - wide / 2, foot - tall], [x - wide / 2, foot - tall - 2.5], [x + wide * 0.1, foot - tall - 0.6], [x + wide / 2, foot - tall]]);
  else c.fillRect(x - wide * 0.8, foot - tall - 1.4, wide * 1.6, 1.6);
}

const SCENES: Record<Color, (c: Canvas, width: number) => void> = {
  blue: (c, width) => {
    const next = dice(3);
    sky(c, width, ["#a5ecf0", "#3f9fd6", "#1a5da6", "#0f3d7a"]);
    // Sunlight falling through the water.
    for (let x = -20; x < width; x += next(12, 26)) {
      const beam = c.createLinearGradient(0, 0, 0, 72);
      beam.addColorStop(0, "rgba(235,255,250,.4)");
      beam.addColorStop(1, "rgba(235,255,250,0)");
      c.fillStyle = beam;
      const wide = next(3, 9);
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + wide, 0);
      c.lineTo(x + wide * 2.4 + 22, 75);
      c.lineTo(x + 18, 75);
      c.fill();
    }
    land(c, width, "#1c5fa3", sharp(74, 26, 24, 2));
    const middle = soft(76, 14, 26, 1);
    land(c, width, "#154a86", middle);
    for (const [x, tall] of [[62, 15], [71, 8], [118, 20], [128, 20], [138, 11], [186, 9], [205, 24], [214, 17], [240, 26]] as const) {
      pillar(c, x, middle(x), tall, 3.2, "#2d74b5", tall % 2 === 1 || tall < 10);
    }
    // The temple.
    glow(c, CITY, 46, 36, "#9ffcf0", 0.85);
    shape(c, "#dffcf4", [[CITY - 21, 33], [CITY, 21], [CITY + 21, 33]]);
    shape(c, "#8cd3dc", [[CITY - 14, 31.5], [CITY, 23.6], [CITY + 14, 31.5]]);
    c.fillStyle = "#c4f2ee";
    c.fillRect(CITY - 20, 33, 40, 3);
    c.fillStyle = "#fff7c4";
    c.fillRect(CITY - 16, 36, 32, 26);
    c.fillStyle = "#1a5da6";
    c.fillRect(CITY - 4, 42, 8, 20);
    circle(c, CITY, 42, 4);
    for (let i = 0; i < 6; ++i) pillar(c, CITY - 17.5 + i * 7, 62, 25, 2.8, "#e9fffa", false);
    for (let i = 0; i < 3; ++i) {
      c.fillStyle = ["#c4f2ee", "#92cfdb", "#66aac9"][i]!;
      c.fillRect(CITY - 21 - i * 3, 62 + i * 2.6, 42 + i * 6, 2.8);
    }
    // Fish, bubbles and weeds.
    for (let i = 0; i < 26; ++i) {
      const [x, y, s] = [next(10, 262), next(16, 56), next(0.8, 1.9)];
      c.fillStyle = next() < 0.3 ? "#ffd27a" : "#0f3d7a";
      c.beginPath();
      c.ellipse(x, y, s * 1.7, s * 0.75, 0, 0, 7);
      c.fill();
      shape(c, c.fillStyle, [[x - s * 1.4, y], [x - s * 2.6, y - s * 0.8], [x - s * 2.6, y + s * 0.8]]);
    }
    c.strokeStyle = "rgba(230,255,252,.6)";
    c.lineWidth = 0.35;
    for (let i = 0; i < 90; ++i) {
      c.beginPath();
      c.arc(next(0, width), next(4, 74), next(0.3, 1.3), 0, 7);
      c.stroke();
    }
    trail(c, middle, "#aef6ff");
    const near = soft(86, 9, 17, 4);
    c.lineCap = "round";
    for (let x = 2; x < width; x += next(3, 13)) {
      const tall = next(8, 25) * (Math.abs(x - CITY) < 28 ? 0.35 : 1);
      c.strokeStyle = next() < 0.5 ? "#0b3a5e" : "#0d4f63";
      c.lineWidth = next(0.9, 2);
      c.beginPath();
      c.moveTo(x, near(x) + 2);
      c.bezierCurveTo(x - 4, near(x) - tall * 0.35, x + 4, near(x) - tall * 0.65, x + next(-3, 3), near(x) - tall);
      c.stroke();
    }
    land(c, width, "#0a2c55", near);
  },

  yellow: (c, width) => {
    const next = dice(5);
    sky(c, width, ["#ffeeb0", "#ffd071", "#f7a13c", "#dd6a26"]);
    glow(c, 232, 37, 60, "#fffbe0", 0.8);
    c.fillStyle = "#fffbe2";
    circle(c, 232, 37, 15);
    // Flat-topped rocks far away.
    for (let x = 6; x < 270; x += next(18, 38)) {
      const [wide, tall] = [next(9, 22), next(8, 23)];
      shape(c, "#e2853a", [[x - 3, 70], [x, 68 - tall], [x + wide, 68 - tall], [x + wide + 3, 70]]);
      shape(c, "#cb6d2c", [[x + wide * 0.55, 70], [x + wide * 0.6, 68 - tall], [x + wide, 68 - tall], [x + wide + 3, 70]]);
    }
    land(c, width, "#e9983f", soft(72, 13, 23, 2));
    // Pyramids, the last one the greatest.
    const pyramid = (x: number, foot: number, size: number) => {
      shape(c, "#ffe09a", [[x - size, foot], [x, foot - size * 1.12], [x + size * 0.18, foot]]);
      shape(c, "#b9662a", [[x + size * 0.18, foot], [x, foot - size * 1.12], [x + size, foot]]);
      c.strokeStyle = "rgba(120,60,15,.28)";
      c.lineWidth = 0.35;
      for (let i = 1; i < 9; ++i) {
        const at = foot - (size * 1.12 * i) / 9;
        const half = size * (1 - i / 9);
        c.beginPath();
        c.moveTo(x - half, at);
        c.lineTo(x + half, at);
        c.stroke();
      }
    };
    pyramid(196, 67, 13);
    pyramid(256, 68, 17);
    glow(c, CITY, 34, 40, "#fff2b8", 0.7);
    pyramid(CITY, 71, 35);
    shape(c, "#fffce8", [[CITY - 5.4, 38.6], [CITY, 31.8], [CITY + 5.4, 38.6]]);
    glow(c, CITY - 5, 66, 13, "#fff3a8", 1);
    shape(c, "#5b2c0c", [[CITY - 9.5, 71], [CITY - 8, 60], [CITY - 2, 60], [CITY - 0.5, 71]]);
    shape(c, "#fff0a0", [[CITY - 8, 71], [CITY - 7, 61.8], [CITY - 3, 61.8], [CITY - 2, 71]]);
    const middle = soft(80, 11, 19, 3);
    // Obelisks and lonely arches.
    for (const [x, tall] of [[40, 14], [104, 23], [113, 15], [160, 27], [226, 21]] as const) {
      const foot = middle(x) + 2;
      shape(c, "#a3541d", [[x - 2.2, foot], [x - 1.4, foot - tall], [x, foot - tall - 2.6], [x + 1.4, foot - tall], [x + 2.2, foot]]);
      shape(c, "#7c3b11", [[x, foot], [x, foot - tall - 2.6], [x + 1.4, foot - tall], [x + 2.2, foot]]);
    }
    c.strokeStyle = "#a3541d";
    c.lineWidth = 3.4;
    c.beginPath();
    c.arc(74, middle(74), 9, Math.PI, 0);
    c.stroke();
    land(c, width, "#c56a26", middle);
    trail(c, middle, "#fff0a0");
    const near = soft(90, 9, 25, 5);
    // Cacti.
    c.strokeStyle = "#54280d";
    c.lineCap = c.lineJoin = "round";
    for (const x of [22, 57, 92, 140, 178, 246]) {
      const [foot, tall] = [near(x) + 2, next(13, 21)];
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(x, foot);
      c.lineTo(x, foot - tall);
      c.moveTo(x, foot - tall * 0.35);
      c.lineTo(x + 4, foot - tall * 0.4);
      c.lineTo(x + 4, foot - tall * 0.72);
      c.moveTo(x, foot - tall * 0.5);
      c.lineTo(x - 3.8, foot - tall * 0.54);
      c.lineTo(x - 3.8, foot - tall * 0.8);
      c.stroke();
    }
    land(c, width, "#6d3411", near);
  },

  green: (c, width) => {
    const next = dice(8);
    sky(c, width, ["#eef7b8", "#b4dd8c", "#5fb273", "#2b7d55"]);
    glow(c, 150, 16, 70, "#fdffd8", 0.7);
    const forest = (color: string, foot: number, low: number, high: number, gap: number) => {
      for (let x = -4; x < width; x += next(gap * 0.5, gap * 1.5)) {
        if (Math.abs(x - CITY) < 25) continue;
        const [tall, wide] = [next(low, high), next(5, 9)];
        c.fillStyle = color;
        c.fillRect(x - 0.9, foot - tall, 1.8, tall + 4);
        for (let i = 0; i < 6; ++i) circle(c, x + next(-wide, wide) * 0.8, foot - tall + next(-4, 4), next(3, wide * 0.8));
      }
      c.fillRect(0, foot, width, HEIGHT);
    };
    forest("#83c581", 70, 28, 46, 9);
    c.fillStyle = "rgba(240,255,215,.3)";
    c.fillRect(0, 46, width, 30);
    forest("#47996a", 74, 16, 40, 13);
    // The great tree, with a village in it.
    glow(c, CITY, 36, 46, "#fdffc9", 0.9);
    c.fillStyle = "#22613f";
    for (let i = 0; i < 26; ++i) circle(c, CITY + next(-27, 27), 17 + next(-9, 9), next(6, 11));
    c.fillStyle = "#4a3020";
    c.beginPath();
    c.moveTo(CITY - 17, 80);
    c.bezierCurveTo(CITY - 7, 70, CITY - 7, 50, CITY - 8, 20);
    c.lineTo(CITY + 8, 20);
    c.bezierCurveTo(CITY + 7, 50, CITY + 7, 70, CITY + 17, 80);
    c.fill();
    c.strokeStyle = "#4a3020";
    c.lineCap = "round";
    for (const [x, y] of [[-24, 16], [25, 13], [-15, 6], [14, 6]] as const) {
      c.lineWidth = 3.4;
      c.beginPath();
      c.moveTo(CITY, 38);
      c.quadraticCurveTo(CITY + x * 0.4, 28, CITY + x, y);
      c.stroke();
    }
    c.fillStyle = "#3a8a52";
    for (let i = 0; i < 17; ++i) circle(c, CITY + next(-27, 27), 11 + next(-7, 6), next(4, 8));
    c.fillStyle = "#6db95f";
    for (let i = 0; i < 12; ++i) circle(c, CITY + next(-24, 22), 6 + next(-5, 5), next(2.5, 5));
    const hut = (x: number, y: number, size: number) => {
      c.fillStyle = "#8d5b32";
      c.fillRect(x - size, y - size * 1.3, size * 2, size * 1.3);
      shape(c, "#d9a24b", [[x - size * 1.5, y - size * 1.2], [x, y - size * 2.4], [x + size * 1.5, y - size * 1.2]]);
      glow(c, x, y - size * 0.6, size * 2, "#ffe27a", 0.9);
      c.fillStyle = "#fff2a8";
      c.fillRect(x - size * 0.35, y - size * 0.9, size * 0.7, size * 0.9);
      c.fillStyle = "#6b4325";
      c.fillRect(x - size * 1.7, y, size * 3.4, 1.2);
    };
    hut(CITY - 15, 40, 4.4);
    hut(CITY + 15, 35, 4);
    hut(CITY + 1, 53, 5);
    hut(CITY - 14, 61, 3.4);
    c.strokeStyle = "#e6c98a";
    c.lineWidth = 0.5;
    c.beginPath();
    c.moveTo(CITY - 8, 41);
    c.quadraticCurveTo(CITY, 45, CITY + 8, 36);
    c.stroke();
    // Overgrown stones along the way.
    const middle = soft(81, 8, 21, 2);
    for (const [x, size] of [[52, 8], [126, 11], [198, 9], [243, 12]] as const) {
      const foot = middle(x) + 2;
      for (let i = 0; i < 4; ++i) {
        c.fillStyle = i % 2 ? "#7f9a76" : "#93ad84";
        c.fillRect(x - size + i * size * 0.24, foot - (i + 1) * size * 0.4, (size - i * size * 0.24) * 2, size * 0.42);
      }
      c.fillStyle = "#234b36";
      c.fillRect(x - size * 0.2, foot - size * 0.75, size * 0.4, size * 0.75);
    }
    land(c, width, "#25694a", middle);
    trail(c, middle, "#fbffa0");
    // Vines hanging in front, except before the city.
    for (let x = 1; x < 262; x += next(4, 15)) {
      const long = next(6, 26);
      c.strokeStyle = "#17573a";
      c.lineWidth = 0.8;
      c.beginPath();
      c.moveTo(x, 0);
      c.quadraticCurveTo(x + next(-3, 3), long * 0.6, x + next(-2, 2), long);
      c.stroke();
      c.fillStyle = "#1d6a44";
      for (let y = 2; y < long; y += 2.6) circle(c, x + Math.sin(y) * 1.2, y, 1.1);
    }
    const near = soft(91, 7, 13, 6);
    for (let x = 0; x < width; x += next(4, 9)) {
      c.strokeStyle = "#0d3a27";
      c.lineWidth = 1.1;
      for (let i = -3; i <= 3; ++i) {
        c.beginPath();
        c.moveTo(x, near(x) + 2);
        c.quadraticCurveTo(x + i * 1.8, near(x) - 9 + Math.abs(i), x + i * 3.6, near(x) - 6 + Math.abs(i) * 2.2);
        c.stroke();
      }
    }
    land(c, width, "#0b3323", near);
  },

  white: (c, width) => {
    const next = dice(11);
    sky(c, width, ["#33507c", "#6f97bd", "#bcd5e4", "#f3f8fa"]);
    c.fillStyle = "#ffffff";
    for (let i = 0; i < 120; ++i) circle(c, next(0, width), next(0, 34), next(0.15, 0.5));
    // Northern lights.
    for (let band = 0; band < 3; ++band) {
      for (let x = 0; x < width; x += 0.8) {
        const top = 9 + band * 6 + Math.sin(x / 21 + band * 2) * 6 + Math.sin(x / 8 + band) * 1.6;
        const fill = c.createLinearGradient(0, top, 0, top + 17);
        fill.addColorStop(0, "rgba(150,255,220,0)");
        fill.addColorStop(0.35, `rgba(150,255,220,${0.16 + 0.1 * Math.sin(x / 5 + band)})`);
        fill.addColorStop(1, "rgba(150,200,255,0)");
        c.fillStyle = fill;
        c.fillRect(x, top, 0.85, 17);
      }
    }
    const mountain = (x: number, foot: number, tall: number, wide: number) => {
      shape(c, "#f8fcfe", [[x - wide, foot], [x, foot - tall], [x + wide * 0.2, foot]]);
      shape(c, "#8fabc4", [[x + wide * 0.2, foot], [x, foot - tall], [x + wide, foot]]);
      shape(c, "#c3d6e3", [[x - wide * 0.5, foot], [x - wide * 0.1, foot - tall * 0.6], [x + wide * 0.2, foot]]);
    };
    for (let x = 8; x < width; x += next(15, 27)) mountain(x, 73, next(24, 45), next(14, 23));
    // The ice palace.
    glow(c, CITY, 46, 40, "#d9fbff", 1);
    const spire = (x: number, foot: number, tall: number, wide: number) => {
      shape(c, "#e6faff", [[x - wide, foot], [x - wide, foot - tall * 0.7], [x, foot - tall], [x, foot]]);
      shape(c, "#83c0de", [[x, foot], [x, foot - tall], [x + wide, foot - tall * 0.7], [x + wide, foot]]);
    };
    for (const [x, tall, wide] of [[-22, 27, 3], [22, 30, 3], [-15, 40, 3.6], [15, 37, 3.6], [-8, 50, 4], [8, 53, 4], [0, 62, 5.4]] as const) spire(CITY + x, 72, tall, wide);
    c.fillStyle = "#c9f1fb";
    c.fillRect(CITY - 24, 56, 48, 16);
    for (let x = -24; x < 24; x += 4) c.fillRect(CITY + x, 53.6, 2.2, 3);
    c.fillStyle = "#4b86b0";
    c.fillRect(CITY - 5.4, 60, 10.8, 12);
    circle(c, CITY, 60, 5.4);
    glow(c, CITY, 65, 12, "#fff3bd", 1);
    c.fillStyle = "#fff6cf";
    c.fillRect(CITY - 3.6, 61, 7.2, 11);
    circle(c, CITY, 61, 3.6);
    const middle = soft(81, 10, 24, 1);
    land(c, width, "#dfecf3", middle);
    trail(c, middle, "#ffdf9a");
    const near = soft(91, 9, 20, 3);
    const pine = (x: number, foot: number, tall: number) => {
      for (let i = 0; i < 4; ++i) {
        const [top, half] = [foot - tall + i * tall * 0.22, tall * (0.12 + i * 0.075)];
        shape(c, "#2f5268", [[x - half, top + tall * 0.3], [x, top], [x + half, top + tall * 0.3]]);
        shape(c, "#f4fafc", [[x - half * 0.55, top + tall * 0.165], [x, top], [x + half * 0.4, top + tall * 0.12], [x, top + tall * 0.1]]);
      }
    };
    for (let x = 4; x < 266; x += next(6, 21)) pine(x, near(x) + 2, next(13, 27));
    land(c, width, "#4f6d84", near);
    c.fillStyle = "rgba(255,255,255,.9)";
    for (let i = 0; i < 230; ++i) circle(c, next(0, width), next(0, 90), next(0.2, 0.7));
  },

  red: (c, width) => {
    const next = dice(17);
    sky(c, width, ["#2b0f1c", "#6d1a25", "#c93f26", "#ff9a45"]);
    for (let i = 0; i < 34; ++i) {
      c.fillStyle = `rgba(28,8,16,${next(0.14, 0.34)})`;
      c.beginPath();
      c.ellipse(next(0, width), next(-2, 27), next(12, 32), next(2.5, 6.5), 0, 0, 7);
      c.fill();
    }
    land(c, width, "#96291f", sharp(73, 34, 17, 1));
    // The mountain of fire.
    glow(c, CITY, 22, 44, "#ffb43e", 1);
    c.fillStyle = "rgba(40,12,18,.75)";
    for (let i = 0; i < 16; ++i) circle(c, CITY - 4 + next(-1, 1) * (4 + i * 1.3), 19 - i * 1.5, next(3, 5.5) + i * 0.4);
    c.strokeStyle = "#ffd75e";
    c.lineCap = "round";
    for (let i = -4; i <= 4; ++i) {
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(CITY + i * 0.8, 28);
      c.quadraticCurveTo(CITY + i * 2.6, 8 + Math.abs(i), CITY + i * 4.8, 17 + Math.abs(i) * 3);
      c.stroke();
    }
    shape(c, "#4c1420", [[CITY - 42, 76], [CITY - 9, 29], [CITY - 5, 31], [CITY + 4, 30.4], [CITY + 9, 28.5], [CITY + 42, 76]]);
    shape(c, "#30101a", [[CITY + 3, 76], [CITY + 4, 30.4], [CITY + 9, 28.5], [CITY + 42, 76]]);
    const lava = (points: [number, number][], wide: number) => {
      for (const [color, w] of [["#ff5a1f", wide * 2.4], ["#ffb02e", wide * 1.3], ["#fff0a0", wide * 0.5]] as const) {
        c.strokeStyle = color;
        c.lineWidth = w;
        c.lineJoin = "round";
        c.beginPath();
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.stroke();
      }
    };
    lava([[CITY - 7, 31], [CITY - 11, 42], [CITY - 8, 50], [CITY - 18, 62], [CITY - 20, 75]], 1.1);
    lava([[CITY + 6, 31], [CITY + 9, 44], [CITY + 17, 55], [CITY + 21, 75]], 1);
    // The city at its foot.
    c.fillStyle = "#1d0a12";
    for (const [x, tall, wide] of [[-13, 11, 5], [-7, 17, 5], [8, 14, 5], [13.5, 9, 5]] as const) {
      c.fillRect(CITY + x - wide / 2, 74 - tall, wide, tall + 4);
      shape(c, "#1d0a12", [[CITY + x - wide * 0.7, 74 - tall], [CITY + x, 70 - tall], [CITY + x + wide * 0.7, 74 - tall]]);
    }
    c.fillRect(CITY - 4.6, 58, 9.4, 20);
    glow(c, CITY, 70, 9, "#ffcf5a", 1);
    c.fillStyle = "#ffe690";
    c.fillRect(CITY - 2.4, 66, 4.8, 10);
    circle(c, CITY, 66, 2.4);
    for (const [x, y] of [[-13, 67], [-7, 62], [-7, 67], [8, 64], [8, 69], [13.5, 69]] as const) c.fillRect(CITY + x - 0.7, y, 1.4, 2);
    const middle = sharp(82, 13, 11, 4);
    land(c, width, "#551623", middle);
    trail(c, soft(81, 8, 21, 1), "#ffcf5a");
    for (const x of [34, 96, 150, 212, 252]) {
      glow(c, x, 82, 19, "#ff7a2a", 0.6);
      lava([[x - 3, middle(x - 3) + 1], [x + 1, 79], [x - 2, 86], [x + 5, 95]], 0.9);
    }
    const near = sharp(92, 13, 8, 7);
    land(c, width, "#240a12", near);
    for (let i = 0; i < 150; ++i) {
      c.fillStyle = next() < 0.4 ? "#fff0a0" : "#ff9a3d";
      circle(c, next(0, width), next(6, 90), next(0.2, 0.7));
    }
  },
};

const painted = new Map<string, HTMLCanvasElement>();

/** The whole journey for cards of this size. It is painted once, when the first card needs it. */
function journey(color: Color, card: number, height: number): HTMLCanvasElement {
  const key = `${color} ${height}`;
  const known = painted.get(key);
  if (known) return known;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(card * (1 + HIGHEST * STRIP));
  canvas.height = height;
  const c = canvas.getContext("2d")!;
  const scale = height / HEIGHT;
  c.scale(scale, scale);
  SCENES[color](c, canvas.width / scale);
  painted.set(key, canvas);
  return canvas;
}

/** Paints the part of the journey that belongs to a card, all over it. */
export function paintScene(c: Canvas, width: number, height: number, color: Color, value: number): void {
  c.drawImage(journey(color, width, Math.round(height)), -Math.round(value * STRIP * width), 0);
}
