import { useLessonRefusal } from "@bored/ui";
import { useEffect, useRef } from "react";
import { flat, Label, rim } from "./parts.js";
import { GLOW_ORDER } from "./glow.js";
import { HexGlow } from "./Hex.js";
import { makePose, type Vec3 } from "./pose.js";
import { useTable, useTableState, type Item, type Verdict } from "./store.js";

const GLOW = "#ffd76a";
const CORNER = 0.1;
const RIM = 0.05;
const TAG = 0.36;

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
  /** For the label. */
  font?: string;
  /** Where the item waits for the game's answer. Defaults to the middle of the glow. */
  rest?: Vec3;
}

/** A place to put things. It glows while something it accepts is being held. */
export function DropZone({ id, position, size, glow = { position, size }, accepts: judge, onDrop, label = "", font, hex, rest = glow.position }: DropZoneProps) {
  const table = useTable();
  const { active, dragging, over } = useTableState();
  const refuse = useLessonRefusal();
  /** In a walkthrough, a card that is not for this lesson is turned down right away. */
  const accepts = (item: Item): Verdict => {
    const verdict = judge(item);
    return (verdict === true && item.kind === "card" && refuse(item.id)) || verdict;
  };
  const latest = useRef({ accepts, onDrop, position, size, rest, glow, hex });
  latest.current = { accepts, onDrop, position, size, rest, glow, hex };

  useEffect(() => {
    table.zones.set(id, {
      id,
      accepts: (item) => latest.current.accepts(item),
      onDrop: (item) => latest.current.onDrop(item),
      area: () => {
        const { glow, hex } = latest.current;
        return hex ? { position: glow.position, size: [hex * 2, hex * Math.sqrt(3)], shape: "hex" } : glow;
      },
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
  const [width, height] = glow.size;
  const tag = Math.min(width, 0.36 + label.length * 0.135);
  return (
    <>
      {/* Hangs over the far edge, above any cards that are there already. */}
      {label && <Label text={label} width={tag} height={TAG} radius={TAG / 2} color="#2a2410" background={GLOW} position={[x, y + 0.42, z - height / 2 + TAG / 2]} {...(font && { font })} />}
      <mesh geometry={rim([width + RIM * 2, height + RIM * 2], CORNER + RIM, RIM)} renderOrder={GLOW_ORDER} position={[x, y + 0.03, z]}>
        <meshBasicMaterial color={GLOW} transparent opacity={0.95} depthWrite={false} />
      </mesh>
      <mesh
        geometry={flat(width, height, CORNER)}
        renderOrder={GLOW_ORDER}
        position={[x, y + 0.03, z]}
        onClick={(event) => {
          if (dragging) return;
          event.stopPropagation();
          table.letGo();
          void onDrop(active);
        }}
      >
        <meshBasicMaterial color={GLOW} transparent opacity={over === id ? 0.55 : 0.22} depthWrite={false} />
      </mesh>
    </>
  );
}
