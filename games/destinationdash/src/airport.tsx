import { Beacons, Flyer, Cutout, printIcon, printText, Sheet, Slab, Still, type Area, type Face, type Vec3 } from "@bored/table";
import { playSound } from "@bored/ui";
import { faPlane } from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type { Group } from "three";
import { makeLayout, type Layout } from "./layout.js";
import { faceOf } from "./pictures.js";

/** The airport around the cards: the tarmac, the runway, the cabin and a plane on its way. */

export const ASPHALT = "#3c404c";
const PAINT = "rgba(236, 232, 214, .8)";
const YELLOW = "#d9a93c";
const RUNWAY = 1;

/** Painted ground. Everything is drawn in table units, so that it lines up with what lies on it. */
export const tarmacFace = (wide: boolean, area: Area): Face => {
  const layout = makeLayout(wide);
  const [width, depth] = [area.right - area.left, area.near - area.far];
  return {
    key: `tarmac ${wide}`,
    pixels: wide ? 2048 : 1400,
    draw: (c, w, h) => {
      c.scale(w / width, h / depth);
      c.translate(-area.left, -area.far);
      c.fillStyle = ASPHALT;
      c.fillRect(area.left, area.far, width, depth);
      // Always the same stones.
      let seed = 7;
      const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 9000; ++i) {
        c.fillStyle = luck() > 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.09)";
        c.fillRect(area.left + luck() * width, area.far + luck() * depth, 0.025, 0.025);
      }
      for (let i = 0; i < 9; ++i) {
        // Repairs, as money is short.
        c.fillStyle = luck() > 0.4 ? "rgba(20,22,30,.16)" : "rgba(150,155,170,.07)";
        c.fillRect(area.left + luck() * width, area.far + luck() * depth, 0.4 + luck(), 0.3 + luck() * 0.7);
      }
      c.strokeStyle = "rgba(15,17,24,.3)";
      c.lineWidth = 0.018;
      c.beginPath();
      for (let x = Math.ceil(area.left / 2) * 2; x < area.right; x += 2) (c.moveTo(x, area.far), c.lineTo(x, area.near));
      for (let z = Math.ceil(area.far / 2) * 2; z < area.near; z += 2) (c.moveTo(area.left, z), c.lineTo(area.right, z));
      c.stroke();

      const { z, from, to } = layout.runway;
      c.fillStyle = "#2b2e39";
      c.fillRect(area.left, z - RUNWAY / 2, width, RUNWAY);
      c.fillStyle = PAINT;
      for (const side of [-1, 1]) c.fillRect(area.left, z + side * (RUNWAY / 2 - 0.05) - 0.015, width, 0.03);
      for (let x = to + 1.9; x < from - 1.9; x += 0.72) c.fillRect(x, z - 0.02, 0.4, 0.04);
      for (const [end, name, turn] of [[from, "30", -1], [to, "12", 1]] as const) {
        for (let i = 0; i < 6; ++i) c.fillRect(end + turn * 0.25 - (turn < 0 ? 0.5 : 0), z - 0.37 + i * 0.135, 0.5, 0.065);
        c.save();
        c.translate(end + turn * 1.15, z);
        c.rotate((turn * Math.PI) / 2);
        c.scale(0.01, 0.01);
        printText(c, name, { x: 0, y: 0, size: 46, maxWidth: 70, color: PAINT, font: "system-ui, sans-serif" });
        c.restore();
      }
      c.strokeStyle = YELLOW;
      c.lineWidth = 0.035;
      c.lineJoin = "round";
      c.beginPath();
      for (const [x, , y] of layout.taxiway) c.lineTo(x, y);
      c.stroke();
    },
  };
};

/** A parking stand, where cards lie. */
export const standFace = (width: number, height: number): Face => ({
  key: `stand ${width} ${height}`,
  pixels: Math.round(width * 160),
  draw: (c, w, h) => {
    c.fillStyle = "#4b505e";
    c.fillRect(0, 0, w, h);
    const unit = w / width;
    c.strokeStyle = "rgba(236, 232, 214, .55)";
    c.lineWidth = unit * 0.025;
    const [edge, arm] = [unit * 0.07, unit * 0.26];
    for (const [x, y, right, down] of [[edge, edge, 1, 1], [w - edge, edge, -1, 1], [edge, h - edge, 1, -1], [w - edge, h - edge, -1, -1]] as const) {
      c.beginPath();
      c.moveTo(x + right * arm, y);
      c.lineTo(x, y);
      c.lineTo(x, y + down * arm);
      c.stroke();
    }
  },
});

