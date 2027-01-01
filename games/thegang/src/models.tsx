import { Glow, Lamp, type Vec3 } from "@bored/table";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { MathUtils, type Group, type MeshStandardMaterial } from "three";

const STEEL = { color: "#8d959c", metalness: 0.55, roughness: 0.38 };
const DARK_STEEL = { color: "#4b525a", metalness: 0.5, roughness: 0.45 };
const RADIUS = 1.12;

/** A round safe sunk into the table. It opens a little further with every gold bar. */
export function Vault({ position, gold, goal }: { position: Vec3; gold: number; goal: number }) {
  const door = useRef<Group>(null);
  const wheel = useRef<Group>(null);
  const open = useRef(gold / goal);
  useFrame((_, delta) => {
    const before = open.current;
    open.current = MathUtils.damp(before, gold / goal, 1.5, Math.min(delta, 0.05));
    if (door.current) door.current.rotation.y = open.current * 2.1;
    if (wheel.current) wheel.current.rotation.y += (open.current - before) * 14;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.06, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[RADIUS + 0.2, RADIUS + 0.26, 0.12, 48]} />
        <meshStandardMaterial {...DARK_STEEL} />
      </mesh>
      {Array.from({ length: 12 }, (_, i) => (
        <mesh key={i} position={[Math.cos((i * Math.PI) / 6) * (RADIUS + 0.11), 0.13, Math.sin((i * Math.PI) / 6) * (RADIUS + 0.11)]}>
          <sphereGeometry args={[0.045, 10, 8]} />
          <meshStandardMaterial {...STEEL} />
        </mesh>
      ))}
      <mesh position={[0, 0.122, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[RADIUS, 48]} />
        <meshStandardMaterial color="#14120f" roughness={0.9} />
      </mesh>
      {Array.from({ length: gold }, (_, i) => (
        <GoldBar key={i} position={i < 2 ? [0.02, 0.125, -0.26 + i * 0.52] : [0.02, 0.33, 0]} />
      ))}
      <Glow position={[0, 0.2, 0]} size={3.4} color="#ffc24a" strength={gold > 0 ? 0.5 : 0} breathing={0.15} />
      <Lamp position={[0, 1.3, 0.2]} color="#ffc860" intensity={6} distance={4} on={gold > 0} flicker={0.04} />
      {/* The door swings around its hinge. */}
      <group position={[-RADIUS + 0.05, 0.44, 0]}>
        <mesh castShadow position={[0, -0.14, 0]}>
          <cylinderGeometry args={[0.11, 0.11, 0.5, 16]} />
          <meshStandardMaterial {...STEEL} />
        </mesh>
        <group ref={door} rotation={[0, open.current * 2.1, 0]}>
          <group position={[RADIUS - 0.05, 0.12, 0]}>
            <mesh castShadow receiveShadow>
              <cylinderGeometry args={[RADIUS - 0.05, RADIUS, 0.16, 48]} />
              <meshStandardMaterial {...STEEL} />
            </mesh>
            <mesh position={[0, 0.09, 0]} castShadow>
              <cylinderGeometry args={[RADIUS * 0.68, RADIUS * 0.72, 0.06, 40]} />
              <meshStandardMaterial {...DARK_STEEL} />
            </mesh>
            <group ref={wheel} position={[0, 0.22, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <torusGeometry args={[0.42, 0.045, 10, 36]} />
                <meshStandardMaterial color="#c9a04a" metalness={0.5} roughness={0.35} />
              </mesh>
              {[0, 1, 2].map((i) => (
                <mesh key={i} rotation={[0, (i * Math.PI) / 3, 0]} castShadow>
                  <boxGeometry args={[1.02, 0.05, 0.07]} />
                  <meshStandardMaterial color="#c9a04a" metalness={0.5} roughness={0.35} />
                </mesh>
              ))}
              <mesh castShadow>
                <cylinderGeometry args={[0.11, 0.13, 0.14, 20]} />
                <meshStandardMaterial color="#e0bd6a" metalness={0.5} roughness={0.3} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

function GoldBar({ position }: { position: Vec3 }) {
  return (
    <group position={position}>
      {/* Four sides of a cone with a flat top make a bar. */}
      <mesh position={[0, 0.1, 0]} scale={[1.05, 1, 0.4]} castShadow receiveShadow>
        <cylinderGeometry args={[0.56, 0.7, 0.2, 4, 1, false, Math.PI / 4]} />
        <meshStandardMaterial color="#f2b632" metalness={0.55} roughness={0.28} emissive="#8a5200" emissiveIntensity={0.45} flatShading />
      </mesh>
    </group>
  );
}

/** A red warning light. The one that has just gone off flashes. */
export function Alarm({ position, on, flashing }: { position: Vec3; on: boolean; flashing: boolean }) {
  const glass = useRef<MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (!glass.current) return;
    const pulse = flashing ? 0.5 + 0.5 * Math.sin(clock.elapsedTime * 9) : 1;
    glass.current.emissiveIntensity = on ? 0.5 + 1.3 * pulse : 0.03;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.27, 0.3, 0.12, 28]} />
        <meshStandardMaterial {...DARK_STEEL} />
      </mesh>
      <mesh position={[0, 0.12, 0]} castShadow>
        <sphereGeometry args={[0.2, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial ref={glass} color={on ? "#ff3b30" : "#5c1b18"} emissive="#ff2a1f" roughness={0.25} />
      </mesh>
      <Glow color="#ff4030" size={1.9} position={[0, 0.14, 0]} strength={on ? 0.7 : 0} breathing={flashing ? 0.9 : 0.1} />
    </group>
  );
}
