import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import { Matrix4, ShaderMaterial, Vector3, Vector4 } from "three";
import type { Vec3 } from "./pose.js";
import { useTable, useTableState } from "./store.js";

export interface LitArea {
  position: Vec3;
  size: [width: number, height: number];
}

export interface SpotlightProps {
  /** What the player should use now. Everything else goes dark. Null lights the whole table. */
  areas: LitArea[] | null;
  /** Whether the player's hand stays lit. */
  hand?: boolean;
}

const MOST = 32;
const DARKNESS = 0.68;
/** Standing pieces reach about this high, so light them as well as the ground below. */
const PIECE_HEIGHT = 1;

const vertexShader = `
varying vec2 at;
void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// For each pixel, finds the point on the table behind it and how far that is from a lit area.
const fragmentShader = `
varying vec2 at;
uniform mat4 toWorld;
uniform vec3 eye;
uniform vec4 areas[${MOST}];
uniform int count;
uniform float dark;
uniform float handTop;
float gap(float height) {
  vec4 far = toWorld * vec4(at, 1.0, 1.0);
  vec3 ray = far.xyz / far.w - eye;
  vec2 ground = eye.xz + ray.xz * (height - eye.y) / ray.y;
  float nearest = 100.0;
  for (int i = 0; i < ${MOST}; ++i) {
    if (i >= count) break;
    nearest = min(nearest, length(max(abs(ground - areas[i].xy) - areas[i].zw, 0.0)));
  }
  return nearest;
}
void main() {
  float amount = smoothstep(0.05, 0.4, min(gap(0.0), gap(${PIECE_HEIGHT.toFixed(1)})));
  amount *= smoothstep(handTop - 0.01, handTop + 0.03, at.y);
  gl_FragColor = vec4(0.01, 0.03, 0.03, amount * dark);
}`;

/**
 * Darkens the table except for what the player can use now. While a card or piece is picked, it lights
 * the places that accept it instead.
 */
export function Spotlight({ areas, hand = false }: SpotlightProps) {
  const table = useTable();
  const { active, dragging } = useTableState();
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          toWorld: { value: new Matrix4() },
          eye: { value: new Vector3() },
          areas: { value: Array.from({ length: MOST }, () => new Vector4()) },
          count: { value: 0 },
          dark: { value: 0 },
          handTop: { value: -2 },
        },
      }),
    [],
  );

  useFrame(({ camera, size }, delta) => {
    const lit = active ? [...table.zones.values()].flatMap((z) => (z.area && z.accepts(active) === true ? [z.area()] : [])) : areas;
    const u = material.uniforms;
    // What you are dragging has to stay visible everywhere.
    const goal = lit && !dragging ? DARKNESS : 0;
    u.dark!.value += (goal - u.dark!.value) * (1 - Math.exp(-9 * delta));
    if (lit) {
      u.count!.value = Math.min(lit.length, MOST);
      lit.slice(0, MOST).forEach(({ position: [x, , z], size: [w, h] }, i) => u.areas!.value[i].set(x, z, w / 2, h / 2));
      u.handTop!.value = (hand || active) && table.hand ? (2 * table.hand.height) / size.height - 1 : -2;
    }
    (u.toWorld!.value as Matrix4).copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    u.eye!.value.copy(camera.position);
  });

  return (
    <mesh material={material} frustumCulled={false} renderOrder={1000}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
