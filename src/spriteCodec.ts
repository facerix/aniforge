/**
 * Stored sprite format. `palette` and `rows` are the arguments of
 * verminslayer's `defineSprite(palette, rows)`.
 *
 * v2: { formatVersion: 2, id, width, height, frameCount,
 *       palette: [null, "#rrggbb", ...],
 *       frames: [{ delay, rows: ["..12..", ...] }] }
 * v1 (no formatVersion): frames: [{ delay, pixels: [0 | "#rrggbb", ...] }]
 */

import {
  clampStoredFrameDelayMs,
  DEFAULT_FRAME_DELAY_MS,
  migrateSpriteTiming,
} from "./frameTiming.js";
import { assertPixel, buildPaletteFromRgbFrames } from "./palette.js";
import { hexToRgb, rgbToHex } from "./utils.js";

import type { DecodedSprite, Palette, Sprite } from "./spriteTypes.js";

const FORMAT_VERSION = 2;
type StoredRecord = Record<string, unknown>;
type StoredSprite = StoredRecord & {
  width: number;
  height: number;
  frames: unknown[];
};

/** The first 36 match verminslayer. */
const SYMBOLS =
  ".123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
export const COMPACT_PALETTE_LENGTH = SYMBOLS.length;
/** Larger palettes continue here, stopping before UTF-16 surrogates. */
const EXTENDED_START = 0x100;
const EXTENDED_END = 0xd800;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function pixelToSymbol(pixel: number) {
  if (pixel < SYMBOLS.length) {
    return SYMBOLS[pixel];
  }
  const code = EXTENDED_START + pixel - SYMBOLS.length;
  if (code >= EXTENDED_END) {
    throw new RangeError(`Palette is too large to store (pixel ${pixel})`);
  }
  return String.fromCharCode(code);
}

function symbolToPixel(symbol: string) {
  const code = symbol.charCodeAt(0);
  return code >= EXTENDED_START && code < EXTENDED_END
    ? code - EXTENDED_START + SYMBOLS.length
    : SYMBOLS.indexOf(symbol);
}

export function pixelsToRows(
  pixels: readonly number[],
  width: number,
  height: number,
  paletteLength: number,
) {
  if (pixels.length !== width * height) {
    throw new RangeError(
      `Expected ${width * height} pixels, got ${pixels.length}`,
    );
  }
  return Array.from({ length: height }, (_, y) => {
    let row = "";
    for (let x = 0; x < width; x++) {
      const pixel = pixels[x + y * width];
      assertPixel(pixel, paletteLength);
      row += pixelToSymbol(pixel);
    }
    return row;
  });
}

export function rowsToPixels(
  rows: unknown,
  width: number,
  height: number,
  paletteLength: number,
) {
  if (!Array.isArray(rows) || rows.length !== height) {
    throw new RangeError(`Expected ${height} pixel rows`);
  }
  const pixels = [];
  for (const row of rows) {
    if (typeof row !== "string" || row.length !== width) {
      throw new RangeError(`Expected pixel rows of ${width} symbols`);
    }
    for (let x = 0; x < width; x++) {
      const pixel = symbolToPixel(row[x]);
      if (pixel < 0 || pixel >= paletteLength) {
        throw new RangeError(`Sprite pixel "${row[x]}" has no palette entry`);
      }
      pixels.push(pixel);
    }
  }
  return pixels;
}

function parseColor(value: unknown) {
  if (typeof value !== "string" || !HEX_COLOR.test(value)) {
    throw new TypeError(`Invalid color: ${JSON.stringify(value)}`);
  }
  return hexToRgb(value);
}

export function encodePalette([, ...colors]: Palette): [null, ...string[]] {
  return [null, ...colors.map(rgbToHex)];
}

export function decodePalette(palette: unknown): Palette {
  if (!Array.isArray(palette) || palette.length < 2 || palette[0] !== null) {
    throw new TypeError("Palette must be null followed by colors");
  }
  return [null, ...palette.slice(1).map(parseColor)];
}

