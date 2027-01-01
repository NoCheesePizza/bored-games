import { usePrefs } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, NormalBlending, ShaderMaterial, type Points } from "three";
import type { Area } from "./layout.js";
import type { Vec3 } from "./pose.js";

/** Tiny things in the air. All of it is only for show, and left out with simple graphics. */

/** `light` glows, `soft` is dust or smoke, `bubble` is hollow, and `flake` has six arms. */
export type ParticleLook = "light" | "soft" | "bubble" | "flake";
const LOOKS: ParticleLook[] = ["light", "soft", "bubble", "flake"];

const between = (a: number, b: number) => a + Math.random() * (b - a);
const many = (count: number, make: () => number[]) => new Float32Array(Array.from({ length: count }, make).flat());

const fragmentShader = `
uniform vec3 color;
uniform int look;
uniform float dense;
uniform float strength;
varying float bright;
void main() {
  float away = length(gl_PointCoord - 0.5) * 2.0;
  float near = 1.0 - min(1.0, away);
  float amount = near * near * 0.7 + pow(near, 8.0);
  if (look == 1) amount = smoothstep(0.0, 0.7, near) * dense;
  if (look == 2) amount = smoothstep(0.62, 0.8, away) * smoothstep(1.0, 0.86, away) + smoothstep(0.22, 0.0, length(gl_PointCoord - vec2(0.36, 0.34)));
  if (look == 3) {
    vec2 p = gl_PointCoord - 0.5;
    // Around a sixth of the flake, measured from the nearest arm.
    float turn = mod(atan(p.y, p.x) + 0.5236, 1.0472) - 0.5236;
    vec2 arm = away * vec2(cos(turn), abs(sin(turn)));
    float line = smoothstep(0.13, 0.04, arm.y);
    float twig = smoothstep(0.1, 0.03, abs(arm.y - (arm.x - 0.45) * 0.9)) * step(0.45, arm.x);
    amount = max(line, twig) * smoothstep(1.0, 0.85, away);
  }
  gl_FragColor = vec4(color, amount * bright * strength);
}`;

const makeMaterial = (vertexShader: string, look: ParticleLook, color: string, size: number, uniforms: Record<string, unknown>) =>
  new ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false,
    blending: look === "light" ? AdditiveBlending : NormalBlending,
    uniforms: {
      color: { value: new Color(color) }, look: { value: LOOKS.indexOf(look) },
      // Large puffs are thin, and small flakes are solid.
      dense: { value: size > 0.22 ? 0.4 : 0.95 }, screen: { value: 1 },
      ...Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])),
    },
  });

// Everything wraps around inside its area, and fades near the edges it moves through.
const motesShader = `
attribute vec4 way;
uniform float time;
uniform float size;
uniform float screen;
uniform float rise;
uniform float wander;
uniform float grow;
uniform vec2 wind;
uniform vec2 lean;
uniform vec3 low;
uniform vec3 room;
varying float bright;
float edges(float t) { return smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.8, t); }
void main() {
  float pace = 0.6 + way.w * 0.8;
  vec3 t = fract((position - low) / room + time * pace * vec3(wind.x, rise, wind.y) / room);
  vec3 at = low + t * room;
  at.x += sin(time * way.x + way.w * 40.0) * wander + t.y * t.y * lean.x;
  at.z += cos(time * way.y + way.w * 70.0) * wander + t.y * t.y * lean.y;
  at.y += sin(time * way.z) * wander * 0.27;
  bright = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(time * (0.7 + way.w) + way.w * 90.0), 2.0);
  if (rise != 0.0) bright *= edges(t.y);
  if (wind.x != 0.0) bright *= edges(t.x);
  if (wind.y != 0.0) bright *= edges(t.z);
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * seen;
  gl_PointSize = size * (0.6 + way.w * 0.8) * (1.0 + grow * t.y) * projectionMatrix[1][1] * screen / -seen.z;
}`;

export interface MotesProps {
  area: Area;
  /** Lowest and highest. */
  heights?: [low: number, high: number];
  count: number;
  color?: string;
  size?: number;
  look?: ParticleLook;
  /** How fast they climb, for sparks and bubbles. Negative falls, for snow. */
  rise?: number;
  /** How fast they are blown along, to the right and towards the player. */
  wind?: [right: number, near: number];
  /** How far each one strays from its way. */
  wander?: number;
  /** For smoke: how much larger it gets on its way up, and how far it bends. */
  grow?: number;
  lean?: [right: number, near: number];
  /** How clearly it shows, from 0 to 1. */
  strength?: number;
  /** 1 is normal, and 0.5 does everything at half speed. */
  pace?: number;
}

const STILL: [number, number] = [0, 0];

