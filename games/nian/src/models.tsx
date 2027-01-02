import { Lamp, printIcon, printText, Slab, useFace, type Face, type Vec3 } from "@bored/table";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef, type ReactNode } from "react";
import { AdditiveBlending, CatmullRomCurve3, Color, RepeatWrapping, TubeGeometry, Vector3, type Group } from "three";
import { GOLD, RED } from "./look.js";
import { numberOf, type Animal } from "./rules.js";

const Paint = ({ color }: { color: string }) => <meshStandardMaterial color={color} roughness={0.6} />;
const Ball = ({ at, size, color, turn = [0, 0, 0] }: { at: Vec3; size: Vec3; color: string; turn?: Vec3 }) => (
  <mesh position={at} scale={size} rotation={turn} castShadow>
    <sphereGeometry args={[1, 18, 14]} />
    <Paint color={color} />
  </mesh>
);
const Cone = ({ at, size, color, turn = [0, 0, 0] }: { at: Vec3; size: [radius: number, height: number]; color: string; turn?: Vec3 }) => (
  <mesh position={at} rotation={turn} castShadow>
    <coneGeometry args={[...size, 12]} />
    <Paint color={color} />
  </mesh>
);
function Rope({ points, width, color }: { points: Vec3[]; width: number; color: string }) {
  const shape = useMemo(() => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 28, width, 8), []);
  return (
    <mesh geometry={shape} castShadow>
      <Paint color={color} />
    </mesh>
  );
}
const Pair = ({ children }: { children: (side: 1 | -1) => ReactNode }) => <>{children(-1)}{children(1)}</>;

/** Carved and painted. They look towards the player, a little to the right. */
const COAT: Record<Animal, [body: string, light: string]> = {
  rat: ["#8d93a6", "#e9b6b2"], ox: ["#7a4b2c", "#ecd9b4"], tiger: ["#e88a26", "#fbe9cd"], rabbit: ["#f5efe6", "#f0a9ae"],
  dragon: ["#2f9a5d", "#f2c14b"], snake: ["#5f9c34", "#e8d468"], horse: ["#a5552c", "#2f1d16"], goat: ["#ece4d3", "#8a7358"],
  monkey: ["#94602f", "#f0cb9d"], rooster: ["#f6ead4", "#d8322a"], dog: ["#d99a50", "#fbf0dc"], pig: ["#f2a3a5", "#db7c84"],
};
const DARK = "#1f1512";

