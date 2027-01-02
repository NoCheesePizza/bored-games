import type { Animal, Kind } from "./rules.js";

type C = CanvasRenderingContext2D;
type Point = [x: number, y: number];

/** Shapes for a picture cut out of paper, in units of its own size. `both` also draws the mirror image. */
function scissors(c: C) {
  const fill = (color: string) => {
    c.fillStyle = color;
    c.fill();
  };
  const oval = (color: string, x: number, y: number, rx: number, ry = rx, turn = 0) => {
    c.beginPath();
    c.ellipse(x, y, rx, ry, turn, 0, 7);
    fill(color);
  };
  const shape = (color: string, ...points: Point[]) => {
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    fill(color);
  };
  const line = (color: string, width: number, ...points: Point[]) => {
    c.beginPath();
    c.moveTo(...points[0]!);
    if (points.length === 3) c.quadraticCurveTo(...points[1]!, ...points[2]!);
    else if (points.length === 4) c.bezierCurveTo(...points[1]!, ...points[2]!, ...points[3]!);
    else for (const point of points) c.lineTo(...point);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = "round";
    c.stroke();
  };
  const both = (draw: () => void) => {
    draw();
    c.save();
    c.scale(-1, 1);
    draw();
    c.restore();
  };
  return { oval, shape, line, both };
}

