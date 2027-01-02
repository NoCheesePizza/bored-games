import { Button, useCurtain, usePrefs } from "@bored/ui";
import { faExpand } from "@fortawesome/free-solid-svg-icons";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CuboidCollider, Physics, RigidBody } from "@react-three/rapier";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Box3, Vector3, type PerspectiveCamera } from "three";
import { CARD_WIDTH, CardWidthContext, Slab } from "./parts.js";
import { CloseUpScreen, FloatingCard, type CloseUpProps } from "./CloseUp.js";
import { around, fitArea, type Area } from "./layout.js";
import { DAYLIGHT, LightContext, Sky, type TableLight } from "./light.js";
import { RIM, Sea, type SeaLook } from "./Sea.js";
import { FinishContext, type CardFinish } from "./finish.js";
import { LessonHighlight } from "./Highlight.js";
import { NotePopup } from "./Note.js";
import type { Face } from "./face.js";
import type { Vec3 } from "./pose.js";
import { GROUND, TableContext, TableStore, useTable, useTableState } from "./store.js";
import { Watching } from "./Watch.js";

const { ACTION } = CameraControlsImpl;
const FOV = 38;

export interface TableProps {
  /** The part of the table to show at first. `wide` is true when the free space is wider than tall. */
  home: (wide: boolean) => Area;
  /** How much of the table there is, if some things lie outside `home`. Players cannot zoom out further. */
  field?: (wide: boolean) => Area;
  /** How far the camera leans back at first, in radians. 0 looks straight down. */
  tilt?: number | ((wide: boolean) => number);
  color?: string;
  /** Printed on the table, such as wood. It may depend on the layout, and is stretched over `area`. */
  surface?: Face | ((wide: boolean, area: Area) => Face);
  /** Water instead of a table top. It changes slowly when its look does. */
  sea?: SeaLook;
  /** The mood, for example a dark night with lamps. Only what differs from daylight. Fades when it changes. */
  light?: Partial<TableLight>;
  /** Everything on the table. */
  children: ReactNode;
  /** Ordinary HTML at the bottom, over the lower half of the hand. See `Prompt`. */
  overlay?: ReactNode;
  /** HTML in a strip along the bottom, as tall as it needs to be. The hand stands on it. See `Tray`. */
  tray?: ReactNode;
  /** A card for the player to look at closely. They can turn it around, and tapping puts it back. */
  closeUp?: CloseUpProps | null;
  /** For cards of an unusual shape. They are always 1.76 tall. */
  cardWidth?: number;
  /**
   * People watching see what players drag over the table. Needed if they see a player somewhere else than that player
   * sees themselves: says where a drop zone of theirs is for someone watching.
   */
  seatOf?: (zone: string, player: string, wide: boolean) => Vec3 | null;
  /** What the cards feel like, usually a player's choice from the game's `looks`. */
  finish?: CardFinish;
}

const WideContext = createContext(false);
/** Whether the table is laid out for a wide screen. */
export const useWide = () => useContext(WideContext);