/** What only some animals have on their heads, around [0, 0, 0]. */
function Extras({ animal, body, light }: { animal: Animal; body: string; light: string }) {
  switch (animal) {
    case "rat":
      return <Pair>{(s) => <><Ball at={[s * 0.17, 0.16, -0.02]} size={[0.13, 0.13, 0.04]} color={body} /><Ball at={[s * 0.17, 0.16, 0.015]} size={[0.08, 0.08, 0.03]} color={light} /></>}</Pair>;
    case "ox":
      return <Pair>{(s) => <><Cone at={[s * 0.25, 0.16, 0]} size={[0.06, 0.28]} color={light} turn={[0, 0, s * -0.9]} /><Ball at={[s * 0.2, 0.02, -0.02]} size={[0.1, 0.05, 0.05]} color={body} /></>}</Pair>;
    case "tiger":
      return <Pair>{(s) => <><Ball at={[s * 0.15, 0.17, 0]} size={[0.07, 0.07, 0.04]} color={body} /><Ball at={[s * 0.1, 0.13, 0.13]} size={[0.018, 0.06, 0.05]} color={DARK} /></>}</Pair>;
    case "rabbit":
      return <Pair>{(s) => <><Ball at={[s * 0.09, 0.32, -0.04]} size={[0.06, 0.22, 0.035]} color={body} turn={[-0.25, 0, s * -0.16]} /><Ball at={[s * 0.09, 0.32, -0.012]} size={[0.032, 0.16, 0.025]} color={light} turn={[-0.25, 0, s * -0.16]} /></>}</Pair>;
    case "horse":
      return (
        <>
          <Pair>{(s) => <Cone at={[s * 0.09, 0.2, -0.02]} size={[0.045, 0.14]} color={body} />}</Pair>
          <Ball at={[0, 0.1, -0.12]} size={[0.06, 0.18, 0.1]} color={light} />
        </>
      );
    case "goat":
      return (
        <>
          <Pair>{(s) => <><mesh position={[s * 0.19, 0.12, -0.03]} rotation={[0, s * 0.7, 0]} castShadow><torusGeometry args={[0.1, 0.035, 8, 18, 4.6]} /><Paint color={light} /></mesh></>}</Pair>
          <Cone at={[0, -0.2, 0.14]} size={[0.06, 0.16]} color={light} turn={[Math.PI, 0, 0]} />
        </>
      );
    case "monkey":
      return (
        <>
          <Pair>{(s) => <><Ball at={[s * 0.2, 0.02, 0]} size={[0.085, 0.085, 0.04]} color={light} /></>}</Pair>
          <Ball at={[0, -0.02, 0.09]} size={[0.14, 0.14, 0.11]} color={light} />
        </>
      );
    case "dog":
      return <Pair>{(s) => <Ball at={[s * 0.19, 0.02, 0]} size={[0.06, 0.16, 0.09]} color="#8a5526" turn={[0, 0, s * 0.3]} />}</Pair>;
    case "pig":
      return <Pair>{(s) => <><Cone at={[s * 0.13, 0.17, 0]} size={[0.07, 0.13]} color={light} turn={[0.4, 0, s * -0.4]} /></>}</Pair>;
    case "dragon":
      return (
        <>
          <Pair>{(s) => <><Cone at={[s * 0.1, 0.25, -0.04]} size={[0.035, 0.26]} color={light} turn={[-0.4, 0, s * -0.35]} /><Rope points={[[s * 0.1, -0.05, 0.2], [s * 0.26, 0, 0.26], [s * 0.34, -0.1, 0.18]]} width={0.014} color={light} /></>}</Pair>
          <Ball at={[0, 0, -0.14]} size={[0.24, 0.2, 0.07]} color={light} />
        </>
      );
    default:
      return null;
  }
}

function Head({ animal, body, light, size = 1 }: { animal: Animal; body: string; light: string; size?: number }) {
  const long = { rat: 0.13, ox: 0.15, tiger: 0.09, rabbit: 0.07, dragon: 0.18, snake: 0.1, horse: 0.2, goat: 0.13, monkey: 0.03, rooster: 0, dog: 0.13, pig: 0.1 }[animal];
  return (
    <group scale={size}>
      <Ball at={[0, 0, 0]} size={[0.18, 0.17, 0.17]} color={body} />
      {long > 0 && <Ball at={[0, -0.06, 0.1 + long / 2]} size={[0.11, 0.09, 0.06 + long / 2]} color={["pig", "rat", "ox", "dog", "tiger"].includes(animal) ? light : body} />}
      <Pair>{(s) => <Ball at={[s * 0.08, 0.05, 0.15]} size={[0.028, 0.034, 0.02]} color={DARK} />}</Pair>
      {animal !== "monkey" && animal !== "dragon" && animal !== "snake" && <Ball at={[0, -0.03, 0.16 + long]} size={[0.035, 0.028, 0.025]} color={DARK} />}
      <Extras animal={animal} body={body} light={light} />
    </group>
  );
}

