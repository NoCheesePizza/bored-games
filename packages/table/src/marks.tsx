import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Color, Mesh, MeshStandardMaterial, ShaderMaterial, type Group, type MeshBasicMaterial } from "three";
import { printIcon, useFace } from "./face.js";
import { GLOW_ORDER } from "./glow.js";
import type { Vec3 } from "./pose.js";

/** Hints about the game, made of light so that nobody takes them for pieces. */

export interface MarkProps {
  icon: IconDefinition;
  color: string;
  size?: number;
  position: Vec3;
  /** Clockwise, in radians, seen from above. */
  turn?: number;
  /** How much it swells and fades by itself, from 0 to 1. */
  breathing?: number;
}

/** A sign of light lying flat on the table, such as a warning. */
export function Mark({ icon, color, size = 0.5, position, turn = 0, breathing = 0 }: MarkProps) {
  const map = useFace({
    key: `mark ${icon.iconName} ${color}`,
    pixels: 192,
    draw: (c, w, h) => {
      const at = { x: w / 2, y: h / 2, size: w * 0.66 };
      c.clearRect(0, 0, w, h);
      // Light around it, then a thin dark edge, which keeps it clear on any colour.
      c.shadowColor = color;
      c.shadowBlur = w * 0.13;
      printIcon(c, icon, { ...at, color });
      c.shadowColor = "rgba(25, 10, 5, .75)";
      c.shadowBlur = w * 0.03;
      printIcon(c, icon, { ...at, color });
      printIcon(c, icon, { ...at, color });
    },
  });
  const material = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (material.current) material.current.opacity = 1 - breathing * (0.5 - Math.sin(clock.elapsedTime * 3.5) * 0.5);
  });
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, -turn]} renderOrder={GLOW_ORDER + 1} raycast={() => null}>
      <planeGeometry args={[size / 0.66, size / 0.66]} />
      <meshBasicMaterial ref={material} map={map} transparent depthWrite={false} />
    </mesh>
  );
}

const trailVertex = `
varying vec2 at;
uniform vec2 size;
void main() {
  at = position.xy * size;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0);
}`;
const trailFragment = `
varying vec2 at;
uniform vec2 size;
uniform vec3 color;
uniform float time;
void main() {
  float side = abs(at.y) / size.y * 2.0;
  float step = fract((at.x + side * size.y * 0.5) / size.y - time);
  float soft = fwidth(at.x) / size.y * 1.5;
  float line = smoothstep(0.0, soft, step) * smoothstep(0.42 + soft, 0.42, step) * smoothstep(0.86, 0.78, side);
  float around = exp(-abs(step - 0.21) * 7.0) * 0.4 * (1.0 - side * side);
  float way = at.x / size.x + 0.5;
  float ends = smoothstep(0.0, 0.25, way) * smoothstep(1.0, 0.85, way);
  gl_FragColor = vec4(mix(color, vec3(1.0), line * 0.12), max(line * 0.95, around) * ends);
}`;

export interface TrailProps {
  from: Vec3;
  to: Vec3;
  color: string;
  width?: number;
}

/** Arrows of light that flow along the table, to show where something is about to go. */
export function Trail({ from, to, color, width = 0.3 }: TrailProps) {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const length = Math.hypot(dx, dz);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: trailVertex, fragmentShader: trailFragment, transparent: true, depthWrite: false,
        uniforms: { size: { value: [length, width] }, color: { value: new Color(color) }, time: { value: 0 } },
      }),
    [length, width, color],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    material.uniforms.time!.value = clock.elapsedTime * 0.8;
  });
  return (
    <group position={[(from[0] + to[0]) / 2, from[1], (from[2] + to[2]) / 2]} rotation={[0, -Math.atan2(dz, dx), 0]}>
      <mesh material={material} rotation={[-Math.PI / 2, 0, 0]} renderOrder={GLOW_ORDER + 1} frustumCulled={false} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
      </mesh>
    </group>
  );
}

export interface GhostProps {
  position: Vec3;
  color: string;
  /** How solid it looks, from 0 to 1. */
  strength?: number;
  /** How much it shines in its color, from 0 to 1. */
  glow?: number;
  children: ReactNode;
}

/** A see-through copy of a piece that floats where it will be later. Put the same model in it. */
export function Ghost({ position: [x, y, z], color, strength = 0.72, glow = 0.3, children }: GhostProps) {
  const group = useRef<Group>(null);
  const materials = useRef<MeshStandardMaterial[]>([]);
  useEffect(() => {
    materials.current = [];
    group.current!.traverse((mesh) => {
      if (!(mesh instanceof Mesh)) return;
      mesh.castShadow = false;
      mesh.raycast = () => {};
      mesh.renderOrder = GLOW_ORDER + 2;
      if (!(mesh.material instanceof MeshStandardMaterial)) return;
      mesh.material.transparent = true;
      mesh.material.emissive.set(color);
      mesh.material.emissiveIntensity = glow;
      mesh.material.needsUpdate = true;
      materials.current.push(mesh.material);
    });
  }, [color, glow]);
  useFrame(({ clock }) => {
    const wave = Math.sin(clock.elapsedTime * 2.2);
    group.current!.position.y = y + 0.13 + wave * 0.035;
    for (const material of materials.current) material.opacity = strength * (0.9 + wave * 0.1);
  });
  return (
    <group ref={group} position={[x, y + 0.13, z]}>
      {children}
    </group>
  );
}
