import { Lamp, Slab, Still, type Vec3 } from "@bored/table";
import { usePrefs } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type ReactNode } from "react";
import { CatmullRomCurve3, Color as PaintColor, DoubleSide, LatheGeometry, MathUtils, Shape, TubeGeometry, Vector2, Vector3, type Group, type MeshStandardMaterial } from "three";
import { BRASS, crestFace, PAINT } from "./look.js";
import type { Color } from "./rules.js";
import { CityAir } from "./weather.js";

/** Everything three-dimensional that belongs to the expedition, built from simple shapes. */
const WOOD = "#7a5230";
const DARK_WOOD = "#4a3020";

function Box({ size, at, color, rough = 0.85, turn = 0 }: { size: Vec3; at: Vec3; color: string; rough?: number; turn?: number }) {
  return (
    <mesh position={at} rotation={[0, turn, 0]} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={rough} />
    </mesh>
  );
}

/** Windows, doors, lava and lamps: dull until somebody gets here, and then they light up slowly. */
function Shine({ color, on, dull = 0.12, bright = 1.5 }: { color: string; on: boolean; dull?: number; bright?: number }) {
  const material = useRef<MeshStandardMaterial>(null);
  useFrame((_, delta) => {
    if (material.current) material.current.emissiveIntensity = MathUtils.damp(material.current.emissiveIntensity, on ? bright : dull, 2, delta);
  });
  return <meshStandardMaterial ref={material} color={color} emissive={color} emissiveIntensity={dull} roughness={0.6} side={DoubleSide} />;
}

function Temple({ on }: { on: boolean }) {
  const roof = useMemo(() => new Shape([new Vector2(-0.56, 0), new Vector2(0.56, 0), new Vector2(0, 0.24)]), []);
  return (
    <>
      <Box size={[1.16, 0.07, 0.86]} at={[0, 0.035, 0]} color="#6f9fb5" />
      <Box size={[1.04, 0.07, 0.74]} at={[0, 0.105, 0]} color="#8ab9c8" />
      <mesh position={[0, 0.36, -0.03]} castShadow>
        <boxGeometry args={[0.72, 0.44, 0.42]} />
        <Shine color="#7ff3ea" on={on} />
      </mesh>
      {[-0.42, -0.14, 0.14, 0.42].flatMap((x) =>
        [-0.27, 0.27].map((z) => (
          <mesh key={`${x} ${z}`} position={[x, 0.37, z]} castShadow receiveShadow>
            <cylinderGeometry args={[0.055, 0.068, 0.46, 12]} />
            <meshStandardMaterial color="#d8f0ee" roughness={0.6} />
          </mesh>
        )),
      )}
      <Box size={[1.08, 0.07, 0.76]} at={[0, 0.635, 0]} color="#b9dcdf" />
      <mesh position={[0, 0.67, -0.36]} castShadow>
        <extrudeGeometry args={[roof, { depth: 0.72, bevelEnabled: false }]} />
        <meshStandardMaterial color="#4f93a8" roughness={0.7} />
      </mesh>
    </>
  );
}

function Pyramid({ on }: { on: boolean }) {
  return (
    <>
      {Array.from({ length: 6 }, (_, i) => (
        <Box key={i} size={[1.16 - i * 0.18, 0.14, 1.06 - i * 0.165]} at={[0, 0.07 + i * 0.14, 0]} color={i % 2 ? "#d6a556" : "#c79345"} />
      ))}
      <mesh position={[0, 0.95, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.17, 0.22, 4]} />
        <Shine color="#ffd45c" on={on} dull={0.25} />
      </mesh>
      <Box size={[0.36, 0.32, 0.2]} at={[0, 0.16, 0.5]} color="#a87430" />
      <mesh position={[0, 0.13, 0.605]}>
        <planeGeometry args={[0.18, 0.24]} />
        <Shine color="#ffb93d" on={on} />
      </mesh>
      {[-0.46, 0.46].map((x) => (
        <mesh key={x} position={[x, 0.24, 0.56]} castShadow>
          <cylinderGeometry args={[0.025, 0.055, 0.48, 4]} />
          <meshStandardMaterial color="#b98338" roughness={0.8} />
        </mesh>
      ))}
    </>
  );
}

const LEAVES: [x: number, y: number, z: number, size: number][] = [
  [0, 1.12, -0.05, 0.34], [-0.34, 0.95, -0.1, 0.27], [0.36, 0.98, -0.08, 0.28], [0.02, 0.98, -0.34, 0.28], [-0.16, 1.26, -0.12, 0.2], [0.2, 1.24, 0.02, 0.19],
];

