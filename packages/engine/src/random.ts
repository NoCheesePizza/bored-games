export interface Random {
  /** Whole number from 0 up to, but not including, `max`. */
  int(max: number): number;
  /** Roll one die, 1 to `sides`. */
  die(sides?: number): number;
  pick<T>(items: readonly T[]): T;
  /** Returns a new shuffled array. */
  shuffle<T>(items: readonly T[]): T[];
}

function fromUint32(next: () => number): Random {
  const int = (max: number) => {
    if (!Number.isInteger(max) || max < 1 || max > 2 ** 32) throw new Error(`Invalid random range: ${max}`);
    // Retry the last partial block, otherwise low numbers come up slightly more often.
    const limit = 2 ** 32 - (2 ** 32 % max);
    let value = next();
    while (value >= limit) value = next();
    return value % max;
  };
  return {
    int,
    die: (sides = 6) => int(sides) + 1,
    pick: (items) => {
      if (items.length === 0) throw new Error("Cannot pick from an empty list");
      return items[int(items.length)]!;
    },
    shuffle: (items) => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; --i) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}

export const secureRandom: Random = fromUint32(() => crypto.getRandomValues(new Uint32Array(1))[0]!);

/** Starts from an unpredictable number and then goes on fast. For bots that need a lot of random numbers. */
export const quickRandom = (random: Random): Random => seededRandom(random.int(2 ** 32));

/** Repeatable randomness for tests and decoration. Predictable, so never use it for the rules of a real game. */
export function seededRandom(seed: number): Random {
  let a = seed >>> 0;
  return fromUint32(() => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  });
}
