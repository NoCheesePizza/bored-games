import { GROUND, PaperLayers, Piece, useDrag, useTable, type Area, type Vec3 } from "@bored/table";
import { RigidBody } from "@react-three/rapier";
import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef } from "react";
import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Vector3, type Mesh } from "three";
import type { Layout, Spot } from "./layout.js";

/** The valley is below the cards, so that hills and waves have room to stand up. */
export const VALLEY = -0.72;
const WATER = -0.55;
/** The flat land, a little below the cards. */
const GRASS = -0.26;
/** How much higher every layer of a hill is. */
const LAYER = 0.14;
/** There are few hills, and only where there is room for a broad and gentle one. */
const MOST_HILLS = 6;
const HILL = { narrowest: 0.95, widest: 2.1, steep: 0.26 };

const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** How far outside an area this is. Negative inside. */
const outside = ({ left, right, far, near }: Area, x: number, z: number): number => {
  const [dx, dz] = [Math.max(left - x, x - right), Math.max(far - z, z - near)];
  return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
};

/** How high everything in the landscape is. Players' sides are rocks with flat tops at 0, and so is the meadow with the lands. */
export function makeTerrain({ realms, meadow, river, field }: Layout) {
  const wobble = (x: number, z: number) => Math.sin(x * 3.1 + z * 1.7) * 0.5 + Math.sin(z * 4.3 - x * 2.2 + 1) * 0.5;
  const toRock = (x: number, z: number) => Math.min(...realms.map(({ area }) => outside(area, x, z)));
  const toRiver = (x: number, z: number) => {
    let least = Infinity;
    for (let i = 0; i + 1 < river.course.length; ++i) {
      const [[ax, az], [bx, bz]] = [river.course[i]!, river.course[i + 1]!];
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      least = Math.min(least, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return least - river.half - Math.sin(x * 1.9) * 0.05;
  };
  /** The corners of the table are round. */
  const onTable = (x: number, z: number) => {
    const r = 0.7;
    return outside({ left: field.left + r, right: field.right - r, far: field.far + r, near: field.near - r }, x, z) < r - 0.02;
  };
  const toMeadow = (x: number, z: number) => outside(meadow, x, z);
  // Two steps down to the grass around it, and just one for the meadow.
  const rock = (x: number, z: number) => (onTable(x, z) ? 0.12 - Math.max(0, toRock(x, z)) * 0.8 + (toRock(x, z) > 0 ? wobble(x, z) * 0.03 : 0) : -9);
  const grass = (x: number, z: number) => (onTable(x, z) ? 0.1 - Math.max(0, toMeadow(x, z)) * 0.7 + (toMeadow(x, z) > 0 ? wobble(z, x) * 0.025 : 0) : -9);
  /** How far it is to anything that a hill should stay away from. */
  const room = (x: number, z: number) =>
    Math.min(toRock(x, z), toMeadow(x, z), toRiver(x, z) - 0.3, -outside(field, x, z));
  const hills: { x: number; z: number; radius: number; top: number }[] = [];
  while (hills.length < MOST_HILLS) {
    // Always the largest free place that is left.
    let best = { x: 0, z: 0, radius: 0 };
    for (let x = field.left; x <= field.right; x += 0.2) {
      for (let z = field.far; z <= field.near; z += 0.2) {
        const radius = Math.min(HILL.widest, room(x, z), ...hills.map((hill) => Math.hypot(x - hill.x, z - hill.z) - hill.radius));
        if (radius > best.radius + 0.01) best = { x, z, radius };
      }
    }
    if (best.radius < HILL.narrowest) break;
    // No layer that would only be a tiny peak.
    const rise = best.radius * HILL.steep;
    const layers = [3, 2, 1].find((n) => (n * LAYER - 0.02) / rise < 0.68) ?? 1;
    hills.push({ ...best, top: (layers + 1) * LAYER - 0.04 });
  }
  const land = (x: number, z: number) => {
    if (!onTable(x, z)) return -9;
    const hill = Math.max(0, ...hills.map((h) => {
      const [dx, dz] = [x - h.x, z - h.z];
      const angle = Math.atan2(dz, dx);
      const edge = h.radius * (0.92 + Math.sin(angle * 2 + h.x) * 0.06 + Math.sin(angle * 3 + h.z) * 0.03);
      return Math.min(h.top, (1 - Math.hypot(dx, dz) / edge) * h.radius * HILL.steep);
    }));
    // The banks are gentle too, except where the meadow or a rock stands beside the water.
    const bank = Math.max(-0.5 + toRiver(x, z) * 0.7, -0.2 - Math.max(0, Math.min(toRock(x, z), toMeadow(x, z)) - 0.12) * 1.4);
    return Math.min(GRASS + 0.02 + hill, bank);
  };
  return { rock, grass, land, toRiver };
}
export type Terrain = ReturnType<typeof makeTerrain>;

const LAND = [{ y: -0.5, color: "#245a48" }, { y: GRASS, color: "#2f7049" }, { y: GRASS + LAYER, color: "#3a7f4e" }, { y: GRASS + LAYER * 2, color: "#478d53" }, { y: GRASS + LAYER * 3, color: "#559a59" }];
const MEADOW = [{ y: -0.006, color: "#2b5f49" }];
const ROCK = [{ y: -0.14, color: "#5f6d71" }, { y: -0.005, color: "#31444b" }];

/** Hills, a meadow and rocks, all cut out of paper. */
export const Landscape = memo(({ terrain, field, id }: { terrain: Terrain; field: Area; id: string }) => (
  <>
    <PaperLayers id={`land ${id}`} area={field} height={terrain.land} layers={LAND} edge="#cfe3c0" />
    <PaperLayers id={`meadow ${id}`} area={field} height={terrain.grass} layers={MEADOW} edge="#b7d3ae" />
    <PaperLayers id={`rock ${id}`} area={field} height={terrain.rock} layers={ROCK} edge="#c9d2d2" />
  </>
));

const SHEETS = ["#123a66", "#174679", "#1d548d", "#2463a0", "#2f74b2", "#3f87c2", "#579cd0", "#77b3de"];
const WAVE = 0.62;
/** How many pieces a round wave is made of. */
const STEPS = 8;
/** From below the water, where it only shows when a wave is pulled, to the foot of a wave and its crest, and how high it has risen there. The last part is the white edge of the paper. */
const PROFILE = [[0, -0.9], [0, 0], [0.3, 0.06], [0.55, 0.22], [0.75, 0.48], [0.9, 0.78], [0.96, 0.92], [0.96, 0.92], [1, 1]] as const;

/** A strip of paper with round waves along its far edge, which bends up towards them. It is lower wherever something stands in the water. */
function waveSheet({ field, stones }: Layout, toRiver: Terrain["toRiver"], z: number, deep: number, color: string, shift: number): BufferGeometry {
  // It ends with the table, which has round corners.
  const bend = Math.max(0, field.far + 0.75 - (z - deep));
  const inset = 0.05 + 0.7 - Math.sqrt(Math.max(0, 0.49 - Math.min(bend, 0.7) ** 2));
  const start = Math.floor(field.left / WAVE) * WAVE - WAVE + shift;
  const count = Math.ceil((field.right - start) / WAVE + 1) * STEPS;
  const [paper, white] = [new Color(color), new Color("#e4f1f8")];
  const [positions, colors, index]: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i <= count; ++i) {
    const x = Math.min(field.right - inset, Math.max(field.left + inset, start + (i / STEPS) * WAVE));
    const arc = Math.sqrt(Math.max(0, 1 - (((i % STEPS) / STEPS) * 2 - 1) ** 2));
    // Under the hills there is nothing to see. Waves move a little, so they go on for a bit.
    const hidden = Math.min(toRiver(x, z), toRiver(x, z - deep * 2)) > 0.75;
    const inside = smooth(0.02, 0.5, -toRiver(x, z - deep * 0.5));
    const calm = Math.max(0, ...stones.map(([sx, , sz]) => 1 - smooth(0.45, 1.05, Math.hypot(x - sx, (z - deep * 0.6 - sz) * 1.15))));
    const wave = Math.floor(i / STEPS);
    const lift = 0.06 + inside * (0.4 + Math.sin(wave * 2.7 + z * 5) * 0.1) * (1 - calm * 0.85);
    PROFILE.forEach(([along, up], k) => {
      positions.push(x, WATER + up * lift * (0.45 + 0.55 * arc), z - along * (deep + arc * WAVE * 0.42));
      const c = k >= PROFILE.length - 2 ? white : paper;
      // Paler towards the crest, as if the light shone through it.
      const light = 0.8 + up * 0.35;
      colors.push(c.r * light, c.g * light, c.b * light);
      if (!hidden && i < count && k + 1 < PROFILE.length) {
        const a = i * PROFILE.length + k;
        const b = a + PROFILE.length;
        index.push(a, b, a + 1, b, b + 1, a + 1);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** The river: sheets of paper waves that stand up one behind the other, and slide past each other as in a paper theatre. */
export const River = memo(({ layout, terrain, id }: { layout: Layout; terrain: Terrain; id: string }) => {
  const step = 0.3;
  const shapes = useMemo(() => {
    const { near, far } = layout.river;
    const count = Math.floor((near - Math.max(far, layout.field.far + 0.65)) / step) + 1;
    return Array.from({ length: count }, (_, i) => {
      // The nearest ones are the palest, however far back the river comes from.
      const shade = Math.max(0, SHEETS.length - count + i);
      return waveSheet(layout, terrain.toRiver, near - (count - 1 - i) * step, step, SHEETS[shade]!, (i % 2) * (WAVE / 2));
    });
  }, [id]);
  return shapes.map((shape, i) => <Wave key={i} shape={shape} index={i} />);
});

/** How far a wave can be pulled. */
const REACH = 0.55;
/** One sheet of waves. It can be pulled, and springs back when it is let go. */
function Wave({ shape, index }: { shape: BufferGeometry; index: number }) {
  const table = useTable();
  const mesh = useRef<Mesh>(null);
  const pull = useRef({ at: new Vector3(), speed: new Vector3(), start: null as Vector3 | null });
  const id = `wave-${index}`;
  const drag = useDrag({ item: { id, kind: "toy" }, grab: true, onRelease: () => {}, onTap: () => void (pull.current.speed.y += 2.6) });
  useFrame(({ clock }, frame) => {
    const delta = Math.min(frame, 0.03);
    const { at, speed } = pull.current;
    const holding = drag.held.current ? table.heldPosition(drag.held.current) : table.handled(id)?.to;
    if (holding) {
      pull.current.start ??= new Vector3().copy(holding);
      const goal = new Vector3().copy(holding).sub(pull.current.start).clampLength(0, REACH);
      goal.y = 0.12;
      at.lerp(goal, 1 - Math.exp(-14 * delta));
      speed.set(0, 0, 0);
    } else {
      pull.current.start = null;
      speed.addScaledVector(at, -90 * delta).multiplyScalar(Math.exp(-5 * delta));
      at.addScaledVector(speed, delta);
    }
    const t = clock.elapsedTime;
    mesh.current?.position.set(at.x + Math.sin(t * 0.45 + index * 1.9) * 0.1, at.y + Math.sin(t * 0.8 + index * 2.3) * 0.018, at.z);
  });
  return (
    <mesh ref={mesh} geometry={shape} castShadow receiveShadow onPointerDown={drag.onPointerDown}>
      <meshStandardMaterial vertexColors roughness={0.95} side={DoubleSide} />
    </mesh>
  );
}

const ROCK_HEIGHT = 0.82;
/** A rock of crumpled grey paper with a flat top, which rises out of the water. Every one is a bit different. */
export function Rock({ position, seed }: { position: Vec3; seed: number }) {
  const shape = useMemo(() => {
    const geometry = new CylinderGeometry(0.5, 0.72, ROCK_HEIGHT, 9, 3);
    const at = geometry.attributes.position!;
    for (let i = 0; i < at.count; ++i) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      // The same corner belongs to more than one surface, so it has to move the same way each time.
      const angle = Math.abs(Math.round((Math.atan2(z, x) / Math.PI) * 4.5));
      const push = x * x + z * z < 0.01 ? 1 : 1 + Math.sin(angle * 7.3 + Math.round(y * 9) * 2.1 + seed * 3.7) * 0.1;
      at.setXYZ(i, x * push, y, z * push * 0.85);
    }
    geometry.computeVertexNormals();
    return geometry;
  }, [seed]);
  return (
    <RigidBody name={GROUND} type="fixed" colliders="hull" position={[position[0], position[1] - ROCK_HEIGHT / 2, position[2]]}>
      <mesh geometry={shape} castShadow receiveShadow>
        <meshStandardMaterial color="#8a94a0" roughness={0.95} flatShading />
      </mesh>
    </RigidBody>
  );
}

const LEAVES = ["#2f7d52", "#3d8f55", "#256b50", "#56a05a"];
/** A folded paper tree. */
const Tree = memo(({ size, kind }: { size: number; kind: number }) => (
  <group scale={size} rotation={[0, kind * 1.3, 0]}>
    <mesh position={[0, 0.25, 0]} castShadow>
      <cylinderGeometry args={[0.1, 0.14, 0.5, 5]} />
      <meshStandardMaterial color="#6b4a30" roughness={0.95} flatShading />
    </mesh>
    {[[0.72, 0.95, 0.85], [0.56, 0.85, 1.35], [0.36, 0.7, 1.85]].map(([radius, height, y], i) => (
      <mesh key={i} position={[0, y!, 0]} rotation={[0, i * 0.5, 0]} castShadow receiveShadow>
        <coneGeometry args={[radius!, height!, 6]} />
        <meshStandardMaterial color={LEAVES[(kind + i) % LEAVES.length]!} roughness={0.95} flatShading />
      </mesh>
    ))}
  </group>
));

/** The trees along the river and on the grass. They can be picked up and thrown like any piece. */
export const Forest = memo(({ trees, terrain }: { trees: Spot[]; terrain: Terrain; id: string }) => (
  <>
    {trees.filter((tree) => isEven(terrain, tree)).map(({ position: [x, , z], size }, i) => (
      <Piece key={`${x} ${z}`} id={`tree-${i}`} kind="toy" position={[x, standingOn(terrain, x, z), z]} solid={{ radius: size * 0.5, height: size * 2.1 }}>
        <Tree size={size} kind={i % 7} />
      </Piece>
    ))}
  </>
));

const top = (layers: readonly { y: number }[], height: number) => layers.reduce((y, layer) => (layer.y <= height ? layer.y : y), VALLEY);
/** How high the paper is there. */
export const standingOn = ({ land, grass, rock }: Terrain, x: number, z: number): number => Math.max(top(LAND, land(x, z)), top(MEADOW, grass(x, z)), top(ROCK, rock(x, z)));

/** Whether something can stand there without hanging over the edge of a layer. */
export const isEven = (terrain: Terrain, { position: [x, , z], size }: Spot): boolean =>
  Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).every((angle) => standingOn(terrain, x + Math.cos(angle) * size * 0.75, z + Math.sin(angle) * size * 0.75) === standingOn(terrain, x, z));
