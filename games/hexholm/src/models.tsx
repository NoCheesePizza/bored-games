import { seededRandom } from "@bored/engine";
import { Disc, Dock, HexBlock, hexShore, HexTile, isOffshore, Still, type DockArea, type SeaLook, type TableLight, type Vec3 } from "@bored/table";
import { memo, useMemo } from "react";
import { BufferGeometry, Color, Float32BufferAttribute, Vector2 } from "three";
import { islandOf, LEVEL, portPlace, RADIUS, TILE_HEIGHT } from "./layout.js";
import { groundFace, LAND, portFace } from "./look.js";
import { GRIDS, type Land, type Port, type Size, type Tile } from "./map.js";
import type { Piece } from "./rules.js";

/** A clear morning at sea. */
export const LIGHT: Partial<TableLight> = {
  above: "#fff4e2", below: "#6d7f78", ambient: 1.6, sun: { color: "#ffedcb", intensity: 2.2, from: [-8, 12, 5] }, background: "#0f2026", cards: 0.02, print: 0.02,
};
export const seaOf = (size: Size, docksOf: (wide: boolean) => DockArea[]): SeaLook => ({
  deep: "#1f6a86", shallow: "#69c0bf", sand: "#e2cb94", level: LEVEL, shore: hexShore(islandOf(size), 0.8),
  open: (x, z, wide) => isOffshore(islandOf(size), docksOf(wide), x, z, 0.4),
});

/** One sloping roof over a house, `width` across and `depth` long. */
function makeRoof(width: number, depth: number, height: number): BufferGeometry {
  const [x, z] = [width / 2, depth / 2];
  const [a, b, c, d, e, f] = [[-x, 0, z], [x, 0, z], [0, height, z], [-x, 0, -z], [x, 0, -z], [0, height, -z]] as Vec3[];
  const faces = [a, b, c, e, d, f, b, e, f, b, f, c, d, a, c, d, c, f, a, d, e, a, e, b] as Vec3[];
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(faces.flat(), 3));
  geometry.computeVertexNormals();
  return geometry;
}
const ROOFS = { house: makeRoof(0.3, 0.34, 0.15), hall: makeRoof(0.29, 0.31, 0.16), tower: makeRoof(0.22, 0.22, 0.17) };

const Painted = ({ color, flat = false }: { color: string; flat?: boolean }) => <meshStandardMaterial color={color} roughness={0.55} flatShading={flat} />;
const Roof = ({ shape, color, position }: { shape: keyof typeof ROOFS; color: string; position: Vec3 }) => (
  <mesh geometry={ROOFS[shape]} position={position} castShadow receiveShadow>
    <meshStandardMaterial color={color} roughness={0.55} flatShading />
  </mesh>
);
const Box = ({ size, position, color }: { size: Vec3; position: Vec3; color: string }) => (
  <mesh position={position} castShadow receiveShadow>
    <boxGeometry args={size} />
    <Painted color={color} />
  </mesh>
);
const DOOR = "#3b2a1e";
const WALL = "#fff6e2";
/** A dark rim around the foot of every piece, so that it stands out from any land. */
const RIM = "#1d1713";
/** Stronger than the colour of somebody's name, which has to be easy to read. */
const vivid = (color: string) => `#${new Color(color).offsetHSL(0, 0.25, -0.1).getHexString()}`;
/** How large each piece is on a tile that is 1 from its middle to its corners. Three roads can meet at a house without touching it. */
export const ON_BOARD: Record<Piece, number> = { road: 1, village: 1.08, town: 1.08 };

