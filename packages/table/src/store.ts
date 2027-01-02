import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import type { LitArea } from "./Highlight.js";
import type { Note } from "./Note.js";
import type { Face } from "./face.js";
import { playSound, type Gesture, type GestureLink } from "@bored/ui";
import type { CameraControls } from "@react-three/drei";
import { createContext, useContext, useEffect, useSyncExternalStore, type RefObject } from "react";
import { Plane, Raycaster, Vector2, Vector3, type Camera, type Object3D } from "three";
import type { Area } from "./layout.js";
import { copyPose, type Pose, type Vec3 } from "./pose.js";
import { facingPlayer, type Turning } from "./turning.js";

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
  /** The part that glows, for a walkthrough that points at it. */
  area?: () => LitArea;
  /** Where a dropped item waits until the game has answered. */
  restingPose: (item: Item) => Pose | null;
}

export interface HandArea {
  height: number;
  poseAt: (pointer: Pointer) => Pose;
  cardAt: (pointer: Pointer) => string | null;
  has: (id: string) => boolean;
}

/** What a nameplate says, for the list of players at the top. */
export interface Plate {
  stats: { icon: IconDefinition; value: string | number }[];
  area: Area | undefined;
}

export interface TableState {
  active: Item | null;
  dragging: boolean;
  /** The zone under the held item. */
  over: string | null;
  /** Why the zone under the held item refuses it. */
  reason: string | null;
  /** The card under the mouse. Always null on touch screens. */
  hovered: string | null;
  /** The card floating in front of the player. */
  closeUp: string | null;
  /** Opened from a question mark. */
  note: Note | null;
  /** How much the tray covers at the bottom, in pixels. The hand stands on top of it. */
  inset: number;
  /** What the nameplates say, by player. */
  plates: Readonly<Record<string, Plate>>;
  /** A card that the player tapped to read it, where the game has nothing to add. */
  inspected: { id: string; face: Face; back?: Face } | null;
}

/** How long a thing that disappeared is remembered, so it can reappear elsewhere and fly there. */
const REMEMBER_MS = 1500;
/** What a player who is being watched does with something. `to` is where they hold it, if that is over the table. */
export interface Handled {
  how: "hover" | "look" | "drag";
  to: Vector3 | null;
}

/** The name of the solid table top. */
export const GROUND = "ground";

/** Clears a full deck of cards. */
const LIFT = 0.9;

