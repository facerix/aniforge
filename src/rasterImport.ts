import {
  clampStoredFrameDelayMs,
  DEFAULT_FRAME_DELAY_MS,
} from "./frameTiming.js";
import { buildPaletteFromRgbFrames } from "./palette.js";
import type { Sprite } from "./spriteTypes.js";

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const MAX_SPRITE_DIMENSION = 256;
const MAX_SOURCE_PIXELS = 4096 * 4096;
const MAX_FRAMES = 256;
const ALPHA_CUT = 128;
const DEFAULT_GIF_DELAY_MS = 100;

type Size = { width: number; height: number };
type Rect = Size & { left: number; top: number };
type Rgb = readonly [number, number, number];
type Rgba = Uint8Array | Uint8ClampedArray;
type Disposal = "keep" | "background" | "previous";

interface FramePatch {
  rect: Rect;
  rgba: Rgba;
  delay: number;
  blend: "source" | "over";
  disposal: Disposal;
  background?: Rgb;
}

interface Raster extends Size {
  format: "PNG" | "APNG" | "GIF";
  frames: Iterable<FramePatch>;
  background?: Rgb;
}

function checkSize(width: number, height: number, format: string) {
  if (!width || !height) throw new Error(`Invalid ${format} dimensions.`);
  if (width * height > MAX_SOURCE_PIXELS) {
    throw new Error(
      `${format} is too large to decode. Reduce its dimensions first.`,
    );
  }
}

function checkFrameCount(count: number, format: string) {
  if (!count) throw new Error(`${format} has no frames.`);
  if (count > MAX_FRAMES) {
    throw new Error(
      `${format} has ${count} frames. Import supports up to ${MAX_FRAMES}.`,
    );
  }
}

function checkFrameRect(rect: Rect, canvas: Size, format: string) {
  if (
    !rect.width ||
    !rect.height ||
    rect.left + rect.width > canvas.width ||
    rect.top + rect.height > canvas.height
  ) {
    throw new Error(`Invalid ${format} frame dimensions.`);
  }
}

function readPngInfo(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder();
  const chunkType = (offset: number) =>
    decoder.decode(bytes.subarray(offset + 4, offset + 8));
  const header = PNG_SIGNATURE.length;
  if (
    bytes.length < header + 25 ||
    view.getUint32(header) !== 13 ||
    chunkType(header) !== "IHDR"
  ) {
    throw new Error("Invalid PNG header.");
  }

  const width = view.getUint32(header + 8);
  const height = view.getUint32(header + 12);
  checkSize(width, height, "PNG");

  let hasImageData = false;
  let frames = 0;
  let frameControls = 0;
  let defaultIsFrame = false;
  let patchPixels = 0;
  for (let offset = header + 25; offset + 12 <= bytes.length; ) {
    const length = view.getUint32(offset);
    const next = offset + length + 12;
    if (next > bytes.length) break;

    const type = chunkType(offset);
    const data = offset + 8;
    if (type === "acTL") {
      if (length !== 8 || frames || hasImageData)
        throw new Error("Invalid APNG animation control.");
      frames = view.getUint32(data);
      checkFrameCount(frames, "APNG");
    } else if (type === "fcTL") {
      if (!frames || length !== 26 || ++frameControls > frames) {
        throw new Error("Invalid APNG frame control.");
      }
      const rect = {
        width: view.getUint32(data + 4),
        height: view.getUint32(data + 8),
        left: view.getUint32(data + 12),
        top: view.getUint32(data + 16),
      };
      checkFrameRect(rect, { width, height }, "APNG");
      if (!hasImageData) {
        if (
          frameControls !== 1 ||
          rect.width !== width ||
          rect.height !== height
        ) {
          throw new Error("Invalid APNG default frame.");
        }
        defaultIsFrame = true;
      }
      if (bytes[data + 24] > 2 || bytes[data + 25] > 1) {
        throw new Error("Invalid APNG frame operation.");
      }
      // UPNG decompresses all APNG patches before returning them.
      patchPixels += rect.width * rect.height;
      if (patchPixels > MAX_SOURCE_PIXELS * 2) {
        throw new Error(
          "APNG frames are too large to decode. Reduce their dimensions first.",
        );
      }
    } else if (
      type === "fdAT" &&
      (!frameControls || length < 4 || !hasImageData)
    ) {
      throw new Error("Invalid APNG frame data.");
    } else if (type === "IDAT" && length > 0) {
      hasImageData = true;
    } else if (type === "IEND" && length === 0 && hasImageData) {
      if (frames !== frameControls)
        throw new Error("Invalid APNG frame count.");
      return { width, height, frames, defaultIsFrame };
    }
    offset = next;
  }
  throw new Error("Invalid PNG: incomplete image data.");
}