const styles = {
  table: { position: "relative", flex: 1, minWidth: 0, minHeight: 0, overflow: "hidden", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" },
  reset: { position: "absolute", top: 6, right: 6 },
  reason: { position: "absolute", top: "18%", left: "50%", translate: "-50% 0", pointerEvents: "none" },
  corners: { position: "absolute", inset: 0, pointerEvents: "none", background: "radial-gradient(ellipse at 50% 45%, transparent 45%, #000 125%)" },
  overlay: { position: "absolute", left: 0, right: 0, bottom: "calc(var(--bg-tray-height, 0px) + 10px)", display: "flex", justifyContent: "center", pointerEvents: "none" },
} satisfies Record<string, CSSProperties>;

/**
 * A table seen from above. Drag it to look around, pinch or scroll to zoom, and use two fingers or
 * the right mouse button to turn it.
 */
export function Table({ home, field, tilt = 0.32, color = "#16302a", surface, sea, light, children, overlay, tray, closeUp: asked, cardWidth = CARD_WIDTH, finish = "smooth", seatOf }: TableProps) {
  const store = useMemo(() => new TableStore(), []);
  const inspected = useSyncExternalStore(store.subscribe, () => store.getState().inspected);
  const closeUp: CloseUpProps | null = asked || (inspected && { ...inspected, label: "A card", onClose: () => store.set({ inspected: null }) });
  const { simpleGraphics } = usePrefs();
  const ready = useCurtain();
  const mood = { ...DAYLIGHT, ...light };
  const strip = useStripHeight(store);
  return (
    <TableContext value={store}>
      <div className="bg-table">
        <div style={styles.table}>
        <Canvas
          // Shadows cannot be switched on a canvas that is already drawn.
          key={String(simpleGraphics)}
          shadows={!simpleGraphics}
          flat
          dpr={simpleGraphics ? [1, 1.5] : [1, 2]}
          camera={{ fov: FOV, near: 0.1, far: 200, position: [0, 24, 8] }}
          // Tapping bare table puts back whatever was picked.
          onPointerMissed={() => store.letGo()}
        >
          <Scene home={home} field={field ?? ((wide) => around([home(wide)], EDGE))} tilt={typeof tilt === "number" ? () => tilt : tilt} color={color} surface={surface} sea={sea} light={mood}>
            <LightContext value={mood}>
            <FinishContext value={finish}>
            <CardWidthContext value={cardWidth}>
              {children}
              <LessonHighlight />
              <Drawn onDrawn={ready} />
              {closeUp && <FloatingCard key={closeUp.id} id={closeUp.id} face={closeUp.face} back={closeUp.back} />}
            </CardWidthContext>
            </FinishContext>
            </LightContext>
          </Scene>
        </Canvas>
        {mood.corners > 0 && <div style={{ ...styles.corners, opacity: mood.corners }} />}
        <Controls store={store} />
        <Watching seatOf={seatOf && ((zone, player) => seatOf(zone, player, store.wide))} />
        <NotePopup />
        {overlay && (
          <div style={styles.overlay}>
            <div style={{ pointerEvents: "auto" }}>{overlay}</div>
          </div>
        )}
        {closeUp && <CloseUpScreen key={closeUp.id} label={closeUp.label} onClose={closeUp.onClose}>{closeUp.children}</CloseUpScreen>}
        </div>
        <div ref={strip} className="bg-table-tray">{tray}</div>
      </div>
    </TableContext>
  );
}

/** Keeps the store informed of how much the tray covers. The table itself keeps its size, so that nothing on it jumps. */
function useStripHeight(store: TableStore) {
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = strip.current!;
    const measure = () => {
      // On a phone on its side it is beside the table instead.
      const inset = getComputedStyle(element).position === "absolute" ? element.offsetHeight : 0;
      element.parentElement!.style.setProperty("--bg-tray-height", `${inset}px`);
      if (store.getState().inset !== inset) store.set({ inset });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [store]);
  return strip;
}

/** The first pictures take the longest, and nothing is on the table until the physics have loaded. */
function Drawn({ onDrawn }: { onDrawn: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (++frames.current === 4) onDrawn();
  });
  return null;
}

/** In pixels: how tall a tray with one line is, and how much more it can grow before the view makes room for it. */
const [TRAY_LEAST, TRAY_SLACK] = [44, 56];
/** Bare table around everything. */
const EDGE = 0.7;
const isWide = ({ width, height }: { width: number; height: number }) => width > height * 1.1;

