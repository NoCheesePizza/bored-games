import { Button, usePrefs } from "@bored/ui";
import { faEye, faExpand } from "@fortawesome/free-solid-svg-icons";
import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { CuboidCollider, Physics, RigidBody } from "@react-three/rapier";
import { createContext, useContext, useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import { Box3, Vector3, type PerspectiveCamera } from "three";
import { CARD_WIDTH, CardWidthContext } from "./parts.js";
import { fitArea, type Area } from "./layout.js";
import { TableContext, TableStore, useTable, useTableState } from "./store.js";

const { ACTION } = CameraControlsImpl;
const FOV = 38;

export interface TableProps {
  /** The part of the table to show at first. `wide` is true when the free space is wider than tall. */
  home: (wide: boolean) => Area;
  /** Buttons that move the camera, such as one for each opponent. */
  places?: (wide: boolean) => { label: string; area: Area }[];
  /** How far the camera leans back at first, in radians. 0 looks straight down. */
  tilt?: number;
  color?: string;
  /** Everything on the table. */
  children: ReactNode;
  /** Ordinary HTML at the bottom, over the lower half of the hand. See `Prompt`. */
  overlay?: ReactNode;
  /** HTML in a strip under the table, where it never covers anything. See `Tray`. */
  tray?: ReactNode;
  /** For cards of an unusual shape. They are always 1.76 tall. */
  cardWidth?: number;
}

const WideContext = createContext(false);
/** Whether the table is laid out for a wide screen. */
export const useWide = () => useContext(WideContext);

const styles = {
  root: { display: "flex", flexDirection: "column", width: "100%", height: "100%" },
  table: { position: "relative", flex: 1, minHeight: 0, overflow: "hidden", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" },
  places: { position: "absolute", top: 6, right: 6, display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 6, maxWidth: "70%" },
  reason: { position: "absolute", top: "18%", left: "50%", translate: "-50% 0", pointerEvents: "none" },
  overlay: { position: "absolute", left: 0, right: 0, bottom: 10, display: "flex", justifyContent: "center", pointerEvents: "none" },
} satisfies Record<string, CSSProperties>;

/**
 * A table seen from above. Drag it to look around, pinch or scroll to zoom, and use two fingers or
 * the right mouse button to turn it.
 */
export function Table({ home, places, tilt = 0.32, color = "#16302a", children, overlay, tray, cardWidth = CARD_WIDTH }: TableProps) {
  const store = useMemo(() => new TableStore(), []);
  const { simpleGraphics } = usePrefs();
  return (
    <TableContext value={store}>
      <div style={styles.root}>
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
          <Scene home={home} tilt={tilt} color={color}>
            <CardWidthContext value={cardWidth}>{children}</CardWidthContext>
          </Scene>
        </Canvas>
        <Controls store={store} places={places} />
        {overlay && (
          <div style={styles.overlay}>
            <div style={{ pointerEvents: "auto" }}>{overlay}</div>
          </div>
        )}
        </div>
        {tray}
      </div>
    </TableContext>
  );
}

const isWide = ({ width, height }: { width: number; height: number }) => width > height * 1.1;

function Scene({ home, tilt, color, children }: Pick<TableProps, "home" | "children"> & { tilt: number; color: string }) {
  const table = useTable();
  const size = useThree((s) => s.size);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const element = useThree((s) => s.gl.domElement);
  const controls = useRef<CameraControls>(null);
  const wide = isWide(size);
  table.camera = camera;
  table.element = element;

  const look = (area: Area, smooth: boolean, lean = tilt) => {
    const covered = (table.hand?.height ?? 0) / size.height;
    const { position, target } = fitArea(area, { fov: FOV, aspect: size.width / size.height, tilt: lean, covered });
    void controls.current?.setLookAt(...position.toArray(), ...target.toArray(), smooth);
  };
  const fitted = useRef({ width: 0, height: 0, hand: 0 });
  table.refit = () => {
    const { width, height, hand } = fitted.current;
    const now = { width: size.width, height: size.height, hand: table.hand?.height ?? 0 };
    // A notice appearing above the table should not undo the player's own zooming.
    if (now.width === width && Math.abs(now.height - height) < height * 0.15 && Math.abs(now.hand - hand) < 40) return;
    fitted.current = now;
    look(home(wide), false);
  };
  table.focus = (area) => look(area ?? home(wide), true);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    table.controls = c;
    c.minDistance = 5;
    c.maxDistance = 60;
    c.maxPolarAngle = 1.25;
    c.dollyToCursor = true;
    c.smoothTime = 0.18;
    c.setBoundary(new Box3(new Vector3(-16, -0.1, -18), new Vector3(18, 0.1, 12)));
    c.mouseButtons.left = ACTION.TRUCK;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.wheel = ACTION.DOLLY;
    c.touches.one = ACTION.TOUCH_TRUCK;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.touches.three = ACTION.TOUCH_ROTATE;
  }, []);
  useEffect(() => table.refit(), [size.width, size.height]);

  return (
    <WideContext value={wide}>
      <CameraControls ref={controls} />
      <color attach="background" args={["#0b1514"]} />
      <hemisphereLight args={["#fff4dc", "#3b4f49", 1.7]} />
      <directionalLight
        position={[-7, 13, 5]}
        intensity={1.7}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-18}
        shadow-camera-right={18}
        shadow-camera-top={18}
        shadow-camera-bottom={-18}
        shadow-camera-near={0.5}
        shadow-camera-far={45}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <Physics gravity={[0, -22, 0]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[22, 1, 22]} position={[0, -1, 0]} />
        </RigidBody>
        <mesh position={[0, -0.25, 0]} receiveShadow>
          <boxGeometry args={[44, 0.49, 44]} />
          <meshStandardMaterial color={color} roughness={1} />
        </mesh>
        {children}
      </Physics>
    </WideContext>
  );
}

function Controls({ store, places }: { store: TableStore; places: TableProps["places"] }) {
  const { reason } = useTableState();
  const root = useRef<HTMLDivElement>(null);
  const wide = () => isWide({ width: store.element.clientWidth, height: store.element.clientHeight });
  const labels = places?.(false).map((p) => p.label) ?? [];
  return (
    <>
      <div ref={root} style={styles.places}>
        {labels.map((label, i) => (
          <Button key={i} small icon={faEye} onClick={() => store.focus(places!(wide())[i]!.area)}>
            {label}
          </Button>
        ))}
        <Button small icon={faExpand} onClick={() => store.focus(null)}>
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