const between = (points: readonly Vec3[], gap: number): Vec3[] =>
  points.slice(1).flatMap(([x, , z], i) => {
    const [a, , b] = points[i]!;
    const count = Math.max(1, Math.round(Math.hypot(x - a, z - b) / gap));
    return Array.from({ length: count }, (_, j): Vec3 => [a + ((x - a) * j) / count, 0, b + ((z - b) * j) / count]);
  });
const EDGE = RUNWAY / 2 + 0.06;

/** The runway as it looks from far away at night: a few soft lamps, green where it starts and red where it ends. */
export function RunwayLights({ layout, on }: { layout: Layout; on: boolean }) {
  const { runway: { z, from, to }, taxiway } = layout;
  const count = Math.round(Math.abs(from - to) / 1.6);
  const sides = Array.from({ length: count - 1 }, (_, i) => from + ((to - from) * (i + 1)) / count).flatMap((x): Vec3[] => [[x, 0, z - EDGE], [x, 0, z + EDGE]]);
  const across = (x: number) => [-0.3, 0, 0.3].map((side): Vec3 => [x, 0, z + side]);
  const inwards = Math.sign(to - from) * 0.12;
  const soft = { on, strength: 0.5, spread: 16 };
  return (
    <>
      <Beacons places={sides} size={0.035} color="#ffdca6" {...soft} />
      <Beacons places={[...across(from + inwards), ...between(taxiway, 0.85)]} size={0.026} color="#4dff8f" {...soft} strength={0.2} />
      <Beacons places={across(to - inwards)} size={0.026} color="#ff4a3d" {...soft} strength={0.4} />
    </>
  );
}

const GRID = 4;
const PITCH = 0.45;
const AISLE = 0.16;
export const CABIN = { width: 1.96, depth: GRID * PITCH + 0.24, seat: 0.13 };
/** Passengers sit two on each side of the aisle. */
export const seatAt = ([x, , z]: Vec3, index: number): Vec3 => {
  const column = index % GRID;
  return [x + (column - 1.5) * 0.4 + (column < 2 ? -AISLE : AISLE) / 2, CABIN.seat + 0.01, z + (Math.floor(index / GRID) - 1.5) * PITCH + 0.02];
};

const floorFace: Face = {
  key: "cabin floor",
  draw: (c, w, h) => {
    c.fillStyle = "#566079";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#39415a";
    c.fillRect(w * 0.43, 0, w * 0.14, h);
    c.fillStyle = "#f2c66b";
    for (let y = 0.05; y < 1; y += 0.1) for (const x of [0.44, 0.553]) c.fillRect(w * x, h * y, w * 0.007, h * 0.045);
  },
};