async function decodePng(buffer: ArrayBuffer): Promise<Raster> {
  const { width, height, frames, defaultIsFrame } = readPngInfo(buffer);
  const { default: UPNG } = await import("../vendor/upng-js.js");
  const format = frames ? "APNG" : "PNG";
  try {
    const decoded = UPNG.decode(buffer);
    if (!decoded.data || decoded.frames.length !== frames)
      throw new Error("Missing image data");
    if (frames) {
      return {
        width,
        height,
        format,
        frames: (function* () {
          for (const [index, frame] of decoded.frames.entries()) {
            const { x: left, y: top, width, height } = frame.rect;
            const data =
              index === 0 && defaultIsFrame ? decoded.data : frame.data;
            if (!data) throw new Error("Invalid APNG: missing frame data.");
            // Decode the rectangle only. Compositing must preserve the canvas
            // as it was just before this frame, including earlier disposal.
            yield {
              rect: { left, top, width, height },
              rgba: UPNG.toRGBA8.decodeImage(data, width, height, decoded),
              delay: clampStoredFrameDelayMs(frame.delay),
              blend: frame.blend === 0 ? "source" : "over",
              disposal: (["keep", "background", "previous"] as const)[
                frame.dispose
              ],
            };
          }
        })(),
      };
    }

    const [pixels] = UPNG.toRGBA8(decoded);
    return {
      width,
      height,
      format,
      frames: [
        {
          rect: { left: 0, top: 0, width, height },
          rgba: new Uint8Array(pixels),
          delay: DEFAULT_FRAME_DELAY_MS,
          blend: "source",
          disposal: "keep",
        },
      ],
    };
  } catch (cause) {
    throw new Error(`Invalid ${format}: could not decode image data.`, {
      cause,
    });
  }
}

async function decodeGif(buffer: ArrayBuffer): Promise<Raster> {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 14 || bytes.at(-1) !== 0x3b)
    throw new Error("Invalid GIF: incomplete image data.");
  const { parseGIF, decompressFrame } = await import("../vendor/gifuct-js.js");
  const parsed = parseGIF(buffer);
  const { width, height, backgroundColorIndex } = parsed.lsd;
  checkSize(width, height, "GIF");
  const background = parsed.gct?.[backgroundColorIndex];
  const frames = [];
  let control: (typeof parsed.frames)[number]["gce"];
  for (const block of parsed.frames) {
    if (block.gce) control = block.gce;
    if (block.image) {
      const rect = block.image.descriptor;
      checkFrameRect(rect, { width, height }, "GIF");
      if (!(rect.lct.exists ? block.image.lct : parsed.gct)?.length) {
        throw new Error("Invalid GIF: missing color table.");
      }
      frames.push({ image: block.image, gce: control });
      control = undefined;
    }
    // A Graphic Control Extension applies to one graphic rendering block.
    // A comment/application block can intervene; plain text consumes it.
    if (block.text) control = undefined;
  }
  checkFrameCount(frames.length, "GIF");
  return {
    width,
    height,
    format: "GIF",
    background: frames[0].gce?.extras.transparentColorGiven
      ? undefined
      : background,
    frames: (function* () {
      for (const frame of frames) {
        const { gce } = frame;
        const transparentIndex = gce?.extras.transparentColorGiven
          ? gce.transparentColorIndex
          : undefined;
        const disposal = gce?.extras.disposal;
        yield {
          rect: frame.image.descriptor,
          rgba: decompressFrame(frame, parsed.gct, true).patch,
          delay: gce
            ? clampStoredFrameDelayMs(gce.delay * 10)
            : DEFAULT_GIF_DELAY_MS,
          blend: "over",
          disposal:
            disposal === 2
              ? "background"
              : disposal === 3
                ? "previous"
                : "keep",
          background:
            transparentIndex === backgroundColorIndex ? undefined : background,
        };
      }
    })(),
  };
}

