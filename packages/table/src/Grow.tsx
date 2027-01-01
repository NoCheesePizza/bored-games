import { useFrame } from "@react-three/fiber";
import { useRef, type ReactNode } from "react";
import { MathUtils, type Group } from "three";

/** Slowly gets larger or smaller whenever `to` changes, such as a plant over the seasons. Its foot stays where it is. Starts at `from`, or else at its full size. */
export function Grow({ to, from = to, children }: { to: number; from?: number; children: ReactNode }) {
  const group = useRef<Group>(null);
  const first = useRef(from).current;
  useFrame((_, delta) => {
    const g = group.current;
    if (g && Math.abs(g.scale.x - to) > 0.001) g.scale.setScalar(MathUtils.damp(g.scale.x, to, 2, Math.min(delta, 0.05)));
  });
  return (
    <group ref={group} scale={first}>
      {children}
    </group>
  );
}
