import type { Face, Vec3 } from "@bored/table";
import type { Layout } from "./layout.js";
import { PAINT } from "./look.js";
import { COLORS, LAST_STONE, STONES, type Color } from "./rules.js";
import { dice } from "./scenes.js";

type Canvas = CanvasRenderingContext2D;
type Point = [number, number];
const LINE = "#5a3d22";

/** Old planks, for the table under the map. */
export const planksFace: Face = {
  key: "lostcities planks",
  pixels: 1536,
  draw: (c, w, h) => {
    const next = dice(21);
    const row = w / 15;
    for (let y = 0; y < h; y += row) {
      for (let x = -next(0, w * 0.3); x < w; ) {
        const long = next(w * 0.25, w * 0.5);
        c.fillStyle = `hsl(${next(18, 27)} ${next(30, 40)}% ${next(13, 19)}%)`;
        c.fillRect(x, y, long, row);
        c.save();
        c.beginPath();
        c.rect(x, y, long, row);
        c.clip();
        for (let i = 0; i < 16; ++i) {
          c.strokeStyle = next() < 0.6 ? `rgba(0,0,0,${next(0.08, 0.28)})` : `rgba(255,205,150,${next(0.02, 0.07)})`;
          c.lineWidth = next(0.6, 2.4);
          const at = y + next(0, row);
          c.beginPath();
          c.moveTo(x, at);
          c.bezierCurveTo(x + long * 0.3, at + next(-9, 9), x + long * 0.6, at + next(-9, 9), x + long, at + next(-4, 4));
          c.stroke();
        }
        c.restore();
        c.strokeStyle = "rgba(0,0,0,.6)";
        c.lineWidth = 3;
        c.strokeRect(x, y, long, row);
        c.fillStyle = "rgba(0,0,0,.55)";
        for (const nail of [0.25, 0.75]) {
          c.beginPath();
          c.arc(x + 12, y + row * nail, 3, 0, 7);
          c.fill();
        }
        x += long;
      }
    }
  },
};

/** Little drawings along each path, as mapmakers make them. About one unit big, with the ground at 0. */
const SKETCHES: Record<Color, ((c: Canvas) => void)[]> = {
  blue: [
    (c) => {
      for (const y of [-0.45, -0.2, 0.05]) {
        c.moveTo(-0.5, y);
        c.quadraticCurveTo(-0.25, y - 0.25, 0, y);
        c.quadraticCurveTo(0.25, y + 0.25, 0.5, y);
      }
    },
    (c) => {
      c.moveTo(-0.5, -0.1);
      c.quadraticCurveTo(0, 0.2, 0.5, -0.1);
      c.closePath();
      c.moveTo(0, -0.1);
      c.lineTo(0, -0.8);
      c.quadraticCurveTo(0.5, -0.5, 0.4, -0.2);
      c.lineTo(0, -0.2);
    },
  ],
  yellow: [
    (c) => {
      c.moveTo(-0.6, 0);
      c.lineTo(-0.05, -0.65);
      c.lineTo(0.5, 0);
      c.closePath();
      c.moveTo(-0.05, -0.65);
      c.lineTo(0.15, 0);
    },
    (c) => {
      c.moveTo(-0.6, 0);
      c.quadraticCurveTo(-0.3, -0.45, 0.05, -0.05);
      c.moveTo(-0.1, -0.2);
      c.quadraticCurveTo(0.25, -0.6, 0.6, 0);
    },
  ],
  green: [
    (c) => {
      c.moveTo(0, 0);
      c.lineTo(0, -0.4);
      c.moveTo(0.35, -0.6);
      c.arc(0, -0.6, 0.35, 0, 7);
      c.moveTo(0.4, 0);
      c.lineTo(0.4, -0.2);
      c.moveTo(0.6, -0.32);
      c.arc(0.4, -0.32, 0.2, 0, 7);
    },
    (c) => {
      c.moveTo(0, 0);
      c.quadraticCurveTo(0.1, -0.4, 0, -0.75);
      for (const [x, y] of [[-0.45, -0.6], [0.45, -0.6], [-0.35, -0.95], [0.35, -0.95]] as const) {
        c.moveTo(0, -0.75);
        c.quadraticCurveTo(x * 0.5, y - 0.2, x, y + 0.1);
      }
    },
  ],
  white: [
    (c) => {
      c.moveTo(-0.65, 0);
      c.lineTo(-0.15, -0.8);
      c.lineTo(0.15, -0.3);
      c.lineTo(0.3, -0.5);
      c.lineTo(0.65, 0);
      c.moveTo(-0.33, -0.5);
      c.lineTo(-0.18, -0.4);
      c.lineTo(-0.08, -0.52);
      c.lineTo(0.02, -0.45);
    },
    (c) => {
      for (const y of [-0.85, -0.6, -0.35]) {
        c.moveTo(-0.3 - (y + 0.85) * 0.3, y + 0.35);
        c.lineTo(0, y);
        c.lineTo(0.3 + (y + 0.85) * 0.3, y + 0.35);
      }
      c.moveTo(0, 0);
      c.lineTo(0, -0.1);
    },
  ],
  red: [
    (c) => {
      c.moveTo(-0.6, 0);
      c.lineTo(-0.15, -0.6);
      c.lineTo(0.15, -0.6);
      c.lineTo(0.6, 0);
      c.moveTo(-0.05, -0.7);
      c.quadraticCurveTo(-0.25, -0.9, 0, -1.05);
      c.moveTo(0.08, -0.7);
      c.quadraticCurveTo(0.3, -0.85, 0.15, -1);
    },
    (c) => {
      c.moveTo(-0.5, 0);
      c.lineTo(-0.35, -0.45);
      c.lineTo(-0.1, -0.1);
      c.lineTo(0.1, -0.7);
      c.lineTo(0.35, -0.2);
      c.lineTo(0.5, 0);
    },
  ],
};

