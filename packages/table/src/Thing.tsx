import { playSound, type Sound } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { MathUtils, Vector3, type Group } from "three";
import { useDrag } from "./drag.js";
import { CARD_HEIGHT } from "./parts.js";
import { copyPose, easeOut, makePose, springOut, type Pose, type Vec3 } from "./pose.js";
import { Dive, fallSeconds } from "./splash.js";
import { useNamed, useTable, type Pointer, type Zone } from "./store.js";

const MOVE_SECONDS = 0.45;
/** How long to wait for the game to move something after it accepted a drop. */
const SETTLE_MS = 1500;
/** Shorter moves, such as the hand closing a gap, are silent. */
const HEARD_DISTANCE = 1;
const TWIRL_SECONDS = 0.55;
const SPRING_SECONDS = 0.26;
/** How far something rises when a player who is being watched points at it or looks at it. */
const RAISED = { hover: 1, look: 1.8, drag: 1.4 };
const RAISE_ON_TABLE = 0.3;
/** In the hand it slides up, as a share of its height. */
const RAISE_IN_HAND = 0.3;
const SHAKE_SECONDS = 0.6;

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
  /** Only for fun: it can be picked up, and twirls when tapped unless there is an `onTap`, but no drop zone gets to see it. */
  toy?: boolean;
  /** Twirls when tapped, and does what `onTap` says after that. */
  twirls?: boolean;
  /** How long it takes to get to its next place. */
  seconds?: number;
  /** The same for the way from `from`, and how long it waits there first. */
  arrival?: { seconds: number; wait?: number };
  /** Goes straight back when it is let go, and never falls into the water. Cards do this. */
  floats?: boolean;
  /** How far it swings out to its left on the way, and how high it rises. Two that trade places then circle around each other. */
  swing?: { out: number; up: number };
  /** Goes to its next place quickly and with a bounce. */
  spring?: boolean;
  /** Wobbles whenever `key` changes, unless that is null. `strength` is in radians and `delay` in seconds. */
  shake?: { key: string | null; strength: number; delay?: number };
  /** Played when it sets off for a new place. */
  sound?: Sound;
  onTap?: () => void;
  onMove?: (pointer: Pointer) => void;
  children: ReactNode;
}

