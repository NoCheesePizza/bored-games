import { RuleError } from "./types.js";

/** A state with moves that can be taken back. Each is kept as the parts of the state it may change, as they were. */
export interface Undoable {
  /** Oldest first. It has secrets in it, so never put it in a view. Use `canUndo` there. */
  undos?: { had: Record<string, unknown>; lacked: string[] }[];
}

/**
 * Call this right before a move that can be taken back, with every part of the state that it can change. Leave out
 * parts that other players can change meanwhile, or undoing would take back their moves as well.
 */
export function keepUndo<State extends Undoable>(state: State, parts: readonly (keyof State & string)[]): void {
  const had = Object.fromEntries(parts.filter((part) => state[part] !== undefined).map((part) => [part, structuredClone(state[part])]));
  (state.undos ??= []).push({ had, lacked: parts.filter((part) => state[part] === undefined) });
}

/** Takes back the last move that was kept. */
export function undo(state: Undoable): void {
  const last = state.undos?.pop();
  if (!last) throw new RuleError("There is nothing to undo");
  Object.assign(state, last.had);
  for (const part of last.lacked) delete (state as Record<string, unknown>)[part];
}

export const canUndo = (state: Undoable): boolean => !!state.undos?.length;

/** Call this when there is no way back: the turn is over, dice were thrown, or somebody saw a hidden card. */
export function dropUndos(state: Undoable): void {
  delete state.undos;
}