function TreeVillage({ on }: { on: boolean }) {
  return (
    <>
      <mesh position={[0, 0.45, -0.08]} castShadow receiveShadow>
        <cylinderGeometry args={[0.13, 0.27, 0.9, 9]} />
        <meshStandardMaterial color="#5a3c25" roughness={0.95} flatShading />
      </mesh>
      {LEAVES.map(([x, y, z, size], i) => (
        <mesh key={i} position={[x, y, z]} castShadow receiveShadow>
          <icosahedronGeometry args={[size, 1]} />
          <meshStandardMaterial color={["#3f8a4a", "#317440", "#4a9a52"][i % 3]!} roughness={0.9} flatShading />
        </mesh>
      ))}
      {([[-0.33, 0.44, 0.16, 0.13], [0.33, 0.56, 0.12, 0.12], [0.04, 0.22, 0.3, 0.14]] as const).map(([x, y, z, s]) => (
        <group key={x} position={[x, y, z]}>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[s * 1.55, s * 1.4, 0.035, 10]} />
            <meshStandardMaterial color={WOOD} roughness={0.9} />
          </mesh>
          <mesh position={[0, -y / 2, 0]} castShadow>
            <cylinderGeometry args={[0.018, 0.018, y, 6]} />
            <meshStandardMaterial color={DARK_WOOD} />
          </mesh>
          <Box size={[s * 1.5, s * 1.3, s * 1.4]} at={[0, s * 0.7, 0]} color="#a87342" />
          <mesh position={[0, s * 0.62, s * 0.72]}>
            <planeGeometry args={[s * 0.6, s * 0.8]} />
            <Shine color="#ffd766" on={on} dull={0.2} />
          </mesh>
          <mesh position={[0, s * 1.8, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[s * 1.45, s * 1.1, 4]} />
            <meshStandardMaterial color="#d3a04a" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </>
  );
}

function IcePalace({ on }: { on: boolean }) {
  return (
    <>
      <Box size={[1.1, 0.34, 0.5]} at={[0, 0.17, 0]} color="#cfeaf4" rough={0.25} />
      {([[-0.5, 0.05, 0.62, 0.1], [0.5, 0.05, 0.7, 0.1], [-0.27, -0.08, 0.95, 0.12], [0.28, -0.08, 0.86, 0.12], [0, -0.14, 1.3, 0.17]] as const).map(([x, z, tall, wide]) => (
        <group key={x} position={[x, 0, z]}>
          <mesh position={[0, tall * 0.33, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[wide, wide * 1.15, tall * 0.66, 6]} />
            <meshStandardMaterial color="#a9d8ec" roughness={0.18} metalness={0.1} flatShading />
          </mesh>
          <mesh position={[0, tall * 0.83, 0]} castShadow>
            <coneGeometry args={[wide * 1.15, tall * 0.36, 6]} />
            <Shine color="#8fdcff" on={on} dull={0.18} bright={0.8} />
          </mesh>
        </group>
      ))}
      <Box size={[0.42, 0.46, 0.14]} at={[0, 0.23, 0.27]} color="#e8f7fc" rough={0.25} />
      <mesh position={[0, 0.17, 0.345]}>
        <planeGeometry args={[0.22, 0.32]} />
        <Shine color="#ffe2a0" on={on} />
      </mesh>
    </>
  );
}

function Volcano({ on }: { on: boolean }) {
  const slope = useMemo(
    () => new LatheGeometry([[0.64, 0], [0.5, 0.18], [0.36, 0.45], [0.25, 0.74], [0.2, 0.92], [0.13, 0.9], [0.1, 0.8]].map(([x, y]) => new Vector2(x, y)), 11),
    [],
  );
  return (
    <>
      <mesh geometry={slope} castShadow receiveShadow>
        <meshStandardMaterial color="#5a2f30" roughness={0.95} flatShading side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.85, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.15, 16]} />
        <Shine color="#ff7a2a" on={on} dull={0.7} bright={2} />
      </mesh>
      {([[0.15, 0.4], [-0.75, 0.32], [1.1, 0.26]] as const).map(([turn, long]) => (
        <group key={turn} rotation={[0, turn, 0]}>
          <mesh position={[0, 0.64, 0.3]} rotation={[-0.33, 0, 0]}>
            <boxGeometry args={[0.055, long * 1.4, 0.03]} />
            <Shine color="#ff6a1f" on={on} dull={0.45} bright={1.8} />
          </mesh>
        </group>
      ))}
      {([[-0.4, 0.3], [-0.25, 0.42], [0.27, 0.36], [0.42, 0.26]] as const).map(([x, tall]) => (
        <Box key={x} size={[0.12, tall, 0.12]} at={[x, tall / 2, 0.5]} color="#3b2024" />
      ))}
      <Box size={[0.3, 0.3, 0.12]} at={[0, 0.15, 0.56]} color="#4a282b" />
      <mesh position={[0, 0.11, 0.625]}>
        <planeGeometry args={[0.15, 0.2]} />
        <Shine color="#ffb347" on={on} />
      </mesh>
    </>
  );
}

const CITIES: Record<Color, { body: (props: { on: boolean }) => ReactNode; light: string }> = {
  blue: { body: Temple, light: "#6fe9ff" },
  yellow: { body: Pyramid, light: "#ffc04a" },
  green: { body: TreeVillage, light: "#d9ff7a" },
  white: { body: IcePalace, light: "#a9e4ff" },
  red: { body: Volcano, light: "#ff6a2a" },
};

/** The lost city at the end of a path. It wakes up when somebody finds it. */
export function City({ color, position: [x, y, z], found }: { color: Color; position: Vec3; found: boolean }) {
  const { body: Body, light } = CITIES[color];
  const { simpleGraphics } = usePrefs();
  return (
    <>
      <Slab size={[1.3, 1.44]} thickness={0.07} radius={0.12} color={PAINT[color]} position={[x, y, z]} face={crestFace(color)} />
      <group position={[x, y + 0.07, z - 0.12]} scale={0.98}>
        <Still>
          <Body on={found} />
        </Still>
        {!simpleGraphics && <Lamp position={[0, 0.7, 0.85]} color={light} intensity={5} distance={4} on={found} />}
      </group>
      <CityAir color={color} position={[x, y, z]} found={found} />
    </>
  );
}

const PLANKS = 9;
const SPAN = 0.92;
/** How high the bridge is, from -0.5 at one end to 0.5 at the other. It hangs down in the middle. */
const sag = (t: number) => 0.09 + t * t * 0.3;

/** Two ropes and some planks over the river. */
export function RopeBridge({ position, across }: { position: Vec3; across: boolean }) {
  const ropes = useMemo(
    () =>
      [-0.2, 0.2].map((z) => {
        const points = Array.from({ length: 9 }, (_, i) => new Vector3((i / 8 - 0.5) * SPAN, sag(i / 8 - 0.5) + 0.17, z));
        return new TubeGeometry(new CatmullRomCurve3(points), 16, 0.014, 5);
      }),
    [],
  );
  return (
    <group position={position} rotation={[0, across ? 0 : Math.PI / 2, 0]}>
      <Still>
      {Array.from({ length: PLANKS }, (_, i) => {
        const t = i / (PLANKS - 1) - 0.5;
        return <Box key={i} size={[0.075, 0.025, 0.4 - (i % 3) * 0.02]} at={[t * SPAN, sag(t), 0]} color={i % 2 ? "#8a6038" : "#75502f"} />;
      })}
      {ropes.map((rope, i) => (
        <mesh key={i} geometry={rope} castShadow>
          <meshStandardMaterial color="#cdb07a" roughness={1} />
        </mesh>
      ))}
      {[-0.5, 0.5].flatMap((x) =>
        [-0.2, 0.2].map((z) => (
          <mesh key={`${x} ${z}`} position={[x * SPAN, 0.19, z]} castShadow>
            <cylinderGeometry args={[0.028, 0.034, 0.38, 7]} />
            <meshStandardMaterial color={DARK_WOOD} roughness={0.95} />
          </mesh>
        )),
      )}
      </Still>
    </group>
  );
}

/** Planted in the river by whoever crossed it. */
export function Flag({ position, color }: { position: Vec3; color: string }) {
  const cloth = useRef<Group>(null);
  const shape = useMemo(() => new Shape([new Vector2(0, 0), new Vector2(0, 0.3), new Vector2(0.44, 0.15)]), []);
  useFrame(({ clock }) => {
    if (cloth.current) cloth.current.rotation.y = Math.sin(clock.elapsedTime * 1.7 + position[2]) * 0.3;
  });
  return (
    <group position={position}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.026, 0.8, 8]} />
        <meshStandardMaterial color="#d9c08c" roughness={0.8} />
      </mesh>
      <group ref={cloth} position={[0, 0.5, 0]}>
        <mesh castShadow>
          <shapeGeometry args={[shape]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.25} roughness={0.8} side={DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

/** How much room a standing explorer takes, before scaling. */
export const EXPLORER = { radius: 0.27, height: 0.92 };

/** Somebody in a coat and hat of the player's colour, with a backpack. A researcher has a brass hatband, and a lamp that shines in that colour. */
export function ExplorerBody({ color, researcher }: { color: string; researcher: boolean }) {
  const { simpleGraphics } = usePrefs();
  const lit = researcher && !simpleGraphics;
  // So close to a lamp of the same colour, ordinary cloth would burn out.
  const cloth = useMemo(() => new PaintColor(color).multiplyScalar(lit ? 0.6 : 1), [color, lit]);
  const coat = useMemo(
    () => new LatheGeometry([[0, 0], [0.26, 0], [0.27, 0.05], [0.22, 0.2], [0.15, 0.4], [0.17, 0.48], [0.13, 0.56], [0, 0.58]].map(([x, y]) => new Vector2(x, y)), 20),
    [],
  );
  const hat = useMemo(
    () => new LatheGeometry([[0, 0.72], [0.27, 0.7], [0.28, 0.73], [0.15, 0.76], [0.135, 0.88], [0.1, 0.92], [0, 0.89]].map(([x, y]) => new Vector2(x, y)), 20),
    [],
  );
  return (
    <group>
      <mesh geometry={coat} castShadow receiveShadow>
        <meshStandardMaterial color={cloth} emissive={color} emissiveIntensity={lit ? 0.04 : 0.12} roughness={lit ? 0.9 : 0.55} />
      </mesh>
      <mesh position={[0, 0.65, 0]} castShadow>
        <sphereGeometry args={[0.125, 18, 14]} />
        <meshStandardMaterial color="#e0b083" roughness={0.7} />
      </mesh>
      <mesh geometry={hat} castShadow>
        <meshStandardMaterial color={cloth} emissive={color} emissiveIntensity={0.18} roughness={0.7} side={DoubleSide} />
      </mesh>
      <mesh position={[0, 0.775, 0]}>
        <cylinderGeometry args={researcher ? [0.158, 0.175, 0.06, 20] : [0.152, 0.158, 0.035, 20]} />
        <meshStandardMaterial color={researcher ? BRASS : "#3b2a1a"} metalness={researcher ? 0.5 : 0} roughness={researcher ? 0.3 : 0.8} />
      </mesh>
      <group position={[0, 0.4, -0.18]}>
        <Box size={[0.24, 0.25, 0.13]} at={[0, 0, 0]} color="#6b4a2b" />
        <mesh position={[0, 0.16, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.055, 0.055, 0.3, 12]} />
          <meshStandardMaterial color="#c9b283" roughness={0.9} />
        </mesh>
      </group>
      {researcher && (
        <group position={[0.24, 0.36, 0.12]}>
          <mesh>
            <sphereGeometry args={[0.065, 12, 10]} />
            <meshBasicMaterial color={color} />
          </mesh>
          <mesh position={[0, 0.075, 0]}>
            <coneGeometry args={[0.055, 0.05, 10]} />
            <meshBasicMaterial color={color} />
          </mesh>
          {[-0.06, 0.055].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <cylinderGeometry args={[0.058, 0.058, 0.02, 12]} />
              <meshStandardMaterial color={BRASS} metalness={0.5} roughness={0.35} />
            </mesh>
          ))}
        </group>
      )}
      {/* In the middle of the coat, which it cannot light from the inside. What is left is an even pool around their feet. */}
      {lit && <Lamp position={[0, 0.4, 0]} color={color} intensity={2.2} distance={1.5} flicker={0.2} />}
    </group>
  );
}

/** How much room the lantern takes. */
export const LANTERN = { radius: 0.3, height: 0.9 };

/** Stands beside whoever is playing, and lights their side of the table. */
export function Lantern() {
  const flame = useRef<Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    flame.current?.scale.set(1 + Math.sin(t * 9) * 0.06, 1 + Math.sin(t * 13 + 1) * 0.12, 1);
  });
  return (
    <>
      {/* So close to its own flame, ordinary shading would burn out. */}
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.26, 0.31, 0.12, 20]} />
        <meshBasicMaterial color="#8f5e1e" />
      </mesh>
      <mesh position={[0, 0.36, 0]}>
        <cylinderGeometry args={[0.19, 0.21, 0.48, 20, 1, true]} />
        <meshBasicMaterial color="#ff9a30" transparent opacity={0.6} depthWrite={false} side={DoubleSide} />
      </mesh>
      <group ref={flame} position={[0, 0.18, 0]}>
        <mesh position={[0, 0.13, 0]} scale={[1, 1.9, 1]}>
          <sphereGeometry args={[0.075, 14, 12]} />
          <meshBasicMaterial color="#fff0b0" />
        </mesh>
      </group>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.cos((i * Math.PI) / 2 + 0.78) * 0.21, 0.36, Math.sin((i * Math.PI) / 2 + 0.78) * 0.21]}>
          <cylinderGeometry args={[0.014, 0.014, 0.5, 6]} />
          <meshBasicMaterial color="#74490f" />
        </mesh>
      ))}
      <mesh position={[0, 0.7, 0]}>
        <coneGeometry args={[0.28, 0.2, 20]} />
        <meshBasicMaterial color="#b57c2c" />
      </mesh>
      <mesh position={[0, 0.86, 0]}>
        <torusGeometry args={[0.09, 0.016, 8, 20]} />
        <meshBasicMaterial color="#b57c2c" />
      </mesh>
      <Lamp position={[0, 1.15, 0]} color="#ffb150" intensity={34} distance={15} flicker={0.22} />
    </>
  );
}
