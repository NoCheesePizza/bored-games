import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { AdditiveBlending, Color, Matrix4, Vector3, type InstancedMesh, type MeshBasicMaterial } from "three";
import { useFace, type Face } from "./face.js";
import type { Vec3 } from "./pose.js";

/** Light that is only painted. Real lights that come and go freeze the whole table for a moment, and these never do. */

const glowFace: Face = {
  key: "glow",
  pixels: 128,
  draw: (c, w, h) => {
    const glow = c.createRadialGradient(w / 2, h / 2, w * 0.12, w / 2, h / 2, w / 2);
    glow.addColorStop(0, "rgba(255, 255, 255, 1)");
    glow.addColorStop(0.45, "rgba(255, 255, 255, 0.55)");
    glow.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
  },
};

export interface GlowProps {
  color?: string;
  /** From side to side. */
  size?: number;
  position?: Vec3;
  /** How clearly it shows, from 0 to 1. Fades when this changes. */
  strength?: number;
  /** How much it swells and fades by itself, from 0 to 1. */
  breathing?: number;
}

/** Painted after printed cloth and paper, which would cover it otherwise. */
export const GLOW_ORDER = 1;

/** A soft pool of light lying flat under something. */
export function Glow({ color = "#ffd76a", size = 1.5, position = [0, 0.02, 0], strength = 1, breathing = 0.3 }: GlowProps) {
  const map = useFace(glowFace);
  const material = useRef<MeshBasicMaterial>(null);
  const shown = useRef(strength);
  useFrame(({ clock }, delta) => {
    if (!material.current) return;
    shown.current += (strength - shown.current) * (1 - Math.exp(-3 * delta));
    material.current.opacity = shown.current * (1 - breathing * (0.5 - Math.sin(clock.elapsedTime * 3.5) * 0.5));
    material.current.visible = material.current.opacity > 0.01;
  });
  return (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]} renderOrder={GLOW_ORDER} raycast={() => null}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial ref={material} map={map} color={color} transparent depthWrite={false} />
    </mesh>
  );
}

export interface BeaconsProps {
  /** One small lamp at each, in the order that they light up. */
  places: readonly Vec3[];
  color?: string;
  /** Off, they are only just visible. On, light runs along them. */
  on: boolean;
  size?: number;
  /** How bright they are, from 0 to 1. */
  strength?: number;
  /** How far the light spreads, in sizes of the lamp. */
  spread?: number;
}

const DULL = 0.14;

/** A row of small lamps, such as along a runway. */
export function Beacons({ places, color = "#ffd27a", on, size = 0.07, strength = 1, spread = 9 }: BeaconsProps) {
  const map = useFace(glowFace);
  const bulbs = useRef<InstancedMesh>(null);
  const halos = useRef<InstancedMesh>(null);
  const lit = useRef(on ? 1 : 0);
  const key = places.map((p) => p.join()).join(" ");
  const paint = useMemo(() => new Color(color), [color]);

  useLayoutEffect(() => {
    if (places.length === 0) return;
    places.forEach(([x, y, z], i) => {
      bulbs.current!.setMatrixAt(i, new Matrix4().makeScale(size, size * 0.8, size).setPosition(x, y + size * 0.3, z));
      halos.current!.setMatrixAt(i, new Matrix4().makeRotationX(-Math.PI / 2).scale(new Vector3(size * spread, size * spread, 1)).setPosition(x, y + 0.012, z));
    });
    bulbs.current!.instanceMatrix.needsUpdate = true;
    halos.current!.instanceMatrix.needsUpdate = true;
  }, [key, size, spread]);

  useFrame(({ clock }, delta) => {
    if (!bulbs.current || !halos.current || places.length === 0) return;
    lit.current += ((on ? 1 : 0) - lit.current) * (1 - Math.exp(-3 * delta));
    const now = new Color();
    for (let i = 0; i < places.length; ++i) {
      const wave = (((clock.elapsedTime * 0.45 - i / places.length) % 1) + 1) % 1;
      const bright = DULL + lit.current * (0.6 + 0.4 * (1 - wave) ** 2) * strength;
      bulbs.current.setColorAt(i, now.copy(paint).multiplyScalar(0.06 + bright * 1.2));
      halos.current.setColorAt(i, now.copy(paint).multiplyScalar((bright - DULL) * 0.7));
    }
    bulbs.current.instanceColor!.needsUpdate = true;
    halos.current.instanceColor!.needsUpdate = true;
  });

  if (places.length === 0) return null;
  return (
    <>
      <instancedMesh key={`bulbs ${places.length}`} ref={bulbs} args={[undefined, undefined, places.length]} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshBasicMaterial />
      </instancedMesh>
      <instancedMesh key={`halos ${places.length}`} ref={halos} args={[undefined, undefined, places.length]} frustumCulled={false} raycast={() => null}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={map} transparent depthWrite={false} blending={AdditiveBlending} />
      </instancedMesh>
    </>
  );
}
