import { Lamp, printIcon, printText, Slab, useFace, type Face, type Vec3 } from "@bored/table";
import { usePrefs } from "@bored/ui";
import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef, type ReactNode } from "react";
import { AdditiveBlending, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Shape, TubeGeometry, Vector3, type Group, type MeshStandardMaterial } from "three";
import type { LanternSpot } from "./layout.js";
import { GOLD, RED } from "./look.js";
import { numberOf, type Animal } from "./rules.js";

/** Folded paper: every surface is flat, and catches the light in its own way. */
const Paint = ({ color }: { color: string }) => <meshStandardMaterial color={color} roughness={0.95} flatShading />;
const Ball = ({ at, size, color, turn = [0, 0, 0] }: { at: Vec3; size: Vec3; color: string; turn?: Vec3 }) => (
  <mesh position={at} scale={size} rotation={turn} castShadow>
    <sphereGeometry args={[1.1, 6, 4]} />
    <Paint color={color} />
  </mesh>
);
const Cone = ({ at, size, color, turn = [0, 0, 0] }: { at: Vec3; size: [radius: number, height: number]; color: string; turn?: Vec3 }) => (
  <mesh position={at} rotation={turn} castShadow>
    <coneGeometry args={[size[0] * 1.15, size[1], 4]} />
    <Paint color={color} />
  </mesh>
);
function Rope({ points, width, color }: { points: Vec3[]; width: number; color: string }) {
  const shape = useMemo(() => new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), points.length * 3, width * 1.15, 4), []);
  return (
    <mesh geometry={shape} castShadow>
      <Paint color={color} />
    </mesh>
  );
}
const Pair = ({ children }: { children: (side: 1 | -1) => ReactNode }) => <>{children(-1)}{children(1)}</>;

/** Folded from paper. They look towards the player, a little to the right. */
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
          <Pair>{(s) => <><mesh position={[s * 0.19, 0.12, -0.03]} rotation={[0, s * 0.7, 0]} castShadow><torusGeometry args={[0.1, 0.04, 4, 7, 4.6]} /><Paint color={light} /></mesh></>}</Pair>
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

function Origami({ animal }: { animal: Animal }) {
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
          <cylinderGeometry args={[0.07, 0.045, tall + 0.06, 4]} />
          <Paint color={animal === "goat" || animal === "horse" ? light : body} />
        </mesh>
      )))}
      {animal === "tiger" && [-0.28, -0.14, 0, 0.12].map((x) => <mesh key={x} position={[x, middle, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[thick * (1 - ((x + 0.08) / 0.5) ** 2 * 1.2), 0.018, 4, 6]} /><Paint color={DARK} /></mesh>)}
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
      <cylinderGeometry args={[0.41, 0.46, 0.1, 8]} />
      <Paint color={color} />
    </mesh>
    {/* It leans back a little, as players see it from above. */}
    <group position={[0.02, 0.12, 0]} rotation={[-0.5, 0, 0]} scale={1.12}>
      <Origami animal={animal} />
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

/** A round paper lantern with a player's symbol, lying on the table from the string it hangs on. */
export function Lantern({ color, icon, size }: { color: string; icon: IconDefinition; size: number }) {
  const symbol = useFace(symbolFace(icon, color));
  const swing = useRef<Group>(null);
  const seed = useMemo(() => Math.random() * 9, []);
  const paper = useMemo(() => `#${new Color(color).lerp(new Color(RED), 0.3).getHexString()}`, [color]);
  useFrame(({ clock }) => void swing.current?.rotation.set(0, Math.sin((clock.elapsedTime + seed) * 1.1) * 0.09, 0));
  return (
    <group ref={swing} scale={size}>
      <mesh scale={[1.25, 0.8, 0.9]} castShadow>
        <sphereGeometry args={[1, 12, 8]} />
        <meshStandardMaterial color={paper} emissive={paper} emissiveIntensity={0.7} roughness={0.9} flatShading />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[0, 0, end * 0.86]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.5, 0.5, 0.16, 8]} />
          <meshStandardMaterial color={GOLD} emissive={GOLD} emissiveIntensity={0.3} flatShading />
        </mesh>
      ))}
      <mesh position={[0, 0.83, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.74, 28]} />
        <meshBasicMaterial map={symbol} transparent />
      </mesh>
    </group>
  );
}

/** What the lanterns hang on, with a tassel at the end. */
export const LanternString = ({ from: [x, y, top], length, size }: { from: Vec3; length: number; size: number }) => (
  <>
    <mesh position={[x, y * 0.6, top + length / 2]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[0.014, 0.014, length + size * 2.6, 5]} />
      <meshStandardMaterial color={GOLD} />
    </mesh>
    <mesh position={[x, y * 0.6, top + length + size * 1.35]} rotation={[-Math.PI / 2, 0, 0]}>
      <coneGeometry args={[size * 0.3, size * 0.8, 6]} />
      <Paint color={RED} />
    </mesh>
  </>
);

const SHEETS = ["#123a66", "#1a4f86", "#2466a3", "#3580bd", "#55a0d3", "#86c2e6"];
/** A sheet of paper with round waves cut out of its far edge. */
function wave(width: number, depth: number): Shape {
  const count = Math.round(width / 0.62);
  const r = width / count / 2;
  const shape = new Shape();
  shape.moveTo(width / 2, 0);
  shape.lineTo(width / 2, depth);
  for (let i = 0; i < count; ++i) shape.absarc(width / 2 - r - i * r * 2, depth, r, 0, Math.PI, false);
  shape.lineTo(-width / 2, 0);
  shape.closePath();
  return shape;
}

