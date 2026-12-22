import { h } from "./domUtils.js";
import { pixelsToRgba } from "./palette.js";
import type { Sprite } from "./spriteTypes.js";

type FrameDimensions = Pick<Sprite, "width" | "height" | "palette">;

/**
 * Canvas with one canvas pixel per sprite pixel. To show it larger, scale the
 * whole bitmap; drawing each pixel separately is slow for large sprites.
 */
export function createFrameCanvas(
  { width, height, palette }: FrameDimensions,
  pixels: readonly number[],
) {
  const canvas = h("canvas", { width, height });
  const image = new ImageData(pixelsToRgba(palette, pixels), width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create a 2D canvas context");
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/**
 * Draw a frame scaled to fill `width` x `height`, with hard pixel edges.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  sprite: FrameDimensions,
  pixels: readonly number[],
  width: number,
  height: number,
) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(createFrameCanvas(sprite, pixels), 0, 0, width, height);
}
