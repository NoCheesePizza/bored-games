import type { Face } from "./face.js";
import type { Area } from "./layout.js";
import { Slab } from "./parts.js";
import type { Vec3 } from "./pose.js";

/** An island of hexagons with flat tops, for the table's `sea`. */
export interface HexIsland {
  /** Different for every island, as its pictures are kept. */
  key: string;
  /** The middle of each tile. */
  places: readonly Vec3[];
  /** From the middle of a tile to its corners. */
  radius: number;
}

const SIDES = [1, 3, 5].map((k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)] as const);

/** For `shore` of a `sea`: white on the island, and darker further from it. */
export const hexShore =
  ({ key, places, radius }: HexIsland, reach = 0.95) =>
  (area: Area): Face => {
    const [width, depth] = [area.right - area.left, area.near - area.far];
    const STEPS = 40;
    return {
      key: `shore ${key} ${radius} ${reach} ${Object.values(area).join()}`,
      pixels: 768,
      draw: (c, w, h) => {
        c.fillStyle = "#000";
        c.fillRect(0, 0, w, h);
        c.scale(w / width, h / depth);
        c.translate(-area.left, -area.far);
        c.lineJoin = "round";
        for (let i = 1; i <= STEPS; ++i) {
          const light = Math.round((i / STEPS) * 255);
          c.fillStyle = c.strokeStyle = `rgb(${light}, ${light}, ${light})`;
          c.lineWidth = Math.max(0.01, (1 - i / STEPS) * reach * 2);
          for (const [x, , z] of places) {
            c.beginPath();
            for (let k = 0; k < 6; ++k) c.lineTo(x + Math.cos((k * Math.PI) / 3) * radius, z + Math.sin((k * Math.PI) / 3) * radius);
            c.closePath();
            c.stroke();
            c.fill();
          }
        }
      },
    };
  };

export interface DockArea {
  position: Vec3;
  size: [width: number, height: number];
}

/** For `open` of a `sea`: whether there is nothing but water here. The beach is `beach` wide. */
export const isOffshore = ({ places, radius }: HexIsland, docks: readonly DockArea[], x: number, z: number, beach = 0.45): boolean =>
  docks.every(({ position: [dx, , dz], size: [width, height] }) => Math.abs(x - dx) > width / 2 || Math.abs(z - dz) > height / 2) &&
  places.every(([cx, , cz]) => SIDES.some(([nx, nz]) => Math.abs((x - cx) * nx + (z - cz) * nz) > (radius * Math.sqrt(3)) / 2 + beach));

const planks = (width: number, height: number): Face => ({
  key: `dock ${width} ${height}`,
  pixels: Math.min(1400, Math.round(width * 130)),
  draw: (c, w, h) => {
    const unit = w / width;
    const count = Math.max(1, Math.round(height / 0.42));
    for (let i = 0; i < count; ++i) {
      const [y, tall] = [(i * h) / count, h / count];
      c.fillStyle = ["#5f4632", "#58402d", "#654b36", "#5b4430"][(i * 7 + Math.round(width)) % 4]!;
      c.fillRect(0, y, w, tall);
      c.strokeStyle = "rgba(25, 14, 6, .16)";
      c.lineWidth = unit * 0.012;
      for (let k = 1; k < 4; ++k) {
        const wave = Math.sin(i * 2.3 + k) * tall * 0.12;
        c.beginPath();
        c.moveTo(0, y + (tall * k) / 4);
        c.bezierCurveTo(w * 0.3, y + (tall * k) / 4 + wave, w * 0.6, y + (tall * k) / 4 - wave, w, y + (tall * k) / 4);
        c.stroke();
      }
      c.fillStyle = "rgba(18, 10, 4, .55)";
      c.fillRect(0, y, w, unit * 0.022);
      for (const x of [0.13, width - 0.13]) {
        c.beginPath();
        c.arc(x * unit, y + tall / 2, unit * 0.022, 0, Math.PI * 2);
        c.fill();
      }
    }
  },
});

/** A wooden deck in the water, for everything that is not on the island. Its top is at 0, and `level` is how high the water stands. */
export function Dock({ position: [x, , z], size, level }: DockArea & { level: number }) {
  return <Slab size={size} thickness={-level - 0.004} radius={0.07} color="#4d3826" face={planks(...size)} position={[x, level, z]} />;
}