function Scene({ home, field, tilt, color, surface, sea, light, children }: Pick<TableProps, "home" | "children"> & { field: (wide: boolean) => Area; tilt: (wide: boolean) => number; color: string; surface: TableProps["surface"]; sea: SeaLook | undefined; light: TableLight }) {
  const table = useTable();
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const element = useThree((s) => s.gl.domElement);
  const controls = useRef<CameraControls>(null);
  const wide = isWide(size);
  table.wide = wide;
  table.camera = camera;
  table.element = element;

  const ground = field(wide);
  const [across, deep] = [ground.right - ground.left, ground.near - ground.far];
  const middle: [number, number] = [(ground.left + ground.right) / 2, (ground.far + ground.near) / 2];

  /** Room left free for the tray. A taller one may cover a little of the table for a moment, which is calmer than zooming back and forth. */
  const reserved = useRef(0);
  const look = (area: Area, smooth: boolean, lean = tilt(wide)) => {
    const covered = ((table.hand?.height ?? 0) + reserved.current) / size.height;
    const options = { fov: FOV, aspect: size.width / size.height, tilt: lean, covered };
    const { position, target } = fitArea(area, options);
    const c = controls.current;
    if (c) {
      const all = fitArea(ground, options);
      c.maxDistance = Math.max(position.distanceTo(target), all.position.distanceTo(all.target));
      const edges = new Box3().setFromPoints([target, all.target, new Vector3(ground.left, 0, ground.far), new Vector3(ground.right, 0, ground.near)]);
      c.setBoundary(edges.expandByVector(new Vector3(0, 0.1, 0)));
    }
    void c?.setLookAt(...position.toArray(), ...target.toArray(), smooth);
  };
  const fitted = useRef({ width: 0, height: 0, hand: 0 });
  const { inset } = useTableState();
  table.refit = () => {
    const { width, height, hand } = fitted.current;
    const { inset } = table.getState();
    const resized = size.width !== width || Math.abs(size.height - height) >= height * 0.15;
    if (resized || inset > reserved.current + TRAY_SLACK) reserved.current = inset && Math.max(inset, TRAY_LEAST);
    const now = { width: size.width, height: size.height, hand: (table.hand?.height ?? 0) + reserved.current };
    // A notice appearing above the table should not undo the player's own zooming.
    if (now.width === width && Math.abs(now.height - height) < height * 0.15 && Math.abs(now.hand - hand) < 40) return;
    fitted.current = now;
    look(home(wide), !resized);
  };
  table.focus = (area) => look(area ?? home(wide), true);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    table.controls = c;
    c.minDistance = 5;
    c.maxPolarAngle = 1.25;
    c.dollyToCursor = true;
    c.smoothTime = 0.18;
    c.mouseButtons.left = ACTION.TRUCK;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.wheel = ACTION.DOLLY;
    c.touches.one = ACTION.TOUCH_TRUCK;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.touches.three = ACTION.TOUCH_ROTATE;
  }, []);
  useEffect(() => table.refit(), [size.width, size.height, inset]);
  useEffect(() => {
    const canHover = matchMedia("(hover: hover)");
    const move = (event: PointerEvent) => {
      // While a button is down, the mouse is dragging something or moving the table.
      if (event.pointerType === "mouse" && event.buttons === 0 && canHover.matches) table.point(table.pointer(event));
    };
    const leave = () => table.point(null);
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerleave", leave);
    return () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerleave", leave);
      table.unpoint();
    };
  }, [table, element]);

  table.level = sea?.level ?? 0;
  table.wet = (x, z) =>
    !!sea?.open?.(x, z, wide) && x > ground.left + RIM && x < ground.right - RIM && z > ground.far + RIM && z < ground.near - RIM;

  const printed = typeof surface === "function" ? surface(wide, ground) : surface;
  const top = sea ? (sea.level ?? 0) - 0.02 : -0.005;
  return (
    <WideContext value={wide}>
      <CameraControls ref={controls} />
      <Sky light={light} />
      <Physics gravity={[0, -22, 0]}>
        {/* Pieces thrown over the edge fall off, and then come back. */}
        <RigidBody key={Object.values(ground).join()} name={GROUND} type="fixed" colliders={false}>
          <CuboidCollider args={[across / 2, 1, deep / 2]} position={[middle[0], -1, middle[1]]} />
        </RigidBody>
        <Slab size={[across, deep]} thickness={0.5} radius={0.6} color={color} position={[middle[0], top - 0.5, middle[1]]} {...(printed && { face: printed })} />
        {sea && <Sea area={ground} look={sea} />}
        {children}
      </Physics>
    </WideContext>
  );
}

function Controls({ store }: { store: TableStore }) {
  const { reason } = useTableState();
  return (
    <>
      <div style={styles.reset}>
        <Button small icon={faExpand} iconOnly onClick={() => store.focus(null)}>
          Reset view
        </Button>
      </div>
      {reason && (
        <div className="bg-notice" style={styles.reason} role="status">
          {reason}
        </div>
      )}
    </>
  );
}
