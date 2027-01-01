import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import { CatmullRomCurve3, MathUtils, Vector3, type Group } from "three";
import type { Vec3 } from "./pose.js";

export interface FlyerProps {
  /** Where it goes, from first to last. It starts as soon as it is shown. Give it a new `key` to start again. */
  path: readonly Vec3[];
  seconds: number;
  /** How far along it is, from 0 to 1, at each part of the time. Starts and stops gently by default. */
  pace?: (time: number) => number;
  onEnd?: () => void;
  /** Its front should point away from the player. */
  children: ReactNode;
}

const gently = (t: number) => t * t * (3 - 2 * t);
/** How strongly it leans into turns, and the furthest it does. */
const LEAN = 1.5;
const MOST_LEAN = 0.9;

/** Something that flies along a smooth path, nose first, and leans into its turns: a plane, a bird, a paper dart. */
export function Flyer({ path, seconds, pace = gently, onEnd, children }: FlyerProps) {
  const group = useRef<Group>(null);
  const curve = useMemo(() => new CatmullRomCurve3(path.map((p) => new Vector3(...p))), []);
  const age = useRef(0);
  const lean = useRef(0);
  useFrame((_, frame) => {
    if (!group.current || age.current > 1) return;
    const delta = Math.min(frame, 0.05);
    age.current += delta / seconds;
    const along = MathUtils.clamp(pace(Math.min(1, age.current)), 0, 1);
    group.current.position.copy(curve.getPointAt(along));
    const way = curve.getTangentAt(along);
    const soon = curve.getTangentAt(Math.min(1, along + 0.04));
    const heading = Math.atan2(-way.x, -way.z);
    const turning = Math.atan2(way.z * soon.x - way.x * soon.z, way.x * soon.x + way.z * soon.z);
    // No leaning on the ground.
    const height = MathUtils.smoothstep(group.current.position.y, 0.15, 0.8);
    const goal = MathUtils.clamp(turning * LEAN, -MOST_LEAN, MOST_LEAN) * height;
    lean.current += (goal - lean.current) * (1 - Math.exp(-7 * delta));
    group.current.rotation.set(Math.asin(MathUtils.clamp(way.y, -1, 1)) * 0.8 * height, heading, lean.current, "YXZ");
    if (age.current > 1) onEnd?.();
  });
  return (
    <group ref={group} position={path[0] as Vec3}>
      {children}
    </group>
  );
}
