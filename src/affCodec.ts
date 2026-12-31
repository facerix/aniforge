import { clampStoredFrameDelayMs } from "./frameTiming.js";
import { assertPixel } from "./palette.js";
import {
  assertFrames,
  assertObject,
  COMPACT_PALETTE_LENGTH,
  decodePalette,
  encodePalette,
  pixelsToRows,
  rowsToPixels,
} from "./spriteCodec.js";

import type { Sprite, SpriteSnapshot } from "./spriteTypes.js";

const FORMAT = "aff";
const VERSION = 1;

function assertDimensions(sprite: {
  width?: unknown;
  height?: unknown;
}): asserts sprite is { width: number; height: number } {
  const { width, height } = sprite;
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    !Number.isSafeInteger(width * height)
  ) {
    throw new RangeError("Invalid AFF sprite dimensions.");
  }
}

function readDelayMs(value: unknown) {
  if (typeof value !== "number" || value !== clampStoredFrameDelayMs(value)) {
    throw new RangeError("AFF delayMs must be an integer from 1 to 3600000.");
  }
  return value;
}

function indicesToPixels(
  indices: unknown,
  width: number,
  height: number,
  paletteLength: number,
) {
  if (!Array.isArray(indices) || indices.length !== height) {
    throw new RangeError(`Expected ${height} AFF index rows.`);
  }
  const pixels: number[] = [];
  for (const row of indices) {
    if (!Array.isArray(row) || row.length !== width) {
      throw new RangeError(`Expected ${width} AFF indices per row.`);
    }
    for (const index of row) {
      if (typeof index !== "number") {
        throw new TypeError("An AFF pixel must be an integer palette entry.");
      }
      assertPixel(index, paletteLength);
      pixels.push(index);
    }
  }
  return pixels;
}

function pixelsToIndices(
  pixels: readonly number[],
  width: number,
  height: number,
  paletteLength: number,
) {
  if (pixels.length !== width * height) {
    throw new RangeError(
      `Expected ${width * height} pixels, got ${pixels.length}.`,
    );
  }
  for (const pixel of pixels) {
    assertPixel(pixel, paletteLength);
  }
  return Array.from({ length: height }, (_, y) =>
    pixels.slice(y * width, (y + 1) * width),
  );
}

/** Write one pixel row per line in either encoding. */
export function serializeAff(sprite: SpriteSnapshot) {
  assertDimensions(sprite);
  const { width, height, palette, frames } = sprite;
  if (frames.length === 0) {
    throw new TypeError("AFF sprite must have at least one frame.");
  }
  const compact = palette.length <= COMPACT_PALETTE_LENGTH;
  const encodedFrames = frames.map(({ delay, pixels }) => {
    const delayMs = readDelayMs(delay);
    const rowKey = compact ? "rows" : "indices";
    const rows = compact
      ? pixelsToRows(pixels, width, height, palette.length)
      : pixelsToIndices(pixels, width, height, palette.length);
    const lines = rows.map(
      (row) => `        ${JSON.stringify(row).replaceAll(",", ", ")}`,
    );
    return [
      "    {",
      `      "delayMs": ${delayMs},`,
      `      "${rowKey}": [`,
      lines.join(",\n"),
      "      ]",
      "    }",
    ].join("\n");
  });
  return [
    "{",
    `  "format": "${FORMAT}",`,
    `  "version": ${VERSION},`,
    `  "width": ${width},`,
    `  "height": ${height},`,
    `  "palette": ${JSON.stringify(encodePalette(palette)).replaceAll(",", ", ")},`,
    '  "frames": [',
    encodedFrames.join(",\n"),
    "  ]",
    "}",
    "",
  ].join("\n");
}

function parseAffJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new SyntaxError("Invalid JSON in AFF file.", { cause: error });
  }
}

export function deserializeAff(text: string): Omit<Sprite, "id"> {
  return decodeAff(parseAffJson(text));
}

function decodeAff(data: unknown): Omit<Sprite, "id"> {
  assertObject(data, "AFF sprite");
  if (data.format !== FORMAT) {
    throw new TypeError('Expected AFF format marker "aff".');
  }
  if (data.version !== VERSION) {
    throw new RangeError(
      `Unsupported AFF version. AniForge supports version ${VERSION}.`,
    );
  }
  assertDimensions(data);
  assertFrames(data);
  const { width, height, frames } = data;
  const palette = decodePalette(data.palette);
  const compactPaletteLength = Math.min(palette.length, COMPACT_PALETTE_LENGTH);
  return {
    width,
    height,
    palette,
    frameCount: frames.length,
    frames: frames.map((frame) => {
      assertObject(frame, "AFF frame");
      const delay = readDelayMs(frame.delayMs);
      const hasRows = Object.hasOwn(frame, "rows");
      const hasIndices = Object.hasOwn(frame, "indices");
      if (hasRows === hasIndices) {
        throw new TypeError(
          'Each AFF frame must contain exactly one of "rows" and "indices".',
        );
      }
      const pixels = hasRows
        ? rowsToPixels(frame.rows, width, height, compactPaletteLength)
        : indicesToPixels(frame.indices, width, height, palette.length);
      return { delay, pixels };
    }),
  };
}

function readAffText(bytes: ArrayBuffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    throw new TypeError("AFF files must use UTF-8 text.", { cause: error });
  }
}

export async function importAffFromFile(file: File) {
  return deserializeAff(readAffText(await file.arrayBuffer()));
}

/** Probe for an AFF marker while preserving errors for recognized AFF files. */
export function tryImportAff(bytes: ArrayBuffer, expectAff: boolean) {
  let data: unknown;
  try {
    data = parseAffJson(readAffText(bytes));
  } catch (error) {
    if (expectAff) throw error;
    return undefined;
  }
  if (
    expectAff ||
    (data &&
      typeof data === "object" &&
      "format" in data &&
      data.format === FORMAT)
  ) {
    return decodeAff(data);
  }
  return undefined;
}
