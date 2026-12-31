import type { Remembered } from "@bored/protocol";
import type { SaveStorage } from "./saves.js";

/** What this player has had in each game, such as questions, so they do not come up again soon. */
export class MemoryStore {
  readonly #storage: SaveStorage;
  readonly #key: string;

  constructor(storage: SaveStorage, profile: string) {
    this.#storage = storage;
    this.#key = `bored-games:remembered:${profile}`;
  }

  all(): Remembered {
    try {
      return JSON.parse(this.#storage.getItem(this.#key) ?? "{}") ?? {};
    } catch {
      return {};
    }
  }

  add(remembered: Remembered): void {
    const all = this.all();
    for (const [gameId, ids] of Object.entries(remembered)) {
      const newer = new Set(ids);
      all[gameId] = [...(all[gameId] ?? []).filter((id) => !newer.has(id)), ...ids];
    }
    this.#storage.setItem(this.#key, JSON.stringify(all));
  }
}
