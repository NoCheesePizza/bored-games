import { playSound } from "@bored/ui";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { useTable, type Item, type Pointer, type Zone } from "./store.js";

/** Movement in pixels before a press becomes a drag. */
const SLOP = 7;
const DOUBLE_TAP_MS = 320;
/** Keeps what you are holding visible above your finger. */
const FINGER_OFFSET = 46;

export interface DragHandlers {
  item: Item;
  /** Whether it can be picked up. */
  grab: boolean;
  onMove?: (pointer: Pointer) => void;
  /** Dropped, or tapped into place. `zone` is null when it was let go somewhere else. */
  onRelease: (zone: Zone | null, pointer: Pointer) => void;
  /** Replaces the usual tap, which picks the item so that a zone can be tapped next. */
  onTap?: () => void;
}

/** Picking up, dragging, dropping and tapping, for anything on the table. */
export function useDrag(handlers: DragHandlers) {
  const table = useTable();
  const latest = useRef(handlers);
  latest.current = handlers;
  const held = useRef<Pointer | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const lastTap = useRef(0);

  useEffect(
    () => () => {
      stop.current?.();
      if (table.getState().active?.id === latest.current.item.id) table.letGo();
    },
    [table],
  );

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!latest.current.grab || event.button !== 0 || stop.current) return;
    event.stopPropagation();
    if (table.controls) table.controls.enabled = false;
    const { pointerId, clientX, clientY, pointerType } = event.nativeEvent;
    const offset = pointerType === "touch" ? FINGER_OFFSET : 0;
    const at = (e: PointerEvent) => {
      const pointer = table.pointer(e);
      // Ease the offset in near the bottom, so cards can still be sorted under the finger.
      return table.inHand(pointer) ? pointer : { x: pointer.x, y: pointer.y - offset };
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!held.current && Math.hypot(e.clientX - clientX, e.clientY - clientY) < SLOP) return;
      if (!held.current) playSound("pick");
      held.current = at(e);
      table.hover(latest.current.item, held.current);
      latest.current.onMove?.(held.current);
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      stop.current?.();
      const pointer = held.current;
      held.current = null;
      if (pointer) {
        const found = e.type === "pointerup" ? table.zoneAt(latest.current.item, pointer) : null;
        table.letGo();
        if (found) playSound(found.verdict === true ? "place" : "refuse");
        latest.current.onRelease(found?.verdict === true ? found.zone : null, pointer);
      } else if (e.type === "pointerup") {
        tap(table.pointer(e));
      }
    };
    stop.current = () => {
      stop.current = null;
      if (table.controls) table.controls.enabled = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const tap = (pointer: Pointer) => {
    const { item, onTap } = latest.current;
    const now = performance.now();
    const double = now - lastTap.current < DOUBLE_TAP_MS;
    lastTap.current = double ? 0 : now;
    table.unpoint();
    if (onTap) return onTap();
    if (double && !table.inHand(pointer)) {
      const { x, z } = table.project(pointer);
      table.letGo();
      return table.focus({ left: x - 2, right: x + 2, far: z - 2, near: z + 2 });
    }
    const picked = table.getState().active?.id === item.id;
    if (!picked) playSound("pick");
    if (picked) table.letGo();
    else table.set({ active: item, dragging: false, over: null, reason: null });
  };

  return { held, onPointerDown };
}
