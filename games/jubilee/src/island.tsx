import { seededRandom } from "@bored/engine";
import { Cutout, Glow, hexPlace, HexTile, Motes, Slab, Still, type Area, type Face, type SeaLook, type TableLight, type Vec3 } from "@bored/table";
import { faCrown } from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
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

/** Where the beach ends. */
const BEACH = 0.45;
const SIDES = [1, 3, 5].map((k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6)] as const);

/** Whether there is nothing but water here. */
export const isOpenSea = (docks: Layout["docks"], x: number, z: number) =>
  docks.every(({ position: [dx, , dz], size: [width, height] }) => Math.abs(x - dx) > width / 2 || Math.abs(z - dz) > height / 2) &&
  CELLS.every((cell) => {
    const [cx, , cz] = hexPlace(cell, RADIUS);
    return SIDES.some(([nx, nz]) => Math.abs((x - cx) * nx + (z - cz) * nz) > (RADIUS * Math.sqrt(3)) / 2 + BEACH);
  });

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

/** What grows on a tile has the colour of the tile, so that only things that matter stand out. */
const GRASS: Record<Season, [string, string]> = {
  spring: ["#8cc06a", "#5f9446"], summer: ["#84b45c", "#5f8f40"], autumn: ["#82a04c", "#5f7f38"], winter: ["#9fbf98", "#779a78"],
};
/** A place on a tile, by its direction in sixths of a turn and how far from the middle it is. */
const at = (sixths: number, away: number): Vec3 => [Math.cos((sixths * Math.PI) / 3) * away, 0, Math.sin((sixths * Math.PI) / 3) * away];

/** Kept free on every tile: where the plant, the warning, the pawn and footprints go. */
const TAKEN = [
  { x: 0.34, z: -0.32, room: 0.33 },
  { x: 0.6, z: 0.08, room: 0.23 },
  { x: -0.3, z: 0.2, room: 0.24 },
  { x: -0.02, z: 0.57, room: 0.21 },
];
const EDGE = Math.sqrt(3) / 2;

/** Whether something can grow here without covering the symbol, a piece, or the arrows over the middle of each edge. */
function isFree(x: number, z: number): boolean {
  // Things in front of the symbol cover a bit of what is behind them.
  if (Math.hypot(x, z > 0 ? z - 0.08 : z) < 0.5) return false;
  if (TAKEN.some((place) => Math.hypot(x - place.x, z - place.z) < place.room)) return false;
  return [0, 1, 2, 3, 4, 5].every((edge) => {
    const [nx, , nz] = at(edge + 0.5, 1);
    const out = x * nx + z * nz;
    return out < EDGE - 0.11 && (out < 0 || Math.abs(x * nz - z * nx) > 0.12);
  });
}

/** Scattered at random, but always the same for the same tile. */
function scatter(seed: number, count: number, apart: number): Vec3[] {
  const random = seededRandom(seed);
  const inside = () => (random.int(2001) / 1000 - 1) * 0.95;
  const places: Vec3[] = [];
  for (let tries = 0; tries < 600 && places.length < count; ++tries) {
    const [x, z] = [inside(), inside()];
    if (isFree(x, z) && places.every(([px, , pz]) => Math.hypot(x - px, z - pz) > apart)) places.push([x, 0, z]);
  }
  return places;
}

/** Everything here is equally dull, so that it can be melted together and never looks like a piece. */
const Dull = ({ color }: { color: string }) => <meshStandardMaterial color={color} roughness={0.9} />;

function Tuft({ position: [x, , z], colors, seed }: { position: Vec3; colors: [string, string]; seed: number }) {
  return [0, 1, 2, 3, 4].map((blade) => {
    const tall = 0.18 + ((blade * 3 + seed) % 4) * 0.035;
    const lean = [Math.sin(blade * 1.9 + seed) * 0.45, Math.cos(blade * 2.3 + seed) * 0.35];
    return (
      <mesh key={blade} position={[x + (blade - 2) * 0.035 - lean[0]! * tall * 0.4, tall / 2, z + Math.sin(blade * 2 + seed) * 0.035]} rotation={[lean[1]!, 0, lean[0]!]} castShadow>
        <coneGeometry args={[0.026, tall, 4]} />
        <Dull color={colors[(blade + seed) % 2]!} />
      </mesh>
    );
  });
}

/** One plant of maize: a stalk with hanging leaves and a cob. */
function Maize({ position, height, turn }: { position: Vec3; height: number; turn: number }) {
  return (
    <group position={position} rotation={[0, turn, 0]}>
      <mesh position={[0, height / 2, 0]} castShadow>
        <cylinderGeometry args={[0.01, 0.018, height, 5]} />
        <Dull color="#b98727" />
      </mesh>
      {[0, 1, 2].map((i) => (
        <group key={i} position={[0, height * (0.3 + i * 0.2), 0]} rotation={[0, i * 2.4, 0]}>
          <mesh position={[0.055, 0.02, 0]} rotation={[0, 0, -0.95]} scale={[0.35, 1, 1]} castShadow>
            <coneGeometry args={[0.03, 0.15, 4]} />
            <Dull color={i % 2 ? "#d3a035" : "#c49230"} />
          </mesh>
        </group>
      ))}
      <mesh position={[0.012, height * 0.86, 0]} rotation={[0, 0, -0.15]} castShadow>
        <capsuleGeometry args={[0.032, 0.075, 3, 8]} />
        <Dull color="#f2c658" />
      </mesh>
    </group>
  );
}

