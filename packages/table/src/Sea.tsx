import { usePrefs } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, MeshStandardMaterial, Vector4, type Texture } from "three";
import { useFace, type Face } from "./face.js";
import type { Area } from "./layout.js";
import { flat } from "./parts.js";
import { Splashes } from "./splash.js";
import { useTable } from "./store.js";

export interface SeaLook {
  deep: string;
  /** How high the water stands. Things still rest at 0, so put docks under them if it is lower. */
  level?: number;
  /** Near land. */
  shallow: string;
  sand?: string;
  /** How much of it is covered in ice, from 0 to 1. */
  ice?: number;
  /**
   * Where the land is, drawn over the whole table: white on land, and fading to black out at sea. Waves run up to
   * where it is half bright.
   */
  shore?: (area: Area) => Face;
  /** Whether there is open water at a place, without land or docks. Things let go there splash. Without this, nothing does. */
  open?: (x: number, z: number, wide: boolean) => boolean;
}

/** The sides of the tray that the water lies in. */
export const RIM = 0.12;
const RIPPLES = 6;
const RIPPLE_SECONDS = 3;

const nowhere: Face = {
  key: "no shore",
  pixels: 8,
  draw: (c, w, h) => {
    c.fillStyle = "#000";
    c.fillRect(0, 0, w, h);
  },
};

const noise = `
varying vec2 seaAt;
varying vec2 seaUv;
uniform float time;
uniform float ice;
uniform vec3 deep;
uniform vec3 shallow;
uniform vec3 sand;
uniform sampler2D shore;
// Where each one started, how old it is, and how strong.
uniform vec4 ripples[${RIPPLES}];
float seaHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float seaNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(seaHash(i), seaHash(i + vec2(1.0, 0.0)), f.x), mix(seaHash(i + vec2(0.0, 1.0)), seaHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const water = `
#include <color_fragment>
float land = texture2D(shore, seaUv).r;
float slow = seaNoise(seaAt * 0.8 + vec2(time * 0.11, time * 0.07));
float fast = seaNoise(seaAt * 1.7 - vec2(time * 0.09, time * 0.13));
float crest = smoothstep(0.07, 0.0, abs(slow + fast - 1.0));
vec3 wet = mix(deep, shallow, smoothstep(0.0, 0.5, land + (slow - 0.5) * 0.12));
wet += crest * 0.07;
float floe = smoothstep(0.0, 0.05, seaNoise(seaAt * 0.75 + 7.0) * 0.7 + seaNoise(seaAt * 2.6) * 0.3 - 1.0 + ice * 0.62);
wet = mix(wet, vec3(0.62, 0.76, 0.88) + (fast - 0.5) * 0.04, floe * 0.85);
for (int i = 0; i < ${RIPPLES}; i++) {
  vec4 ripple = ripples[i];
  float behind = ripple.z * 1.5 + 0.1 - distance(seaAt, ripple.xy);
  float fade = ripple.w * exp(-ripple.z * 1.1) * smoothstep(${RIPPLE_SECONDS}.0, 2.0, ripple.z);
  float wave = cos(behind * 15.0) * smoothstep(-0.06, 0.04, behind) * exp(-max(behind, 0.0) * 1.7);
  wet += vec3(0.62, 0.7, 0.72) * wave * fade;
  // Churned up where it went in.
  wet = mix(wet, vec3(0.9, 0.96, 0.97), smoothstep(0.5, 0.1, distance(seaAt, ripple.xy) + (fast - 0.5) * 0.5) * ripple.w * exp(-ripple.z * 4.5) * 0.7);
}
// Foam comes and goes along the beach.
float reach = 0.47 + 0.025 * sin(time * 0.9 + slow * 7.0);
float foam = smoothstep(0.035, 0.0, abs(land - reach)) * (1.0 - floe * 0.6);
float echo = smoothstep(0.02, 0.0, abs(land - reach + 0.1 + 0.02 * sin(time * 0.7 + fast * 6.0))) * 0.35;
wet = mix(wet, vec3(0.9, 0.95, 0.95), clamp(foam * 0.7 + echo, 0.0, 1.0));
diffuseColor.rgb = mix(wet, sand * (0.93 + fast * 0.12), smoothstep(reach - 0.005, reach + 0.03, land));
`;

/** Water lying flat, with slow waves. It is lit and shadowed like everything else. `Table` draws it if it has a `sea`. */
export function Sea({ area, look: { deep, shallow, sand = "#dcc591", ice = 0, level = 0, shore } }: { area: Area; look: SeaLook }) {
  const { simpleGraphics } = usePrefs();
  const [width, depth] = [area.right - area.left, area.near - area.far];
  const map = useFace(shore?.(area) ?? nowhere, width / depth);
  const uniforms = useMemo(
    () => ({
      ripples: { value: Array.from({ length: RIPPLES }, () => new Vector4(0, 0, RIPPLE_SECONDS, 0)) },
      time: { value: 0 }, ice: { value: ice }, shore: { value: map as Texture },
      deep: { value: new Color(deep) }, shallow: { value: new Color(shallow) }, sand: { value: new Color(sand) },
    }),
    [],
  );
  uniforms.shore.value = map;
  const material = useMemo(() => {
    const made = new MeshStandardMaterial({ roughness: 0.55 });
    made.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 seaAt;\nvarying vec2 seaUv;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nseaAt = (modelMatrix * vec4(position, 1.0)).xz;\nseaUv = uv;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${noise}`)
        .replace("#include <color_fragment>", water);
    };
    return made;
  }, [uniforms]);
  useEffect(() => () => material.dispose(), [material]);
  const table = useTable();
  useEffect(
    () =>
      table.onSplash(({ x, z, size }) => {
        const oldest = uniforms.ripples.value.reduce((a, b) => (b.z > a.z ? b : a));
        oldest.set(x, z, 0, 0.35 + size * 0.5);
      }),
    [table, uniforms],
  );
  const goal = useMemo(() => ({ deep: new Color(deep), shallow: new Color(shallow), sand: new Color(sand) }), [deep, shallow, sand]);
  useFrame((_, frame) => {
    const delta = Math.min(frame, 0.05);
    const part = 1 - Math.exp(-1.6 * delta);
    if (!simpleGraphics) uniforms.time.value += delta;
    for (const ripple of uniforms.ripples.value) ripple.z = Math.min(RIPPLE_SECONDS, ripple.z + delta);
    uniforms.ice.value += (ice - uniforms.ice.value) * part;
    for (const name of ["deep", "shallow", "sand"] as const) uniforms[name].value.lerp(goal[name], part);
  });
  return (
    <>
      <mesh geometry={flat(width - RIM * 2, depth - RIM * 2, 0.5)} material={material} position={[(area.left + area.right) / 2, level - 0.003, (area.far + area.near) / 2]} receiveShadow />
      <Splashes />
    </>
  );
}
