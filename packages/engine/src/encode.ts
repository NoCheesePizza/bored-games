/**
 * Turns game state into JSON and back, keeping the things plain JSON loses: Maps, Sets,
 * undefined, NaN and Infinity. Anything else that cannot be saved throws.
 */
export function encode(value: unknown): string {
  return JSON.stringify(pack(value, "state"));
}

export function decode(json: string): unknown {
  return unpack(JSON.parse(json));
}

type Packed = null | string | boolean | number | Packed[] | { [key: string]: Packed };

function pack(value: unknown, path: string): Packed {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (value === undefined) return { $: "undefined" };
  if (typeof value === "number") return Number.isFinite(value) ? value : { $: "number", v: String(value) };
  if (Array.isArray(value)) return value.map((item, i) => pack(item, `${path}[${i}]`));
  if (value instanceof Map) {
    return { $: "map", v: [...value].map(([k, v]) => [pack(k, `${path} key`), pack(v, `${path}.${String(k)}`)]) };
  }
  if (value instanceof Set) return { $: "set", v: [...value].map((item) => pack(item, `${path} item`)) };
  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      const entries = Object.entries(value).map(([k, v]): [string, Packed] => [k, pack(v, `${path}.${k}`)]);
      // Protects objects that happen to use "$" as a key themselves.
      return Object.hasOwn(value, "$") ? { $: "object", v: entries } : Object.fromEntries(entries);
    }
  }
  throw new Error(`${path} cannot be saved: use plain objects, arrays, Maps, Sets, strings and numbers`);
}

function unpack(value: Packed): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(unpack);
  switch (value.$) {
    case undefined:
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, unpack(v)]));
    case "undefined":
      return undefined;
    case "number":
      return Number(value.v);
    case "map":
      return new Map(unpack(value.v!) as [unknown, unknown][]);
    case "set":
      return new Set(unpack(value.v!) as unknown[]);
    case "object":
      return Object.fromEntries((value.v as [string, Packed][]).map(([k, v]) => [k, unpack(v)]));
    default:
      throw new Error("Damaged save");
  }
}