function compassRose(c: Canvas, x: number, y: number, size: number) {
  c.save();
  c.translate(x, y);
  for (const [points, long] of [[45, 0.62], [0, 1]] as const) {
    for (let i = 0; i < 4; ++i) {
      c.save();
      c.rotate(((points + i * 90) * Math.PI) / 180);
      for (const side of [-1, 1]) {
        c.fillStyle = side < 0 ? LINE : "#cfa65a";
        c.beginPath();
        c.moveTo(0, -size * long);
        c.lineTo(side * size * 0.15, -size * 0.15);
        c.lineTo(0, 0);
        c.fill();
      }
      c.restore();
    }
  }
  c.strokeStyle = LINE;
  for (const [r, wide] of [[0.72, 0.03], [0.8, 0.012], [0.2, 0.02]] as const) {
    c.lineWidth = size * wide;
    c.beginPath();
    c.arc(0, 0, size * r, 0, 7);
    c.stroke();
  }
  c.restore();
}

/** The whole expedition on one old sheet: five lands, the river that crosses them and a trail through each. */
export function mapFace(layout: Layout): Face {
  const { position, size: [across, deep] } = layout.map;
  return {
    key: `lostcities map ${layout.wide}`,
    pixels: layout.wide ? 2048 : 1600,
    draw: (c, w, h) => {
      const next = dice(33);
      const unit = w / across;
      const at = ([x, , z]: Vec3): Point => [(x - position[0] + across / 2) * unit, (z - position[2] + deep / 2) * unit];
      const wobble = (seed: number, t: number) => Math.sin(t * 2.1 + seed) * 0.5 + Math.sin(t * 5.3 + seed * 2) * 0.3 + Math.sin(t * 13.1 + seed * 3) * 0.2;

      // A torn sheet, with a shadow around it.
      const margin = unit * 0.17;
      const edge = new Path2D();
      const corners: Point[] = [[margin, margin], [w - margin, margin], [w - margin, h - margin], [margin, h - margin]];
      corners.forEach(([x, y], side) => {
        const [tx, ty] = corners[(side + 1) % 4]!;
        const long = Math.hypot(tx - x, ty - y);
        const steps = Math.round(long / (unit * 0.045));
        for (let i = 0; i < steps; ++i) {
          const t = i / steps;
          const tear = (wobble(side * 7 + 1, (t * long) / unit) * 0.045 + next(-0.018, 0.018)) * unit;
          const [px, py] = [x + (tx - x) * t, y + (ty - y) * t];
          edge[side === 0 && i === 0 ? "moveTo" : "lineTo"](side % 2 ? px + tear : px, side % 2 ? py : py + tear);
        }
      });
      edge.closePath();
      c.save();
      c.shadowColor = "rgba(0,0,0,.85)";
      c.shadowBlur = margin * 0.8;
      c.shadowOffsetY = margin * 0.2;
      c.fillStyle = "#e6d2a2";
      c.fill(edge);
      c.restore();
      c.save();
      c.clip(edge);

      // The five lands, running into each other a little.
      const [bandX, bandY] = layout.wide ? [w, layout.pitch * unit] : [layout.pitch * unit, h];
      for (const color of COLORS) {
        const [x, y] = at(layout.stone(color, 1));
        c.save();
        c.globalAlpha = color === "white" ? 0.7 : 0.4;
        c.fillStyle = color === "white" ? "#f7f8f2" : PAINT[color];
        c.beginPath();
        const steps = 90;
        for (const side of [-1, 1]) {
          for (let i = 0; i <= steps; ++i) {
            const t = side < 0 ? i / steps : 1 - i / steps;
            const bend = wobble((COLORS.indexOf(color) + (side > 0 ? 1 : 0)) * 5, t * 12) * unit * 0.1;
            if (layout.wide) c.lineTo(t * w, y + (side * bandY) / 2 + bend);
            else c.lineTo(x + (side * bandX) / 2 + bend, t * h);
          }
        }
        c.fill();
        c.restore();
        c.strokeStyle = "rgba(90,61,34,.5)";
        c.lineWidth = unit * 0.014;
        c.stroke();
      }

      // Height lines, stains and folds.
      c.lineWidth = unit * 0.009;
      for (let i = 0; i < 26; ++i) {
        const [x, y, seed, size] = [next(0, w), next(0, h), next(0, 50), next(0.5, 1.3) * unit];
        c.strokeStyle = "rgba(90,61,34,.24)";
        for (let ring = 1; ring <= 4; ++ring) {
          c.beginPath();
          for (let a = 0; a <= 40; ++a) {
            const angle = (a / 40) * Math.PI * 2;
            const r = (size * ring) / 4 * (1 + 0.24 * Math.sin(angle * 2 + seed) + 0.12 * Math.sin(angle * 3 + seed * 2));
            c.lineTo(x + Math.cos(angle) * r * 1.3, y + Math.sin(angle) * r);
          }
          c.stroke();
        }
      }
      for (let i = 0; i < 60; ++i) {
        const [x, y, r] = [next(0, w), next(0, h), next(0.2, 1.5) * unit];
        const stain = c.createRadialGradient(x, y, 0, x, y, r);
        stain.addColorStop(0, next() < 0.6 ? "rgba(115,72,28,.14)" : "rgba(255,246,214,.2)");
        stain.addColorStop(1, "rgba(115,72,28,0)");
        c.fillStyle = stain;
        c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (const t of [0.25, 0.5, 0.75]) {
        for (const upright of [true, false]) {
          const place = t * (upright ? w : h);
          const fold = upright ? c.createLinearGradient(place - unit * 0.12, 0, place + unit * 0.12, 0) : c.createLinearGradient(0, place - unit * 0.12, 0, place + unit * 0.12);
          fold.addColorStop(0, "rgba(70,40,15,0)");
          fold.addColorStop(0.49, "rgba(70,40,15,.22)");
          fold.addColorStop(0.51, "rgba(255,248,220,.3)");
          fold.addColorStop(1, "rgba(255,248,220,0)");
          c.fillStyle = fold;
          c.fillRect(0, 0, w, h);
        }
      }

      c.globalAlpha = 0.3;
      compassRose(c, ...at(layout.compass), unit * 1.7);
      c.globalAlpha = 1;

      // The river.
      const [from, to] = [at(layout.river(-1)), at(layout.river(1))];
      const bank = (side: number, wide: number) =>
        Array.from({ length: 81 }, (_, i): Point => {
          const t = i / 80;
          const bend = wobble(4, t * 9) * unit * 0.1 + side * wide * unit;
          return [from[0] + (to[0] - from[0]) * t + (layout.wide ? bend : 0), from[1] + (to[1] - from[1]) * t + (layout.wide ? 0 : bend)];
        });
      for (const [wide, color] of [[0.4, "#c9ab6b"], [0.32, "#2c6f8f"], [0.2, "#23587c"]] as const) {
        c.fillStyle = color;
        c.beginPath();
        for (const [x, y] of [...bank(-1, wide), ...bank(1, wide).reverse()]) c.lineTo(x, y);
        c.fill();
      }
      c.strokeStyle = "rgba(225,245,240,.55)";
      c.lineWidth = unit * 0.016;
      c.lineCap = "round";
      for (let i = 0; i < 70; ++i) {
        const [x, y] = bank(1, next(-0.24, 0.24))[Math.floor(next(0, 80))]!;
        c.beginPath();
        c.moveTo(x - unit * 0.05, y);
        c.quadraticCurveTo(x, y - unit * 0.035, x + unit * 0.05, y);
        c.stroke();
      }

      // A trail through each land, with drawings beside it.
      for (const color of COLORS) {
        c.strokeStyle = LINE;
        c.lineWidth = unit * 0.06;
        c.setLineDash([unit * 0.02, unit * 0.13]);
        for (let i = 1; i < LAST_STONE; ++i) {
          const [a, b] = [at(layout.stone(color, i)), at(layout.stone(color, i + 1))];
          c.beginPath();
          c.moveTo(...a);
          c.lineTo(...b);
          c.stroke();
        }
        c.setLineDash([]);
        STONES.forEach((_, i) => {
          const [x, y] = at(layout.sketch(color, i + 1));
          const size = unit * next(0.36, 0.44);
          c.save();
          c.translate(x + next(-0.05, 0.05) * unit, y + size * 0.4);
          c.scale(size, size);
          c.lineWidth = 0.075;
          c.lineCap = c.lineJoin = "round";
          c.strokeStyle = LINE;
          c.fillStyle = "rgba(255,248,225,.35)";
          c.beginPath();
          SKETCHES[color][i % 2]!(c);
          c.fill();
          c.stroke();
          c.restore();
        });
      }

      // Burnt by time.
      for (const [wide, strength] of [[0.7, 0.1], [0.4, 0.14], [0.2, 0.24], [0.08, 0.45]] as const) {
        c.strokeStyle = `rgba(74,38,12,${strength})`;
        c.lineWidth = unit * wide;
        c.stroke(edge);
      }
      c.restore();
    },
  };
}
