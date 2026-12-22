/**
 * Indexed color. A palette is `[null, ...packed RGB numbers]`; a pixel is an
 * index into it, where 0 is transparent.
 */

import { rgbToHex } from "./utils.js";

export const TRANSPARENT = 0;

/** DawnBringer 32, after the transparent entry. */
export const DEFAULT_PALETTE = Object.freeze([
  null,
  0x000000,
  0x222034,
  0x45283c,
  0x663931,
  0x8f563b,
  0xdf7126,
  0xd9a066,
  0xeec39a,
  0xfbf236,
  0x99e550,
  0x6abe30,
  0x37946e,
  0x4b692f,
  0x524b24,
  0x323c39,
  0x3f3f74,
  0x306082,
  0x5b6ee1,
  0x639bff,
  0x5fcde4,
  0xcbdbfc,
  0xffffff,
  0x9badb7,
  0x847e87,
  0x696a6a,
  0x595652,
  0x76428a,
  0xac3232,
  0xd95763,
  0xd77bba,
  0x8f974a,
  0x8a6f30,
]);

/**
 * Throws unless `pixel` is transparent or a slot in a palette of this length.
 * @param {number} pixel
 * @param {number} paletteLength
 */
export function assertPixel(pixel, paletteLength) {
  if (!Number.isInteger(pixel) || pixel < 0 || pixel >= paletteLength) {
    throw new RangeError(`Pixel ${pixel} has no palette entry`);
  }
}

/**
 * Throws unless `index` is an editable color slot (transparent is not).
 * @param {(number|null)[]} palette
 * @param {number} index
 */
export function assertColorSlot(palette, index) {
  assertPixel(index, palette.length);
  if (index === TRANSPARENT) {
    throw new RangeError("The transparent palette entry has no color");
  }
}

/**
 * @param {(number|null)[]} palette
 * @param {number} pixel
 * @returns {string} "#rrggbb"
 */
export function colorHex(palette, pixel) {
  assertColorSlot(palette, pixel);
  return rgbToHex(palette[pixel]);
}

/**
 * @param {(number|null)[]} palette
 * @param {number[]} pixels
 * @returns {Uint8ClampedArray} RGBA bytes for ImageData
 */
export function pixelsToRgba(palette, pixels) {
  const rgba = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach((pixel, i) => {
    assertPixel(pixel, palette.length);
    if (pixel === TRANSPARENT) return;
    const rgb = palette[pixel];
    rgba[i * 4] = rgb >> 16;
    rgba[i * 4 + 1] = (rgb >> 8) & 0xff;
    rgba[i * 4 + 2] = rgb & 0xff;
    rgba[i * 4 + 3] = 255;
  });
  return rgba;
}

/**
 * Palette for a sprite stored as RGB: used colors in order of appearance, then
 * unused default colors up to the default size.
 * @param {{ pixels: (number|null)[] }[]} frames
 * @returns {(number|null)[]}
 */
export function buildPaletteFromRgbFrames(frames) {
  // null goes first so it always lands on the transparent entry.
  const colors = new Set([null]);
  for (const frame of frames) {
    for (const rgb of frame.pixels) {
      colors.add(rgb);
    }
  }
  for (const rgb of DEFAULT_PALETTE) {
    if (colors.size >= DEFAULT_PALETTE.length) break;
    colors.add(rgb);
  }
  return [...colors];
}

function colorDistance(a, b) {
  const dr = (a >> 16) - (b >> 16);
  const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
  const db = (a & 255) - (b & 255);
  return dr * dr + dg * dg + db * db;
}

function nearestSlot(palette, rgb) {
  let best = 1;
  for (let i = 2; i < palette.length; i++) {
    if (colorDistance(palette[i], rgb) < colorDistance(palette[best], rgb)) {
      best = i;
    }
  }
  return best;
}

/**
 * Convert pixels from one palette to another: exact color match, else nearest.
 * @param {number[]} pixels
 * @param {(number|null)[]} fromPalette
 * @param {(number|null)[]} toPalette
 * @returns {{ pixels: number[]; approximated: number }} `approximated` counts
 *   distinct colors that had no exact match
 */
export function remapPixels(pixels, fromPalette, toPalette) {
  const slots = new Map([[TRANSPARENT, TRANSPARENT]]);
  const approximated = new Set();

  const remapped = pixels.map((pixel) => {
    if (!slots.has(pixel)) {
      assertPixel(pixel, fromPalette.length);
      const rgb = fromPalette[pixel];
      // Same slot first: a palette may hold the same color twice.
      let slot = toPalette[pixel] === rgb ? pixel : toPalette.indexOf(rgb);
      if (slot === -1) {
        slot = nearestSlot(toPalette, rgb);
        approximated.add(rgb);
      }
      slots.set(pixel, slot);
    }
    return slots.get(pixel);
  });

  return { pixels: remapped, approximated: approximated.size };
}

/**
 * @param {(number|null)[]} palette
 * @returns {[number, number, number][]} RGB triples; entry 0 is the transparent one
 */
export function toGifColorTable(palette) {
  return palette.map((rgb, i) =>
    i === TRANSPARENT
      ? [0, 0, 0]
      : [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255],
  );
}
