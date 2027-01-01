import { usePrefs } from "@bored/ui";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { DoubleSide, Quaternion, Shape, Vector3, type Group } from "three";
import type { Area } from "./layout.js";
import type { Vec3 } from "./pose.js";

/** Small visitors that come now and then. They are only for show, and stay away with simple graphics. */

type Range = [least: number, most: number];
const within = ([least, most]: Range) => least + Math.random() * (most - least);
const untouchable = () => null;

/** One wing, pointing right from the body. `reach` is how far back its tip lies. */
function wing(reach: number, width: number): Shape {
  const shape = new Shape();
  shape.moveTo(0, width * 0.5);
  shape.quadraticCurveTo(0.55, width * 0.75, 1, -reach);
  shape.quadraticCurveTo(0.45, -width * 0.15, 0, -width * 0.5);
  return shape;
}

/** Something with two wings that flies with its head towards -z. */
function Winged({ wings, shape, body, color, hidden = false }: {
  wings: { current: [Group | null, Group | null] };
  shape: Shape;
  body: [width: number, length: number];
  color: string;
  /** Only its shadow can be seen. */
  hidden?: boolean;
}) {
  const material = <meshBasicMaterial color={color} side={DoubleSide} colorWrite={!hidden} depthWrite={!hidden} />;
  return (
    <>
      {([1, -1] as const).map((side, i) => (
        <group key={side} ref={(group) => void (wings.current[i] = group)}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} scale={[side, 1, 1]} raycast={untouchable} castShadow={hidden}>
            <shapeGeometry args={[shape, 6]} />
            {material}
          </mesh>
        </group>
      ))}
      <mesh scale={[body[0], body[0], body[1]]} raycast={untouchable} castShadow={hidden}>
        <sphereGeometry args={[1, 10, 8]} />
        {material}
      </mesh>
    </>
  );
}

function flap(wings: [Group | null, Group | null], angle: number): void {
  if (wings[0]) wings[0].rotation.z = angle;
  if (wings[1]) wings[1].rotation.z = -angle;
}

export interface MothProps {
  /** The flame it likes. It follows when that moves, a little late. */
  position: Vec3;
  color?: string;
  /** From its body to the tip of a wing. */
  size?: number;
  /** How many seconds it stays. */
  stay?: Range;
  /** How many seconds until it comes back. */
  away?: Range;
}

/** A moth that flutters around a light for a while, and leaves again. Put it inside whatever carries the light. */
export function Moth({ position, color = "#e9dcc0", size = 0.13, stay = [15, 30], away = [40, 100] }: MothProps) {
  const { simpleGraphics } = usePrefs();
  const anchor = useRef<Group>(null);
  const moth = useRef<Group>(null);
  const wings = useRef<[Group | null, Group | null]>([null, null]);
  const shape = useMemo(() => wing(0.25, 0.9), []);
  const visit = useRef({ here: false, left: within(away) * 0.4, near: 0, at: null as Vector3 | null });

  useFrame(({ clock }, frame) => {
    if (!anchor.current || !moth.current) return;
    const delta = Math.min(frame, 0.05);
    const v = visit.current;
    if ((v.left -= delta) < 0) {
      v.here = !v.here;
      v.left = within(v.here ? stay : away);
    }
    v.near += ((v.here ? 1 : 0) - v.near) * (1 - Math.exp(-0.9 * delta));
    moth.current.visible = v.near > 0.03;
    if (!moth.current.visible) return void (v.at = null);

    // It lives in the world, not in what carries the light, so that it trails behind.
    const time = clock.elapsedTime;
    const angle = time * 2 + Math.sin(time * 1.3) * 1.5;
    const far = 0.5 + Math.sin(time * 2.7) * 0.16 + (1 - v.near) * 9;
    const goal = anchor.current.getWorldPosition(new Vector3());
    goal.add(new Vector3(Math.cos(angle) * far, Math.sin(time * 3.3) * 0.2 + (1 - v.near) * 2, Math.sin(angle) * far));
    const before = (v.at ??= goal.clone()).clone();
    v.at.lerp(goal, 1 - Math.exp(-5 * delta));
    const moved = v.at.clone().sub(before);

    const turned = anchor.current.getWorldQuaternion(new Quaternion()).invert();
    moth.current.position.copy(anchor.current.worldToLocal(v.at.clone()));
    moth.current.quaternion.copy(turned.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-moved.x, -moved.z))));
    flap(wings.current, 0.35 + Math.sin(time * 34) * 0.85);
  });

  if (simpleGraphics) return null;
  return (
    <group ref={anchor} position={position}>
      <group ref={moth} scale={size} visible={false}>
        <Winged wings={wings} shape={shape} body={[0.13, 0.5]} color={color} />
      </group>
    </group>
  );
}

export interface BirdShadowProps {
  /** What its shadow crosses. */
  area: Area;
  /** The lamp with shadows that it flies under. */
  lamp: Vec3;
  /** From wing tip to wing tip, as its shadow on the table. */
  size?: number;
  /** How many seconds one crossing takes. */
  seconds?: number;
  /** How many seconds between them. */
  every?: Range;
}

/** The shadow of a bird that now and then glides over the table. The bird itself is never seen. */
export function BirdShadow({ area, lamp, size = 2.4, seconds = 4.5, every = [90, 210] }: BirdShadowProps) {
  const { simpleGraphics } = usePrefs();
  const bird = useRef<Group>(null);
  const wings = useRef<[Group | null, Group | null]>([null, null]);
  const shape = useMemo(() => wing(0.3, 0.42), []);
  const flight = useRef({ wait: within(every) * 0.4, progress: 1, middle: new Vector3(), way: new Vector3() });
  // Halfway up to the lamp, where it throws a shadow twice its size.
  const up = 0.5;

  useFrame(({ clock }, frame) => {
    if (!bird.current) return;
    const delta = Math.min(frame, 0.05);
    const f = flight.current;
    if (f.progress >= 1) {
      bird.current.visible = false;
      if ((f.wait -= delta) > 0) return;
      const [width, depth] = [area.right - area.left, area.near - area.far];
      const heading = Math.random() * Math.PI * 2;
      const half = Math.hypot(width, depth) / 2 + size;
      f.middle.set(area.left + width * within([0.3, 0.7]), 0, area.far + depth * within([0.3, 0.7]));
      f.way.set(-Math.sin(heading), 0, -Math.cos(heading)).multiplyScalar(half);
      f.wait = within(every);
      f.progress = 0;
      bird.current.rotation.y = heading;
    }
    f.progress += delta / seconds;
    bird.current.visible = true;
    const shadow = f.middle.clone().addScaledVector(f.way, f.progress * 2 - 1);
    bird.current.position.copy(shadow.lerp(new Vector3(...lamp), up));
    // A few beats, and then it glides.
    const time = clock.elapsedTime;
    flap(wings.current, 0.12 + Math.sin(time * 11) * 0.5 * Math.max(0, Math.sin(time * 1.7)));
  });

  if (simpleGraphics) return null;
  return (
    <group ref={bird} scale={(size / 2) * (1 - up)} visible={false}>
      <Winged wings={wings} shape={shape} body={[0.09, 0.42]} color="#000" hidden />
    </group>
  );
}
