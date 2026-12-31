import { playSound, type Sound } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { MathUtils, type Group } from "three";
import { useDrag } from "./drag.js";
import { copyPose, easeOut, makePose, type Pose, type Vec3 } from "./pose.js";
import { useTable, type Pointer, type Zone } from "./store.js";

const MOVE_SECONDS = 0.45;
/** How long to wait for the game to move something after it accepted a drop. */
const SETTLE_MS = 1500;
/** Shorter moves, such as the hand closing a gap, are silent. */
const HEARD_DISTANCE = 1;
const TWIRL_SECONDS = 0.55;

export interface ThingProps {
  /**
   * Give the same id wherever this appears. When it moves from a hand to a pile, it flies there
   * instead of vanishing and reappearing.
   */
  id: string;
  position?: Vec3;
  /** In radians. Use FACE_DOWN to turn a card over. */
  rotation?: Vec3;
  scale?: number;
  /** Where it comes from the first time it is seen: a place, or the id of something else. */
  from?: Vec3 | string;
  /** For things that follow the camera. `poseKey` must change whenever it should glide to a new place. */
  pose?: () => Pose;
  poseKey?: string;
  kind?: string;
  data?: unknown;
  grab?: boolean;
  /** Only for fun: it can be picked up, and twirls when tapped, but no drop zone gets to see it. */
  toy?: boolean;
  /** Played when it sets off for a new place. */
  sound?: Sound;
  onTap?: () => void;
  onMove?: (pointer: Pointer) => void;
  children: ReactNode;
}

/** Anything flat or loose on the table that glides to its place, and can be dragged if `grab` is set. */
export function Thing(props: ThingProps) {
  const { id, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, from, toy = false } = props;
  const kind = toy ? "toy" : (props.kind ?? "thing");
  const grab = toy || (props.grab ?? false);
  const table = useTable();
  const group = useRef<Group>(null);
  const key = props.poseKey ?? [...position, ...rotation, scale].join();
  const fixed = useMemo(() => makePose(position, rotation, scale), [key]);
  const motion = useRef<{ now: Pose; start: Pose; progress: number; waiting: Pose | null } | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const target = () => motion.current?.waiting ?? latest.current.pose?.() ?? fixed;

  /** Goes from 0 to 1 while it twirls. */
  const twirl = useRef(1);

  const hear = () => {
    const m = motion.current;
    const { sound } = latest.current;
    if (sound && m && m.now.position.distanceTo(target().position) > HEARD_DISTANCE) playSound(sound);
  };

  const glide = () => {
    const m = motion.current;
    if (!m) return;
    m.start = copyPose(m.now);
    m.progress = 0;
  };

  useLayoutEffect(() => {
    if (!motion.current) {
      const start = table.recall(id) ?? (typeof from === "string" ? table.recall(from) : from && makePose(from));
      const now = copyPose(start || target());
      motion.current = { now, start: copyPose(now), progress: start ? 0 : 1, waiting: null };
      hear();
      return;
    }
    motion.current.waiting = null;
    hear();
    glide();
  }, [key]);

  const release = (zone: Zone | null) => {
    const m = motion.current;
    if (!m) return;
    m.waiting = zone?.restingPose({ id, kind, data: latest.current.data }) ?? null;
    glide();
    if (!zone) return;
    const stay = m.waiting;
    const giveUp = () => {
      // Only if nothing newer has happened to it since.
      if (m.waiting !== stay) return;
      m.waiting = null;
      glide();
    };
    void Promise.resolve(zone.onDrop({ id, kind, data: latest.current.data })).then((worked) =>
      worked === false ? giveUp() : setTimeout(giveUp, SETTLE_MS),
    );
  };

  const drag = useDrag({
    item: { id, kind, data: props.data },
    grab,
    onRelease: release,
    ...(props.onTap && { onTap: props.onTap }),
    ...(toy && {
      onTap: () => {
        if (twirl.current < 1) return;
        twirl.current = 0;
        playSound("card");
      },
    }),
    ...(props.onMove && { onMove: props.onMove }),
  });

  useFrame((_, delta) => {
    const m = motion.current;
    if (!m || !group.current) return;
    if (drag.held.current) {
      const pointer = drag.held.current;
      const turned = makePose([0, 0, 0], rotation);
      let goal: Pose = { ...turned, position: table.heldPosition(pointer) };
      if (table.inHand(pointer) && table.hand) {
        goal = table.hand.poseAt(pointer);
        // Not the player's card, so they do not get to see its other side.
        if (toy) goal.quaternion.multiply(turned.quaternion);
      }
      const amount = 1 - Math.exp(-22 * delta);
      const before = m.now.position.clone();
      m.now.position.lerp(goal.position, amount);
      m.now.quaternion.slerp(goal.quaternion, amount);
      m.now.scale = MathUtils.lerp(m.now.scale, goal.scale, amount);
      // Lean into the movement a little, as if held by one edge.
      const lean = m.now.position.clone().sub(before).multiplyScalar(0.06 / Math.max(delta, 0.004));
      group.current.quaternion.copy(m.now.quaternion);
      group.current.rotateZ(MathUtils.clamp(-lean.x, -0.35, 0.35));
      group.current.rotateX(MathUtils.clamp(lean.z, -0.35, 0.35));
    } else {
      const goal = target();
      m.progress = Math.min(1, m.progress + delta / MOVE_SECONDS);
      const t = easeOut(m.progress);
      m.now.position.lerpVectors(m.start.position, goal.position, t);
      m.now.quaternion.slerpQuaternions(m.start.quaternion, goal.quaternion, t);
      m.now.scale = MathUtils.lerp(m.start.scale, goal.scale, t);
      group.current.quaternion.copy(m.now.quaternion);
      const hop = Math.min(1.2, m.start.position.distanceTo(goal.position) * 0.12) * Math.sin(Math.PI * t);
      if (!props.pose) m.now.position.y += hop;
    }
    group.current.position.copy(m.now.position);
    if (twirl.current < 1) {
      twirl.current = Math.min(1, twirl.current + delta / TWIRL_SECONDS);
      group.current.position.y += Math.sin(Math.PI * twirl.current) * 0.7;
      group.current.rotateY(easeOut(twirl.current) * Math.PI * 2);
    }
    group.current.scale.setScalar(m.now.scale);
    table.remember(id, m.now);
  });

  return (
    <group ref={group} onPointerDown={drag.onPointerDown}>
      {props.children}
    </group>
  );
}
