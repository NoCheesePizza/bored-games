import type { GameRecord } from "@bored/protocol";
import type { SaveStorage } from "./saves.js";

const KEEP = 1000;

/** Results of finished games, played on this device or heard about from friends. */
export class RecordStore {
  readonly #storage: SaveStorage;
  readonly #key: string;
  #all: GameRecord[];

  constructor(storage: SaveStorage, profile: string) {
    this.#storage = storage;
    this.#key = `bored-games:records:${profile}`;
    this.#all = this.#read();
  }

  /** Newest first. The same array until something changes. */
  list(): GameRecord[] {
    return this.#all;
  }

  /** Returns whether anything was new. */
  add(records: readonly GameRecord[]): boolean {
    // Another tab may have added some since.
    const byId = new Map([...this.#all, ...this.#read()].map((r) => [r.id, r]));
    let changed = byId.size !== this.#all.length;
    for (const record of records) {
      const mine = byId.get(record.id);
      // A finished game that was restored is reported again later. The first report is right.
      if (mine && mine.finishedAt <= record.finishedAt) continue;
      byId.set(record.id, record);
      changed = true;
    }
    if (!changed) return false;
    this.#all = [...byId.values()].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, KEEP);
    this.#storage.setItem(this.#key, JSON.stringify(this.#all));
    return true;
  }

  #read(): GameRecord[] {
    try {
      const records = JSON.parse(this.#storage.getItem(this.#key) ?? "[]");
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  }
}
