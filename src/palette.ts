/**
 * Indexed color. A palette is `[null, ...packed RGB numbers]`; a pixel is an
 * index into it, where 0 is transparent.
 */

import type { Palette } from "./spriteTypes.js";
import { rgbToHex } from "./utils.js";

export const TRANSPARENT = 0;

/** DawnBringer 32, after the transparent entry. */
export const DEFAULT_PALETTE: Palette = Object.freeze([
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
 */
export function assertPixel(pixel: number, paletteLength: number) {
  if (!Number.isInteger(pixel) || pixel < 0 || pixel >= paletteLength) {
    throw new RangeError(`Pixel ${pixel} has no palette entry`);
  }
}

/**
 * Throws unless `index` is an editable color slot (transparent is not).
 */
export function assertColorSlot(palette: Palette, index: number) {
  assertPixel(index, palette.length);
  if (index === TRANSPARENT) {
    throw new RangeError("The transparent palette entry has no color");
  }
}

export function colorHex(palette: Palette, pixel: number) {
  assertColorSlot(palette, pixel);
  return rgbToHex(palette[pixel]!);
}

export function pixelsToRgba(
  palette: Palette,
  pixels: readonly number[],
): Uint8ClampedArray<ArrayBuffer> {
  const rgba = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach((pixel, i) => {
    assertPixel(pixel, palette.length);
    if (pixel === TRANSPARENT) return;
    const rgb = palette[pixel]!;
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
 */
export function buildPaletteFromRgbFrames(
  frames: readonly { pixels: readonly (number | null)[] }[],
): Palette {
  // Include transparent at slot zero, then the distinct colors.
  const colors = new Set<number>();
  for (const frame of frames) {
    for (const rgb of frame.pixels) {
      if (rgb !== null) colors.add(rgb);
    }
  }
  for (const rgb of DEFAULT_PALETTE) {
    if (colors.size + 1 >= DEFAULT_PALETTE.length) break;
    if (rgb !== null) colors.add(rgb);
  }
  return [null, ...colors];
}

function colorDistance(a: number, b: number) {
  const dr = (a >> 16) - (b >> 16);
  const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
  const db = (a & 255) - (b & 255);
  return dr * dr + dg * dg + db * db;
}

function nearestSlot(palette: Palette, rgb: number) {
  let best = 1;
  for (let i = 2; i < palette.length; i++) {
    if (colorDistance(palette[i]!, rgb) < colorDistance(palette[best]!, rgb)) {
      best = i;
    }
  }
  return best;
}

/**
 * Convert pixels from one palette to another: exact color match, else nearest.
 * The approximation count is the number of distinct colors with no exact match.
 */
export function remapPixels(
  pixels: readonly number[],
  fromPalette: Palette,
  toPalette: Palette,
) {
  const slots = new Map<number, number>([[TRANSPARENT, TRANSPARENT]]);
  const approximated = new Set();

  const remapped = pixels.map((pixel) => {
    if (!slots.has(pixel)) {
      assertPixel(pixel, fromPalette.length);
      const rgb = fromPalette[pixel]!;
      // Same slot first: a palette may hold the same color twice.
      let slot = toPalette[pixel] === rgb ? pixel : toPalette.indexOf(rgb);
      if (slot === -1) {
        slot = nearestSlot(toPalette, rgb);
        approximated.add(rgb);
      }
      slots.set(pixel, slot);
    }
    return slots.get(pixel)!;
  });

  return { pixels: remapped, approximated: approximated.size };
}

export function toGifColorTable([, ...colors]: Palette): [
  number,
  number,
  number,
][] {
  return [
    [0, 0, 0],
    ...colors.map((rgb): [number, number, number] => [
      (rgb >> 16) & 255,
      (rgb >> 8) & 255,
      rgb & 255,
    ]),
  ];
}