function Carving({ animal }: { animal: Animal }) {
  const [body, light] = COAT[animal];
  if (animal === "snake" || animal === "dragon") {
    const wide = animal === "dragon" ? 0.1 : 0.085;
    const spine: Vec3[] = animal === "dragon"
      ? [[-0.5, 0.12, -0.1], [-0.3, 0.3, 0.08], [-0.05, 0.14, -0.12], [0.16, 0.24, 0], [0.24, 0.5, 0.05], [0.2, 0.62, 0.14]]
      : [[-0.38, 0.08, 0.2], [0.1, 0.08, 0.28], [0.36, 0.1, 0], [0, 0.12, -0.24], [-0.24, 0.16, 0], [0.02, 0.3, 0.06], [0.1, 0.52, 0.06], [0.1, 0.62, 0.12]];
    const [x, y, z] = spine.at(-1)!;
    return (
      <>
        <Rope points={spine} width={wide} color={body} />
        {spine.slice(0, -1).map((at, i) => (animal === "dragon" ? <Cone key={i} at={[at[0], at[1] + 0.13, at[2]]} size={[0.06, 0.13]} color={light} /> : <Ball key={i} at={[at[0], at[1] + 0.045, at[2]]} size={[0.06, 0.055, 0.06]} color={light} />))}
        <group position={[x, y + 0.06, z]} rotation={[-0.15, 0.2, 0]}>
          <Head animal={animal} body={body} light={light} size={animal === "dragon" ? 1 : 0.85} />
        </group>
      </>
    );
  }
  if (animal === "rooster") {
    return (
      <>
        <Ball at={[-0.03, 0.34, 0]} size={[0.27, 0.22, 0.2]} color={body} />
        <Ball at={[0.15, 0.55, 0.05]} size={[0.12, 0.2, 0.12]} color={body} turn={[0, 0, -0.25]} />
        {[-0.5, -0.15, 0.2].map((turn, i) => <Ball key={turn} at={[-0.3 - i * 0.02, 0.5 - i * 0.07, 0]} size={[0.06, 0.25, 0.05]} color={["#1f6a4c", "#274d86", light][i]!} turn={[0, 0, 0.5 - turn]} />)}
        {[-0.07, 0.02, 0.1].map((x) => <Ball key={x} at={[0.18 + x, 0.77 - Math.abs(x - 0.02) * 0.3, 0.05]} size={[0.045, 0.075, 0.03]} color={light} />)}
        <Cone at={[0.25, 0.6, 0.16]} size={[0.045, 0.13]} color={GOLD} turn={[1.5, 0, -0.7]} />
        <Ball at={[0.22, 0.49, 0.15]} size={[0.035, 0.06, 0.03]} color={light} />
        <Ball at={[0.17, 0.65, 0.155]} size={[0.024, 0.028, 0.02]} color={DARK} />
        <Pair>{(s) => <mesh position={[0, 0.09, s * 0.07]} castShadow><cylinderGeometry args={[0.02, 0.02, 0.2, 6]} /><Paint color={GOLD} /></mesh>}</Pair>
      </>
    );
  }
  const tall = { horse: 0.34, ox: 0.24, goat: 0.26, dog: 0.24, tiger: 0.22, monkey: 0.2, pig: 0.16, rabbit: 0.12, rat: 0.1 }[animal as "ox"] ?? 0.2;
  const thick = { ox: 0.24, pig: 0.25, tiger: 0.2, rabbit: 0.2, rat: 0.18, horse: 0.19 }[animal as "ox"] ?? 0.18;
  const neck = { horse: 0.34, goat: 0.24, dog: 0.2, rabbit: 0.2, monkey: 0.26, rat: 0.1, ox: 0.15, tiger: 0.17, pig: 0.1 }[animal as "ox"] ?? 0.2;
  const middle = tall + thick * 0.85;
  return (
    <>
      <Ball at={[-0.08, middle, 0]} size={[0.34, thick, thick]} color={body} />
      <Ball at={[0.17, middle + neck * 0.45, 0.03]} size={[0.14, 0.13 + neck * 0.45, 0.13]} color={body} turn={[0, 0, -0.3]} />
      {[-0.27, 0.13].flatMap((x) => [-0.11, 0.11].map((z) => (
        <mesh key={`${x} ${z}`} position={[x, tall / 2, z]} castShadow>
          <cylinderGeometry args={[0.055, 0.06, tall + 0.06, 8]} />
          <Paint color={animal === "goat" || animal === "horse" ? light : body} />
        </mesh>
      )))}
      {animal === "tiger" && [-0.28, -0.14, 0, 0.12].map((x) => <mesh key={x} position={[x, middle, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[thick * (1 - ((x + 0.08) / 0.5) ** 2 * 1.2), 0.018, 6, 22]} /><Paint color={DARK} /></mesh>)}
      {animal === "goat" && [-0.3, -0.12, 0.06].flatMap((x) => [-0.1, 0.1].map((z) => <Ball key={`${x} ${z}`} at={[x, middle + 0.07, z]} size={[0.13, 0.13, 0.11]} color={body} />))}
      {animal === "rabbit" || animal === "goat" ? (
        <Ball at={[-0.42, middle + 0.05, 0]} size={[0.08, 0.08, 0.08]} color={body} />
      ) : (
        <Rope points={animal === "pig" ? [[-0.4, middle, 0], [-0.48, middle + 0.06, 0.04], [-0.45, middle + 0.12, -0.02], [-0.52, middle + 0.14, 0.02]] : animal === "horse" ? [[-0.4, middle + 0.06, 0], [-0.52, middle + 0.02, 0], [-0.54, middle - 0.24, 0]] : [[-0.38, middle + 0.04, 0], [-0.56, middle + 0.1, 0.02], [-0.56, middle + 0.28, 0.08]]} width={animal === "horse" ? 0.05 : animal === "rat" ? 0.02 : 0.032} color={["rat", "horse", "pig"].includes(animal) ? light : body} />
      )}
      <group position={[0.28, middle + neck + 0.06, 0.08]} rotation={[-0.1, 0.55, 0]}>
        <Head animal={animal} body={body} light={light} size={1.15} />
      </group>
    </>
  );
}

const numberTag = (number: number): Face => ({
  key: `nian tag ${number}`,
  pixels: 96,
  draw: (c, w, h) => {
    c.fillStyle = RED;
    c.fillRect(0, 0, w, h);
    printText(c, `${number}`, { x: w / 2, y: h / 2, size: h * 0.85, maxWidth: w * 0.85, color: "#fff3dc" });
  },
});

export const FIGURE = { radius: 0.44, height: 0.9 };
/** One of the twelve, on a base in the colour of whoever plays it. */
export const Figure = memo(({ animal, color }: { animal: Animal; color: string }) => (
  <>
    <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[0.42, 0.45, 0.1, 30]} />
      <Paint color={color} />
    </mesh>
    {/* It leans back a little, as players see it from above. */}
    <group position={[0.02, 0.12, 0]} rotation={[-0.5, 0, 0]} scale={1.12}>
      <Carving animal={animal} />
    </group>
    <group position={[0, 0.1, 0.43]}>
      <Slab size={[0.44, 0.34]} thickness={0.05} radius={0.06} color={RED} face={numberTag(numberOf(animal))} />
    </group>
  </>
));

