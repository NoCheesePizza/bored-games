import { expect, it } from "vitest";
import { hexagon, hexDistance, hexNeighbours, hexStep } from "../src/index.js";

const cells = hexagon(2);
const at = (q: number, r: number) => cells.findIndex((c) => c.q === q && c.r === r);

it("makes a hexagon of hexagons", () => {
  expect(cells).toHaveLength(19);
  expect([-2, -1, 0, 1, 2].map((q) => cells.filter((c) => c.q === q).length)).toEqual([3, 4, 5, 4, 3]);
  expect(cells.filter((c) => hexDistance(c, { q: 0, r: 0 }) === 1)).toHaveLength(6);
  expect(hexNeighbours(cells, at(0, 0))).toHaveLength(6);
  expect(hexNeighbours(cells, at(2, 0))).toHaveLength(3);
});

it("comes back in at the other side", () => {
  expect(hexStep(cells, at(0, 0), 0)).toBe(at(0, -1));
  expect(hexStep(cells, at(0, -2), 0)).toBe(at(0, 2));
  expect(hexStep(cells, at(2, -1), 1)).toBe(at(-1, 2));
  for (let d = 0; d < 6; ++d) {
    // Nothing ever ends up in the same place as something else.
    expect(new Set(cells.map((_, i) => hexStep(cells, i, d))).size).toBe(19);
    expect(cells.map((_, i) => hexStep(cells, hexStep(cells, i, d), (d + 3) % 6))).toEqual(cells.map((_, i) => i));
  }
});
