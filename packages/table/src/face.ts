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

/** Text in the middle, shrunk to fit. */
export function printText(
  canvas: CanvasRenderingContext2D,
  text: string,
  options: { x: number; y: number; size: number; maxWidth: number; color: string; font?: string },
): void {
  const { x, y, size, maxWidth, color, font = "Georgia, 'Times New Roman', serif" } = options;
  canvas.textAlign = "center";
  canvas.textBaseline = "alphabetic";
  canvas.fillStyle = color;
  canvas.font = `700 ${size}px ${font}`;
  const wide = canvas.measureText(text).width;
  const fitted = wide > maxWidth ? (size * maxWidth) / wide : size;
  canvas.font = `700 ${fitted}px ${font}`;
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = canvas.measureText(text);
  canvas.fillText(text, x, y + (up - down) / 2);
}