const symbolFace = (icon: IconDefinition, color: string): Face => ({
  key: `nian lantern ${icon.iconName} ${color}`,
  pixels: 128,
  draw: (c, w, h) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(w / 2, h / 2, w * 0.48, 0, 7);
    c.fill();
    printIcon(c, icon, { x: w / 2, y: h / 2, size: w * 0.6, color: "#2a0d08" });
  },
});
const shine: Face = {
  key: "nian shine",
  pixels: 64,
  draw: (c, w, h) => {
    const light = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    light.addColorStop(0, "rgba(255,255,255,1)");
    light.addColorStop(0.35, "rgba(255,255,255,.35)");
    light.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
  },
};

/** A round paper lantern with a player's symbol, and its reflection in the water this far below. */
export function Lantern({ color, icon, above }: { color: string; icon: IconDefinition; above: number }) {
  const symbol = useFace(symbolFace(icon, color));
  const glow = useFace(shine);
  const swing = useRef<Group>(null);
  const mirror = useRef<Group>(null);
  const seed = useMemo(() => Math.random() * 9, []);
  const paper = useMemo(() => `#${new Color(color).lerp(new Color(RED), 0.3).getHexString()}`, [color]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    swing.current?.rotation.set(0, 0, Math.sin(t * 1.1) * 0.07);
    mirror.current?.scale.set(1 + Math.sin(t * 2.3) * 0.1, 1, 1 + Math.sin(t * 1.7) * 0.08);
  });
  return (
    <>
      <group ref={swing}>
        <mesh scale={[1, 0.84, 1]} castShadow>
          <sphereGeometry args={[0.36, 24, 16]} />
          <meshStandardMaterial color={paper} emissive={paper} emissiveIntensity={0.75} roughness={0.8} />
        </mesh>
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, end * 0.3, 0]}>
            <cylinderGeometry args={[0.15, 0.15, 0.06, 18]} />
            <meshStandardMaterial color={GOLD} emissive={GOLD} emissiveIntensity={0.3} />
          </mesh>
        ))}
        <mesh position={[0, -0.46, 0]}>
          <cylinderGeometry args={[0.03, 0.05, 0.26, 8]} />
          <meshStandardMaterial color={RED} emissive={RED} emissiveIntensity={0.4} />
        </mesh>
        {/* Turned towards the player, who looks down on it. */}
        <mesh position={[0, 0.24, 0.27]} rotation={[-0.84, 0, 0]}>
          <circleGeometry args={[0.25, 28]} />
          <meshBasicMaterial map={symbol} transparent />
        </mesh>
      </group>
      <group ref={mirror} position={[0, -above + 0.03, 0.12]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[1.15, 1.7, 1]}>
          <planeGeometry />
          <meshBasicMaterial map={glow} color={color} transparent opacity={0.6} depthWrite={false} blending={AdditiveBlending} />
        </mesh>
      </group>
    </>
  );
}

