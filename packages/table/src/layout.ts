import { PerspectiveCamera, Vector3 } from "three";

/** Part of the table, seen from above. */
export interface Area {
  left: number;
  right: number;
  /** Furthest from the player. */
  far: number;
  near: number;
}

/** Moves the camera so an area fills the free part of the screen, without cutting any of it off. */
export function fitArea(
  area: Area,
  options: {
    fov: number;
    aspect: number;
    /** 0 looks straight down. */
    tilt: number;
    /** Share of the screen height covered from the bottom, such as by a hand of cards. */
    covered: number;
  },
): { position: Vector3; target: Vector3 } {
  const { fov, aspect, tilt, covered } = options;
  const camera = new PerspectiveCamera(fov, aspect, 0.1, 1000);
  const target = new Vector3((area.left + area.right) / 2, 0, (area.far + area.near) / 2);
  const away = new Vector3(0, Math.cos(tilt), Math.sin(tilt));
  const corners = [area.left, area.right].flatMap((x) => [area.far, area.near].map((z) => new Vector3(x, 0, z)));
  const bottom = -1 + 2 * covered;
  let distance = 10;
  for (let i = 0; i < 40; ++i) {
    camera.position.copy(target).addScaledVector(away, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const seen = corners.map((c) => c.clone().project(camera));
    const xs = seen.map((p) => p.x);
    const ys = seen.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const viewHeight = 2 * distance * Math.tan((fov * Math.PI) / 360);
    // Line up the middles, then grow or shrink to fit.
    target.x += ((x0 + x1) / 2) * (viewHeight / 2) * aspect;
    target.z -= ((y0 + y1) / 2 - (bottom + 1) / 2) * (viewHeight / 2) / Math.cos(tilt);
    distance *= Math.max((x1 - x0) / 2, (y1 - y0) / (1 - bottom)) * 1.02;
  }
  return { position: target.clone().addScaledVector(away, distance), target };
}

/** The smallest area around all of these, with some space at the edges. */
export function around(areas: readonly Area[], margin: number): Area {
  return {
    left: Math.min(...areas.map((a) => a.left)) - margin,
    right: Math.max(...areas.map((a) => a.right)) + margin,
    far: Math.min(...areas.map((a) => a.far)) - margin,
    near: Math.max(...areas.map((a) => a.near)) + margin,
  };
}

/** The area of something around its middle, with some space at the edges. */
export const placeArea = ([x, , z]: readonly [number, number, number], { width, depth }: { width: number; depth: number }, margin = 0.4): Area => ({
  left: x - width / 2 - margin,
  right: x + width / 2 + margin,
  far: z - depth / 2 - margin,
  near: z + depth / 2 + margin,
});

/** Which card in a hand is under the mouse, with later cards on top of earlier ones. */
export function cardUnder(x: number, width: number, count: number, spacing: number, cardWidth: number): number | null {
  const first = width / 2 - ((count - 1) / 2) * spacing - cardWidth / 2;
  if (count === 0 || x < first || x > first + (count - 1) * spacing + cardWidth) return null;
  return Math.min(count - 1, Math.floor((x - first) / spacing));
}

/** How tall a card is on the screen while the mouse is over it, for its text to be readable. */
export const readingHeight = (height: number) => Math.min(Math.max(height * 0.45, 260), 430, height * 0.92);

/** Keeps something this wide on the screen, as near to `x` as possible. */
export const keepInside = (x: number, size: number, low: number, high: number) =>
  size >= high - low ? (low + high) / 2 : Math.min(Math.max(x, low + size / 2), high - size / 2);

/** Keeps the player's own order. Cards that are gone drop out and new ones go on the right. */
export function keepOrder(order: readonly string[], ids: readonly string[]): string[] {
  return [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))];
}

export function moveTo(order: readonly string[], id: string, index: number): string[] {
  const rest = order.filter((other) => other !== id);
  return [...rest.slice(0, index), id, ...rest.slice(index)];
}

export interface HandLayout {
  /** Everything here is in screen pixels. */
  cardHeight: number;
  spacing: number;
  /** Height of the strip at the bottom of the screen that counts as the hand. */
  height: number;
}

export function handLayout(width: number, height: number, count: number, shape: number): HandLayout {
  const cardHeight = Math.min(Math.max(Math.min(height * 0.26, width * 0.32), 64), 210);
  const cardWidth = cardHeight * shape;
  const spacing = Math.min(cardWidth * 1.04, (width - cardWidth - 28) / Math.max(1, count - 1));
  return { cardHeight, spacing, height: cardHeight * 1.08 };
}

/** Which place in the hand a point on the screen is nearest to. */
export function handIndex(x: number, width: number, count: number, spacing: number): number {
  const index = Math.round((x - width / 2) / spacing + (count - 1) / 2);
  return Math.min(Math.max(index, 0), Math.max(0, count - 1));
}

/** Spreads things sharing one spot so none hides another. Returns offsets from its middle. */
export function cluster(count: number, index: number, radius: number): [x: number, z: number] {
  if (count <= 1) return [0, 0];
  const angle = (index / count) * Math.PI * 2 + (count === 2 ? 0 : Math.PI / 2);
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
}

/** Room for the buttons under a card held up close. */
export const BUTTONS = 72;

/** How tall a card held up close is, in pixels: as tall as fits, but at most 80% of a narrow screen's width. */
export function closeUpHeight(width: number, height: number, shape: number): number {
  return Math.min(height - BUTTONS - 24, (width * 0.8) / shape, 720);
}
