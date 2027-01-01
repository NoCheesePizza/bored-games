import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Vector3, type Mesh } from "three";
import { useTable, useTableState } from "./store.js";
import type { Vec3 } from "./pose.js";

/** What a question mark on the table opens. */
export interface Note {
  title: string;
  text: string;
  /** The question mark, in the world. */
  at: Vector3;
}

/** Room between a note and the edges of the table, and its question mark. */
const MARGIN = 8;
const AWAY = 16;
/** Further than this, a tap was a drag. */
const TAP = 8;

/** The part of a label that opens its note: the words too, as the question mark alone is hard to hit with a finger. */
export function NoteSpot({ title, text, size, position, mark }: {
  title: string; text: string; size: [width: number, height: number]; position: Vec3;
  /** Where the question mark is, from the middle of this spot to the right. */
  mark: number;
}) {
  const table = useTable();
  const mesh = useRef<Mesh>(null);
  /** The note this opened, so that it does not close another one. */
  const mine = useRef<Note | null>(null);
  const open = () => {
    mine.current = { title, text, at: mesh.current!.localToWorld(new Vector3(mark, 0, 0)) };
    table.set({ note: mine.current });
  };
  const close = () => {
    if (mine.current && table.getState().note === mine.current) table.set({ note: null });
  };
  useEffect(() => close, []);
  const free = (event: { clientX: number; clientY: number }) => !table.getState().active && !table.inHand(table.pointer(event));
  return (
    <mesh
      ref={mesh}
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerOver={(event) => {
        if (event.pointerType === "mouse" && event.buttons === 0 && free(event)) open();
      }}
      onPointerOut={(event) => event.pointerType === "mouse" && close()}
      onClick={(event) => {
        if (event.delta > TAP || !free(event)) return;
        // The finger going down has just closed it, so this tap was meant to close it.
        if (mine.current && table.closedNote === mine.current) mine.current = table.closedNote = null;
        else if (!table.getState().note) open();
      }}
    >
      <planeGeometry args={size} />
      <meshBasicMaterial visible={false} />
    </mesh>
  );
}

/** The open note, which grows out of its question mark. */
export function NotePopup() {
  const table = useTable();
  const { note } = useTableState();
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    if (!note || !box.current) return;
    const { x, y } = table.onScreen(note.at);
    const { offsetWidth: width, offsetHeight: height } = box.current;
    const left = Math.max(MARGIN, Math.min(x - width / 2, table.element.clientWidth - width - MARGIN));
    const above = y - AWAY - height >= MARGIN;
    setPlace({ left, top: above ? y - AWAY - height : y + AWAY, transformOrigin: `${x - left}px ${above ? "100%" : "0"}` });
  }, [note]);
  useEffect(() => {
    const close = () => table.set({ note: null });
    // A finger anywhere closes it, and so does moving the table, as the note would stay behind.
    const down = (event: PointerEvent) => {
      table.closedNote = event.pointerType === "mouse" ? null : table.getState().note;
      if (event.pointerType !== "mouse") close();
    };
    const move = (event: PointerEvent) => event.buttons !== 0 && table.getState().note && close();
    addEventListener("pointerdown", down, true);
    addEventListener("pointermove", move, true);
    addEventListener("wheel", close, true);
    return () => {
      removeEventListener("pointerdown", down, true);
      removeEventListener("pointermove", move, true);
      removeEventListener("wheel", close, true);
    };
  }, [table]);
  if (!note) return null;
  return (
    <div ref={box} key={`${note.title} ${note.text}`} className="bg-note" style={place} role="status">
      <strong>{note.title}</strong>
      {note.text}
    </div>
  );
}