/** A river of paper waves, one sheet over the other, which slide past each other as in a paper theatre. */
export function Water({ position: [x, , z], size: [width, depth] }: { position: Vec3; size: [number, number] }) {
  const sheets = useRef<Group>(null);
  const step = depth / SHEETS.length;
  const sheet = useMemo(() => new ExtrudeGeometry(wave(width, step * 1.1), { depth: 0.014, bevelEnabled: false, curveSegments: 10 }), [width, step]);
  useFrame(({ clock }) => {
    sheets.current?.children.forEach((sheet, i) => (sheet.position.x = Math.sin(clock.elapsedTime * 0.45 + i * 1.9) * 0.1));
  });
  return (
    <group position={[x, 0, z - depth / 2]}>
      <Slab size={[width + 0.24, depth + 0.1]} radius={0.1} thickness={0.012} color="#0c2747" position={[0, 0, depth / 2]} />
      <group ref={sheets}>
        {SHEETS.map((color, i) => (
          <group key={color}>
            {/* The pale edge is a sheet of white paper that looks out from below. */}
            <mesh geometry={sheet} position={[0, 0.012 + i * 0.016, (i + 1) * step - 0.022]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <meshStandardMaterial color="#dcecf5" roughness={0.95} />
            </mesh>
            <mesh geometry={sheet} position={[0, 0.02 + i * 0.016, (i + 1) * step]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <meshStandardMaterial color={color} roughness={0.95} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/** A rock of crumpled grey paper with a flat top. Every one is a bit different. */
export function Rock({ position, seed }: { position: Vec3; seed: number }) {
  const shape = useMemo(() => {
    const geometry = new CylinderGeometry(0.5, 0.64, 0.22, 9, 2);
    const at = geometry.attributes.position!;
    for (let i = 0; i < at.count; ++i) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      // The same corner belongs to more than one surface, so it has to move the same way each time.
      const angle = Math.round((Math.atan2(z, x) / Math.PI) * 4.5);
      const push = x * x + z * z < 0.01 ? 1 : 1 + Math.sin(Math.abs(angle === -4.5 ? 4.5 : angle) * 7.3 + Math.round(y * 9) * 2.1 + seed * 3.7) * 0.11;
      at.setXYZ(i, x * push, y, z * push * 0.85);
    }
    geometry.computeVertexNormals();
    return geometry;
  }, [seed]);
  return (
    <mesh geometry={shape} position={[position[0], 0.11, position[2]]} castShadow receiveShadow>
      <Paint color="#868f9c" />
    </mesh>
  );
}

const glow: Face = {
  key: "nian glow",
  pixels: 128,
  draw: (c, w, h) => {
    const light = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    light.addColorStop(0, "rgba(255,255,255,.9)");
    light.addColorStop(0.3, "rgba(255,255,255,.32)");
    light.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
  },
};
const WARM = ["#ff5a36", "#ffa13d", "#ff7a3a", "#ffc766"];

/** How many of the lanterns are real lights. The others only glow, as every light makes the whole table slower to draw. */
const REAL_LIGHTS = 6;

/** A plain paper lantern on the table, with a candle in it. */
function TableLantern({ position: [x, y, z], size, color, real }: LanternSpot & { color: string; real: boolean }) {
  const map = useFace(glow);
  const paper = useRef<MeshStandardMaterial>(null);
  const seed = useMemo(() => Math.random() * 9, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    if (paper.current) paper.current.emissiveIntensity = 1.05 + Math.sin(t * 5.3) * 0.07 + Math.sin(t * 2.1) * 0.1;
  });
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.024, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={size * 9}>
        <planeGeometry />
        <meshBasicMaterial map={map} color={color} transparent opacity={0.5} depthWrite={false} blending={AdditiveBlending} />
      </mesh>
      <group scale={size}>
        <mesh position={[0, 0.95, 0]} scale={[1, 0.85, 1]} rotation={[0, seed, 0]}>
          <sphereGeometry args={[1, 10, 7]} />
          <meshStandardMaterial ref={paper} color={color} emissive={color} roughness={0.9} flatShading />
        </mesh>
        {[0.14, 1.76].map((height) => (
          <mesh key={height} position={[0, height, 0]}>
            <cylinderGeometry args={[0.5, 0.5, 0.2, 8]} />
            <meshStandardMaterial color="#6b3f1a" emissive={GOLD} emissiveIntensity={0.25} flatShading />
          </mesh>
        ))}
      </group>
      {real && <Lamp position={[0, size * 2 + 0.95, 0]} color="#ffae62" intensity={size * 40} distance={6.5} flicker={0.2} />}
    </group>
  );
}

/** All the light there is: one large lantern above the table, and many small ones on it. */
export function Lights({ spots }: { spots: LanternSpot[] }) {
  const { simpleGraphics } = usePrefs();
  return (
    <>
      <Lamp position={[-1.2, 5.4, 1.5]} color="#ffcf9a" intensity={29} distance={19} flicker={0.08} swing={0.3} shadow />
      {spots.map((spot, i) => (
        <TableLantern key={i} {...spot} color={WARM[(i + (i >> 1)) % WARM.length]!} real={i < (simpleGraphics ? 0 : REAL_LIGHTS)} />
      ))}
    </>
  );
}