/** The face of an animal, about `size` from its middle to its edge. `ink` is the paper, and `hole` what shows through it. */
export function paintAnimal(c: C, animal: Animal, size: number, ink: string, hole: string): void {
  c.save();
  c.scale(size, size);
  const { oval, shape, line, both } = scissors(c);
  const eyes = (x: number, y: number, r = 0.1) => both(() => {
    oval(hole, x, y, r * 1.5, r * 1.25);
    oval(ink, x, y, r * 0.7);
  });
  /** A curl, as on every New Year paper-cut. */
  const curl = (x: number, y: number, r: number) => line(hole, 0.045, [x - r, y], [x - r, y - r * 1.5], [x + r, y - r * 1.5], [x + r * 0.5, y]);
  switch (animal) {
    case "rat":
      both(() => {
        oval(ink, 0.62, -0.5, 0.38);
        oval(hole, 0.62, -0.5, 0.22);
        line(ink, 0.04, [0.25, 0.5], [1, 0.38]);
        line(ink, 0.04, [0.25, 0.58], [1, 0.66]);
      });
      shape(ink, [-0.68, -0.3], [-0.4, -0.66], [0.4, -0.66], [0.68, -0.3], [0.34, 0.5], [0, 0.95], [-0.34, 0.5]);
      eyes(0.3, -0.08);
      oval(hole, 0, 0.68, 0.11, 0.09);
      curl(0, -0.36, 0.15);
      break;
    case "ox":
      both(() => {
        line(ink, 0.2, [0.35, -0.55], [1.05, -0.5], [0.85, -1]);
        oval(ink, 0.76, -0.24, 0.27, 0.13, 0.3);
      });
      oval(ink, 0, -0.12, 0.6, 0.66);
      oval(ink, 0, 0.5, 0.56, 0.4);
      eyes(0.3, -0.16);
      oval(hole, 0, 0.52, 0.42, 0.27);
      both(() => oval(ink, 0.18, 0.47, 0.08, 0.06));
      line(ink, 0.05, [-0.14, 0.66], [0, 0.72], [0.14, 0.66]);
      curl(0, -0.46, 0.16);
      break;
    case "tiger":
      both(() => {
        oval(ink, 0.6, -0.6, 0.27);
        oval(hole, 0.6, -0.6, 0.13);
      });
      oval(ink, 0, 0.05, 0.84, 0.78);
      // The sign for a king on its forehead.
      for (const [y, x] of [[-0.6, 0.15], [-0.45, 0.2], [-0.3, 0.15]] as const) line(hole, 0.055, [-x, y], [x, y]);
      line(hole, 0.055, [0, -0.6], [0, -0.3]);
      both(() => {
        for (const y of [-0.02, 0.18, 0.38]) shape(hole, [0.84, y - 0.06], [0.52, y + 0.03], [0.82, y + 0.07]);
        oval(hole, 0.2, 0.46, 0.2, 0.17);
        oval(ink, 0.2, 0.46, 0.035);
      });
      eyes(0.32, -0.06);
      shape(hole, [-0.12, 0.18], [0.12, 0.18], [0, 0.31]);
      break;
    case "rabbit":
      both(() => {
        oval(ink, 0.3, -0.72, 0.19, 0.5, 0.16);
        oval(hole, 0.3, -0.7, 0.08, 0.34, 0.16);
      });
      oval(ink, 0, 0.27, 0.66, 0.6);
      eyes(0.3, 0.16);
      shape(hole, [-0.09, 0.36], [0.09, 0.36], [0, 0.46]);
      line(hole, 0.045, [0, 0.46], [0, 0.58]);
      both(() => {
        line(hole, 0.045, [0, 0.58], [0.1, 0.68], [0.2, 0.58]);
        oval(hole, 0.47, 0.44, 0.08, 0.05);
      });
      break;
    case "dragon":
      both(() => {
        line(ink, 0.12, [0.25, -0.5], [0.3, -0.85], [0.62, -1]);
        line(ink, 0.09, [0.33, -0.72], [0.62, -0.72]);
        shape(ink, [0.5, -0.5], [1, -0.38], [0.72, -0.2], [1, 0.06], [0.68, 0.1], [0.84, 0.42], [0.42, 0.3]);
        line(ink, 0.06, [0.3, 0.55], [0.9, 0.5], [0.72, 0.95], [1, 0.9]);
      });
      oval(ink, 0, -0.15, 0.62, 0.5);
      oval(ink, 0, 0.42, 0.46, 0.4);
      both(() => line(hole, 0.08, [0.14, -0.32], [0.48, -0.44]));
      eyes(0.3, -0.16);
      both(() => oval(hole, 0.17, 0.26, 0.09, 0.07));
      line(hole, 0.06, [-0.3, 0.52], [0, 0.66], [0.3, 0.52]);
      both(() => shape(hole, [0.1, 0.6], [0.2, 0.58], [0.15, 0.75]));
      break;
    case "snake":
      for (const [y, r] of [[0.72, 0.86], [0.4, 0.66]] as const) {
        oval(ink, 0, y, r, 0.27);
        both(() => {
          for (const x of [0.16, 0.45]) shape(hole, [x * r * 1.5 - 0.07, y + 0.06], [x * r * 1.5, y - 0.04], [x * r * 1.5 + 0.07, y + 0.06], [x * r * 1.5, y + 0.15]);
        });
      }
      line(ink, 0.36, [0, 0.3], [0, -0.2]);
      oval(ink, 0, -0.42, 0.44, 0.4);
      eyes(0.2, -0.46, 0.085);
      line(hole, 0.05, [0, -0.24], [0, -0.12]);
      both(() => line(hole, 0.045, [0, -0.12], [0.09, -0.02]));
      curl(0, -0.66, 0.1);
      break;
    case "horse":
      shape(ink, [-0.3, -0.5], [-0.42, -1], [-0.05, -0.68], [0.05, -0.68], [0.42, -1], [0.3, -0.5]);
      both(() => {
        for (const y of [-0.45, -0.15, 0.15]) shape(ink, [0.35, y - 0.12], [0.86, y + 0.02], [0.35, y + 0.24]);
      });
      oval(ink, 0, -0.2, 0.47, 0.56);
      oval(ink, 0, 0.5, 0.34, 0.46);
      shape(hole, [-0.13, -0.66], [0.13, -0.66], [0, -0.26]);
      eyes(0.27, -0.16, 0.085);
      both(() => oval(hole, 0.14, 0.66, 0.06, 0.08));
      line(hole, 0.045, [-0.14, 0.84], [0, 0.88], [0.14, 0.84]);
      line(hole, 0.04, [0, -0.06], [0, 0.4]);
      break;
    case "goat":
      both(() => {
        line(ink, 0.19, [0.2, -0.55], [0.75, -1.15], [1.05, -0.5], [0.78, -0.22]);
        for (const [x, y] of [[0.45, -0.76], [0.68, -0.82], [0.85, -0.66]] as const) line(hole, 0.035, [x - 0.04, y - 0.1], [x + 0.03, y + 0.1]);
        oval(ink, 0.6, 0, 0.27, 0.12, 0.35);
      });
      oval(ink, 0, -0.08, 0.5, 0.56);
      oval(ink, 0, 0.38, 0.32, 0.34);
      shape(ink, [-0.17, 0.62], [0.17, 0.62], [0, 1.05]);
      eyes(0.25, -0.08);
      shape(hole, [-0.1, 0.38], [0.1, 0.38], [0, 0.48]);
      line(hole, 0.045, [-0.1, 0.58], [0, 0.62], [0.1, 0.58]);
      curl(0, -0.34, 0.13);
      break;
    case "monkey":
      both(() => {
        oval(ink, 0.76, 0, 0.26);
        oval(hole, 0.76, 0, 0.13);
      });
      oval(ink, 0, 0, 0.7, 0.74);
      shape(ink, [-0.14, -0.68], [0, -1], [0.14, -0.68]);
      // A heart shape around the eyes.
      both(() => oval(hole, 0.2, -0.13, 0.27, 0.3));
      oval(hole, 0, 0.34, 0.42, 0.3);
      both(() => {
        oval(ink, 0.2, -0.1, 0.1);
        oval(hole, 0.22, -0.13, 0.035);
        oval(ink, 0.07, 0.22, 0.035, 0.05);
      });
      line(ink, 0.06, [-0.24, 0.4], [0, 0.58], [0.24, 0.4]);
      break;
    case "rooster":
      for (const [x, y, r] of [[-0.26, -0.68, 0.2], [0, -0.82, 0.23], [0.26, -0.68, 0.2]] as const) oval(ink, x, y, r);
      oval(ink, 0, -0.1, 0.56, 0.6);
      both(() => shape(ink, [0.2, 0.3], [0.7, 0.36], [0.48, 0.55], [0.62, 0.8], [0.3, 0.76], [0.2, 1], [0, 0.8]));
      eyes(0.28, -0.18);
      shape(hole, [-0.2, 0], [0.2, 0], [0, 0.34]);
      line(ink, 0.04, [-0.16, 0.09], [0.16, 0.09]);
      both(() => oval(hole, 0.09, 0.5, 0.07, 0.14));
      curl(0, -0.44, 0.13);
      break;
    case "dog":
      oval(ink, 0, 0, 0.62, 0.68);
      both(() => {
        oval(hole, 0.66, -0.12, 0.27, 0.52, -0.22);
        oval(ink, 0.7, -0.1, 0.24, 0.48, -0.22);
      });
      oval(ink, 0, 0.42, 0.44, 0.38);
      eyes(0.25, -0.12);
      oval(hole, 0, 0.26, 0.15, 0.1);
      line(hole, 0.05, [0, 0.34], [0, 0.48]);
      both(() => line(hole, 0.05, [0, 0.48], [0.12, 0.6], [0.24, 0.48]));
      shape(hole, [-0.08, 0.58], [0.08, 0.58], [0.05, 0.74], [-0.05, 0.74]);
      curl(0, -0.4, 0.14);
      break;
    case "pig":
      both(() => shape(ink, [0.2, -0.6], [0.72, -0.95], [0.74, -0.36]));
      both(() => shape(hole, [0.42, -0.62], [0.64, -0.8], [0.64, -0.5]));
      oval(ink, 0, 0.08, 0.8, 0.74);
      eyes(0.38, -0.1);
      oval(hole, 0, 0.26, 0.34, 0.24);
      both(() => {
        oval(ink, 0.12, 0.26, 0.07, 0.1);
        oval(hole, 0.56, 0.24, 0.07, 0.045);
      });
      line(hole, 0.05, [-0.2, 0.6], [0, 0.7], [0.2, 0.6]);
      curl(0, -0.36, 0.14);
      break;
  }
  c.restore();
}

