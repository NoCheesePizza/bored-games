import { useLessonFocus } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { Box3, Matrix4, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import type { Vec3 } from "./pose.js";
import { useTable, useTableState } from "./store.js";

export interface LitArea {
  position: Vec3;
  size: [width: number, height: number];
  /** How far things in it stick up, such as standing pieces or a tall pile, so that they are lit to the top. */
  tall?: number;
}

export interface SpotlightProps {
  /** What the player should use now. Everything else goes dark. Null lights the whole table. */
  areas: LitArea[] | null;
  /** Whether the player's hand stays lit. */
  hand?: boolean;
  /** Waits this many seconds before it gets dark, so that what just happened can be seen. */
  delay?: number;
}

const MOST = 32;
const DARKNESS = 0.68;
/** How far from the camera the darkness hangs. The hand is 3 away, and the table always further than 4. */
const BEHIND_HAND = 3.5;
const NEAR = 0.2;
/** Around things a walkthrough points at. */
const ROOM = 0.25;

const vertexShader = `
varying vec2 at;
uniform float distance;
void main() {
  at = position.xy;
  vec4 depth = projectionMatrix * vec4(0.0, 0.0, -distance, 1.0);
  gl_Position = vec4(position.xy, depth.z / depth.w, 1.0);
}`;

// Each lit area is a box, as high as what stands in it. Seen from the eye, the line behind a pixel crosses the
// heights of the box from `low` to `high`. How near that line gets to the box gives one smooth outline.
const fragmentShader = `
varying vec2 at;
uniform mat4 toWorld;
uniform vec3 eye;
uniform vec4 areas[${MOST}];
uniform vec2 levels[${MOST}];
uniform int count;
uniform float dark;
float beside(vec2 p, vec2 size) { return length(max(abs(p) - size, 0.0)); }
float fromLine(vec2 corner, vec2 a, vec2 b) {
  vec2 along = b - a;
  float t = clamp(dot(corner - a, along) / max(dot(along, along), 1e-8), 0.0, 1.0);
  return distance(corner, a + along * t);
}
bool crosses(vec2 a, vec2 b, vec2 size) {
  vec2 along = b - a;
  along += vec2(equal(along, vec2(0.0))) * 1e-6;
  vec2 one = (-size - a) / along;
  vec2 two = (size - a) / along;
  vec2 enter = min(one, two);
  vec2 leave = max(one, two);
  return max(max(enter.x, enter.y), 0.0) <= min(min(leave.x, leave.y), 1.0);
}
void main() {
  vec4 far = toWorld * vec4(at, 1.0, 1.0);
  vec3 ray = far.xyz / far.w - eye;
  float nearest = 100.0;
  for (int i = 0; i < ${MOST}; ++i) {
    if (i >= count) break;
    vec2 size = areas[i].zw;
    vec2 low = eye.xz + ray.xz * (levels[i].x - eye.y) / ray.y - areas[i].xy;
    vec2 high = eye.xz + ray.xz * (levels[i].x + levels[i].y - eye.y) / ray.y - areas[i].xy;
    float away = min(beside(low, size), beside(high, size));
    away = min(away, min(fromLine(size, low, high), fromLine(-size, low, high)));
    away = min(away, min(fromLine(vec2(size.x, -size.y), low, high), fromLine(vec2(-size.x, size.y), low, high)));
    if (crosses(low, high, size)) away = 0.0;
    nearest = min(nearest, away);
  }
  float amount = smoothstep(0.0, 0.25, nearest);
  gl_FragColor = vec4(0.01, 0.03, 0.03, amount * dark);
}`;

/**
 * Darkens the table except for what the player can use now. While a card or piece is picked, it lights
 * the places that accept it instead.
 */
export function Spotlight({ areas, hand = false, delay }: SpotlightProps) {
  // A walkthrough decides by itself what to light.
  return useLessonFocus() ? null : <Darkness areas={() => areas} hand={() => hand} delay={delay} />;
}

/** Lights what a walkthrough points at. `Table` draws it. */
export function LessonLight() {
  const table = useTable();
  const focus = useLessonFocus();
  if (!focus) return null;
  const areas = () => {
    const lit = focus.flatMap((id): LitArea[] => {
      if (table.hand?.has(id)) return [];
      const zone = table.zones.get(id)?.area?.();
      if (zone) return [zone];
      const object = table.objects.get(id);
      if (!object) return [];
      const box = new Box3().setFromObject(object);
      if (box.isEmpty()) return [];
      const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())];
      return [{ position: [middle.x, box.min.y, middle.z], size: [size.x + ROOM, size.z + ROOM], tall: size.y }];
    });
    return focus.length > 0 ? lit : null;
  };
  return <Darkness areas={areas} hand={() => focus.some((id) => id === "hand" || !!table.hand?.has(id))} delay={0.5} />;
}

function Darkness({ areas: getAreas, hand, delay = 0 }: { areas: () => LitArea[] | null; hand?: () => boolean; delay?: number }) {
  const table = useTable();
  const { active, dragging, hovered, closeUp } = useTableState();
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        uniforms: {
          toWorld: { value: new Matrix4() },
          eye: { value: new Vector3() },
          areas: { value: Array.from({ length: MOST }, () => new Vector4()) },
          levels: { value: Array.from({ length: MOST }, () => new Vector2()) },
          count: { value: 0 },
          dark: { value: 0 },
          distance: { value: NEAR },
        },
      }),
    [],
  );

  const waited = useRef(0);

  useFrame(({ camera }, delta) => {
    const areas = getAreas();
    const lit = active ? [...table.zones.values()].flatMap((z) => (z.area && z.accepts(active) === true ? [z.area()] : [])) : areas;
    const u = material.uniforms;
    // What you are dragging or reading has to stay visible everywhere.
    waited.current = areas ? waited.current + Math.min(delta, 0.05) : 0;
    const goal = lit && (active || waited.current >= delay) && !dragging && !hovered && !closeUp ? DARKNESS : 0;
    u.dark!.value += (goal - u.dark!.value) * (1 - Math.exp(-9 * delta));
    if (lit) {
      u.count!.value = Math.min(lit.length, MOST);
      lit.slice(0, MOST).forEach(({ position: [x, y, z], size: [w, h], tall = 0 }, i) => {
        u.areas!.value[i].set(x, z, w / 2, h / 2);
        u.levels!.value[i].set(y, tall);
      });
      u.distance!.value = hand?.() || active ? BEHIND_HAND : NEAR;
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
