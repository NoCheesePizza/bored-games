import { useLessonFocus } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { Box3, ShaderMaterial, Vector2, Vector3, type Group, type Mesh } from "three";
import { GLOW_ORDER } from "./glow.js";
import type { Vec3 } from "./pose.js";
import { useTable, useTableState } from "./store.js";

export interface LitArea {
  /** The middle, on top of whatever it lies on. For a pile, that is the top of the pile. */
  position: Vec3;
  size: [width: number, height: number];
  /** Defaults to a rectangle with round corners. */
  shape?: "round" | "hex";
}

export interface HighlightProps {
  /** What the player can use now, or null for nothing. */
  areas: LitArea[] | null;
}

const MOST = 32;
/** The edge spreads this much light around it. */
const SPREAD = 0.45;
/** Around things a walkthrough points at. */
const ROOM = 0.22;
const RING_ROOM = 0.36;
/** Anything narrower that stands up, such as a pawn, gets a ring. */
const SMALL = 1;
const STANDING = 0.2;

const vertexShader = `
varying vec2 at;
uniform vec2 halfSize;
void main() {
  at = position.xy * 2.0 * (halfSize + ${SPREAD});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0);
}`;

const fragmentShader = `
varying vec2 at;
uniform vec2 halfSize;
uniform float corner;
uniform bool hex;
uniform float shown;
void main() {
  vec2 p = abs(at);
  vec2 q = p - halfSize + corner;
  // How far outside the edge this is. Negative inside.
  float away = hex
    ? max(p.y, dot(p, vec2(0.8660254, 0.5))) - halfSize.y
    : length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  float soft = fwidth(away);
  // Tiles lie against each other, so their edges have to stand out more.
  float thick = hex ? 0.06 : 0.025;
  float line = 1.0 - smoothstep(thick - soft, thick + soft, abs(away + thick));
  float around = exp(-max(away, 0.0) * 9.0) * 0.42 * (1.0 - smoothstep(${SPREAD} * 0.6, ${SPREAD}, away));
  float inside = 0.1 + 0.26 * exp(min(away, 0.0) * 7.0);
  // A thin dark line around it, or it would be lost on something yellow.
  float dark = (1.0 - smoothstep(0.03 - soft, 0.03 + soft, abs(away - 0.02))) * (1.0 - line) * 0.6;
  float light = max(line, away > 0.0 ? around : inside);
  gl_FragColor = vec4(mix(vec3(1.0, 0.843, 0.416), vec3(0.16, 0.1, 0.02), dark), max(light, dark) * shown);
}`;

/**
 * Makes what the player can use now glow, with a bright edge, and leaves the rest of the table as it is. While a card or
 * piece is picked, the places that accept it glow instead. See `DropZone`.
 */
export function Highlight({ areas }: HighlightProps) {
  // A walkthrough decides by itself what to point at.
  return useLessonFocus() ? null : <Edges areas={() => areas ?? []} />;
}

/** Glows around the foot of a piece that can be used now. Put it in the piece. In a walkthrough, only the lesson does this. */
export function Ring({ size }: { size: number }) {
  return useLessonFocus() ? null : <Edges most={1} areas={() => [{ position: [0, 0, 0], size: [size, size], shape: "round" }]} />;
}

/** Makes what a walkthrough points at glow. `Table` draws it. */
export function LessonHighlight() {
  const table = useTable();
  const focus = useLessonFocus();
  if (!focus) return null;
  const areas = () =>
    focus.flatMap((id): LitArea[] => {
      const zone = table.zones.get(id)?.area?.();
      if (zone) return [zone];
      const object = table.objects.get(id);
      if (!object || table.hand?.has(id)) return [];
      const box = new Box3().setFromObject(object);
      if (box.isEmpty()) return [];
      const [size, middle] = [box.getSize(new Vector3()), box.getCenter(new Vector3())];
      const ring = size.y > STANDING && Math.max(size.x, size.z) < SMALL;
      const wide = Math.max(size.x, size.z) + RING_ROOM;
      return [
        { position: [middle.x, box.min.y, middle.z], size: ring ? [wide, wide] : [size.x + ROOM, size.z + ROOM], ...(ring && { shape: "round" }) },
      ];
    });
  return <Edges areas={areas} />;
}

const makeMaterial = () =>
  new ShaderMaterial({
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    uniforms: { halfSize: { value: new Vector2() }, corner: { value: 0 }, hex: { value: false }, shown: { value: 0 } },
  });

function Edges({ areas: getAreas, most = MOST }: { areas: () => LitArea[]; most?: number }) {
  const { active } = useTableState();
  const group = useRef<Group>(null);
  const materials = useMemo(() => Array.from({ length: most }, makeMaterial), [most]);
  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials]);
  const places = useRef<string[]>([]);

  useFrame(({ clock }, delta) => {
    const areas = active ? [] : getAreas();
    const breath = 0.88 + 0.12 * Math.sin(clock.elapsedTime * 3);
    materials.forEach((material, i) => {
      const mesh = group.current!.children[i] as Mesh;
      const area = areas[i];
      const { halfSize, corner, hex, shown } = material.uniforms;
      if (area) {
        const { position: [x, y, z], size: [width, height], shape } = area;
        const place = [x, y, z].map((v) => v.toFixed(1)).join();
        // Somewhere else, it starts again instead of jumping there.
        if (places.current[i] !== place) shown!.value = 0;
        places.current[i] = place;
        mesh.position.set(x, y + 0.03, z);
        halfSize!.value.set(width / 2, height / 2);
        corner!.value = shape === "round" ? Math.min(width, height) / 2 : 0.1;
        hex!.value = shape === "hex";
      }
      shown!.value += ((area ? breath : 0) - shown!.value) * (1 - Math.exp(-7 * delta));
      mesh.visible = shown!.value > 0.01;
    });
  });

  return (
    <group ref={group}>
      {materials.map((material, i) => (
        <mesh key={i} material={material} rotation={[-Math.PI / 2, 0, 0]} renderOrder={GLOW_ORDER} visible={false} frustumCulled={false} raycast={() => null}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </group>
  );
}
