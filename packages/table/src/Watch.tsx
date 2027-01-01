import { Icon, useGestures } from "@bored/ui";
import { faHand, faHandPointer, faMagnifyingGlass, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Box3, Vector3 } from "three";
import type { Vec3 } from "./pose.js";
import { useTable } from "./store.js";

/** How often others hear about it. Their tables fill in the movement in between. */
const SHARE_MS = 80;

const round = (value: number) => Math.round(value * 100) / 100;

export interface WatchProps {
  /**
   * Where someone watching sees a player's drop zone, if their own table looks different: everyone plays from the near
   * side, but is watched in a seat of their own. Null leaves the thing raised where it was.
   */
  seatOf: ((zone: string, player: string) => Vec3 | null) | undefined;
}

/** Shows people watching what this player points at and drags, and shows it to this player if they are watching. */
export function Watching({ seatOf }: WatchProps) {
  const table = useTable();
  const { share, watched, players } = useGestures();
  table.watched = watched;
  table.seatOf = seatOf ?? null;

  useEffect(() => {
    if (!share) return;
    let last = "null";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      clearTimeout(timer);
      timer = undefined;
      const { active, dragging, hovered, closeUp } = table.getState();
      const { holding } = table;
      const held = dragging && active && holding ? { id: active.id, over: holding.over, at: holding.at && ([round(holding.at.x), round(holding.at.z)] as [number, number]), wide: table.wide } : null;
      const hover = dragging ? null : (active?.id ?? hovered);
      const gesture = held || hover || closeUp ? { hover, look: closeUp, drag: held } : null;
      const text = JSON.stringify(gesture);
      if (text === last) return;
      last = text;
      share(gesture);
    };
    const soon = () => void (timer ??= setTimeout(send, SHARE_MS));
    // Letting go is sent at once, so that it arrives along with the move.
    table.onHandle = () => (table.getState().dragging ? soon() : send());
    const stop = table.subscribe(soon);
    send();
    return () => {
      stop();
      clearTimeout(timer);
      table.onHandle = () => {};
      share(null);
    };
  }, [table, share]);

  return watched && players.map((player) => <NameTag key={player.id} id={player.id} name={player.name} color={player.color} />);
}

const ICONS = { hover: faHandPointer, look: faMagnifyingGlass, drag: faHand } satisfies Record<string, IconDefinition>;

const TAG = {
  position: "absolute", left: 0, top: 0, pointerEvents: "none", visibility: "hidden", padding: "0.1rem 0.5rem", borderRadius: 999,
  whiteSpace: "nowrap", fontSize: "0.85rem", fontWeight: 700, background: "var(--bg-surface)", border: "2px solid currentColor",
} satisfies CSSProperties;

/** A player's name above whatever they are pointing at, looking at or dragging. */
function NameTag({ id, name, color }: { id: string; name: string; color: string }) {
  const table = useTable();
  const tag = useRef<HTMLSpanElement>(null);
  const [how, setHow] = useState<keyof typeof ICONS>("hover");
  useEffect(() => {
    let frame = 0;
    const box = new Box3();
    const follow = () => {
      frame = requestAnimationFrame(follow);
      if (!tag.current) return;
      const { style } = tag.current;
      const gesture = table.watched?.().get(id);
      const now = gesture?.drag ? "drag" : gesture?.look ? "look" : "hover";
      const object = gesture && table.objects.get(gesture.drag?.id ?? gesture.look ?? gesture.hover ?? "");
      if (!object || box.setFromObject(object).isEmpty()) return void (style.visibility = "hidden");
      setHow(now);
      const { min, max } = box;
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => table.onScreen(new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)));
      const { clientWidth, clientHeight } = table.element;
      const { offsetWidth, offsetHeight } = tag.current;
      const outside = corners.every((c) => c.x < 0) || corners.every((c) => c.x > clientWidth) || corners.every((c) => c.y < 0) || corners.every((c) => c.y > clientHeight);
      if (outside) return void (style.visibility = "hidden");
      const middle = (Math.min(...corners.map((c) => c.x)) + Math.max(...corners.map((c) => c.x))) / 2;
      const x = Math.min(Math.max(4, middle - offsetWidth / 2), clientWidth - offsetWidth - 4);
      const y = Math.max(4, Math.min(...corners.map((c) => c.y)) - offsetHeight - 2);
      style.visibility = "visible";
      style.transform = `translate(${x}px, ${y}px)`;
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [table, id]);
  return (
    <span ref={tag} style={{ ...TAG, color }} aria-hidden>
      <Icon icon={ICONS[how]} /> {name}
    </span>
  );
}
