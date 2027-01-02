import type { RoomSave, RoomStatus } from "@bored/protocol";

export type SaveStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Enough to list a save. The rest contains hidden information, so it is not exposed. */
export interface SaveSummary {
  uid: string;
  code: string;
  gameId: string;
  gameName: string;
  status: RoomStatus;
  players: string[];
  /** The player color of each of them. */
  colors: number[];
  savedAt: number;
  /** False if nothing has been played in the room yet, so there is nothing worth loading. */
  hasGame: boolean;
}

interface StoredSave {
  save: RoomSave;
  /** Server time when this device lost the connection, for restoring timers accurately. */
  stoppedAt: number;
}

const KEEP = 5;

/** Falls back to memory when the browser blocks or runs out of storage. */
export function safeStorage(storage?: SaveStorage): SaveStorage {
  const memory = new Map<string, string>();
  let real: SaveStorage | undefined;
  try {
    real = storage ?? localStorage;
  } catch {
    // Blocked by the browser.
  }
  return {
    getItem: (key) => {
      try {
        return memory.get(key) ?? real?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        if (!real) throw new Error("no storage");
        real.setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
    removeItem: (key) => {
      memory.delete(key);
      try {
        real?.removeItem(key);
      } catch {
        // Nothing more to do.
      }
    },
  };
}

/** The most recent rooms this device was in. */
export class SaveStore {
  readonly #storage: SaveStorage;
  readonly #profile: string;
  readonly #indexKey: string;

  constructor(storage: SaveStorage, profile: string) {
    this.#storage = storage;
    this.#profile = profile;
    this.#indexKey = `bored-games:saves:${profile}`;
  }

  /** Newest first. */
  list(): SaveSummary[] {
    return this.#uids().flatMap((uid) => {
      const save = this.get(uid)?.save;
      if (!save) return [];
      return {
        uid,
        code: save.code,
        gameId: save.gameId,
        gameName: save.gameName,
        status: save.status,
        players: save.members.map((m) => m.name),
        colors: save.members.map((m) => m.color),
        savedAt: save.savedAt,
        hasGame: hasGame(save),
      };
    });
  }

  get(uid: string): StoredSave | null {
    return this.#read(this.#key(uid)) as StoredSave | null;
  }

  put(save: RoomSave, stoppedAt = save.savedAt): void {
    this.#storage.setItem(this.#key(save.uid), JSON.stringify({ save, stoppedAt } satisfies StoredSave));
    const uids = this.#uids();
    if (uids[0] === save.uid) return;
    const order = [save.uid, ...uids.filter((uid) => uid !== save.uid)];
    for (const uid of order.slice(KEEP)) this.#storage.removeItem(this.#key(uid));
    this.#storage.setItem(this.#indexKey, JSON.stringify(order.slice(0, KEEP)));
  }

  /** Per profile, because two profiles in one browser are two separate players. */
  #key(uid: string): string {
    return `bored-games:save:${this.#profile}:${uid}`;
  }

  remove(uid: string): void {
    this.#storage.removeItem(this.#key(uid));
    this.#storage.setItem(this.#indexKey, JSON.stringify(this.#uids().filter((id) => id !== uid)));
  }

  #uids(): string[] {
    const uids = this.#read(this.#indexKey);
    return Array.isArray(uids) ? uids : [];
  }

  #read(key: string): unknown {
    try {
      return JSON.parse(this.#storage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  }
}

/** Returns null for text that is not a save. The server checks the details. */
export function parseSave(text: string): RoomSave | null {
  try {
    const save = JSON.parse(text) as RoomSave;
    return save?.format === 1 && typeof save.uid === "string" && Array.isArray(save.members) ? save : null;
  } catch {
    return null;
  }
}

export function hasGame({ session, stopped, totals }: RoomSave): boolean {
  return session !== null || stopped !== null || Object.values(totals ?? {}).some((t) => t.games > 0);
}
