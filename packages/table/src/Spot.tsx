import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import type { Group } from "three";
import { GLOW_ORDER } from "./glow.js";
import type { Vec3 } from "./pose.js";

/** A small place to tap, such as where a road could go. Fingers may miss it by a little. */
export function Spot({ position: [x, y, z], radius = 0.16, reach = radius * 2, color = "#ffd76a", chosen = false, onTap }: {
  position: Vec3; radius?: number; /** How far from its middle a tap still counts. */ reach?: number; color?: string; chosen?: boolean; onTap: () => void;
}) {
  const ring = useRef<Group>(null);
  useFrame(({ clock }) => ring.current?.scale.setScalar(chosen ? 1.25 : 1 + 0.07 * Math.sin(clock.elapsedTime * 3.5 + x + z)));
  return (
    <group position={[x, y + 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh
        onClick={(event) => {
          event.stopPropagation();
          onTap();
        }}
      >
        <circleGeometry args={[reach, 16]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <group ref={ring}>
        <mesh renderOrder={GLOW_ORDER} raycast={() => null}>
          <circleGeometry args={[radius, 24]} />
          <meshBasicMaterial color={color} transparent opacity={chosen ? 0.75 : 0.45} depthWrite={false} />
        </mesh>
        <mesh renderOrder={GLOW_ORDER + 1} raycast={() => null}>
          <ringGeometry args={[radius * 0.82, radius, 24]} />
          <meshBasicMaterial color="#fff6d8" transparent opacity={0.95} depthWrite={false} />
        </mesh>
        <mesh renderOrder={GLOW_ORDER} raycast={() => null}>
          <ringGeometry args={[radius, radius * 1.16, 24]} />
          <meshBasicMaterial color="#2a1a04" transparent opacity={0.5} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}
