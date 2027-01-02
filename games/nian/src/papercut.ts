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

const [BACK, MIDDLE, FRONT, LIGHT] = ["#e9796a", "#d0453a", "#a81f1c", "#f8ecd2"];

/** A landscape in layers of red paper in front of a coloured sky. */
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
  // From here on, the picture is 1 wide and as tall as it needs to be.
  c.scale(w, w);
  const tall = h / w;
  const { oval, shape, line } = scissors(c);
  oval(LIGHT, 0.74, 0.25, 0.14);
  const cloud = (x: number, y: number, s: number) => {
    for (const [dx, r] of [[-0.09, 0.03], [-0.035, 0.05], [0.035, 0.04], [0.09, 0.025]] as const) oval(LIGHT, x + dx * s, y - r * s * 0.5, r * s);
    shape(LIGHT, [x - 0.12 * s, y], [x + 0.12 * s, y], [x + 0.1 * s, y + 0.02 * s], [x - 0.1 * s, y + 0.02 * s]);
  };
  /** A layer from edge to edge, with a wavy top. */
  const hill = (color: string, y: number, rise: number, shift: number, waves = 1) => {
    c.beginPath();
    c.moveTo(0, tall);
    for (let x = 0; x <= 1.001; x += 0.04) c.lineTo(x, y - Math.sin((x * waves + shift) * Math.PI * 2) * rise);
    c.lineTo(1, tall);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  switch (kind) {
    case "terrace":
      cloud(0.27, 0.2, 1.1);
      hill(BACK, 0.48, 0.07, 0.6);
      for (let i = 0; i < 6; ++i) {
        const y = 0.52 + i * 0.095;
        hill(i % 2 ? MIDDLE : FRONT, y, 0.05 - i * 0.004, 0.1 + i * 0.05);
        c.beginPath();
        for (let x = 0; x <= 1.001; x += 0.04) c.lineTo(x, y + 0.022 - Math.sin((x + 0.1 + i * 0.05) * Math.PI * 2) * (0.05 - i * 0.004));
        c.strokeStyle = LIGHT;
        c.lineWidth = 0.014;
        c.stroke();
      }
      break;
    case "grass": {
      cloud(0.28, 0.24, 1.2);
      hill(BACK, 0.52, 0.04, 0.2);
      hill(MIDDLE, 0.66, 0.035, 0.7);
      // Tents of the herders.
      for (const [x, y, s] of [[0.28, 0.62, 1], [0.7, 0.7, 0.75]] as const) {
        shape(LIGHT, [x - 0.13 * s, y + 0.12 * s], [x - 0.13 * s, y], [x + 0.13 * s, y], [x + 0.13 * s, y + 0.12 * s]);
        shape(FRONT, [x - 0.15 * s, y], [x, y - 0.12 * s], [x + 0.15 * s, y]);
        shape(FRONT, [x - 0.03 * s, y + 0.12 * s], [x - 0.03 * s, y + 0.03 * s], [x + 0.03 * s, y + 0.03 * s], [x + 0.03 * s, y + 0.12 * s]);
      }
      hill(FRONT, 0.88, 0.03, 0.4);
      for (let x = 0.04; x < 1; x += 0.085) for (const lean of [-0.03, 0, 0.03]) line(FRONT, 0.014, [x, 0.92], [x + lean, 0.79 + Math.abs(lean)]);
      break;
    }
    case "bamboo":
      hill(BACK, 0.85, 0.03, 0.3);
      for (const [x, color, width] of [[0.1, BACK, 0.05], [0.5, BACK, 0.05], [0.9, BACK, 0.05], [0.24, MIDDLE, 0.07], [0.68, MIDDLE, 0.07], [0.4, FRONT, 0.09], [0.84, FRONT, 0.09]] as const) {
        for (let y = -0.05; y < tall; y += 0.21) {
          shape(color, [x - width / 2, y + 0.012], [x + width / 2, y + 0.012], [x + width / 2, y + 0.2], [x - width / 2, y + 0.2]);
          if (color === FRONT) line(LIGHT, 0.01, [x - width * 0.2, y + 0.04], [x - width * 0.2, y + 0.16]);
        }
      }
      for (const [x, y, s] of [[0.42, 0.2, 1], [0.84, 0.42, -1], [0.4, 0.62, -1], [0.85, 0.1, -1], [0.24, 0.4, -1], [0.68, 0.72, -1]] as const) {
        for (const turn of [-0.4, 0.15, 0.7]) oval(FRONT, x + Math.cos(turn) * 0.12 * s, y + Math.sin(turn) * 0.12, 0.11, 0.024, turn * s);
      }
      break;
    case "town": {
      cloud(0.28, 0.2, 1);
      const house = (x: number, y: number, s: number, wall: string, roof: string) => {
        shape(wall, [x - 0.13 * s, y], [x - 0.13 * s, y - 0.2 * s], [x + 0.13 * s, y - 0.2 * s], [x + 0.13 * s, y]);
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
        for (const dx of [-0.065, 0.065]) oval(roof, x + dx * s, y - 0.09 * s, 0.03 * s, 0.045 * s);
      };
      house(0.5, 0.66, 1.15, BACK, MIDDLE);
      house(0.18, 0.76, 1.15, LIGHT, FRONT);
      house(0.84, 0.76, 1.15, LIGHT, FRONT);
      shape("#3a6ea5", [0, 0.76], [1, 0.76], [1, tall], [0, tall]);
      // A bridge, and the moon below it.
      oval(FRONT, 0.5, 0.84, 0.27, 0.17);
      oval("#3a6ea5", 0.5, 0.9, 0.17, 0.14);
      shape("#3a6ea5", [0.1, 0.88], [0.9, 0.88], [0.9, tall], [0.1, tall]);
      for (const [x, y] of [[0.2, 0.9], [0.66, 0.95], [0.42, 0.99]] as const) line(LIGHT, 0.014, [x, y], [x + 0.14, y]);
      break;
    }
    case "peak":
      // Steep hills with round tops, in the mist.
      for (const [x, y, r, color] of [[0.16, 0.42, 0.11, BACK], [0.52, 0.3, 0.12, BACK], [0.88, 0.48, 0.12, BACK], [0.33, 0.48, 0.13, MIDDLE], [0.72, 0.56, 0.13, MIDDLE], [0.1, 0.72, 0.15, FRONT], [0.53, 0.76, 0.14, FRONT], [0.94, 0.78, 0.14, FRONT]] as const) {
        oval(color, x, y, r, r * 1.35);
        shape(color, [x - r, y], [x + r, y], [x + r * 1.35, tall], [x - r * 1.35, tall]);
        line(LIGHT, 0.011, [x - r * 0.35, y - r * 0.5], [x - r * 0.55, y + r], [x - r * 0.6, y + r * 2]);
      }
      cloud(0.2, 0.62, 1.3);
      cloud(0.78, 0.72, 1.4);
      cloud(0.45, 0.94, 1.3);
      break;
    case "river":
      cloud(0.26, 0.2, 1.1);
      hill(BACK, 0.42, 0.06, 0.1);
      hill(MIDDLE, 0.52, 0.04, 0.6);
      shape("#2f6db0", [0, 0.55], [1, 0.55], [1, tall], [0, tall]);
      for (let row = 0; row < 5; ++row) {
        for (let x = row % 2 ? 0 : -0.1; x < 1.1; x += 0.2) {
          for (const r of [0.1, 0.06]) {
            c.beginPath();
            c.arc(x, 0.68 + row * 0.1, r, Math.PI, 0);
            c.strokeStyle = LIGHT;
            c.lineWidth = 0.012;
            c.stroke();
          }
        }
      }
      shape(FRONT, [0.3, 0.68], [0.72, 0.68], [0.63, 0.78], [0.38, 0.78]);
      shape(FRONT, [0.5, 0.36], [0.5, 0.65], [0.7, 0.65]);
      shape(LIGHT, [0.48, 0.4], [0.48, 0.65], [0.34, 0.65]);
      break;
  }
  c.restore();
}
