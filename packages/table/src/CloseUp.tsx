import { playSound } from "@bored/ui";
import { useFrame, useThree } from "@react-three/fiber";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { AdditiveBlending, MathUtils, ShaderMaterial, type Group, type PerspectiveCamera } from "three";
import type { Face } from "./face.js";
import { FinishContext, type CardFinish } from "./finish.js";
import { BUTTONS, closeUpHeight } from "./layout.js";
import { CARD_HEIGHT, CARD_THICKNESS, CARD_RADIUS, CardBody, flat, useCardWidth } from "./parts.js";
import { copyPose, easeOut, facing, type Pose } from "./pose.js";
import { useTable } from "./store.js";
import { facingPlayer, swingBack } from "./turning.js";

export interface CloseUpProps {
  /** The id of the card on the table or in the hand. That card itself floats up, and goes back afterwards. */
  id: string;
  face: Face;
  back?: Face;
  /** Its name and text, for screen readers. */
  label: string;
  onClose: () => void;
  /** Buttons to use it, along the bottom. */
  children?: ReactNode;
}

const RISE_SECONDS = 0.4;
/** Radians for each pixel dragged. */
const TURN = 0.011;
const TAP_PIXELS = 6;

// A lamp above the player's left shoulder. Its reflection slides over the card as it turns.
const vertexShader = `
varying vec3 facingWay;
varying vec3 at;
void main() {
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  at = seen.xyz;
  facingWay = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * seen;
}`;
const fragmentShader = `
varying vec3 facingWay;
varying vec3 at;
uniform float tight;
uniform float strength;
void main() {
  vec3 between = normalize(normalize(vec3(-1.0, 1.35, 0.2) - at) + normalize(-at));
  float shine = max(dot(normalize(facingWay), between), 0.0);
  float amount = (pow(shine, 420.0 * tight) * 0.55 * min(tight, 1.0) + pow(shine, 60.0 * tight) * 0.2) * strength;
  gl_FragColor = vec4(vec3(1.0, 0.95, 0.84) * amount, 1.0);
}`;

/** How small and how bright the lamp is in each kind of card. */
const GLOSS: Record<CardFinish, { tight: number; strength: number }> = {
  smooth: { tight: 1, strength: 1 },
  linen: { tight: 0.16, strength: 0.6 },
  worn: { tight: 0.1, strength: 0.15 },
  foil: { tight: 1.8, strength: 1.7 },
};

/** The card, floating in front of the player. */
export function FloatingCard({ id, face, back }: Pick<CloseUpProps, "id" | "face"> & { back?: Face | undefined }) {
  const table = useTable();
  const cardWidth = useCardWidth();
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const group = useRef<Group>(null);
  const start = useRef<Pose | null>(null);
  const progress = useRef(0);
  const finish = useContext(FinishContext);
  const gloss = useMemo(() => {
    const { tight, strength } = GLOSS[finish];
    return new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { tight: { value: tight }, strength: { value: strength } },
    });
  }, [finish]);
  useEffect(() => () => gloss.dispose(), [gloss]);

  useLayoutEffect(() => {
    start.current = table.recall(id);
    table.turning = facingPlayer();
    table.set({ closeUp: id });
    playSound("card");
    return () => table.set({ closeUp: null });
  }, [table, id]);

  useFrame(({ clock }, frame) => {
    if (!group.current) return;
    const delta = Math.min(frame, 0.05);
    const turn = table.turning;
    if (!turn.held) swingBack(turn, delta);
    const height = closeUpHeight(size.width, size.height - table.getState().inset, cardWidth / CARD_HEIGHT);
    // Never quite still, so that the light keeps playing over it.
    const sway = Math.sin(clock.elapsedTime * 1.1) * 0.05;
    const goal = facing(camera, size, {
      x: size.width / 2, y: (size.height - table.getState().inset - BUTTONS) / 2 + 4, height, unitHeight: CARD_HEIGHT, depth: 1.4, lean: [turn.pitch + sway * 0.6, turn.yaw + sway],
    });
    progress.current = Math.min(1, progress.current + delta / RISE_SECONDS);
    const t = easeOut(progress.current);
    const from = start.current ?? { ...copyPose(goal), scale: 0.001 };
    goal.position.lerpVectors(from.position, goal.position, t);
    goal.quaternion = from.quaternion.clone().slerp(goal.quaternion, t);
    goal.scale = MathUtils.lerp(from.scale, goal.scale, t);
    group.current.position.copy(goal.position);
    group.current.quaternion.copy(goal.quaternion);
    group.current.scale.setScalar(goal.scale);
    table.remember(id, goal);
  });

  const shape = flat(cardWidth, CARD_HEIGHT, CARD_RADIUS);
  return (
    <group ref={group}>
      <CardBody face={face} back={back} shadow={false} />
      <mesh geometry={shape} material={gloss} position={[0, CARD_THICKNESS + 0.005, 0]} />
      <mesh geometry={shape} material={gloss} position={[0, -0.005, 0]} rotation={[0, 0, Math.PI]} />
    </group>
  );
}

const styles = {
  screen: { position: "absolute", inset: "0 0 var(--bg-tray-height, 0px)", touchAction: "none", cursor: "grab", outline: "none" },
  buttons: { position: "absolute", left: 8, right: 8, bottom: 12, justifyContent: "center", pointerEvents: "none" },
} satisfies Record<string, CSSProperties>;

/** Turns the floating card when dragged, and puts it back when tapped. */
export function CloseUpScreen({ label, onClose, children }: Omit<CloseUpProps, "id" | "face" | "back">) {
  const table = useTable();
  const screen = useRef<HTMLDivElement>(null);
  const last = useRef<{ x: number; y: number; time: number; moved: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    screen.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => event.key === "Escape" && close.current();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const move = (event: PointerEvent) => {
    const turn = table.turning;
    const from = last.current;
    if (!from) {
      if (event.pointerType !== "mouse") return;
      const { x, y } = table.pointer(event);
      const { clientWidth, clientHeight } = table.element;
      turn.lean = { pitch: (y / clientHeight - 0.5) * 0.5, yaw: (x / clientWidth - 0.5) * 0.6 };
      return;
    }
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    const seconds = Math.max(0.004, (event.timeStamp - from.time) / 1000);
    turn.yaw += dx * TURN;
    turn.pitch += dy * TURN;
    turn.speed.yaw = MathUtils.lerp(turn.speed.yaw, (dx * TURN) / seconds, 0.4);
    turn.speed.pitch = MathUtils.lerp(turn.speed.pitch, (dy * TURN) / seconds, 0.4);
    last.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, moved: from.moved + Math.hypot(dx, dy) };
  };
  const release = (event: PointerEvent) => {
    const from = last.current;
    last.current = null;
    const turn = table.turning;
    turn.held = false;
    // It was held still before it was let go.
    if (!from || event.timeStamp - from.time > 80) turn.speed = { pitch: 0, yaw: 0 };
    if (from && from.moved < TAP_PIXELS && event.type === "pointerup") onClose();
  };

  return (
    <div
      ref={screen}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={styles.screen}
      onPointerDown={(event) => {
        if (last.current || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        last.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, moved: 0 };
        table.turning.held = true;
        table.turning.speed = { pitch: 0, yaw: 0 };
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {children && (
        <div className="bg-row" style={styles.buttons}>
          <div className="bg-row" style={{ pointerEvents: "auto", justifyContent: "center" }} onPointerDown={(event) => event.stopPropagation()}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
