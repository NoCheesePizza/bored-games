import { useMemo } from "react";
import { ExtrudeGeometry, Shape, ShapeGeometry, type BufferGeometry } from "three";
import { useFace, type Face } from "./face.js";
import type { Vec3 } from "./pose.js";

const HEIGHT = Math.sqrt(3) / 2;

/** Where a hexagon of a grid goes on the table. `radius` is from its middle to its corners. */
export const hexPlace = ({ q, r }: { q: number; r: number }, radius: number, y = 0): Vec3 => [
  q * radius * 1.5,
  y,
  (r + q / 2) * radius * 2 * HEIGHT,
];

const outline = (radius: number) => {
  const shape = new Shape();
  for (let i = 0; i < 6; ++i) {
    const [x, y] = [Math.cos((i * Math.PI) / 3) * radius, Math.sin((i * Math.PI) / 3) * radius];
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  return shape.closePath();
};

const geometries = new Map<string, { body: BufferGeometry; top: BufferGeometry }>();

function hexGeometry(radius: number, thickness: number) {
  const key = `${radius} ${thickness}`;
  const known = geometries.get(key);
  if (known) return known;
  const bevel = Math.min(thickness * 0.35, radius * 0.07);
  const inner = radius - bevel * 1.16;
  const body = new ExtrudeGeometry(outline(inner), {
    depth: thickness - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
  })
    .translate(0, 0, bevel)
    .rotateX(-Math.PI / 2);
  const top = new ShapeGeometry(outline(inner));
  const [at, uv] = [top.attributes.position!, top.attributes.uv!];
  for (let i = 0; i < at.count; ++i) {
    uv.setXY(i, at.getX(i) / inner / 2 + 0.5, at.getY(i) / inner / HEIGHT / 2 + 0.5);
  }
  top.rotateX(-Math.PI / 2);
  const made = { body, top };
  geometries.set(key, made);
  return made;
}

export interface HexTileProps {
  /** From the middle to the corners. */
  radius: number;
  thickness?: number;
  /** Of the wood at the sides. */
  color: string;
  /** Printed on top. It is drawn on a rectangle as wide as the tile, and the corners are cut off. */
  face?: Face;
  position?: Vec3;
}

/** A thick wooden tile with six sides. Put it in a Thing if it can move. */
export function HexTile({ radius, thickness = 0.3, color, face, position = [0, 0, 0] }: HexTileProps) {
  const { body, top } = useMemo(() => hexGeometry(radius, thickness), [radius, thickness]);
  return (
    <group position={position}>
      <mesh geometry={body} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.75} />
      </mesh>
      {face && <HexFace face={face} geometry={top} y={thickness + 0.004} />}
    </group>
  );
}

function HexFace({ face, geometry, y }: { face: Face; geometry: BufferGeometry; y: number }) {
  const map = useFace(face, 1 / HEIGHT);
  return (
    <mesh geometry={geometry} position={[0, y, 0]} receiveShadow>
      <meshStandardMaterial map={map} roughness={0.8} />
    </mesh>
  );
}

/** Lights up a tile that the player can tap. `position` is the top of the tile. */
export function HexGlow({ radius, position: [x, y, z], bright = false, color = "#ffd76a", onTap }: {
  radius: number; position: Vec3; bright?: boolean; color?: string; onTap?: () => void;
}) {
  return (
    <group position={[x, y + 0.02, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh
        onClick={(event) => {
          if (!onTap) return;
          event.stopPropagation();
          onTap();
        }}
      >
        <circleGeometry args={[radius, 6]} />
        <meshBasicMaterial color={color} transparent opacity={bright ? 0.55 : 0.22} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0, 0.004]}>
        <ringGeometry args={[radius * 0.86, radius * 0.98, 6]} />
        <meshBasicMaterial color={color} transparent opacity={0.95} depthWrite={false} />
      </mesh>
    </group>
  );
}