const waves: Face = {
  key: "nian waves",
  pixels: 512,
  draw: (c, w, h) => {
    c.fillStyle = "#12365c";
    c.fillRect(0, 0, w, h);
    c.lineWidth = w * 0.006;
    for (let row = 0; row < 8; ++row) {
      for (let i = -1; i < 9; ++i) {
        for (const r of [0.06, 0.038, 0.016]) {
          c.strokeStyle = `rgba(150,200,235,${0.32 - r * 2})`;
          c.beginPath();
          c.arc(((i + (row % 2) / 2) * w) / 8, ((row + 1) * h) / 8, r * w, Math.PI, 0);
          c.stroke();
        }
      }
    }
  },
};

/** The river at night, flowing slowly to the right. */
export function Water({ position, size: [width, depth] }: { position: Vec3; size: [number, number] }) {
  const map = useFace(waves);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(width / 4, depth / 4);
  useFrame(({ clock }) => void map.offset.set(-clock.elapsedTime * 0.012, Math.sin(clock.elapsedTime * 0.5) * 0.006));
  return (
    <mesh position={[position[0], 0.012, position[2]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[width, depth]} />
      <meshStandardMaterial map={map} roughness={0.28} metalness={0.25} emissive="#ffffff" emissiveMap={map} emissiveIntensity={0.3} />
    </mesh>
  );
}

/** Two posts with a rope, from which the lanterns hang. */
export function Rig({ posts: [a, b], height }: { posts: Vec3[]; height: number }) {
  if (!a || !b) return null;
  return (
    <>
      {[a, b].map((at, i) => (
        <mesh key={i} position={[at[0], height / 2, at[2]]} castShadow>
          <cylinderGeometry args={[0.05, 0.07, height, 10]} />
          <meshStandardMaterial color="#8f2a20" roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[(a[0] + b[0]) / 2, height, a[2]]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.018, 0.018, b[0] - a[0], 6]} />
        <meshStandardMaterial color={GOLD} />
      </mesh>
      <Lamp position={[a[0] * 0.6, 5.4, 1.4]} color="#ffc080" intensity={24} distance={18} flicker={0.12} swing={0.25} shadow />
      <Lamp position={[b[0] * 0.6, 5, 2]} color="#ffa468" intensity={14} distance={16} flicker={0.16} />
    </>
  );
}
