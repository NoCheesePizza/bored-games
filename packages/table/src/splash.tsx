import { playSound } from "@bored/ui";
import { useEffect, useState } from "react";
import { Box3, MathUtils, Quaternion, Vector3, type Object3D } from "three";
import { Burst } from "./particles.js";
import { useTable, type TableStore } from "./store.js";

/** Things that are let go over open water fall in, and come up again before they go back to their place. */

const GRAVITY = 22;
const SINK_SPEED = 2.2;
const SINK_SECONDS = 0.55;
const RISE_SECONDS = 0.28;
/** How far out of the water it pops up. */
const RISE = 0.55;

/** One trip through the water. */
export class Dive {
  readonly #table: TableStore;
  readonly #size: number;
  readonly #height: number;
  /** Whether it is completely under water. Otherwise it would show below the edge of the table. */
  hidden = false;
  readonly #axis = new Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
  #phase: "fall" | "sink" | "rise" = "fall";
  #speed = 0;
  #seconds = 0;
  #deepest = 0;

  constructor(table: TableStore, object: Object3D | null) {
    this.#table = table;
    const { x, y, z } = object ? new Box3().setFromObject(object).getSize(new Vector3()) : new Vector3(0.5, 0, 0.5);
    this.#height = y;
    this.#size = MathUtils.clamp(Math.max(x, z), 0.35, 1.6);
  }

  /** Moves it a little further. True once it is out of the water again. */
  step(at: Vector3, turned: Quaternion, delta: number): boolean {
    const out = this.#move(at, turned, delta);
    // It comes up tilted, so some of it is out of the water sooner.
    this.hidden = at.y < this.#table.level - this.#height - (this.#phase === "rise" ? 0.45 : 0.05);
    return out;
  }

  #move(at: Vector3, turned: Quaternion, delta: number): boolean {
    const { level } = this.#table;
    this.#seconds += delta;
    if (this.#phase === "fall") {
      this.#speed += GRAVITY * delta;
      at.y -= this.#speed * delta;
      if (at.y > level) return false;
      this.#table.splash(at, this.#size);
      this.#next("sink");
    } else if (this.#phase === "sink") {
      at.y -= SINK_SPEED * delta;
      turned.premultiply(new Quaternion().setFromAxisAngle(this.#axis, 1.1 * delta));
      if (this.#seconds < SINK_SECONDS) return false;
      this.#deepest = at.y;
      this.#table.splash(at, this.#size * 0.5);
      this.#next("rise");
    } else {
      const t = Math.min(1, this.#seconds / RISE_SECONDS);
      at.y = MathUtils.lerp(this.#deepest, level + RISE, 1 - (1 - t) ** 2);
      return t === 1;
    }
    return false;
  }

  #next(phase: "sink" | "rise"): void {
    this.#phase = phase;
    this.#seconds = 0;
  }
}

/** As many splashes as can be seen at once. */
const SPLASHES = 5;
const DROPS = "#eefaff";

/** The drops that fly up. `Sea` draws the ripples. */
export function Splashes() {
  const table = useTable();
  const [made, setMade] = useState({ count: 0, places: Array.from({ length: SPLASHES }, () => ({ x: 0, z: 0, size: 1, when: 0 })) });
  useEffect(
    () =>
      table.onSplash(({ x, z, size }) => {
        playSound("splash", MathUtils.clamp(0.3 + size * 0.55, 0.3, 1));
        setMade(({ count, places }) => ({ count: count + 1, places: places.map((place, i) => (i === count % SPLASHES ? { x, z, size, when: count + 1 } : place)) }));
      }),
    [table],
  );
  return made.places.map(({ x, z, size, when }, i) => (
    <group key={i} position={[x, table.level, z]} scale={0.55 + size * 0.5}>
      <Burst position={[0, 0, 0]} when={when} count={30} color={DROPS} look="soft" size={0.075} out={4.2} up={7} fall={14} seconds={1} />
    </group>
  ));
}
