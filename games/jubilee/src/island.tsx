import { Cutout, Glow, hexPlace, HexTile, Slab, Still, type Area, type Face, type SeaLook, type TableLight, type Vec3 } from "@bored/table";
import { faCrown } from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type { Group } from "three";
import type { Color, Kind } from "./cards.js";
import { RADIUS, TILE_HEIGHT, type Layout } from "./layout.js";
import { ICONS, WOOD } from "./look.js";
import { CELLS } from "./rules.js";

/** The island and the sea around it, and how they change with the seasons. */

type Season = "spring" | "summer" | "autumn" | "winter";

/** How far the sea is below the tiles and the docks. */
const LEVEL = -0.16;
const SAND = "#dcc591";

/** Cards shine a little all year, so that winter only has to make them brighter. */
const FAINT = { cards: 0.01, print: 0.01 };

export const SKIES: Record<Season, Partial<TableLight>> = {
  // A soft morning.
  spring: { above: "#fff0e6", below: "#6f8a86", ambient: 1.75, sun: { color: "#ffe2c4", intensity: 1.5, from: [-10, 9, 4] }, background: "#12211f", ...FAINT },
  // Almost straight down, with short hard shadows.
  summer: { above: "#fff6df", below: "#8a6d42", ambient: 1.6, sun: { color: "#fff1c8", intensity: 2.5, from: [-2.5, 15, 2] }, background: "#1f1a10", ...FAINT },
  // Long golden shadows.
  autumn: { above: "#ffdcb8", below: "#6b4a3f", ambient: 1.5, sun: { color: "#ffab5e", intensity: 2.3, from: [-14, 6.5, 1] }, background: "#21140d", ...FAINT },
  winter: { above: "#bccff5", below: "#4a5a78", ambient: 1.5, sun: { color: "#c8d9ff", intensity: 1, from: [-6, 10, -5] }, background: "#0e151f", cards: 0.35, print: 0.15 },
};

/** White on the island, and darker further from it. */
const shore = (area: Area): Face => {
  const [width, depth] = [area.right - area.left, area.near - area.far];
  const STEPS = 40;
  const REACH = 0.95;
  return {
    key: `jubilee shore ${Object.values(area).join()}`,
    pixels: 768,
    draw: (c, w, h) => {
      c.fillStyle = "#000";
      c.fillRect(0, 0, w, h);
      c.scale(w / width, h / depth);
      c.translate(-area.left, -area.far);
      c.lineJoin = "round";
      for (let i = 1; i <= STEPS; ++i) {
        const light = Math.round((i / STEPS) * 255);
        c.fillStyle = c.strokeStyle = `rgb(${light}, ${light}, ${light})`;
        c.lineWidth = Math.max(0.01, (1 - i / STEPS) * REACH * 2);
        for (const cell of CELLS) {
          const [x, , z] = hexPlace(cell, RADIUS);
          c.beginPath();
          for (let k = 0; k < 6; ++k) c.lineTo(x + Math.cos((k * Math.PI) / 3) * RADIUS, z + Math.sin((k * Math.PI) / 3) * RADIUS);
          c.closePath();
          c.stroke();
          c.fill();
        }
      }
    },
  };
};

export const SEAS: Record<Season, SeaLook> = {
  spring: { deep: "#2c7c8c", shallow: "#7cccc0", sand: SAND, level: LEVEL, shore },
  summer: { deep: "#1279a3", shallow: "#52cfd0", sand: "#ecd59c", level: LEVEL, shore },
  autumn: { deep: "#2f6273", shallow: "#7aa898", sand: "#d3b27c", level: LEVEL, shore },
  winter: { deep: "#2a4a66", shallow: "#86a9be", sand: "#d3d9e0", level: LEVEL, shore, ice: 0.5 },
};

const planks = (width: number, height: number): Face => ({
  key: `jubilee dock ${width} ${height}`,
  pixels: Math.min(1400, Math.round(width * 130)),
  draw: (c, w, h) => {
    const unit = w / width;
    const count = Math.round(height / 0.42);
    for (let i = 0; i < count; ++i) {
      const [y, tall] = [(i * h) / count, h / count];
      c.fillStyle = ["#5f4632", "#58402d", "#654b36", "#5b4430"][(i * 7 + Math.round(width)) % 4]!;
      c.fillRect(0, y, w, tall);
      c.strokeStyle = "rgba(25, 14, 6, .16)";
      c.lineWidth = unit * 0.012;
      for (let k = 1; k < 4; ++k) {
        const wave = Math.sin(i * 2.3 + k) * tall * 0.12;
        c.beginPath();
        c.moveTo(0, y + (tall * k) / 4);
        c.bezierCurveTo(w * 0.3, y + (tall * k) / 4 + wave, w * 0.6, y + (tall * k) / 4 - wave, w, y + (tall * k) / 4);
        c.stroke();
      }
      c.fillStyle = "rgba(18, 10, 4, .55)";
      c.fillRect(0, y, w, unit * 0.022);
      for (const x of [0.13, width - 0.13]) {
        c.beginPath();
        c.arc(x * unit, y + tall / 2, unit * 0.022, 0, Math.PI * 2);
        c.fill();
      }
    }
  },
});

