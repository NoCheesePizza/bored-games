import type { CameraControls } from "@react-three/drei";
import { createContext, useContext, useSyncExternalStore } from "react";
import { Plane, Raycaster, Vector2, Vector3, type Camera } from "three";
import type { Area } from "./layout.js";
import { copyPose, type Pose, type Vec3 } from "./pose.js";

/** Something being held, or picked by tapping it. */
export interface Item {
  id: string;
  /** What sort of thing it is, so drop zones can tell a card from a piece. */
  kind: string;
  /** Anything the game wants to know about it, such as the card's colour and number. */
  data?: any;
}

/** True to allow it, false to ignore it, or a short reason to show the player. */
export type Verdict = boolean | string;

export interface Pointer {
  /** Pixels from the top left of the table's part of the screen. */
  x: number;
  y: number;
}

export interface Zone {
  id: string;
  accepts: (item: Item) => Verdict;
  /** Resolves to false if it did not work, and the item goes back. */
  onDrop: (item: Item) => Promise<boolean> | boolean | void;
  /** Distance from the middle if the point is inside, otherwise null. */
  reach: (pointer: Pointer, ground: Vector3) => number | null;
  /** The part to light up while something it accepts is picked. */
  area?: () => { position: Vec3; size: [number, number]; tall?: number };
  /** Where a dropped item waits until the game has answered. */
  restingPose: (item: Item) => Pose | null;
}

export interface HandArea {
  height: number;
  poseAt: (pointer: Pointer) => Pose;
}

export interface TableState {
  active: Item | null;
  dragging: boolean;
  /** The zone under the held item. */
  over: string | null;
  /** Why the zone under the held item refuses it. */
  reason: string | null;
}

/** How long a thing that disappeared is remembered, so it can reappear elsewhere and fly there. */
const REMEMBER_MS = 1500;
/** Clears a full deck of cards. */
const LIFT = 0.9;

/** Shared by everything on one table. */
export class TableStore {
  camera!: Camera;
  element!: HTMLElement;
  controls: CameraControls | null = null;
  hand: HandArea | null = null;
  /** Moves the camera. Null goes back to where it started. */
  focus: (area: Area | null) => void = () => {};
  /** Puts the camera at the start again at once, because the free space changed. */
  refit: () => void = () => {};
  readonly zones = new Map<string, Zone>();
  readonly #poses = new Map<string, Pose & { at: number }>();
  readonly #listeners = new Set<() => void>();
  readonly #raycaster = new Raycaster();
  #state: TableState = { active: null, dragging: false, over: null, reason: null };

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };
  getState = () => this.#state;

  set(change: Partial<TableState>): void {
    const next = { ...this.#state, ...change };
    const keys = Object.keys(next) as (keyof TableState)[];
    if (keys.every((key) => next[key] === this.#state[key])) return;
    this.#state = next;
    for (const listener of this.#listeners) listener();
  }

  remember(id: string, pose: Pose): void {
    this.#poses.set(id, { ...copyPose(pose), at: performance.now() });
  }

  /** Where this was a moment ago, if it was on the table. */
  recall(id: string): Pose | null {
    const pose = this.#poses.get(id);
    return pose && performance.now() - pose.at < REMEMBER_MS ? copyPose(pose) : null;
  }

  pointer(event: { clientX: number; clientY: number }): Pointer {
    const box = this.element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  /** The point on the table under the pointer, `height` above its surface. */
  project({ x, y }: Pointer, height = 0): Vector3 {
    const { clientWidth, clientHeight } = this.element;
    this.#raycaster.setFromCamera(new Vector2((x / clientWidth) * 2 - 1, 1 - (y / clientHeight) * 2), this.camera);
    const point = this.#raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
    return point ?? new Vector3();
  }

  inHand = (pointer: Pointer) => !!this.hand && pointer.y > this.element.clientHeight - this.hand.height;
  heldPosition = (pointer: Pointer) => this.project(pointer, LIFT);

  /** The best zone under the pointer. Ones that accept the item come first. */
  zoneAt(item: Item, pointer: Pointer): { zone: Zone; verdict: Verdict } | null {
    const ground = this.project(pointer);
    const found = [...this.zones.values()].flatMap((zone) => {
      const distance = zone.reach(pointer, ground);
      const verdict = distance === null ? false : zone.accepts(item);
      return verdict === false ? [] : [{ zone, verdict, distance: distance! }];
    });
    found.sort((a, b) => Number(b.verdict === true) - Number(a.verdict === true) || a.distance - b.distance);
    return found[0] ?? null;
  }

  hover(item: Item, pointer: Pointer): void {
    const found = this.zoneAt(item, pointer);
    this.set({
      active: item,
      dragging: true,
      over: found?.verdict === true ? found.zone.id : null,
      reason: typeof found?.verdict === "string" ? found.verdict : null,
    });
  }

  letGo(): void {
    this.set({ active: null, dragging: false, over: null, reason: null });
  }
}

export const TableContext = createContext<TableStore | null>(null);

export function useTable(): TableStore {
  const store = useContext(TableContext);
  if (!store) throw new Error("This has to be inside <Table>");
  return store;
}

/** What the player has picked by tapping it, if they are not dragging it. */
export function usePicked(): { item: Item | null; putBack: () => void } {
  const store = useTable();
  const { active, dragging } = useTableState();
  return { item: dragging ? null : active, putBack: () => store.letGo() };
}

export function useTableState(): TableState {
  const store = useTable();
  return useSyncExternalStore(store.subscribe, store.getState);
}
