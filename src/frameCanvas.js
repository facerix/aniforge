import { h } from "./domUtils.js";
import { pixelsToRgba } from "./palette.js";

/**
 * Canvas with one canvas pixel per sprite pixel. To show it larger, scale the
 * whole bitmap; drawing each pixel separately is slow for large sprites.
 * @param {{ width: number; height: number; palette: (number|null)[] }} sprite
 * @param {number[]} pixels
 * @returns {HTMLCanvasElement}
 */
export function createFrameCanvas({ width, height, palette }, pixels) {
  const canvas = h("canvas", { width, height });
  const image = new ImageData(pixelsToRgba(palette, pixels), width, height);
  canvas.getContext("2d").putImageData(image, 0, 0);
  return canvas;
}

/**
 * Draw a frame scaled to fill `width` x `height`, with hard pixel edges.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ width: number; height: number; palette: (number|null)[] }} sprite
 * @param {number[]} pixels
 * @param {number} width
 * @param {number} height
 */
export function drawFrame(ctx, sprite, pixels, width, height) {
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(createFrameCanvas(sprite, pixels), 0, 0, width, height);
}