/** Things that are always in the air over some area: fireflies, sparks, snow, bubbles, blowing sand or smoke. */
export function Motes({ area, heights = [0.3, 2.2], count, color = "#ffd98a", size = 0.05, look = "light", rise = 0, wind = STILL, wander = 0.45, grow = 0, lean = STILL, strength = 1, pace = 1 }: MotesProps) {
  const { simpleGraphics } = usePrefs();
  const { left, right, far, near } = area;
  const [low, high] = heights;
  const geometry = useMemo(
    () =>
      new BufferGeometry()
        .setAttribute("position", new BufferAttribute(many(count, () => [between(left, right), between(low, high), between(far, near)]), 3))
        .setAttribute("way", new BufferAttribute(many(count, () => [between(0.15, 0.5), between(0.15, 0.5), between(0.3, 1), Math.random()]), 4)),
    [left, right, far, near, low, high, count],
  );
  const material = useMemo(
    () => makeMaterial(motesShader, look, color, size, { time: 0, strength, size, rise, wind, wander, grow, lean, low: [left, low, far], room: [right - left, high - low, near - far] }),
    [look, color, strength, size, rise, wind.join(), wander, grow, lean.join(), left, right, far, near, low, high],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock, gl }) => {
    material.uniforms.time!.value = clock.elapsedTime * pace;
    material.uniforms.screen!.value = gl.domElement.height;
  });
  if (simpleGraphics) return null;
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/** Something worth celebrating stays bright when the `Spotlight` darkens the table. */
const ABOVE_DARKNESS = 1001;

const burstShader = `
attribute float luck;
uniform float age;
uniform float seconds;
uniform float size;
uniform float screen;
uniform float fall;
varying float bright;
void main() {
  float life = age / (seconds * (0.55 + luck * 0.45));
  // Thrown out fast, and then slowed down by the air.
  vec3 at = position * (1.0 - exp(-3.0 * age)) / 3.0;
  at.y = max(0.02, at.y - fall * age * age * 0.5);
  bright = life < 1.0 ? (1.0 - life) * (0.7 + 0.3 * sin(age * 30.0 + luck * 50.0)) : 0.0;
  vec4 seen = modelViewMatrix * vec4(at, 1.0);
  gl_Position = projectionMatrix * seen;
  gl_PointSize = size * (0.6 + luck * 0.8) * projectionMatrix[1][1] * screen / -seen.z;
}`;

export interface BurstProps {
  position: Vec3;
  /** Goes off every time this changes, but not when the table is first shown. */
  when: string | number | boolean;
  /** Waits this many seconds first, for example until a piece has landed. */
  delay?: number;
  count?: number;
  color?: string;
  size?: number;
  look?: ParticleLook;
  /** How fast it goes outwards and upwards. */
  out?: number;
  up?: number;
  /** How fast it falls back down. */
  fall?: number;
  seconds?: number;
  /** How clearly it shows, from 0 to 1. */
  strength?: number;
}

/** A puff, splash or shower of sparks when something happens. */
export function Burst({ position, when, delay = 0, count = 24, color = "#ffd98a", size = 0.08, look = "light", out = 2, up = 3, fall = 3, seconds = 1.2, strength = 1 }: BurstProps) {
  const { simpleGraphics } = usePrefs();
  const points = useRef<Points>(null);
  const before = useRef(when);
  const age = useRef(Infinity);
  const geometry = useMemo(() => {
    const thrown = () => {
      const [angle, speed] = [Math.random() * Math.PI * 2, Math.sqrt(Math.random()) * out];
      return [Math.cos(angle) * speed, between(0.25, 1) * up, Math.sin(angle) * speed];
    };
    return new BufferGeometry()
      .setAttribute("position", new BufferAttribute(many(count, thrown), 3))
      .setAttribute("luck", new BufferAttribute(many(count, () => [Math.random()]), 1));
  }, [count, out, up]);
  const material = useMemo(() => makeMaterial(burstShader, look, color, size, { age: 0, strength, seconds, size, fall }), [look, color, strength, seconds, size, fall]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    if (before.current === when) return;
    before.current = when;
    age.current = -delay;
  }, [when, delay]);
  useFrame(({ gl }, delta) => {
    if (!points.current) return;
    // After a pause, such as another browser tab, it carries on where it was.
    age.current += Math.min(delta, 0.05);
    points.current.visible = age.current >= 0 && age.current < seconds;
    material.uniforms.age!.value = age.current;
    material.uniforms.screen!.value = gl.domElement.height;
  });
  if (simpleGraphics) return null;
  return <points ref={points} renderOrder={ABOVE_DARKNESS} visible={false} position={position} geometry={geometry} material={material} frustumCulled={false} />;
}