/** A piece in a player's colour. Roads lie along the x axis. */
export const Model = memo(({ what, color: plain, scale = 1 }: { what: Piece; color: string; scale?: number }) => {
  const color = vivid(plain);
  return (
  <group scale={scale}>
    {what === "road" ? (
      <>
        <Box size={[0.5, 0.06, 0.18]} position={[0, 0.03, 0]} color={RIM} />
        <Box size={[0.46, 0.11, 0.13]} position={[0, 0.055, 0]} color={color} />
        {[-0.16, 0, 0.16].map((x) => (
          <Box key={x} size={[0.035, 0.012, 0.13]} position={[x, 0.112, 0]} color={WALL} />
        ))}
      </>
    ) : what === "village" ? (
      <>
        <Box size={[0.33, 0.04, 0.36]} position={[0, 0.02, 0]} color={RIM} />
        <Box size={[0.25, 0.17, 0.3]} position={[0, 0.085, 0]} color={WALL} />
        <Roof shape="house" color={color} position={[0, 0.165, 0]} />
        <Box size={[0.075, 0.11, 0.012]} position={[0, 0.055, 0.153]} color={DOOR} />
        <Box size={[0.05, 0.13, 0.05]} position={[0.075, 0.27, -0.07]} color={color} />
      </>
    ) : (
      <>
        <Box size={[0.48, 0.04, 0.36]} position={[0, 0.02, 0]} color={RIM} />
        <Box size={[0.25, 0.24, 0.27]} position={[0.095, 0.12, 0.015]} color={WALL} />
        <Roof shape="hall" color={color} position={[0.095, 0.235, 0.015]} />
        <Box size={[0.19, 0.54, 0.19]} position={[-0.12, 0.27, -0.02]} color={WALL} />
        <Roof shape="tower" color={color} position={[-0.12, 0.535, -0.02]} />
        <Box size={[0.42, 0.05, 0.3]} position={[0, 0.03, 0]} color={color} />
        <Box size={[0.085, 0.13, 0.012]} position={[0.095, 0.07, 0.156]} color={DOOR} />
        <Box size={[0.05, 0.07, 0.012]} position={[-0.12, 0.42, 0.078]} color={DOOR} />
      </>
    )}
  </group>
  );
});

/** How much room a piece of this size takes up. */
export const solidOf = (what: Piece, scale: number): { size: Vec3 } => {
  const [x, y, z] = what === "road" ? [0.5, 0.12, 0.18] : what === "village" ? [0.33, 0.31, 0.36] : [0.48, 0.7, 0.36];
  return { size: [x * scale, y * scale, z * scale] };
};
export const BANDIT = { radius: 0.19, height: 0.55, scale: 1.35 };

const [CLOAK, HOOD, LEATHER, SKIN, BOW] = ["#5d6b43", "#4b5837", "#6f5033", "#d9ab82", "#7d5a36"];
/** A little wider at the hem, like cloth that falls to the ground. */
const FOLDS = [[0, 0.2], [0.03, 0.195], [0.12, 0.155], [0.24, 0.12], [0.33, 0.1], [0.37, 0.06], [0.385, 0]].map(([y, wide]) => new Vector2(wide, y));
/** Drawn together behind the head, where it hangs down in a point. */
const COWL = [[0, 0.118], [0.05, 0.135], [0.11, 0.128], [0.17, 0.09], [0.215, 0.04], [0.245, 0]].map(([y, wide]) => new Vector2(wide, y));

