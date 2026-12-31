import { useEffect, useRef } from "react";
import { Label } from "./parts.js";
import { HexGlow } from "./Hex.js";
import { makePose, type Vec3 } from "./pose.js";
import { useTable, useTableState, type Item, type Verdict } from "./store.js";

export interface DropZoneProps {
  id: string;
  position: Vec3;
  /** Where a drop counts. Make this generous: fingers are bigger than cards. */
  size: [width: number, height: number];
  /** The part that glows, if it is smaller. */
  glow?: { position: Vec3; size: [width: number, height: number] };
  /** Return a short reason to explain a refusal, such as "Needs 8 or higher". */
  accepts: (item: Item) => Verdict;
  onDrop: (item: Item) => Promise<boolean> | boolean | void;
  /** Glows as a hexagon this far from its middle to its corners, instead of a rectangle. */
  hex?: number;
  /** What dropping here does, such as "Play" or "Discard". Shown while it glows. */
  label?: string;
  /** Where the item waits for the game's answer. Defaults to the middle of the glow. */
  rest?: Vec3;
}

/** A place to put things. It glows while something it accepts is being held. */
export function DropZone({ id, position, size, glow = { position, size }, accepts, onDrop, label, hex, rest = glow.position }: DropZoneProps) {
  const table = useTable();
  const { active, dragging, over } = useTableState();
  const latest = useRef({ accepts, onDrop, position, size, rest, glow });
  latest.current = { accepts, onDrop, position, size, rest, glow };

  useEffect(() => {
    table.zones.set(id, {
      id,
      accepts: (item) => latest.current.accepts(item),
      onDrop: (item) => latest.current.onDrop(item),
      area: () => latest.current.glow,
      restingPose: () => makePose(latest.current.rest),
      reach: (pointer, ground) => {
        if (table.inHand(pointer)) return null;
        const { position: [x, , z], size: [w, h] } = latest.current;
        const [dx, dz] = [Math.abs(ground.x - x), Math.abs(ground.z - z)];
        return dx <= w / 2 && dz <= h / 2 ? Math.hypot(dx, dz) : null;
      },
    });
    return () => void table.zones.delete(id);
  }, [table, id]);

  if (!active || accepts(active) !== true) return null;
  const [x, y, z] = glow.position;
  if (hex) {
    return (
      <HexGlow
        radius={hex}
        position={glow.position}
        bright={over === id}
        onTap={() => {
          if (dragging) return;
          table.letGo();
          void onDrop(active);
        }}
      />
    );
  }
  return (
    <>
    {label && <Label text={label} width={glow.size[0]} height={0.42} color="#2a2410" background="#ffd76a" position={[x, y + 0.06, z]} />}
    <mesh
      position={[x, y + 0.03, z]}
      rotation={[-Math.PI / 2, 0, 0]}
      onClick={(event) => {
        if (dragging) return;
        event.stopPropagation();
        table.letGo();
        void onDrop(active);
      }}
    >
      <planeGeometry args={glow.size} />
      <meshBasicMaterial color="#ffd76a" transparent opacity={over === id ? 0.65 : 0.3} depthWrite={false} />
    </mesh>
    </>
  );
}