/** Docks for the cards, and the ground that the tiles lie on. */
export function Ground({ docks }: { docks: Layout["docks"] }) {
  return (
    <>
      {docks.map(({ position: [x, , z], size }, i) => (
        <Slab key={i} size={size} thickness={-LEVEL - 0.004} radius={0.07} color="#4d3826" face={planks(...size)} position={[x, LEVEL, z]} />
      ))}
      <Still>
        {CELLS.map((cell, i) => (
          <HexTile key={i} radius={RADIUS * 1.07} thickness={-LEVEL - 0.005} color="#c4a873" position={hexPlace(cell, RADIUS, LEVEL)} />
        ))}
      </Still>
    </>
  );
}

const GRASS: Record<Season, [string, string]> = {
  spring: ["#8cc06a", "#5f9446"], summer: ["#a8b655", "#7d8f3c"], autumn: ["#d39a45", "#a86f2f"], winter: ["#c3cfc4", "#8fa596"],
};
/** Around the edge of a tile, away from its symbol, and from where pieces stand. In sixths of a turn. */
const at = (sixths: number, away: number): [x: number, z: number] => [Math.cos((sixths * Math.PI) / 3) * away, Math.sin((sixths * Math.PI) / 3) * away];

/** Small raised things on a tile. `turn` makes two of a kind look different. */
export function Nature({ kind, season, variant }: { kind: Kind; season: Season; variant: number }) {
  const shift = (i: number) => Math.sin(variant * 2.7 + i * 4.1);
  return (
    <group position={[0, TILE_HEIGHT, 0]}>
      <Still key={kind === "leaf" ? season : ""}>
        {kind === "leaf" &&
          [3.35, 3.95, 4.55, 2.55, 2, 0.75].map((sixths, i) => {
            const [x, z] = at(sixths + shift(i) * 0.12, 0.7 + shift(i + 3) * 0.05);
            return [0, 1, 2, 3, 4].map((blade) => {
              const tall = 0.18 + ((blade * 3 + i + variant) % 4) * 0.035;
              const lean = [Math.sin(blade * 1.9 + i) * 0.45, Math.cos(blade * 2.3 + i) * 0.35];
              return (
                <mesh key={`${i} ${blade}`} position={[x + (blade - 2) * 0.035 - lean[0]! * tall * 0.4, tall / 2, z + Math.sin(blade * 2 + i) * 0.035]} rotation={[lean[1]!, 0, lean[0]!]} castShadow>
                  <coneGeometry args={[0.026, tall, 4]} />
                  <meshStandardMaterial color={GRASS[season][(blade + i) % 2]!} roughness={0.9} />
                </mesh>
              );
            });
          })}
        {kind === "sun" &&
          [[3.6, 0.3], [4.5, 0.24], [2.2, 0.26], [0.9, 0.2]].map(([sixths, size], i) => {
            const [x, z] = at(sixths! + shift(i) * 0.15, 0.66);
            return (
              <mesh key={i} position={[x, -0.01, z]} rotation={[0, 0.5 + shift(i) * 0.5, 0]} scale={[size!, 0.085, size! * 0.42]} castShadow receiveShadow>
                <sphereGeometry args={[1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
                <meshStandardMaterial color={i % 2 === 0 ? "#eec268" : "#e6b451"} roughness={0.95} />
              </mesh>
            );
          })}
        {kind === "water" &&
          [[3.7, 0.15], [4.5, 0.12], [2.3, 0.14], [0.8, 0.12]].flatMap(([sixths, size], i) => {
            const [x, z] = at(sixths! + shift(i) * 0.15, 0.62);
            return [1, 1.75].map((ring) => (
              <mesh key={`${i} ${ring}`} position={[x, 0.004, z]} rotation={[Math.PI / 2, 0, Math.PI + 0.35]} scale={[1, 0.6, 1]}>
                <torusGeometry args={[size! * ring * 0.72, 0.017, 6, 16, Math.PI - 0.7]} />
                <meshStandardMaterial color="#a5d3ef" roughness={0.4} />
              </mesh>
            ));
          })}
        {kind === "camp" && (
          <>
            {[3.5, 4.1, 4.75, 2.5, 1.9, 0.8, 0.2].map((sixths, i) => {
              const [x, z] = at(sixths, 0.74);
              return (
                <mesh key={i} position={[x, 0.02, z]} rotation={[i, i * 2, 0]} scale={[0.07, 0.05, 0.06]} castShadow>
                  <dodecahedronGeometry args={[1]} />
                  <meshStandardMaterial color={i % 2 === 0 ? "#a39a8d" : "#857c70"} roughness={0.95} />
                </mesh>
              );
            })}
          </>
        )}
      </Still>
    </group>
  );
}

/** Snow along the edges of a tile. Its symbol stays clear. */
export const snowFace = (variant: number): Face => ({
  key: `jubilee snow ${variant % 4}`,
  pixels: 256,
  draw: (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const edge = (share: number, color: string) => {
      c.fillStyle = color;
      c.beginPath();
      c.rect(0, 0, w, h);
      for (let i = 72; i >= 0; --i) {
        const turn = (i / 72) * Math.PI * 2;
        const wave = 1 + 0.07 * Math.sin(turn * 3 + variant * 1.9) + 0.045 * Math.sin(turn * 7 + variant) + 0.02 * Math.sin(turn * 13 + variant * 3);
        c.lineTo(w / 2 + Math.cos(turn) * w * share * wave, h / 2 + Math.sin(turn) * w * share * wave);
      }
      c.fill("evenodd");
    };
    edge(0.305, "rgba(225, 236, 250, .4)");
    edge(0.335, "rgba(240, 246, 255, .92)");
  },
});

const RAW_WOOD = "#c2ab87";
const GOLD = "#e8c25a";
const WAKING_SECONDS = 2.2;

/** A carved post with its symbol on top. It is bare wood until it is bought, and then it wakes up. */
export function Idol({ color, great, owned }: { color: Color; great: boolean; owned: boolean }) {
  const paint = owned ? WOOD[color] : RAW_WOOD;
  const trim = owned ? (great ? GOLD : "#f2e2bd") : "#d9c9ab";
  const height = great ? 0.75 : 0.35;
  const width = great ? 0.36 : 0.3;
  const glow = owned ? 0.4 : 0;
  const stone = useRef<Group>(null);
  const awake = useRef(owned);
  const age = useRef(Infinity);
  if (owned !== awake.current) {
    awake.current = owned;
    if (owned) age.current = 0;
  }
  useFrame((_, delta) => {
    if (!stone.current || age.current > WAKING_SECONDS) return;
    age.current += Math.min(delta, 0.05);
    const left = Math.max(0, 1 - age.current / WAKING_SECONDS);
    stone.current.rotation.set(Math.sin(age.current * 41) * 0.035 * left, 0, Math.sin(age.current * 47) * 0.035 * left);
    stone.current.position.y = Math.sin(Math.PI * Math.min(1, age.current / WAKING_SECONDS)) * 0.12;
  });
  return (
    <group ref={stone}>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[width + 0.04, width + 0.08, 0.12, 6]} />
        <meshStandardMaterial color={trim} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.12 + height / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[width, width * 0.72, height, 6]} />
        <meshStandardMaterial color={paint} emissive={paint} emissiveIntensity={glow * 0.6} roughness={0.7} />
      </mesh>
      <Cutout icon={ICONS[color]} size={width * 1.15} thickness={0.08} color={owned ? trim : "#5d4d38"} glow={glow} position={[0, 0.12 + height, 0]} />
      {great && (
        <group position={[0, 0.12 + height * 0.55, width * 0.86]} rotation={[Math.PI / 2, 0, 0]}>
          <Cutout icon={faCrown} size={0.3} thickness={0.06} color={owned ? trim : "#5d4d38"} glow={glow} />
        </group>
      )}
    </group>
  );
}

const SHINE: Record<Color, string> = { leaf: "#b6ff7a", sun: "#ffd24a", water: "#7ac8ff" };
/** The light around the foot of an idol. It flares up when the idol wakes, and never quite goes out again. */
export function IdolLight({ color, great, owned, position: [x, y, z] }: { color: Color; great: boolean; owned: boolean; position: Vec3 }) {
  const before = useRef(owned);
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    const woke = owned && !before.current;
    before.current = owned;
    if (!woke) return;
    setWaking(true);
    const timer = setTimeout(() => setWaking(false), WAKING_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [owned]);
  return <Glow color={SHINE[color]} size={great ? 1.75 : 1.5} position={[x, y + 0.012, z]} strength={waking ? 1 : owned ? 0.5 : 0} breathing={waking ? 0.1 : 0.25} />;
}