function blendPixel(
  target: Uint8Array,
  to: number,
  source: Rgba,
  from: number,
  over: boolean,
) {
  const alpha = source[from + 3];
  if (over && alpha === 0) return;
  if (!over || alpha === 255) {
    target.set(source.subarray(from, from + 4), to);
    return;
  }
  const background = (target[to + 3] * (255 - alpha)) / 255;
  const combined = alpha + background;
  for (let channel = 0; channel < 3; channel++) {
    target[to + channel] = Math.round(
      (source[from + channel] * alpha + target[to + channel] * background) /
        combined,
    );
  }
  target[to + 3] = Math.round(combined);
}

function readRgbFrame(canvas: Uint8Array, delay: number) {
  const pixels = new Array<number | null>(canvas.length / 4);
  for (let i = 0; i < pixels.length; i++) {
    const at = i * 4;
    pixels[i] =
      canvas[at + 3] < ALPHA_CUT
        ? null
        : (canvas[at] << 16) | (canvas[at + 1] << 8) | canvas[at + 2];
  }
  return { pixels, delay };
}

function compositeFrames(raster: Raster, width: number, height: number) {
  // Nearest-neighbor sampling lets us compose only the pixels the sprite uses.
  const canvas = new Uint8Array(width * height * 4);
  if (raster.background) {
    const fill = [...raster.background, 255];
    for (let i = 0; i < canvas.length; i += 4) canvas.set(fill, i);
  }

  const frames = [];
  for (const {
    rect,
    rgba,
    delay,
    blend,
    disposal,
    background,
  } of raster.frames) {
    if (rgba.length !== rect.width * rect.height * 4) {
      throw new Error(
        `Invalid ${raster.format}: unexpected decoded pixel count.`,
      );
    }
    const x0 = Math.ceil((rect.left * width) / raster.width);
    const x1 = Math.ceil(((rect.left + rect.width) * width) / raster.width);
    const y0 = Math.ceil((rect.top * height) / raster.height);
    const y1 = Math.ceil(((rect.top + rect.height) * height) / raster.height);
    const previous = disposal === "previous" ? canvas.slice() : undefined;
    for (let y = y0; y < y1; y++) {
      const sourceY = Math.floor((y * raster.height) / height) - rect.top;
      for (let x = x0; x < x1; x++) {
        const sourceX = Math.floor((x * raster.width) / width) - rect.left;
        const from = (sourceY * rect.width + sourceX) * 4;
        blendPixel(canvas, (y * width + x) * 4, rgba, from, blend === "over");
      }
    }
    frames.push(readRgbFrame(canvas, delay));

    if (previous) {
      canvas.set(previous);
    } else if (disposal === "background") {
      const fill = background ? [...background, 255] : [0, 0, 0, 0];
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) canvas.set(fill, (y * width + x) * 4);
      }
    }
  }
  return frames;
}

/** Decode and fit a PNG, APNG or GIF to the editor, with one palette for all frames. */
export async function importRasterFromFile(file: File) {
  const raster = await tryImportRaster(await file.arrayBuffer());
  if (!raster) throw new Error("Choose a PNG or GIF image to import.");
  return raster;
}

/** Return undefined only when the file has no supported raster signature. */
export async function tryImportRaster(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const isPng = PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);
  const signature = new TextDecoder().decode(bytes.subarray(0, 6));
  const isGif = signature === "GIF87a" || signature === "GIF89a";
  if (!isPng && !isGif) return undefined;
  const raster = isPng ? await decodePng(buffer) : await decodeGif(buffer);
  const { format, width: sourceWidth, height: sourceHeight } = raster;
  const ratio = Math.min(
    1,
    MAX_SPRITE_DIMENSION / Math.max(sourceWidth, sourceHeight),
  );
  const width = Math.max(1, Math.round(sourceWidth * ratio));
  const height = Math.max(1, Math.round(sourceHeight * ratio));
  const frames = compositeFrames(raster, width, height);
  const palette = buildPaletteFromRgbFrames(frames);
  const slots = new Map(palette.map((rgb, index) => [rgb, index]));
  const sprite: Omit<Sprite, "id"> = {
    width,
    height,
    frameCount: frames.length,
    palette,
    frames: frames.map(({ delay, pixels }) => ({
      delay,
      pixels: pixels.map((rgb) => slots.get(rgb)!),
    })),
  };
  return {
    sprite,
    format,
    userMessage:
      ratio < 1
        ? `Scaled from ${sourceWidth}×${sourceHeight} to ${width}×${height}.`
        : undefined,
  };
}