function BlueFlower({ position, height, pale }: { position: Vec3; height: number; pale: boolean }) {
  return (
    <group position={position}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[0.01, 0.012, height, 4]} />
        <Dull color="#3a719f" />
      </mesh>
      {[0, 1, 2, 3, 4].map((petal) => (
        <mesh key={petal} position={[Math.cos(petal * 1.257) * 0.04, height, Math.sin(petal * 1.257) * 0.04]} scale={[0.035, 0.014, 0.035]} castShadow>
          <sphereGeometry args={[1, 6, 4]} />
          <Dull color={pale ? "#8fc3ea" : "#6aa6da"} />
        </mesh>
      ))}
      <mesh position={[0, height + 0.008, 0]}>
        <sphereGeometry args={[0.022, 6, 4]} />
        <Dull color="#2f6494" />
      </mesh>
    </group>
  );
}

function Stone({ position: [x, , z], seed, colors }: { position: Vec3; seed: number; colors: [string, string] }) {
  return (
    <mesh position={[x, 0.02, z]} rotation={[seed, seed * 2, 0]} scale={[0.07, 0.05, 0.06]} castShadow>
      <dodecahedronGeometry args={[1]} />
      <Dull color={colors[seed % 2]!} />
    </mesh>
  );
}

/** Beside the symbol, where plants stand on other tiles. */
const FIRE: Vec3 = [0.34, 0, -0.32];
const around = (size: number): Area => ({ left: -size, right: size, far: -size, near: size });

/** Logs and flames, with sparks. The light around it is painted, like all light that is not the sun. */
function Campfire({ position }: { position: Vec3 }) {
  const flames = useRef<Group>(null);
  useFrame(({ clock }) => {
    flames.current?.children.forEach((flame, i) => {
      const t = clock.elapsedTime * (5 + i) + i * 2;
      flame.scale.set(1, 1 + 0.14 * Math.sin(t) + 0.08 * Math.sin(t * 2.3), 1);
      flame.rotation.z = 0.08 * Math.sin(t * 0.7);
    });
  });
  return (
    <group position={position}>
      <Glow color="#ff8a2b" size={1} position={[0, 0.015, 0]} strength={0.7} breathing={0.25} />
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0.04, 0]} rotation={[Math.PI / 2 - 0.2, 0, (i * Math.PI) / 3]} castShadow>
          <cylinderGeometry args={[0.025, 0.028, 0.26, 7]} />
          <Dull color="#5a3822" />
        </mesh>
      ))}
      <group ref={flames} position={[0, 0.05, 0]}>
        {([["#ff6a1a", 0.085, 0.27, 0, 0], ["#ff8f2e", 0.06, 0.19, 0.05, 0.03], ["#ffd25e", 0.045, 0.15, -0.015, 0.045]] as const).map(([color, width, height, x, z]) => (
          // Grows from its foot.
          <group key={color} position={[x, 0, z]}>
            <mesh position={[0, height / 2, 0]}>
              <coneGeometry args={[width, height, 8]} />
              <meshBasicMaterial color={color} />
            </mesh>
          </group>
        ))}
      </group>
      <Motes area={around(0.05)} heights={[0.08, 0.42]} count={12} color="#ff7a22" size={0.13} rise={0.35} wander={0.02} strength={0.6} />
      <Motes area={around(0.07)} heights={[0.15, 0.95]} count={6} color="#ffb84a" size={0.04} rise={0.4} wander={0.08} />
    </group>
  );
}

/** Small quiet things along the edges of a tile, which say what grows there. `variant` makes two of a kind look different. */
export function Nature({ kind, season, variant }: { kind: Kind; season: Season; variant: number }) {
  const places = useMemo(() => {
    const seed = variant * 101 + ["leaf", "sun", "water", "camp"].indexOf(kind) * 17 + 1;
    return kind === "leaf" ? scatter(seed, 9, 0.17) : kind === "sun" ? scatter(seed, 8, 0.16) : kind === "water" ? scatter(seed, 12, 0.13) : [];
  }, [kind, variant]);
  return (
    <group position={[0, TILE_HEIGHT, 0]}>
      <Still key={kind === "leaf" ? season : ""}>
        {places.map((place, i) => {
          const key = place.join();
          if (kind === "leaf") return <Tuft key={key} position={place} colors={GRASS[season]} seed={i + variant} />;
          if (kind === "sun") return <Maize key={key} position={place} height={0.25 + ((i * 2 + variant) % 3) * 0.035} turn={i * 2 + variant} />;
          return <BlueFlower key={key} position={place} height={0.1 + ((i * 2 + variant) % 3) * 0.035} pale={(i + variant) % 2 === 0} />;
        })}
        {kind === "camp" &&
          Array.from({ length: 8 }, (_, i) => {
            const [x, , z] = at(i * 0.75, 0.19);
            return <Stone key={i} position={[FIRE[0] + x, 0, FIRE[2] + z]} seed={i} colors={["#a39a8d", "#857c70"]} />;
          })}
      </Still>
      {kind === "camp" && <Campfire position={FIRE} />}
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