/** An outlaw of the woods: a hooded cloak, a feather, a bow on the back, and a pouch of other people's goods. */
export const Bandit = memo(() => (
  <Still>
    <mesh castShadow receiveShadow>
      <latheGeometry args={[FOLDS, 20]} />
      <Painted color={CLOAK} />
    </mesh>
    {/* A strap across the chest, and a belt. */}
    <mesh position={[0, 0.2, 0]}>
      <cylinderGeometry args={[0.13, 0.138, 0.028, 20]} />
      <Painted color={LEATHER} />
    </mesh>
    <mesh position={[0, 0.27, 0]} rotation={[0, 0, 0.75]}>
      <torusGeometry args={[0.125, 0.012, 6, 24]} />
      <Painted color={LEATHER} />
    </mesh>
    {/* Looking up a little, since the players see it from above. */}
    <group position={[0, 0.36, 0.005]} rotation={[-0.55, 0, 0]}>
      <mesh position={[0, 0.07, 0.035]} castShadow>
        <sphereGeometry args={[0.1, 16, 12]} />
        <Painted color={SKIN} />
      </mesh>
      <mesh position={[0, 0.1, -0.028]} rotation={[-0.35, 0, 0]} castShadow receiveShadow>
        <latheGeometry args={[COWL, 18]} />
        <Painted color={HOOD} />
      </mesh>
      <mesh position={[0, 0.01, -0.01]} castShadow>
        <cylinderGeometry args={[0.125, 0.13, 0.11, 18, 1, false, 1.0, Math.PI * 2 - 2.0]} />
        <Painted color={HOOD} />
      </mesh>
      {[-0.034, 0.034].map((x) => (
        <mesh key={x} position={[x, 0.078, 0.128]}>
          <sphereGeometry args={[0.012, 8, 8]} />
          <Painted color="#2c2118" />
        </mesh>
      ))}
      <mesh position={[0.1, 0.2, -0.045]} rotation={[-0.5, 0, -0.55]} scale={[0.3, 1, 0.75]} castShadow>
        <coneGeometry args={[0.035, 0.17, 8]} />
        <Painted color="#a8503a" />
      </mesh>
    </group>
    <mesh position={[0, 0.25, -0.15]} rotation={[0.12, 0, 0.55]} castShadow>
      <torusGeometry args={[0.2, 0.012, 6, 24, Math.PI]} />
      <Painted color={BOW} />
    </mesh>
    <mesh position={[0.13, 0.15, 0.09]} scale={[1, 1.1, 0.9]} castShadow>
      <sphereGeometry args={[0.045, 12, 10]} />
      <Painted color="#a8824f" />
    </mesh>
    <mesh position={[0.13, 0.2, 0.09]} castShadow>
      <cylinderGeometry args={[0.024, 0.014, 0.025, 10]} />
      <Painted color="#a8824f" />
    </mesh>
  </Still>
));

// ---- What grows on the tiles