/** The colours of each landscape, from far away to close by. */
const SCENERY: Record<Kind, { far: string; middle: string; near: string; light: string }> = {
  terrace: { far: "#e0bb55", middle: "#e6b02e", near: "#c07f16", light: "#fdf3cf" },
  grass: { far: "#a3d777", middle: "#74c04a", near: "#46912e", light: "#fbf8e0" },
  bamboo: { far: "#9fd8cb", middle: "#4fb3a0", near: "#1b8271", light: "#eefaf6" },
  town: { far: "#ee8a70", middle: "#8f3226", near: "#a93c2d", light: "#ffeddf" },
  peak: { far: "#bfa6e6", middle: "#9471cb", near: "#6a47a6", light: "#fbf6ff" },
  river: { far: "#a9c9e6", middle: "#79a9d6", near: "#e0604a", light: "#fffaf0" },
};

/** A landscape cut out of coloured paper. Every layer lies on the one behind it, and throws a shadow on it. */
export function paintLand(c: C, kind: Kind, w: number, h: number, [top, bottom]: readonly [string, string]): void {
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  c.save();
  c.beginPath();
  c.rect(0, 0, w, h);
  c.clip();
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  // Shadows are measured in pixels, whatever the scale is.
  c.shadowColor = "rgba(25,25,45,.5)";
  c.shadowBlur = w * 0.028;
  c.shadowOffsetY = w * 0.012;
  // From here on, the picture is 1 wide and as tall as it needs to be.
  c.scale(w, w);
  const tall = h / w;
  const { far, middle, near, light } = SCENERY[kind];
  const { oval, shape, line } = scissors(c);
  /** Printed on the paper, and not another layer of it. */
  const flat = (draw: () => void) => {
    c.save();
    c.shadowColor = "transparent";
    draw();
    c.restore();
  };
  /** Many round shapes as one piece of paper. */
  const ovals = (color: string, all: readonly (readonly [x: number, y: number, rx: number, ry: number])[]) => {
    c.beginPath();
    for (const [x, y, rx, ry] of all) {
      c.moveTo(x + rx, y);
      c.ellipse(x, y, rx, ry, 0, 0, 7);
    }
    c.fillStyle = color;
    c.fill();
  };
  oval("#fff8e2", 0.76, 0.2, 0.11);
  const cloud = (x: number, y: number, s: number) =>
    ovals(light, [[x - 0.085 * s, y, 0.045 * s, 0.026 * s], [x - 0.03 * s, y - 0.022 * s, 0.055 * s, 0.045 * s], [x + 0.035 * s, y - 0.012 * s, 0.05 * s, 0.036 * s], [x + 0.09 * s, y, 0.04 * s, 0.022 * s]]);
  const topOf = (x: number, y: number, rise: number, shift: number) => y - Math.sin((x + shift) * Math.PI * 2) * rise;
  /** A layer from edge to edge with a wavy top, and a pale line where it was cut. */
  const hill = (color: string, y: number, rise: number, shift: number) => {
    c.beginPath();
    c.moveTo(-0.1, tall + 0.1);
    for (let x = -0.1; x <= 1.11; x += 0.03) c.lineTo(x, topOf(x, y, rise, shift));
    c.lineTo(1.1, tall + 0.1);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    flat(() => {
      c.strokeStyle = "rgba(255,255,255,.55)";
      c.lineWidth = 0.009;
      c.stroke();
    });
  };
  switch (kind) {
    case "terrace":
      cloud(0.28, 0.17, 1);
      hill("#d9b35a", 0.36, 0.07, 0.6);
      [far, middle, "#d39a22", "#eabf4c", near, "#9c6210"].forEach((color, i) => hill(color, 0.42 + i * ((tall - 0.42) / 6), 0.045 - i * 0.003, 0.08 + i * 0.07));
      break;
    case "grass":
      cloud(0.28, 0.19, 1.1);
      hill(far, 0.4, 0.045, 0.2);
      hill(middle, 0.54, 0.035, 0.7);
      // Tents of the herders.
      for (const [x, y, s] of [[0.3, 0.5, 1], [0.7, 0.57, 0.75]] as const) {
        shape(light, [x - 0.13 * s, y + 0.12 * s], [x - 0.13 * s, y], [x + 0.13 * s, y], [x + 0.13 * s, y + 0.12 * s]);
        shape("#c4553a", [x - 0.155 * s, y], [x, y - 0.12 * s], [x + 0.155 * s, y]);
        flat(() => shape("#8f3b2b", [x - 0.03 * s, y + 0.12 * s], [x - 0.03 * s, y + 0.03 * s], [x + 0.03 * s, y + 0.03 * s], [x + 0.03 * s, y + 0.12 * s]));
      }
      hill(near, tall - 0.1, 0.025, 0.4);
      for (let x = 0.05; x < 1; x += 0.15) shape(near, [x - 0.045, tall], [x - 0.04, tall - 0.17], [x - 0.012, tall - 0.08], [x, tall - 0.2], [x + 0.014, tall - 0.08], [x + 0.045, tall - 0.16], [x + 0.04, tall]);
      break;
    case "bamboo":
      hill("#bfe6dd", tall - 0.3, 0.03, 0.3);
      for (const [x, color, width] of [[0.08, far, 0.055], [0.48, far, 0.055], [0.93, far, 0.055], [0.24, middle, 0.075], [0.66, middle, 0.075], [0.37, near, 0.1], [0.83, near, 0.1]] as const) {
        shape(color, [x - width / 2, -0.1], [x + width / 2, -0.1], [x + width / 2, tall + 0.1], [x - width / 2, tall + 0.1]);
        flat(() => {
          for (let y = 0.06 + ((x * 7) % 1) * 0.12; y < tall; y += 0.2) line("rgba(255,255,255,.55)", 0.012, [x - width / 2, y], [x + width / 2, y]);
        });
      }
      for (const [x, y, s] of [[0.4, 0.16, 1], [0.82, 0.3, -1], [0.36, 0.52, -1], [0.84, 0.62, -1], [0.1, 0.34, 1]] as const) {
        for (const turn of [-0.45, 0.1, 0.65]) oval("#14675a", x + Math.cos(turn) * 0.11 * s, y + Math.sin(turn) * 0.11, 0.1, 0.026, turn * s);
      }
      hill("#2c8b7c", tall - 0.07, 0.02, 0.8);
      break;
    case "town": {
      cloud(0.26, 0.16, 1);
      const house = (x: number, y: number, s: number, wall: string, roof: string) => {
        shape(wall, [x - 0.13 * s, y + 0.1], [x - 0.13 * s, y - 0.2 * s], [x + 0.13 * s, y - 0.2 * s], [x + 0.13 * s, y + 0.1]);
        // Roofs with their corners up.
        c.beginPath();
        c.moveTo(x - 0.21 * s, y - 0.25 * s);
        c.quadraticCurveTo(x - 0.1 * s, y - 0.22 * s, x - 0.06 * s, y - 0.34 * s);
        c.lineTo(x + 0.06 * s, y - 0.34 * s);
        c.quadraticCurveTo(x + 0.1 * s, y - 0.22 * s, x + 0.21 * s, y - 0.25 * s);
        c.quadraticCurveTo(x + 0.15 * s, y - 0.17 * s, x + 0.13 * s, y - 0.17 * s);
        c.lineTo(x - 0.13 * s, y - 0.17 * s);
        c.quadraticCurveTo(x - 0.15 * s, y - 0.17 * s, x - 0.21 * s, y - 0.25 * s);
        c.fillStyle = roof;
        c.fill();
        flat(() => {
          for (const dx of [-0.065, 0.065]) oval("#f0a83c", x + dx * s, y - 0.09 * s, 0.026 * s, 0.038 * s);
        });
      };
      const water = tall - 0.24;
      house(0.5, water - 0.06, 1.1, far, middle);
      house(0.17, water, 1.15, light, near);
      house(0.85, water, 1.15, light, near);
      hill("#f0a58d", water + 0.01, 0.004, 0.3);
      // A bridge with one arch.
      c.beginPath();
      c.moveTo(0.18, water + 0.13);
      c.quadraticCurveTo(0.5, water - 0.17, 0.82, water + 0.13);
      c.lineTo(0.66, water + 0.13);
      c.arc(0.5, water + 0.13, 0.13, 0, Math.PI, true);
      c.closePath();
      c.fillStyle = "#f7d3b8";
      c.fill();
      hill("#df7f68", tall - 0.1, 0.008, 0.6);
      hill("#c8604b", tall - 0.045, 0.008, 0.1);
      break;
    }
    case "peak": {
      // Steep hills with round tops, in the mist.
      const peak = (x: number, y: number, r: number, color: string) => {
        c.beginPath();
        c.moveTo(x - r * 1.35, tall + 0.1);
        c.lineTo(x - r, y);
        c.ellipse(x, y, r, r * 1.35, 0, Math.PI, 0);
        c.lineTo(x + r * 1.35, tall + 0.1);
        c.closePath();
        c.fillStyle = color;
        c.fill();
        flat(() => line("rgba(255,255,255,.4)", 0.012, [x - r * 0.35, y - r * 0.5], [x - r * 0.55, y + r], [x - r * 0.6, y + r * 2]));
      };
      for (const [x, y] of [[0.16, 0.36], [0.5, 0.25], [0.88, 0.42]] as const) peak(x, y, 0.115, far);
      cloud(0.66, 0.5, 1.2);
      for (const [x, y] of [[0.32, 0.42], [0.72, 0.52]] as const) peak(x, y, 0.13, middle);
      cloud(0.18, 0.62, 1.3);
      for (const [x, y] of [[0.08, 0.7], [0.52, 0.66], [0.95, 0.74]] as const) peak(x, y, 0.14, near);
      cloud(0.76, tall - 0.07, 1.5);
      cloud(0.3, tall - 0.03, 1.5);
      break;
    }
    case "river": {
      cloud(0.25, 0.17, 1);
      hill(far, 0.35, 0.05, 0.1);
      hill(middle, 0.42, 0.035, 0.6);
      const waves = (color: string, y: number, shift: number) => {
        c.beginPath();
        c.moveTo(1.3, y);
        c.lineTo(1.3, tall + 0.1);
        c.lineTo(-0.3, tall + 0.1);
        c.lineTo(-0.3, y);
        for (let x = -0.3 + shift; x < 1.2; x += 0.16) c.arc(x + 0.08, y, 0.08, Math.PI, 0);
        c.closePath();
        c.fillStyle = color;
        c.fill();
        flat(() => {
          c.strokeStyle = "rgba(255,255,255,.7)";
          c.lineWidth = 0.009;
          c.stroke();
        });
      };
      waves("#2c6ba6", 0.56, 0);
      shape(near, [0.5, 0.2], [0.5, 0.53], [0.73, 0.53]);
      shape(light, [0.47, 0.26], [0.47, 0.53], [0.32, 0.53]);
      shape("#7a4630", [0.28, 0.56], [0.75, 0.56], [0.65, 0.69], [0.37, 0.69]);
      waves("#3b82bd", 0.69, 0.08);
      waves("#5b9fd2", 0.79, 0);
      waves("#83bce3", 0.89, 0.08);
      break;
    }
  }
  c.restore();
}
