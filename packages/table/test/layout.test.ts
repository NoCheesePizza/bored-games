import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { around, cardUnder, cluster, fitArea, handIndex, handLayout, keepInside, keepOrder, moveTo, type Area } from "../src/layout.js";

describe("fitArea", () => {
  const tall: Area = { left: -5.5, right: 5.5, far: -11, near: 6 };
  const wide: Area = { left: -4.5, right: 14.5, far: -5.5, near: 5.5 };
  it.each([
    ["phone", tall, 375 / 700, 0.18],
    ["small phone", tall, 320 / 460, 0.24],
    ["phone on its side", wide, 610 / 310, 0.26],
    ["desktop", wide, 1024 / 740, 0.26],
    ["television", wide, 1700 / 1000, 0.2],
    ["no hand", tall, 1, 0],
  ])("shows everything above the hand, and no more space than needed: %s", (_, area, aspect, covered) => {
    const { position, target } = fitArea(area, { fov: 38, aspect, tilt: 0.32, covered });
    const camera = new PerspectiveCamera(38, aspect, 0.1, 1000);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const seen = [area.left, area.right].flatMap((x) =>
      [area.far, area.near].map((z) => new Vector3(x, 0, z).project(camera)),
    );
    const bottom = -1 + covered * 2;
    const [xs, ys] = [seen.map((p) => p.x), seen.map((p) => p.y)];
    expect(Math.min(...xs)).toBeGreaterThan(-1.001);
    expect(Math.max(...xs)).toBeLessThan(1.001);
    expect(Math.min(...ys)).toBeGreaterThan(bottom - 0.001);
    expect(Math.max(...ys)).toBeLessThan(1.001);
    const used = Math.max((Math.max(...xs) - Math.min(...xs)) / 2, (Math.max(...ys) - Math.min(...ys)) / (1 - bottom));
    expect(used).toBeGreaterThan(0.93);
  });
});

describe("around", () => {
  it("covers every area, with space at the edges", () => {
    const a: Area = { left: 0, right: 2, far: -1, near: 1 };
    expect(around([a, { left: 1, right: 5, far: -4, near: 0 }], 1)).toEqual({ left: -1, right: 6, far: -5, near: 2 });
  });
});

describe("hand", () => {
  it("finds the card under the mouse, with later cards on top", () => {
    // Three cards 100 wide, 40 apart: they start at 110, 150 and 190.
    const under = (x: number) => cardUnder(x, 400, 3, 40, 100);
    expect([109, 111, 149, 151, 191, 289, 291].map(under)).toEqual([null, 0, 0, 1, 2, 2, null]);
    expect(cardUnder(200, 400, 0, 40, 100)).toBeNull();
  });
  it("keeps an enlarged card on the screen", () => {
    expect([10, 200, 395].map((x) => keepInside(x, 100, 0, 400))).toEqual([50, 200, 350]);
    expect(keepInside(10, 500, 0, 400)).toBe(200);
  });
  it("keeps the player's order, adding new cards on the right", () => {
    expect(keepOrder(["c", "a", "b"], ["a", "b", "c", "d"])).toEqual(["c", "a", "b", "d"]);
    expect(keepOrder(["c", "a", "b"], ["b", "c"])).toEqual(["c", "b"]);
  });
  it("moves a card to a place", () => {
    expect(moveTo(["a", "b", "c", "d"], "a", 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveTo(["a", "b", "c", "d"], "d", 0)).toEqual(["d", "a", "b", "c"]);
  });
  it.each([
    [320, 460], [375, 700], [610, 310], [1024, 740],
  ])("fits 1 to 20 cards on a %i by %i screen", (width, height) => {
    for (let count = 1; count <= 20; ++count) {
      const { cardHeight, spacing } = handLayout(width, height, count, 0.716);
      expect(spacing * (count - 1) + cardHeight * 0.716).toBeLessThanOrEqual(width);
      expect(cardHeight).toBeLessThan(height * 0.35);
      for (let i = 0; i < count; ++i) {
        expect(handIndex(width / 2 + (i - (count - 1) / 2) * spacing, width, count, spacing)).toBe(i);
      }
    }
  });
});

it("spreads pieces apart", () => {
  expect(cluster(1, 0, 0.3)).toEqual([0, 0]);
  const spots = [0, 1, 2, 3].map((i) => cluster(4, i, 0.3));
  for (const [i, a] of spots.entries())
    for (const b of spots.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.4);
});
