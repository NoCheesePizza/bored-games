import type { IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { useMemo } from "react";
import { CanvasTexture, SRGBColorSpace, type Texture } from "three";

/**
 * Draws something flat, such as the front of a card. The canvas is `width` by `height`. Call `changed`
 * after drawing more later on.
 */
export type Draw = (canvas: CanvasRenderingContext2D, width: number, height: number, changed?: () => void) => void;

/** What is printed on something. Two faces with the same key look the same. */
export interface Face {
  key: string;
  draw: Draw;
  /** Width of the canvas in pixels, for fine print. */
  pixels?: number;
}

/** A face that is an image file, such as a scanned card. */
export const picture = (url: string, pixels = 600): Face => ({
  key: url,
  pixels,
  draw: (canvas, width, height, changed) => {
    canvas.fillStyle = "#fff";
    canvas.fillRect(0, 0, width, height);
    const image = new Image();
    image.onload = () => {
      canvas.drawImage(image, 0, 0, width, height);
      changed?.();
    };
    image.src = url;
  },
});

const PIXELS = 384;
const cache = new Map<string, Texture>();

/** Turns a drawing into a texture, once. `shape` is width divided by height. */
export function useFace(face: Face, shape = 1): Texture {
  return useMemo(() => {
    const key = `${shape.toFixed(3)} ${face.key}`;
    const known = cache.get(key);
    if (known) return known;
    const canvas = document.createElement("canvas");
    canvas.width = face.pixels ?? Math.round(PIXELS * Math.min(1, shape) * (shape > 2 ? 2 : 1));
    canvas.height = Math.round(canvas.width / shape);
    const texture = new CanvasTexture(canvas);
    face.draw(canvas.getContext("2d")!, canvas.width, canvas.height, () => void (texture.needsUpdate = true));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    cache.set(key, texture);
    return texture;
  }, [face.key, shape]);
}

/** A face as an image, for flat screens such as `Picture`. `shape` is width divided by height. */
export function faceImage(face: Face, shape: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = face.pixels ?? PIXELS;
  canvas.height = Math.round(canvas.width / shape);
  face.draw(canvas.getContext("2d")!, canvas.width, canvas.height);
  return canvas.toDataURL();
}

/** Any Font Awesome icon, with its middle at `x`, `y`. */
export function printIcon(
  canvas: CanvasRenderingContext2D,
  icon: IconDefinition,
  { x, y, size, color, turn = 0 }: { x: number; y: number; size: number; color: string; /** Clockwise, in radians. */ turn?: number },
): void {
  const [width, height, , , path] = icon.icon;
  canvas.save();
  canvas.translate(x, y);
  canvas.rotate(turn);
  canvas.scale(size / Math.max(width, height), size / Math.max(width, height));
  canvas.translate(-width / 2, -height / 2);
  canvas.fillStyle = color;
  canvas.fill(new Path2D(typeof path === "string" ? path : path.join(" ")));
  canvas.restore();
}

/**
 * A line along the edge of a card, in the canvas's own stroke style, with corners as round as the card's. Without an
 * `inset`, half of its width is on the card, and it also fills the corners outside the curve.
 */
export function printEdge(canvas: CanvasRenderingContext2D, width: number, height: number, inset = 0): void {
  const round = Math.max(width * 0.045, width * 0.08 - inset);
  canvas.beginPath();
  if (inset > 0) {
    canvas.roundRect(inset, inset, width - inset * 2, height - inset * 2, round);
    return canvas.stroke();
  }
  const edge = canvas.lineWidth / 2;
  canvas.rect(0, 0, width, height);
  canvas.roundRect(edge, edge, width - edge * 2, height - edge * 2, width * 0.08 - Math.min(edge, width * 0.03));
  canvas.fillStyle = canvas.strokeStyle;
  canvas.fill("evenodd");
}

/** Several lines of text from the top down, shrunk until they fit in the box. */
export function printParagraph(
  canvas: CanvasRenderingContext2D,
  text: string,
  options: { x: number; y: number; width: number; height: number; size: number; color: string; font?: string; weight?: number },
): void {
  const { x, y, width, height, color, font = "system-ui, sans-serif", weight = 500 } = options;
  const wrap = (size: number) => {
    canvas.font = `${weight} ${size}px ${font}`;
    const lines: string[] = [];
    for (const word of text.split(" ")) {
      const longer = lines.length > 0 ? `${lines.at(-1)} ${word}` : word;
      if (lines.length > 0 && canvas.measureText(longer).width <= width) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  };
  let { size } = options;
  const fits = () => {
    const lines = wrap(size);
    return lines.length * size * 1.22 <= height && lines.every((line) => canvas.measureText(line).width <= width);
  };
  while (size > 4 && !fits()) size *= 0.95;
  canvas.textAlign = "center";
  canvas.textBaseline = "top";
  canvas.fillStyle = color;
  wrap(size).forEach((line, i) => canvas.fillText(line, x, y + i * size * 1.22));
}

/** Text in the middle, shrunk to fit. Gives how wide it became. */
export function printText(
  canvas: CanvasRenderingContext2D,
  text: string,
  options: { x: number; y: number; size: number; maxWidth: number; color: string; font?: string },
): number {
  const { x, y, size, maxWidth, color, font = SERIF } = options;
  canvas.textAlign = "center";
  canvas.textBaseline = "alphabetic";
  canvas.fillStyle = color;
  canvas.font = `700 ${size}px ${font}`;
  const wide = canvas.measureText(text).width;
  const fitted = wide > maxWidth ? (size * maxWidth) / wide : size;
  canvas.font = `700 ${fitted}px ${font}`;
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = canvas.measureText(text);
  canvas.fillText(text, x, y + (up - down) / 2);
  return Math.min(wide, maxWidth);
}

const SERIF = "Georgia, 'Times New Roman', serif";
let ruler: CanvasRenderingContext2D | null = null;
/** How wide `printText` makes this, in any unit. */
export function textWidth(text: string, { size, maxWidth, font = SERIF }: { size: number; maxWidth: number; font?: string | undefined }): number {
  ruler ??= document.createElement("canvas").getContext("2d")!;
  ruler.font = `700 100px ${font}`;
  return Math.min((ruler.measureText(text).width / 100) * size, maxWidth);
}
