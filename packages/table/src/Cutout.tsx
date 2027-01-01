import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useMemo } from "react";
import { ExtrudeGeometry, type BufferGeometry } from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";
import type { Vec3 } from "./pose.js";

const shapes = new Map<IconDefinition, BufferGeometry>();

/** The icon as a solid, one unit across and one unit thick, lying flat. */
function solid(icon: IconDefinition): BufferGeometry {
  const known = shapes.get(icon);
  if (known) return known;
  const path = icon.icon[4];
  const { paths } = new SVGLoader().parse(`<svg><path d="${typeof path === "string" ? path : path.join(" ")}"/></svg>`);
  const geometry = new ExtrudeGeometry(paths.flatMap((p) => SVGLoader.createShapes(p)), { depth: 1, bevelEnabled: false, curveSegments: 6 });
  geometry.center();
  const { min, max } = geometry.boundingBox!;
  const across = 1 / Math.max(max.x - min.x, max.y - min.y);
  // Pictures have y going down, which is towards the player on the table.
  geometry.scale(across, across, 1).rotateX(Math.PI / 2).translate(0, 0.5, 0);
  shapes.set(icon, geometry);
  return geometry;
}

export interface CutoutProps {
  icon: IconDefinition;
  size?: number;
  thickness?: number;
  color: string;
  position?: Vec3;
  /** In radians, seen from above. */
  turn?: number;
  /** How much it shines by itself, from 0 to 1. */
  glow?: number;
}

/** A flat wooden token in the shape of any Font Awesome icon. Put it in a Piece or Thing. */
export function Cutout({ icon, size = 0.6, thickness = 0.12, color, position = [0, 0, 0], turn = 0, glow = 0 }: CutoutProps) {
  const geometry = useMemo(() => solid(icon), [icon]);
  return (
    <mesh geometry={geometry} position={position} rotation={[0, turn, 0]} scale={[size, thickness, size]} castShadow receiveShadow>
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} roughness={0.6} />
    </mesh>
  );
}
