import { expect, it } from "vitest";
import { canUndo, dropUndos, keepUndo, undo, type Undoable } from "../src/index.js";

interface State extends Undoable {
  coins: { count: number };
  last?: string;
  talk: string[];
}

it("takes moves back one by one, and nothing else", () => {
  const state: State = { coins: { count: 3 }, talk: [] };
  for (const name of ["one", "two"]) {
    keepUndo(state, ["coins", "last"]);
    --state.coins.count;
    state.last = name;
  }
  state.talk.push("hello");
  undo(state);
  expect(state).toMatchObject({ coins: { count: 2 }, last: "one", talk: ["hello"] });
  undo(state);
  expect(state).toMatchObject({ coins: { count: 3 }, talk: ["hello"] });
  expect("last" in state).toBe(false);
  expect(canUndo(state)).toBe(false);
  expect(() => undo(state)).toThrow("nothing to undo");
});

it("forgets them when there is no way back", () => {
  const state: State = { coins: { count: 3 }, talk: [] };
  keepUndo(state, ["coins"]);
  expect(canUndo(state)).toBe(true);
  dropUndos(state);
  expect(canUndo(state)).toBe(false);
});