/** A card, tile or anything else that glides to its place, and can be dragged if `grab` is set. Tokens are a `Piece` instead. */
export function Thing(props: ThingProps) {
  const { id, position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, from, toy = false } = props;
  const kind = toy ? "toy" : (props.kind ?? "thing");
  const grab = toy || (props.grab ?? false);
  const table = useTable();
  const group = useRef<Group>(null);
  const key = props.poseKey ?? [...position, ...rotation, scale].join();
  const fixed = useMemo(() => makePose(position, rotation, scale), [key]);
  const motion = useRef<{ now: Pose; start: Pose; progress: number; waiting: Pose | null; spring: boolean; aim?: Vector3 | null; dive?: Dive | null } | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const target = () => motion.current?.waiting ?? latest.current.pose?.() ?? fixed;

  /** Goes from 0 to 1 while it twirls. */
  const twirl = useRef(1);
  /** On its way from `from`, and the seconds left before it sets off. */
  const arriving = useRef<{ seconds: number; wait: number } | null>(null);

  const spin = (then?: () => void) => {
    if (twirl.current < 1) return;
    twirl.current = 0;
    playSound("card");
    if (then) setTimeout(then, TWIRL_SECONDS * 1000);
  };

  const hear = () => {
    const m = motion.current;
    const { sound } = latest.current;
    if (sound && m && m.now.position.distanceTo(target().position) > HEARD_DISTANCE) playSound(sound);
  };

  const glide = () => {
    const m = motion.current;
    if (!m) return;
    m.aim = m.dive = null;
    arriving.current = null;
    m.start = copyPose(m.now);
    m.progress = 0;
    m.spring = latest.current.spring ?? false;
  };

  /** Let go where nothing takes it. Over water it falls in first. */
  const drop = (at: Vector3 | null) => {
    const m = motion.current;
    if (!m) return;
    glide();
    // After a quick flick it still has to get there.
    if (at && !latest.current.floats && table.wet(at.x, at.z)) m.aim = at;
  };

  useLayoutEffect(() => {
    if (!motion.current) {
      const known = table.recall(id);
      const start = known ?? (typeof from === "string" ? table.recall(from) : from && makePose(from));
      const now = copyPose(start || target());
      motion.current = { now, start: copyPose(now), progress: start ? 0 : 1, waiting: null, spring: false };
      const { arrival } = latest.current;
      if (start && !known && arrival) arriving.current = { seconds: arrival.seconds, wait: arrival.wait ?? 0 };
      if (!arriving.current?.wait) hear();
      return;
    }
    motion.current.waiting = null;
    hear();
    // Others that arrive at the same time may move its place a little.
    const coming = arriving.current;
    const { start, progress } = motion.current;
    glide();
    if (coming && progress < 1) {
      arriving.current = coming;
      Object.assign(motion.current, { start, progress });
    }
  }, [key]);

  useNamed(id, group);

  /** Whether it was floating in front of the player just now. */
  const away = useRef(false);

  /** Seconds since it started to wobble. */
  const shaking = useRef(SHAKE_SECONDS);
  const shakeKey = props.shake?.key ?? null;
  useLayoutEffect(() => {
    if (shakeKey !== null) shaking.current = -(latest.current.shake?.delay ?? 0);
  }, [shakeKey]);

  /** Another player is dragging it around. */
  const carried = useRef<Vector3 | null>(null);
  const raised = useRef(0);

  const release = (zone: Zone | null, pointer: Pointer) => {
    const m = motion.current;
    if (!m) return;
    m.waiting = zone?.restingPose({ id, kind, data: latest.current.data }) ?? null;
    if (!zone) return drop(table.inHand(pointer) ? null : table.heldPosition(pointer));
    glide();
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
    ...(props.twirls || (toy && !props.onTap) ? { onTap: () => spin(latest.current.onTap) } : props.onTap && { onTap: props.onTap }),
    ...(props.onMove && { onMove: props.onMove }),
  });

  useFrame((_, delta) => {
    const m = motion.current;
    if (!m || !group.current) return;
    // While it floats in front of the player, it is not here.
    const lent = table.getState().closeUp === id;
    group.current.visible = !lent;
    if (lent) {
      away.current = true;
      return;
    }
    if (away.current) {
      away.current = false;
      m.now = table.recall(id) ?? m.now;
      glide();
    }
    const pointer = drag.held.current;
    const handled = pointer ? null : table.handled(id);
    const carriedTo = handled?.to;
    if (carried.current && !carriedTo) drop(carried.current);
    carried.current = carriedTo ?? null;
    if (pointer || carriedTo) m.aim = m.dive = null;
    if (m.dive) {
      if (m.dive.step(m.now.position, m.now.quaternion, Math.min(delta, 0.05))) glide();
      else group.current.visible = !m.dive.hidden;
      group.current.quaternion.copy(m.now.quaternion);
    } else if (pointer || carriedTo || m.aim) {
      const turned = makePose([0, 0, 0], rotation);
      let goal: Pose = { ...turned, position: carriedTo ?? m.aim ?? table.heldPosition(pointer!) };
      if (pointer && table.inHand(pointer) && table.hand) {
        goal = table.hand.poseAt(pointer);
        // Not the player's card, so they do not get to see its other side.
        if (toy) goal.quaternion.multiply(turned.quaternion);
      }
      // Others hear about it in steps, which this smooths out.
      const amount = 1 - Math.exp((carriedTo ? -11 : -22) * delta);
      const before = m.now.position.clone();
      m.now.position.lerp(goal.position, amount);
      m.now.quaternion.slerp(goal.quaternion, amount);
      m.now.scale = MathUtils.lerp(m.now.scale, goal.scale, amount);
      const { x, y, z } = m.now.position;
      if (m.aim && table.wet(x, z)) {
        // Falls in a curve that ends where it was let go.
        const seconds = fallSeconds(y - table.level);
        m.dive = new Dive(table, group.current, { speed: new Vector3((m.aim.x - x) / seconds, 0, (m.aim.z - z) / seconds) });
      }
      // Lean into the movement a little, as if held by one edge.
      const lean = m.now.position.clone().sub(before).multiplyScalar(0.06 / Math.max(delta, 0.004));
      group.current.quaternion.copy(m.now.quaternion);
      group.current.rotateZ(MathUtils.clamp(-lean.x, -0.35, 0.35));
      group.current.rotateX(MathUtils.clamp(lean.z, -0.35, 0.35));
    } else {
      const goal = target();
      const coming = arriving.current;
      if (coming && coming.wait > 0) {
        coming.wait -= delta;
        if (coming.wait <= 0) hear();
      } else {
        m.progress = Math.min(1, m.progress + delta / (m.spring ? SPRING_SECONDS : (coming?.seconds ?? props.seconds ?? MOVE_SECONDS)));
        if (m.progress === 1) arriving.current = null;
      }
      const { swing } = props;
      // Starts slowly when it swings, so that people see what is about to move.
      const t = m.spring ? springOut(m.progress) : swing ? MathUtils.smootherstep(m.progress, 0, 1) : easeOut(m.progress);
      m.now.position.lerpVectors(m.start.position, goal.position, t);
      m.now.quaternion.slerpQuaternions(m.start.quaternion, goal.quaternion, Math.min(1, t));
      m.now.scale = MathUtils.lerp(m.start.scale, goal.scale, t);
      group.current.quaternion.copy(m.now.quaternion);
      const hop = (swing?.up ?? Math.min(1.2, m.start.position.distanceTo(goal.position) * 0.12)) * Math.sin(Math.PI * t);
      const dx = goal.position.x - m.start.position.x;
      const dz = goal.position.z - m.start.position.z;
      const length = Math.hypot(dx, dz);
      if (swing && length > 0.01) {
        const out = swing.out * Math.sin(Math.PI * t);
        m.now.position.x += (dz / length) * out;
        m.now.position.z -= (dx / length) * out;
      }
      if (!props.pose) {
        if (!m.spring) m.now.position.y += hop;
        // A spring goes a little too far, which would push it through whatever it lies on.
        else m.now.position.y = Math.max(m.now.position.y, Math.min(m.start.position.y, goal.position.y));
      }
    }
    group.current.position.copy(m.now.position);
    if (twirl.current < 1) {
      twirl.current = Math.min(1, twirl.current + delta / TWIRL_SECONDS);
      group.current.position.y += Math.sin(Math.PI * twirl.current) * 0.7;
      group.current.rotateY(easeOut(twirl.current) * Math.PI * 2);
    }
    if (shaking.current < SHAKE_SECONDS) {
      shaking.current += delta;
      const time = Math.max(0, shaking.current);
      group.current.rotateY((latest.current.shake?.strength ?? 0) * Math.sin(time * 34) * Math.exp(-time * 7));
    }
    group.current.scale.setScalar(m.now.scale);
    const raise = handled && !carriedTo ? RAISED[handled.how] : 0;
    raised.current += (raise - raised.current) * (1 - Math.exp(-14 * delta));
    if (raised.current > 0.01) {
      if (props.pose) group.current.translateZ(-CARD_HEIGHT * RAISE_IN_HAND * raised.current * m.now.scale);
      else group.current.position.y += RAISE_ON_TABLE * raised.current;
      group.current.scale.multiplyScalar(1 + 0.08 * raised.current);
    }
    table.remember(id, m.now);
  });

  return (
    <group ref={group} onPointerDown={drag.onPointerDown}>
      {props.children}
    </group>
  );
}