export function assertObject(
  value: unknown,
  name: string,
): asserts value is StoredRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${name} must be an object`);
  }
}

function assertDimensions(
  data: StoredRecord,
): asserts data is StoredRecord & { width: number; height: number } {
  const { width, height } = data;
  for (const size of [width, height]) {
    if (typeof size !== "number" || !Number.isInteger(size) || size < 1) {
      throw new RangeError(`Invalid sprite size: ${width} x ${height}`);
    }
  }
}

export function assertFrames(
  data: StoredRecord,
): asserts data is StoredRecord & { frames: unknown[] } {
  if (!Array.isArray(data.frames) || data.frames.length === 0) {
    throw new TypeError("Sprite must have at least one frame");
  }
}

export function serializeSprite(sprite: Sprite) {
  const { id, width, height, palette, frames } = sprite;
  return {
    formatVersion: FORMAT_VERSION,
    id,
    width,
    height,
    frameCount: frames.length,
    palette: encodePalette(palette),
    frames: frames.map((frame) => ({
      delay: clampStoredFrameDelayMs(frame.delay ?? DEFAULT_FRAME_DELAY_MS),
      rows: pixelsToRows(frame.pixels, width, height, palette.length),
    })),
  };
}

/**
 * v1 accepted pasted frames of any size. It drew them at the sprite's width and
 * clipped the rest, so do the same here.
 */
function fitV1Pixels(pixels: (number | null)[], size: number) {
  if (pixels.length === size) {
    return pixels;
  }
  console.warn(
    `[spriteCodec] Fitting v1 frame of ${pixels.length} pixels to ${size}.`,
  );
  return Array.from({ length: size }, (_, i) => pixels[i] ?? null);
}

function migrateV1(sprite: StoredSprite) {
  const { id, fps, width, height, frames } = sprite;
  const rgbFrames = frames.map((frame) => {
    assertObject(frame, "Frame");
    if (!Array.isArray(frame.pixels)) {
      throw new TypeError("Frame pixels must be an array");
    }
    return {
      delay: frame.delay,
      pixels: fitV1Pixels(
        frame.pixels.map((pixel: unknown) =>
          pixel === 0 ? null : parseColor(pixel),
        ),
        width * height,
      ),
    };
  });
  const palette = buildPaletteFromRgbFrames(rgbFrames);
  const slots = new Map(palette.map((rgb, i) => [rgb, i]));
  return {
    id,
    fps,
    width,
    height,
    frameCount: frames.length,
    palette,
    frames: rgbFrames.map(({ delay, pixels }) => ({
      delay,
      pixels: pixels.map((rgb) => slots.get(rgb)!),
    })),
  };
}

function decodeV2(sprite: StoredSprite) {
  const { id, width, height, frameCount, frames } = sprite;
  if (frameCount !== frames.length) {
    throw new RangeError(`Expected ${frameCount} frames, got ${frames.length}`);
  }
  const palette = decodePalette(sprite.palette);
  return {
    id,
    width,
    height,
    frameCount,
    palette,
    frames: frames.map((frame) => {
      assertObject(frame, "Frame");
      return {
        delay: frame.delay,
        pixels: rowsToPixels(frame.rows, width, height, palette.length),
      };
    }),
  };
}

/** Throws on anything it cannot read exactly. */
export function deserializeSprite(data: unknown): DecodedSprite {
  assertObject(data, "Sprite");
  const isV1 = data.formatVersion === undefined;
  if (!isV1 && data.formatVersion !== FORMAT_VERSION) {
    throw new RangeError(`Unknown sprite format: ${data.formatVersion}`);
  }
  assertDimensions(data);
  assertFrames(data);
  const sprite = isV1 ? migrateV1(data) : decodeV2(data);
  if (sprite.id != null && typeof sprite.id !== "string") {
    throw new TypeError("Sprite ID must be a string");
  }
  migrateSpriteTiming(sprite);
  return { ...sprite, id: sprite.id ?? undefined };
}

/** One frame with everything needed to paste it into another sprite. */
export function serializeFrame(sprite: Sprite, frameIndex: number) {
  const { width, height, palette, frames } = serializeSprite(sprite);
  return {
    formatVersion: FORMAT_VERSION,
    width,
    height,
    delay: frames[frameIndex].delay,
    palette,
    rows: frames[frameIndex].rows,
  };
}

export function deserializeFrame(data: unknown) {
  assertObject(data, "Frame");
  if (data.formatVersion !== FORMAT_VERSION) {
    throw new RangeError(`Unknown frame format: ${data.formatVersion}`);
  }
  assertDimensions(data);
  const { width, height, delay } = data;
  const palette = decodePalette(data.palette);
  return {
    width,
    height,
    delay: clampStoredFrameDelayMs(delay),
    palette,
    pixels: rowsToPixels(data.rows, width, height, palette.length),
  };
}
