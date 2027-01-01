import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { MathUtils, type Group } from "three";
import { printIcon, printText, type Face } from "./face.js";
import { Disc } from "./parts.js";
import type { Vec3 } from "./pose.js";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";

export interface DialProps {
  value: number;
  /** The needle stops here. */
  most: number;
  /** A number is printed at every one of these. */
  step: number;
  radius?: number;
  icon?: IconDefinition;
  position?: Vec3;
  /** How far it leans towards the player, in radians. */
  lean?: number;
}

/** From one end to the other, clockwise from straight up. */
const SWEEP = 2.2;

const dialFace = (most: number, step: number, icon?: IconDefinition): Face => ({
  key: `dial ${most} ${step} ${icon?.iconName}`,
  draw: (c, w, h) => {
    c.fillStyle = "#f3ecd8";
    c.fillRect(0, 0, w, h);
    const at = (value: number, away: number): [number, number] => {
      const turn = ((value / most) * 2 - 1) * SWEEP;
      return [w / 2 + Math.sin(turn) * away * w, h / 2 - Math.cos(turn) * away * h];
    };
    c.lineCap = "round";
    for (let value = 0; value <= most; ++value) {
      const large = value % step === 0;
      c.strokeStyle = value < step ? "#c23b2a" : "#2e2c34";
      c.lineWidth = w * (large ? 0.022 : 0.01);
      c.beginPath();
      c.moveTo(...at(value, large ? 0.38 : 0.41));
      c.lineTo(...at(value, 0.45));
      c.stroke();
      if (!large) continue;
      const [x, y] = at(value, 0.28);
      printText(c, `${value}`, { x, y, size: h * 0.13, maxWidth: w * 0.2, color: "#2e2c34", font: "system-ui, sans-serif" });
    }
    if (icon) printIcon(c, icon, { x: w / 2, y: h * 0.8, size: w * 0.15, color: "#2e2c34" });
  },
});

/** A round gauge with a needle that swings to its value, such as for fuel or pressure. */
export function Dial({ value, most, step, radius = 0.45, icon, position = [0, 0, 0], lean = 0.25 }: DialProps) {
  const needle = useRef<Group>(null);
  const motion = useRef({ at: 0, speed: 0 });
  useFrame((_, frame) => {
    if (!needle.current) return;
    const delta = Math.min(frame, 0.04);
    const m = motion.current;
    // It swings a little past its value, like a real one.
    m.speed += ((Math.min(value, most) / most - m.at) * 60 - m.speed * 7) * delta;
    m.at = MathUtils.clamp(m.at + m.speed * delta, -0.03, 1.03);
    needle.current.rotation.y = -(m.at * 2 - 1) * SWEEP;
  });
  return (
    <group position={[position[0], position[1] + Math.sin(lean) * radius * 0.9, position[2]]} rotation={[lean, 0, 0]}>
      <Disc radius={radius * 1.12} height={0.1} color="#3a3c45" />
      <Disc radius={radius * 1.08} height={0.03} color="#d9a441" face={dialFace(most, step, icon)} position={[0, 0.1, 0]} />
      <group ref={needle} position={[0, 0.15, 0]}>
        <mesh position={[0, 0, -radius * 0.34]} castShadow>
          <boxGeometry args={[radius * 0.07, 0.015, radius * 0.95]} />
          <meshStandardMaterial color="#c23b2a" roughness={0.5} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[radius * 0.11, radius * 0.13, 0.04, 16]} />
          <meshStandardMaterial color="#3a3c45" roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}
