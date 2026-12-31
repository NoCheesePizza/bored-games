import { useEffect, useRef } from "react";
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
  /** Where the item waits for the game's answer. Defaults to the middle of the glow. */
  rest?: Vec3;
}

/** A place to put things. It glows while something it accepts is being held. */
export function DropZone({ id, position, size, glow = { position, size }, accepts, onDrop, rest = glow.position }: DropZoneProps) {
  const table = useTable();
  const { active, dragging, over } = useTableState();
  const latest = useRef({ accepts, onDrop, position, size, rest });
  latest.current = { accepts, onDrop, position, size, rest };

  useEffect(() => {
    table.zones.set(id, {
      id,
      accepts: (item) => latest.current.accepts(item),
      onDrop: (item) => latest.current.onDrop(item),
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
  return (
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
  );
}
