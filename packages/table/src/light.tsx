import { useFrame } from "@react-three/fiber";
import { createContext, useMemo, useRef } from "react";
import { Color, Vector3, type DirectionalLight, type HemisphereLight, type PointLight } from "three";
import type { Vec3 } from "./pose.js";

/** The mood of a whole table. */
export interface TableLight {
  /** Light from everywhere: its colour from above and from below, and how strong it is. */
  above: string;
  below: string;
  ambient: number;
  /** The one light that makes everything cast a shadow, such as the sun or the moon. */
  sun: { color: string; intensity: number; from: Vec3 };
  /** Around the table. */
  background: string;
  /** How much cards shine by themselves, from 0 to 1, so that they stay readable in the dark. */
  cards: number;
  /** The same for everything else that is printed. */
  print: number;
  /** How dark the corners of the screen are, from 0 to 1. */
  corners: number;
}

export const DAYLIGHT: TableLight = {
  above: "#fff4dc",
  below: "#3b4f49",
  ambient: 1.7,
  sun: { color: "#ffffff", intensity: 1.7, from: [-7, 13, 5] },
  background: "#0b1514",
  cards: 0,
  print: 0,
  corners: 0,
};

export const LightContext = createContext(DAYLIGHT);

/** The light from everywhere, the sun and what lies behind the table. When the mood changes, they slowly follow. */
export function Sky({ light }: { light: TableLight }) {
  // What it looked like at first. After that, only the frames change it.
  const first = useRef(light).current;
  const everywhere = useRef<HemisphereLight>(null);
  const sun = useRef<DirectionalLight>(null);
  const background = useRef<Color>(null);
  const goal = useMemo(
    () => ({
      above: new Color(light.above), below: new Color(light.below), sun: new Color(light.sun.color),
      background: new Color(light.background), from: new Vector3(...light.sun.from),
    }),
    [light.above, light.below, light.sun.color, light.background, light.sun.from.join()],
  );
  useFrame((_, delta) => {
    if (!everywhere.current || !sun.current) return;
    const part = 1 - Math.exp(-1.6 * Math.min(delta, 0.05));
    everywhere.current.color.lerp(goal.above, part);
    everywhere.current.groundColor.lerp(goal.below, part);
    everywhere.current.intensity += (light.ambient - everywhere.current.intensity) * part;
    sun.current.color.lerp(goal.sun, part);
    sun.current.position.lerp(goal.from, part);
    sun.current.intensity += (light.sun.intensity - sun.current.intensity) * part;
    background.current?.lerp(goal.background, part);
  });
  return (
    <>
      <color ref={background} attach="background" args={[first.background]} />
      <hemisphereLight ref={everywhere} args={[first.above, first.below, first.ambient]} />
      <directionalLight
        ref={sun}
        position={first.sun.from}
        color={first.sun.color}
        intensity={first.sun.intensity}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-near={0.5}
        shadow-camera-far={45}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
    </>
  );
}

export interface LampProps {
  position: Vec3;
  color?: string;
  intensity: number;
  /** How far it reaches. */
  distance: number;
  /** Fades in and out when this changes. */
  on?: boolean;
  /** 0 is steady, and 1 nearly goes out. */
  flicker?: number;
  /** How far it swings, like a lamp on a chain. All its shadows swing along. */
  swing?: number;
  /** Makes everything around it cast a moving shadow. This is slow, so use it for one lamp only. */
  shadow?: boolean;
}

const SHADOW_EVERY = 3;

/**
 * A light that flickers like a flame. It has no body, so put it in or above something. Keep it there and use `on`:
 * whenever the number of lights changes, the whole table freezes for a moment.
 */
export function Lamp({ position, color = "#ffb65c", intensity, distance, on = true, flicker = 0.15, swing = 0, shadow = false }: LampProps) {
  const light = useRef<PointLight>(null);
  const strength = useRef(on ? 1 : 0);
  const seed = useMemo(() => Math.random() * 100, []);
  const frame = useRef(0);
  useFrame(({ clock }, delta) => {
    if (!light.current) return;
    strength.current += ((on ? 1 : 0) - strength.current) * (1 - Math.exp(-2.5 * delta));
    const time = clock.elapsedTime + seed;
    const flame = Math.sin(time * 7.3) * 0.4 + Math.sin(time * 12.7 + 1) * 0.3 + Math.sin(time * 3.1 + 2) * 0.3;
    light.current.intensity = intensity * strength.current * (1 - flicker * (0.5 + flame * 0.5));
    // Drawing its shadows is slow, and nobody can tell that they move less often than the rest.
    if (shadow) {
      light.current.shadow.autoUpdate = false;
      if (frame.current++ % SHADOW_EVERY !== 0) return;
      light.current.shadow.needsUpdate = true;
    }
    // The shadows sway with the flame.
    const sway = flicker * 0.12;
    light.current.position.set(position[0] + Math.sin(time * 2.3) * sway + Math.sin(time * 0.62) * swing, position[1] + flame * sway * 0.5, position[2] + Math.cos(time * 1.9) * sway + Math.sin(time * 0.47 + 1) * swing * 0.6);
  });
  return (
    <pointLight
      ref={light}
      position={position}
      color={color}
      intensity={0}
      distance={distance}
      decay={1.4}
      castShadow={shadow}
      shadow-mapSize={[1024, 1024]}
      shadow-camera-near={0.5}
      shadow-camera-far={distance}
      // More than this, and shadows come loose from the feet of what throws them.
      shadow-bias={-0.0006}
      shadow-normalBias={0.03}
      shadow-radius={2.5}
    />
  );
}