const LEAN = 0.62;
const WALL = 0.42;
/** The inside of a plane with its roof off: seats, an aisle, and windows with the evening sun behind them. */
export function Cabin({ position }: { position: Vec3 }) {
  const { width, depth, seat } = CABIN;
  return (
    <group position={position}>
      <Slab size={[width, depth]} thickness={0.04} radius={0.12} face={floorFace} color="#d8d2c0" />
      <Still>
        {Array.from({ length: GRID * GRID }, (_, i) => {
          const [x, , z] = seatAt([0, 0, 0], i);
          return (
            <group key={i} position={[x, 0, z]}>
              <mesh position={[0, 0.04 + (seat - 0.04) / 2, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.34, seat - 0.04, 0.32]} />
                <meshStandardMaterial color="#b4543f" roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.19, 0.185]} rotation={[0.16, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.34, 0.3, 0.055]} />
                <meshStandardMaterial color="#c9634b" roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.315, 0.205]} rotation={[0.16, 0, 0]} castShadow>
                <boxGeometry args={[0.22, 0.07, 0.062]} />
                <meshStandardMaterial color="#efe6cf" roughness={0.8} />
              </mesh>
            </group>
          );
        })}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * (width / 2), 0.02, 0]} rotation={[0, 0, -side * LEAN]}>
            <mesh position={[0, WALL / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.05, WALL, depth]} />
              <meshStandardMaterial color="#efe9d8" roughness={0.6} />
            </mesh>
            <mesh position={[-side * 0.004, WALL * 0.13, 0]} receiveShadow>
              <boxGeometry args={[0.05, 0.035, depth]} />
              <meshStandardMaterial color="#b4543f" roughness={0.6} />
            </mesh>
          </group>
        ))}
      </Still>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (width / 2), 0.02, 0]} rotation={[0, 0, -side * LEAN]}>
          {Array.from({ length: GRID * 2 }, (_, i) => (
            <mesh key={i} position={[-side * 0.027, WALL * 0.6, (i - GRID + 0.5) * (PITCH / 2)]} rotation={[0, (-side * Math.PI) / 2, 0]} scale={[1, 1.35, 1]}>
              <circleGeometry args={[0.065, 20]} />
              <meshBasicMaterial color="#ffc98a" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

const INK = "rgba(178, 32, 44, .9)";
const stampDraw = (c: CanvasRenderingContext2D, x: number, y: number, size: number) => {
  c.save();
  c.translate(x, y);
  c.rotate(-0.28);
  c.scale(size, size);
  c.strokeStyle = INK;
  // Pale behind it, for cards that are as red as the ink.
  c.fillStyle = "rgba(255, 248, 232, .5)";
  c.lineWidth = 0.035;
  c.beginPath();
  c.arc(0, 0, 0.45, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.lineWidth = 0.014;
  c.beginPath();
  c.arc(0, 0, 0.395, 0, Math.PI * 2);
  c.stroke();
  printIcon(c, faPlane, { x: 0, y: -0.2, size: 0.24, color: INK, turn: -0.5 });
  c.scale(0.01, 0.01);
  printText(c, "ARRIVED", { x: 0, y: 5, size: 19, maxWidth: 70, color: INK, font: "system-ui, sans-serif" });
  printText(c, "ON TIME, MOSTLY", { x: 0, y: 19, size: 8, maxWidth: 58, color: INK, font: "system-ui, sans-serif" });
  c.restore();
};
/** In the middle of a card, and this much of its width across. */
const STAMP = 0.86;
const stampFace: Face = { key: "arrival stamp", draw: (c, w, h) => stampDraw(c, w / 2, h / 2, w) };
/** The card of a place that has been visited. */
export const stampedFace = (id: string): Face => {
  const card = faceOf(id);
  return {
    ...card,
    key: `${card.key} stamped`,
    draw: (c, w, h, changed) => {
      const stamp = () => stampDraw(c, w / 2, h / 2, w * STAMP);
      card.draw(c, w, h, () => {
        stamp();
        changed?.();
      });
      stamp();
    },
  };
};

const PRESS_SECONDS = 0.16;
/** Comes down on a card. */
export function Stamp({ position, width }: { position: Vec3; width: number }) {
  const group = useRef<Group>(null);
  const age = useRef(0);
  useEffect(() => {
    const timer = setTimeout(() => playSound("stamp"), PRESS_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  useFrame((_, delta) => {
    age.current += Math.min(delta, 0.05);
    const left = 1 - Math.min(1, age.current / PRESS_SECONDS);
    group.current?.scale.setScalar(1 + left * 1.4);
    group.current?.position.setY(position[1] + left * 0.7);
  });
  return (
    <group ref={group} position={position} scale={2.4}>
      <Sheet size={[width * STAMP, width * STAMP]} face={stampFace} position={[0, 0, 0]} />
    </group>
  );
}

const SECONDS = 5;
const SHORT_SECONDS = 3.6;
/** Rolls slowly, and then quickly gets faster. */
const pace = (t: number) => 0.55 * t ** 1.9 + 0.45 * t * t * (3 - 2 * t);

/** The plane on its way to a destination at `to`. One that the player put there by hand takes off from there instead. */
export function Flight({ layout, to, dropped, color, onEnd }: { layout: Layout; to: Vec3; dropped: boolean; color: string; onEnd: () => void }) {
  const [x, , z] = to;
  const start: Vec3[] = dropped ? [to, [x - 0.05, 0.25, z - 0.4], [x - 0.45, 0.7, z - 0.65], [x - 0.85, 1, z + 0.1]] : [...layout.leave, ...layout.circuit];
  useEffect(() => playSound("takeoff"), []);
  return (
    <Flyer path={[...start, [x - 0.7, 1.15, z + 2.1], [x - 0.15, 0.95, z + 2.4], [x, 0.45, z + 1.2], to]} seconds={dropped ? SHORT_SECONDS : SECONDS} pace={pace} onEnd={onEnd}>
      <Cutout icon={faPlane} size={0.62} color={color} turn={Math.PI / 2} />
    </Flyer>
  );
}
