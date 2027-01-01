import { createContext, useContext, useEffect, useMemo } from "react";
import { ShaderMaterial, type BufferGeometry } from "three";

/** What cards feel like. It lies over the print, so every game and every card can have it. */
export type CardFinish = "smooth" | "linen" | "worn" | "foil";
export const FinishContext = createContext<CardFinish>("smooth");

const vertexShader = `
varying vec2 at;
varying vec3 facingWay;
varying vec3 seen;
void main() {
  at = uv;
  vec4 place = modelViewMatrix * vec4(position, 1.0);
  seen = place.xyz;
  facingWay = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * place;
}`;

const tools = `
varying vec2 at;
varying vec3 facingWay;
varying vec3 seen;
uniform float shape;
float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = smoothstep(0.0, 1.0, fract(p));
  return mix(mix(chance(cell), chance(cell + vec2(1, 0)), f.x), mix(chance(cell + vec2(0, 1)), chance(cell + vec2(1, 1)), f.x), f.y);
}
`;

const looks: Record<Exclude<CardFinish, "smooth">, string> = {
  // Threads that go over and under each other. Too far away to see them, they fade instead of flickering.
  linen: `
void main() {
  vec2 p = at * vec2(shape, 1.0) * 150.0;
  float near = 1.0 - smoothstep(0.3, 0.9, max(fwidth(p.x), fwidth(p.y)));
  vec2 f = fract(p) - 0.5;
  bool over = mod(floor(p.x) + floor(p.y), 2.0) < 0.5;
  float thread = over ? f.y : f.x;
  float light = 0.5 - abs(thread) * 2.0 + (noise(p * vec2(0.35, 3.0)) - 0.5) * 0.35;
  float amount = light > 0.0 ? light * 0.24 : -light * 0.3;
  gl_FragColor = vec4(vec3(light > 0.0 ? 1.0 : 0.0), amount * near);
}`,
  // Rubbed edges, two old folds, and stains.
  worn: `
void main() {
  vec2 p = at * vec2(shape, 1.0);
  vec2 edge = min(at, 1.0 - at) * vec2(shape, 1.0);
  float rough = noise(p * 26.0) * 0.6 + noise(p * 70.0) * 0.4;
  float corner = length(max(0.13 - edge, 0.0));
  float rubbed = smoothstep(0.35, 0.75, rough + (0.045 - min(edge.x, edge.y)) * 9.0 + corner * 2.2 - 0.25);
  float one = abs(p.y - 0.63 - p.x * 0.16 + (noise(p * 9.0) - 0.5) * 0.02);
  float two = abs(p.x - 0.2 - p.y * 0.1 + (noise(p * 8.0 + 4.0) - 0.5) * 0.02);
  float fold = (1.0 - smoothstep(0.001, 0.006, one)) * 0.55 + (1.0 - smoothstep(0.001, 0.005, two)) * 0.35 * step(at.y, 0.55);
  float white = clamp(max(rubbed * 0.8, fold * (0.4 + rough)), 0.0, 1.0);
  float stain = smoothstep(0.45, 0.85, noise(p * 3.3 + 2.0)) * 0.3 + noise(p * 120.0) * 0.1;
  gl_FragColor = vec4(mix(vec3(0.36, 0.23, 0.1), vec3(0.95, 0.9, 0.8), white), max(white, stain));
}`,
  // The colours depend on where you look from, so they run over the card as it turns.
  foil: `
void main() {
  vec3 eye = normalize(-seen);
  float turned = dot(eye, normalize(facingWay));
  float side = reflect(-eye, normalize(facingWay)).x;
  float band = at.x * 0.9 + at.y * 0.65 + turned * 2.2 + side * 1.6;
  vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (band * 1.3 + vec3(0.0, 0.33, 0.67)));
  float sweep = pow(0.5 + 0.5 * sin(band * 7.0), 3.0);
  vec2 grain = at * vec2(shape, 1.0) * 60.0;
  float near = 1.0 - smoothstep(0.3, 0.9, fwidth(grain.y));
  float round = 1.0 - smoothstep(0.12, 0.34, length(fract(grain) - 0.5));
  float spark = round * step(0.9, chance(floor(grain))) * pow(0.5 + 0.5 * sin(chance(floor(grain) + 7.0) * 40.0 + band * 16.0), 6.0) * near;
  gl_FragColor = vec4(mix(rainbow, vec3(1.0), 0.15), 0.07 + sweep * 0.2 + spark * 0.6);
}`,
};

/** Lies just above the print of a card. */
export function Finish({ geometry, shape, y, down = false }: { geometry: BufferGeometry; shape: number; y: number; down?: boolean }) {
  const finish = useContext(FinishContext);
  const material = useMemo(
    () => finish === "smooth" ? null : new ShaderMaterial({
      vertexShader, fragmentShader: tools + looks[finish], transparent: true, depthWrite: false, uniforms: { shape: { value: shape } },
    }),
    [finish, shape],
  );
  useEffect(() => () => material?.dispose(), [material]);
  if (!material) return null;
  return <mesh geometry={geometry} material={material} position={[0, y, 0]} rotation={[0, 0, down ? Math.PI : 0]} raycast={() => null} />;
}
