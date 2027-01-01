import { playSound, type Sound } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody, type RapierRigidBody } from "@react-three/rapier";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Euler, MathUtils, Quaternion, Vector3, type MeshBasicMaterial } from "three";
import { useDrag } from "./drag.js";
import { useFace, type Face } from "./face.js";
import { easeOut, type Vec3 } from "./pose.js";
import { useTable, type Zone } from "./store.js";

// Rapier's own numbers for these.
const DYNAMIC = 0;
const KINEMATIC = 2;

const WALK_SECONDS = 0.4;
/** How long a knocked-over piece lies there before it stands up again. */
const PLAY_SECONDS = 0.6;
/** Even if it is still rolling. */
const LONGEST_PLAY_SECONDS = 2.5;
const SETTLE_MS = 1500;
/** Less movement than this, in this time, is only the physics trembling. */
const STILL_DISTANCE = 0.03;
const STILL_SECONDS = 0.2;
/** Long enough for a piece that walked home to be drawn there. */
const ARRIVE_SECONDS = 0.05;
/** Softer bumps, such as a piece settling, are silent. */
const HEARD_SPEED = 1.2;
const UPRIGHT = new Quaternion();
const HALO = 1.5;

const haloFace: Face = {
  key: "halo",
  pixels: 128,
  draw: (c, w, h) => {
    const glow = c.createRadialGradient(w / 2, h / 2, w * 0.12, w / 2, h / 2, w / 2);
    glow.addColorStop(0, "rgba(255, 215, 106, 1)");
    glow.addColorStop(0.45, "rgba(255, 205, 90, 0.55)");
    glow.addColorStop(1, "rgba(255, 200, 80, 0)");
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
  },
};

/** A glow around its feet. It is painted, because a real light that appears makes the whole table freeze for a moment. */
function Halo() {
  const map = useFace(haloFace);
  const material = useRef<MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (material.current) material.current.opacity = 0.8 + Math.sin(clock.elapsedTime * 3.5) * 0.2;
  });
  return (
    <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
      <planeGeometry args={[HALO, HALO]} />
      <meshBasicMaterial ref={material} map={map} transparent depthWrite={false} />
    </mesh>
  );
}

export interface PieceProps {
  id: string;
  /** Where it belongs. When this changes, the piece walks there. */
  position: Vec3;
  kind?: string;
  data?: unknown;
  /** Whether it can be picked up. It is only a toy unless a drop zone accepts it. */
  grab?: boolean;
  /** Replaces the usual tap, which knocks it over. */
  onTap?: () => void;
  /** When it is let go anywhere but a drop zone. It then goes straight home instead of flying off. */
  onThrow?: () => void;
  /** Fetches it home whenever this changes, wherever it is lying. */
  recall?: string | number;
  /** Draws attention to it. */
  highlight?: boolean;
  /** Its solid shape, for a piece made of many parts. Otherwise every part is solid by itself. */
  solid?: { radius: number; height: number };
  /** Played when it sets off for a new place. */
  sound?: Sound;
  children: ReactNode;
}

/**
 * A solid piece that can be picked up, thrown and knocked over. Playing with it never changes the
 * game: it goes back to its place by itself after a while.
 */