const Pine = ({ x, z, size }: { x: number; z: number; size: number }) => (
  <group position={[x, 0, z]} scale={size}>
    <mesh position={[0, 0.06, 0]} castShadow>
      <cylinderGeometry args={[0.025, 0.035, 0.12, 6]} />
      <Painted color="#5a3d26" />
    </mesh>
    {([[0.14, 0.2, 0.19], [0.11, 0.17, 0.3], [0.075, 0.14, 0.4]] as const).map(([r, h, y], i) => (
      <mesh key={y} position={[0, y, 0]} castShadow receiveShadow>
        <coneGeometry args={[r, h, 8]} />
        <Painted color={["#2c5a33", "#33683a", "#3d7743"][i]!} flat />
      </mesh>
    ))}
  </group>
);
const Sheep = ({ x, z, turn }: { x: number; z: number; turn: number }) => (
  <group position={[x, 0, z]} rotation={[0, turn, 0]}>
    <mesh position={[0, 0.1, 0]} scale={[1.3, 1, 1]} castShadow receiveShadow>
      <sphereGeometry args={[0.07, 10, 8]} />
      <Painted color="#f283b2" />
    </mesh>
    <mesh position={[0.1, 0.125, 0]} scale={[1.2, 1, 0.85]} castShadow>
      <sphereGeometry args={[0.036, 8, 6]} />
      <Painted color="#3a332e" />
    </mesh>
    {[[0.045, 0.035], [0.045, -0.035], [-0.045, 0.035], [-0.045, -0.035]].map(([lx, lz]) => (
      <mesh key={`${lx} ${lz}`} position={[lx!, 0.025, lz!]}>
        <cylinderGeometry args={[0.01, 0.01, 0.05, 5]} />
        <Painted color="#3a332e" />
      </mesh>
    ))}
  </group>
);
const Sheaf = ({ x, z, size }: { x: number; z: number; size: number }) => (
  <group position={[x, 0, z]} scale={size}>
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <mesh key={i} position={[Math.cos(i * 1.05) * 0.03, 0.1, Math.sin(i * 1.05) * 0.03]} rotation={[Math.sin(i * 1.05) * 0.28, 0, -Math.cos(i * 1.05) * 0.28]} castShadow>
        <coneGeometry args={[0.022, 0.2, 5]} />
        <Painted color={i % 2 ? "#f0cb62" : "#d9a633"} />
      </mesh>
    ))}
    <mesh position={[0, 0.075, 0]}>
      <cylinderGeometry args={[0.04, 0.04, 0.02, 8]} />
      <Painted color="#a8482e" />
    </mesh>
  </group>
);
const Bricks = ({ x, z, turn, rows }: { x: number; z: number; turn: number; rows: number }) => (
  <group position={[x, 0, z]} rotation={[0, turn, 0]}>
    {Array.from({ length: rows }, (_, row) =>
      Array.from({ length: rows - row }, (_, i) => (
        <mesh key={`${row} ${i}`} position={[(i - (rows - row - 1) / 2) * 0.095, 0.025 + row * 0.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.085, 0.044, 0.13]} />
          <Painted color={(row + i) % 2 ? "#d4784c" : "#a84e2c"} />
        </mesh>
      )),
    )}
  </group>
);
const Mound = ({ x, z, size }: { x: number; z: number; size: number }) => (
  <mesh position={[x, 0, z]} scale={[0.15 * size, 0.09 * size, 0.13 * size]} castShadow receiveShadow>
    <sphereGeometry args={[1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2]} />
    <Painted color="#a35530" flat />
  </mesh>
);
const Peak = ({ x, z, size, turn }: { x: number; z: number; size: number; turn: number }) => (
  <group position={[x, 0, z]} rotation={[0, turn, 0]} scale={size}>
    <mesh position={[0, 0.17, 0]} castShadow receiveShadow>
      <coneGeometry args={[0.18, 0.36, 5]} />
      <Painted color="#767f8c" flat />
    </mesh>
    <mesh position={[0, 0.3, 0]} castShadow>
      <coneGeometry args={[0.062, 0.122, 5]} />
      <Painted color="#f2f6fa" flat />
    </mesh>
  </group>
);
const Monolith = ({ x, z, turn, height }: { x: number; z: number; turn: number; height: number }) => (
  <mesh position={[x, height / 2, z]} rotation={[0.06 * Math.sin(turn * 5), turn, 0.07 * Math.cos(turn * 3)]} castShadow receiveShadow>
    <boxGeometry args={[0.1, height, 0.06]} />
    <Painted color="#a79c86" flat />
  </mesh>
);

/** Kept clear for the number, the bandit, and the pieces at the corners and along the edges. */
const isClear = (x: number, z: number) => {
  if (Math.hypot(x, z - 0.16) < 0.44 || Math.hypot(x, z + 0.3) < 0.26) return false;
  return [0, 1, 2, 3, 4, 5].every((k) => x * Math.cos(((k + 0.5) * Math.PI) / 3) + z * Math.sin(((k + 0.5) * Math.PI) / 3) < 0.7) && Math.hypot(x, z) < 0.74;
};
/** How many of them fit, and how far they are apart. */
const GROWTH: Record<Land, [count: number, apart: number]> = { timber: [9, 0.2], clay: [6, 0.27], wool: [5, 0.28], grain: [11, 0.17], stone: [6, 0.27], barren: [5, 0.28] };

