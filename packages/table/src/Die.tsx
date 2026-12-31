import { playSound } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Euler, Quaternion, Vector3, type Group } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { useFace, type Face } from "./face.js";
import { Piece } from "./Piece.js";
import type { Vec3 } from "./pose.js";

const ROLL_SECONDS = 0.9;
const UP = new Vector3(0, 1, 0);
/** In the order a box has its sides: right, left, top, bottom, near, far. Opposite sides add up to 7. */
const SIDES = [3, 4, 1, 6, 2, 5];
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
const PIPS: Record<number, [x: number, y: number][]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

const side = (value: number, color: string, pip: string): Face => ({
  key: `die ${value} ${color} ${pip}`,
  pixels: 128,
  draw: (c, w) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, w);
    c.fillStyle = pip;
    for (const [x, y] of PIPS[value]!) {
      c.beginPath();
      c.arc(w / 2 + x * w * 0.25, w / 2 + y * w * 0.25, w * 0.1, 0, Math.PI * 2);
      c.fill();
    }
  },
});

/** The die turned so that this number is on top. */
const showing = (value: number) =>
  new Quaternion()
    .setFromEuler(new Euler(0, 0.35, 0))
    .multiply(new Quaternion().setFromUnitVectors(new Vector3(...NORMALS[SIDES.indexOf(value)]!), UP));

export interface DieProps {
  id: string;
  /** The number on top. The rules decide it, and the die only acts it out. */
  value: number;
  /** Tumbles whenever this changes, even to the same number. */
  roll?: string | number;
  position: Vec3;
  size?: number;
  color?: string;
  pips?: string;
  /** What is on its six sides instead of pips, starting with the side for 1. */
  faces?: readonly Face[];
  /**
   * Rolls it for real, by tapping or throwing it. Without this it is a toy: it can still be thrown, and
   * then goes back to showing `value`.
   */
  onRoll?: () => void;
  /** Draws attention to it. */
  highlight?: boolean;
}

/** A six-sided die, which can be picked up and thrown. */
export function Die({ id, value, roll, position, size = 0.6, color = "#f7f1e1", pips = "#2b2b2b", faces: printed, onRoll, highlight }: DieProps) {
  const group = useRef<Group>(null);
  const geometry = useMemo(() => new RoundedBoxGeometry(1, 1, 1, 3, 0.12), []);
  const faces = SIDES.map((n) => useFace(printed?.[n - 1] ?? side(n, color, pips)));
  const motion = useRef({ progress: 1, from: showing(value), spin: new Vector3() });
  const seen = useRef(roll);
  const first = useMemo(() => showing(value), []);
  const lastRoll = useRef(roll);
  if (roll !== undefined) lastRoll.current = roll;

  useEffect(() => {
    if (seen.current === roll) return;
    seen.current = roll;
    if (roll === undefined) return;
    const spin = new Vector3(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize();
    motion.current = { progress: 0, from: group.current!.quaternion.clone(), spin };
    playSound("knock");
  }, [roll]);

  useFrame((_, delta) => {
    const m = motion.current;
    const g = group.current;
    if (!g) return;
    const goal = showing(value);
    if (m.progress >= 1) {
      g.quaternion.copy(goal);
      g.position.set(0, size / 2, 0);
      return;
    }
    m.progress = Math.min(1, m.progress + delta / ROLL_SECONDS);
    const left = 1 - m.progress;
    // Tumbles quickly at first and settles on the goal.
    g.quaternion.setFromAxisAngle(m.spin, left ** 2 * 16).multiply(new Quaternion().slerpQuaternions(m.from, goal, Math.min(1, m.progress * 1.5)));
    const bounce = Math.abs(Math.sin(m.progress * Math.PI * 2.5)) * left * 1.8;
    g.position.set(left * Math.sin(m.progress * 9) * 0.4, size / 2 + bounce, left * 0.5);
    if (m.progress === 1) playSound("place");
  });

  return (
    <Piece id={id} kind="die" position={position} {...(lastRoll.current !== undefined && { recall: lastRoll.current })} {...(onRoll && { onTap: onRoll, onThrow: onRoll })}>
      {/* Its solid shape is taken from where it is at first. */}
      <group ref={group} scale={size} position={[0, size / 2, 0]} quaternion={first}>
        <mesh geometry={geometry} castShadow receiveShadow>
          {faces.map((map, i) => (
            <meshStandardMaterial key={i} attach={`material-${i}`} map={map} roughness={0.4} {...(highlight && { emissive: "#ffb400", emissiveIntensity: 0.35 })} />
          ))}
        </mesh>
      </group>
    </Piece>
  );
}