export function Piece({ id, position, kind = "piece", data, grab = true, onTap, onThrow, recall, highlight, solid, sound, children }: PieceProps) {
  const table = useTable();
  const body = useRef<RapierRigidBody>(null);
  const home = useMemo(() => new Vector3(...position), [position.join()]);
  const first = useRef(position);
  const mode = useRef<"rest" | "held" | "walk" | "wait">("rest");
  const walk = useRef({ from: new Vector3(), turned: new Quaternion(), progress: 0, arrived: 0 });
  const away = useRef({ still: 0, total: 0 });
  const speed = useRef(new Vector3());
  const calm = useRef({ at: new Vector3(), seconds: 0 });

  const ghost = (on: boolean) => {
    const b = body.current!;
    for (let i = 0; i < b.numColliders(); ++i) b.collider(i).setCollisionGroups(on ? 0 : 0xffffffff);
  };

  const goTo = (next: "held" | "walk" | "wait") => {
    const b = body.current;
    if (!b) return;
    const { x, y, z } = b.translation();
    const r = b.rotation();
    walk.current = { from: new Vector3(x, y, z), turned: new Quaternion(r.x, r.y, r.z, r.w), progress: 0, arrived: 0 };
    away.current = { still: 0, total: 0 };
    mode.current = next;
    b.setBodyType(KINEMATIC, true);
    // A piece walking home passes others without knocking them over.
    ghost(next !== "held");
  };

  const mounted = useRef(false);
  useEffect(() => {
    if (mounted.current && mode.current !== "held") {
      goTo("walk");
      if (sound) playSound(sound);
    }
    mounted.current = true;
  }, [home, recall]);

  const release = (zone: Zone | null) => {
    const b = body.current;
    if (!b) return;
    if (zone) {
      goTo("wait");
      const walkHome = () => mode.current === "wait" && goTo("walk");
      void Promise.resolve(zone.onDrop({ id, kind, data })).then((worked) =>
        worked === false ? walkHome() : setTimeout(walkHome, SETTLE_MS),
      );
      return;
    }
    if (onThrow) {
      goTo("walk");
      return onThrow();
    }
    // Let it fly.
    mode.current = "rest";
    b.setBodyType(DYNAMIC, true);
    const v = speed.current.clone().multiplyScalar(0.8).clampLength(0, 16);
    b.setLinvel({ x: v.x, y: Math.min(5, v.length() * 0.3), z: v.z }, true);
    b.setAngvel({ x: v.z * 1.2, y: v.x * 0.5, z: -v.x * 1.2 }, true);
  };

  const poke = () => {
    const b = body.current;
    if (!b || mode.current !== "rest") return;
    const angle = Math.random() * Math.PI * 2;
    b.setLinvel({ x: Math.cos(angle) * 1.5, y: 2.5, z: Math.sin(angle) * 1.5 }, true);
    b.setAngvel({ x: Math.sin(angle) * 9, y: 4, z: -Math.cos(angle) * 9 }, true);
  };

  const drag = useDrag({
    item: { id, kind, data },
    grab,
    onRelease: release,
    onTap: onTap ?? poke,
    onMove: () => {
      if (mode.current === "held") return;
      speed.current.set(0, 0, 0);
      goTo("held");
    },
  });

  useFrame((_, frame) => {
    const b = body.current;
    if (!b) return;
    const delta = Math.min(frame, 0.05);
    if (mode.current === "held" && drag.held.current) {
      const at = new Vector3().copy(b.translation() as Vector3);
      const next = at.clone().lerp(table.heldPosition(drag.held.current), 1 - Math.exp(-20 * delta));
      speed.current.lerp(next.clone().sub(at).divideScalar(Math.max(delta, 0.004)), 0.35);
      b.setNextKinematicTranslation(next);
      // Swings as if held by the head.
      const swing = (v: number) => MathUtils.clamp(v * 0.06, -0.7, 0.7);
      b.setNextKinematicRotation(
        new Quaternion().setFromEuler(new Euler(swing(speed.current.z), 0, -swing(speed.current.x))),
      );
    } else if (mode.current === "walk") {
      const w = walk.current;
      w.progress = Math.min(1, w.progress + delta / WALK_SECONDS);
      const t = easeOut(w.progress);
      const next = new Vector3().lerpVectors(w.from, home, t);
      next.y += Math.sin(Math.PI * t) * Math.min(1.2, 0.35 + w.from.distanceTo(home) * 0.12);
      b.setNextKinematicTranslation(next);
      b.setNextKinematicRotation(new Quaternion().slerpQuaternions(w.turned, UPRIGHT, t));
      if (w.progress < 1) return;
      if ((w.arrived += delta) < ARRIVE_SECONDS) return;
      if (w.from.distanceTo(home) > 0.4) playSound("place");
      mode.current = "rest";
      ghost(false);
      b.setTranslation(home, true);
      b.setRotation(UPRIGHT, true);
      b.setBodyType(DYNAMIC, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
      // It stays exactly here until something bumps into it, even if its place touches another piece's.
      b.sleep();
    } else if (mode.current === "rest") {
      const at = new Vector3().copy(b.translation() as Vector3);
      if (calm.current.seconds >= STILL_SECONDS) {
        if (b.isSleeping()) return;
        // Something bumped into it.
        calm.current = { at, seconds: 0 };
      }
      const r = b.rotation();
      const tilted = new Vector3(0, 1, 0).applyQuaternion(new Quaternion(r.x, r.y, r.z, r.w)).y < 0.95;
      if (!tilted && at.distanceTo(home) < 0.12) {
        away.current = { still: 0, total: 0 };
        const c = calm.current;
        c.seconds += delta;
        if (at.distanceTo(c.at) > STILL_DISTANCE) calm.current = { at, seconds: 0 };
        else if (c.seconds >= STILL_SECONDS) b.sleep();
        return;
      }
      calm.current.seconds = 0;
      const v = b.linvel();
      const moving = Math.hypot(v.x, v.y, v.z) > 0.15;
      away.current.total += delta;
      away.current.still = moving ? 0 : away.current.still + delta;
      const { still, total } = away.current;
      if (at.y < -1.5 || still > PLAY_SECONDS || total > LONGEST_PLAY_SECONDS) goTo("walk");
    }
  });

  return (
    <RigidBody
      ref={body}
      colliders={solid ? false : "hull"}
      position={first.current}
      friction={0.8}
      restitution={0.25}
      linearDamping={0.4}
      angularDamping={0.8}
      ccd
      onCollisionEnter={() => {
        if (mode.current !== "rest" || !body.current) return;
        const v = body.current.linvel();
        const speed = Math.hypot(v.x, v.y, v.z);
        if (speed > HEARD_SPEED) playSound("knock", Math.min(1, speed / 5));
      }}
    >
      {solid && <CylinderCollider args={[solid.height / 2, solid.radius]} position={[0, solid.height / 2, 0]} />}
      <group onPointerDown={drag.onPointerDown}>{children}</group>
      {highlight && <Halo />}
    </RigidBody>
  );
}