function Nature({ land, seed }: { land: Land; seed: number }) {
  const places = useMemo(() => {
    const random = seededRandom(seed * 31 + 7);
    const [count, apart] = GROWTH[land];
    const found: [number, number][] = [];
    for (let tries = 0; tries < 900 && found.length < count; ++tries) {
      const [x, z] = [(random.int(2001) / 1000 - 1) * 0.8, (random.int(2001) / 1000 - 1) * 0.8];
      if (isClear(x, z) && found.every(([px, pz]) => Math.hypot(x - px, z - pz) > apart)) found.push([x, z]);
    }
    return found;
  }, [land, seed]);
  return places.map(([x, z], i) => {
    const key = `${x} ${z}`;
    const vary = ((i * 3 + seed) % 5) / 5;
    switch (land) {
      case "timber":
        return <Pine key={key} x={x} z={z} size={0.85 + vary * 0.5} />;
      case "wool":
        return <Sheep key={key} x={x} z={z} turn={i * 2.1 + seed} />;
      case "grain":
        return <Sheaf key={key} x={x} z={z} size={0.95 + vary * 0.4} />;
      case "clay":
        return i % 2 ? <Mound key={key} x={x} z={z} size={0.9 + vary * 0.5} /> : <Bricks key={key} x={x} z={z} turn={i + seed} rows={i % 4 ? 2 : 3} />;
      case "stone":
        return <Peak key={key} x={x} z={z} size={0.75 + vary * 0.65} turn={i + seed} />;
      case "barren":
        return <Monolith key={key} x={x} z={z} turn={Math.atan2(x, z)} height={0.2 + vary * 0.22} />;
    }
  });
}

/** Two planks from the corners of an edge out to a raft that says what the harbour takes. */
function PortRaft({ size, port: { edge, harbour } }: { size: Size; port: Port }) {
  const radius = RADIUS[size];
  const { at, out } = portPlace(size, edge);
  const ends = GRIDS[size].edges[edge]!.ends.map((corner) => GRIDS[size].corners[corner]!);
  return (
    <>
      {ends.map(({ x, z }, i) => {
        const [fx, fz] = [x * radius + out[0] * 0.05, z * radius + out[1] * 0.05];
        const [dx, dz] = [at[0] - fx, at[2] - fz];
        const length = Math.hypot(dx, dz) - 0.2;
        const turn = -Math.atan2(dz, dx);
        return (
          <mesh key={i} position={[fx + Math.cos(turn) * (length / 2), -0.045, fz - Math.sin(turn) * (length / 2)]} rotation={[0, turn, 0]} castShadow receiveShadow>
            <boxGeometry args={[length, 0.04, 0.11]} />
            <Painted color="#8a6541" />
          </mesh>
        );
      })}
      <Disc radius={0.3} height={0.2} color="#6b4a2e" face={portFace(harbour)} position={at} />
    </>
  );
}

/** Everything on the island that never changes. */
export const Island = memo(({ size, tiles, ports }: { size: Size; tiles: Tile[]; ports: Port[] }) => {
  const radius = RADIUS[size];
  const { places } = islandOf(size);
  return (
    <>
      <Still>
        {places.map(([x, , z], i) => (
          <HexTile key={i} radius={radius * 1.1} thickness={-LEVEL - 0.005} color="#d6bd84" position={[x, LEVEL, z]} />
        ))}
      </Still>
      <Still>
        {places.map((place, i) => {
          const { land } = tiles[i]!;
          return <HexTile key={i} radius={radius} thickness={TILE_HEIGHT} color={LAND[land].side} face={groundFace(land, i % 6)} position={place} />;
        })}
      </Still>
      <Still>
        {places.map(([x, , z], i) => (
          <group key={i} position={[x, TILE_HEIGHT, z]} scale={radius}>
            <Nature land={tiles[i]!.land} seed={i} />
          </group>
        ))}
      </Still>
      {places.map((place, i) => (
        <HexBlock key={i} radius={radius * 1.12} height={TILE_HEIGHT} position={place} />
      ))}
      {ports.map((port) => (
        <PortRaft key={port.edge} size={size} port={port} />
      ))}
    </>
  );
});

export const Docks = memo(({ docks }: { docks: DockArea[] }) => docks.map((dock, i) => <Dock key={i} {...dock} level={LEVEL} />));