/** `size` is how wide the thing is that fell in. */
export interface Splash {
  x: number;
  z: number;
  size: number;
}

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
  /** Everything on the table by id, so that a walkthrough can point at it. */
  readonly objects = new Map<string, Object3D>();
  /** Cards on the table that react to the mouse. Each gives its height if the pointer is over its place. */
  readonly hoverable = new Map<string, (pointer: Pointer) => number | null>();
  /** Where the mouse is, if there is one. */
  mouse: Pointer | null = null;
  /** Where the thing being dragged is. `at` is null over the hand. */
  holding: { over: string | null; at: Vector3 | null } | null = null;
  /** Called with every movement of a dragged thing, and when it is let go. */
  onHandle: () => void = () => {};
  /** What everyone playing is doing, if this player is only watching. */
  watched: GestureLink["watched"] = null;
  /** See `WatchProps`. */
  seatOf: ((zone: string, player: string) => Vec3 | null) | null = null;
  wide = false;
  /** Whether there is open water here. */
  wet: (x: number, z: number) => boolean = () => false;
  /** How high the water stands. */
  level = 0;
  readonly #splashed = new Set<(splash: Splash) => void>();
  /** The note that the finger now on the screen has closed. */
  closedNote: Note | null = null;
  /** How the card floating in front of the player is turned. */
  turning: Turning = facingPlayer();
  readonly #poses = new Map<string, Pose & { at: number }>();
  readonly #listeners = new Set<() => void>();
  readonly #raycaster = new Raycaster();
  #state: TableState = { active: null, dragging: false, over: null, reason: null, hovered: null, closeUp: null, note: null, inspected: null, inset: 0, plates: {} };

  onSplash(listener: (splash: Splash) => void): () => void {
    this.#splashed.add(listener);
    return () => void this.#splashed.delete(listener);
  }
  splash({ x, z }: { x: number; z: number }, size: number): void {
    for (const listener of this.#splashed) listener({ x, z, size });
  }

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

  /** Works out which card is under the mouse. Null when the mouse has left. */
  point(mouse: Pointer | null): void {
    this.mouse = mouse;
    if (this.#state.dragging) return;
    const id = !mouse ? null : this.inHand(mouse) ? this.hand!.cardAt(mouse) : this.#cardUnder(mouse);
    if (id !== this.#state.hovered) this.#lift(id);
  }

  /** Lets the card under the mouse go back, until the mouse moves again. */
  unpoint(): void {
    this.#lift(null);
  }

  #lift(id: string | null): void {
    if (id && id !== this.#state.hovered) playSound("flick", 0.8 + Math.random() * 0.4);
    this.set({ hovered: id });
  }

  #cardUnder(pointer: Pointer): string | null {
    let best: { id: string; height: number } | null = null;
    for (const [id, over] of this.hoverable) {
      const height = over(pointer);
      if (height !== null && (!best || height > best.height)) best = { id, height };
    }
    return best?.id ?? null;
  }

  /** Where a point on the table is on the screen. */
  onScreen(position: Vector3): Pointer {
    const { x, y } = position.clone().project(this.camera);
    return { x: ((x + 1) / 2) * this.element.clientWidth, y: ((1 - y) / 2) * this.element.clientHeight };
  }

  /** The point on the table under the pointer, `height` above its surface. */
  project({ x, y }: Pointer, height = 0): Vector3 {
    const { clientWidth, clientHeight } = this.element;
    this.#raycaster.setFromCamera(new Vector2((x / clientWidth) * 2 - 1, 1 - (y / clientHeight) * 2), this.camera);
    const point = this.#raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
    return point ?? new Vector3();
  }

  inHand = (pointer: Pointer) => !!this.hand && pointer.y > this.element.clientHeight - this.getState().inset - this.hand.height;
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
    this.unpoint();
    const found = this.zoneAt(item, pointer);
    this.holding = { over: found?.zone.id ?? null, at: this.inHand(pointer) ? null : this.project(pointer) };
    this.set({
      active: item,
      dragging: true,
      over: found?.verdict === true ? found.zone.id : null,
      reason: typeof found?.verdict === "string" ? found.verdict : null,
    });
    this.onHandle();
  }

  /** What a player who is being watched does with this, or null. */
  handled(id: string): Handled | null {
    if (!this.watched) return null;
    for (const [player, { hover, look, drag }] of this.watched()) {
      if (drag?.id === id) {
        const at = this.#watchedPlace(player, drag);
        return { how: "drag", to: at && new Vector3(at[0], at[1] + LIFT, at[2]) };
      }
      if (look === id) return { how: "look", to: null };
      if (hover === id) return { how: "hover", to: null };
    }
    return null;
  }

  #watchedPlace(player: string, { over, at, wide }: NonNullable<Gesture["drag"]>): Vec3 | null {
    if (!at) return null;
    if (this.seatOf) return over === null ? null : this.seatOf(over, player);
    if (wide === this.wide) return [at[0], 0, at[1]];
    // Laid out differently here, so all that counts is which place it is over.
    return (over && this.zones.get(over)?.area?.().position) || null;
  }

  letGo(): void {
    this.holding = null;
    this.set({ active: null, dragging: false, over: null, reason: null });
    this.onHandle();
  }
}

/** Lets a walkthrough find this by its id. */
export function useNamed(id: string, object: RefObject<Object3D | null>): void {
  const table = useContext(TableContext)!;
  useEffect(() => {
    const here = object.current;
    if (!here) return;
    table.objects.set(id, here);
    return () => {
      if (table.objects.get(id) === here) table.objects.delete(id);
    };
  }, [table, id]);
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

/** Whether the mouse is over this card. */
export function useHovered(id: string): boolean {
  const store = useTable();
  return useSyncExternalStore(store.subscribe, () => store.getState().hovered === id);
}

export function useTableState(): TableState {
  const store = useTable();
  return useSyncExternalStore(store.subscribe, store.getState);
}
