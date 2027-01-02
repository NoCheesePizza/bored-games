import { HeightfieldCollider, RigidBody } from "@react-three/rapier";
import { useMemo } from "react";
import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import type { Area } from "./layout.js";
import { GROUND } from "./store.js";

export interface PaperLayersProps {
  area: Area;
  /** How high the land is at a place. Every layer is cut out wherever the land is at least as high as that layer. */
  height: (x: number, z: number) => number;
  /** From the lowest to the highest. */
  layers: readonly { y: number; color: string }[];
  /** The cut edge of the paper. */
  edge?: string;
  /** How wide the edge looks from above. */
  rim?: number;
  /** How fine the outlines are. Half as large takes four times as long to make. */
  cell?: number;
  /** Makes it again when this changes. */
  id: string;
}

type Point = [x: number, z: number];

function cut({ area, height, layers, edge = "#e6f0dc", rim = 0.022, cell = 0.2 }: Omit<PaperLayersProps, "id">) {
  const [columns, rows] = [Math.ceil((area.right - area.left) / cell), Math.ceil((area.near - area.far) / cell)];
  const xOf = (i: number) => area.left + (i / columns) * (area.right - area.left);
  const zOf = (j: number) => area.far + (j / rows) * (area.near - area.far);
  const bottom = layers[0]!.y - 0.3;
  const heights = Array.from({ length: columns + 1 }, (_, i) =>
    // The outline closes along the edge of the area.
    Array.from({ length: rows + 1 }, (_, j) => (i === 0 || j === 0 || i === columns || j === rows ? bottom : height(xOf(i), zOf(j)))),
  );
  const [positions, colors]: [number[], number[]] = [[], []];
  const corner = (color: Color, [x, z]: Point, y: number) => {
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
  };
  const edgeColor = new Color(edge);
  layers.forEach(({ y, color: paint }, level) => {
    const color = new Color(paint);
    const above = layers[level + 1]?.y ?? Infinity;
    const below = layers[level - 1]?.y ?? y - 0.12;
    for (let i = 0; i < columns; ++i) {
      /** Whole squares in a row become one long one. */
      let whole = -1;
      const finish = (j: number) => {
        if (whole < 0) return;
        const [a, b, c, d]: Point[] = [[xOf(i), zOf(whole)], [xOf(i), zOf(j)], [xOf(i + 1), zOf(j)], [xOf(i + 1), zOf(whole)]];
        for (const point of [a!, b!, c!, a!, c!, d!]) corner(color, point, y);
        whole = -1;
      };
      for (let j = 0; j <= rows; ++j) {
        if (j === rows) {
          finish(j);
          break;
        }
        const around = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const;
        const h = around.map(([a, b]) => heights[a]![b]!);
        const full = h.every((v) => v >= y);
        if (full && !h.every((v) => v >= above)) {
          if (whole < 0) whole = j;
          continue;
        }
        finish(j);
        if (full || h.every((v) => v < y)) continue;
        const shape: Point[] = [];
        const cuts: Point[] = [];
        around.forEach(([a, b], k) => {
          const [next, here, there] = [around[(k + 1) % 4]!, h[k]!, h[(k + 1) % 4]!];
          if (here >= y) shape.push([xOf(a), zOf(b)]);
          if (here >= y === there >= y) return;
          const t = (y - here) / (there - here);
          const at: Point = [xOf(a) + (xOf(next[0]) - xOf(a)) * t, zOf(b) + (zOf(next[1]) - zOf(b)) * t];
          shape.push(at);
          cuts.push(at);
        });
        for (let k = 1; k + 1 < shape.length; ++k) for (const point of [shape[0]!, shape[k]!, shape[k + 1]!]) corner(color, point, y);
        if (cuts.length !== 2) continue;
        const [from, to] = orient(cuts[0]!, cuts[1]!, shape);
        for (const [point, high] of [[from, y], [from, below], [to, y], [to, y], [from, below], [to, below]] as const) corner(edgeColor, point, high);
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        if (length < 1e-6 || rim === 0) continue;
        // Into the paper.
        const [nx, nz] = [((to[1] - from[1]) / length) * rim, (-(to[0] - from[0]) / length) * rim];
        const inner = ([x, z]: Point): Point => [x + nx, z + nz];
        for (const point of [from, to, inner(to), from, inner(to), inner(from)]) corner(edgeColor, point, y + 0.003);
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // For pieces that fall on it. Each row of numbers runs from far to near, and the rows from left to right.
  const solid = heights.flatMap((row) => row.map((h) => layers.reduce((top, { y }) => (y <= h ? y : top), bottom)));
  return { geometry, rows, columns, solid };
}

/** The two ends of a cut in the order they have in the outline, so that its side looks away from the paper. */
function orient(p: Point, q: Point, shape: Point[]): [Point, Point] {
  const at = shape.indexOf(p);
  return shape[(at + 1) % shape.length] === q ? [p, q] : [q, p];
}

/** A landscape of paper: layers cut out along lines of the same height, and stacked. They throw shadows on each other, and pieces can lie on them. */
export function PaperLayers({ id, ...look }: PaperLayersProps) {
  const { geometry, rows, columns, solid } = useMemo(() => cut(look), [id]);
  const { left, right, far, near } = look.area;
  return (
    <>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </mesh>
      <RigidBody key={id} name={GROUND} type="fixed" colliders={false} position={[(left + right) / 2, 0, (far + near) / 2]}>
        <HeightfieldCollider args={[rows, columns, solid, { x: right - left, y: 1, z: near - far }]} />
      </RigidBody>
    </>
  );
}
