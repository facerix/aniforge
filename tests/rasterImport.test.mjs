import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { DEFAULT_FRAME_DELAY_MS } from "../dist/src/frameTiming.js";
import { importRasterFromFile } from "../dist/src/rasterImport.js";
import { importSpriteFromFile } from "../dist/src/spriteImport.js";

const uint32 = (n) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(n);
  return bytes;
};

function chunk(type, data = Buffer.alloc(0)) {
  const body = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([uint32(data.length), body, uint32(crc32(body))]);
}

function png(
  width,
  height,
  colorType,
  imageData,
  extraChunks = [],
  afterData = [],
) {
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk(
      "IHDR",
      Buffer.concat([
        uint32(width),
        uint32(height),
        Buffer.of(8, colorType, 0, 0, 0),
      ]),
    ),
    ...extraChunks,
    chunk("IDAT", deflateSync(imageData)),
    ...afterData,
    chunk("IEND"),
  ]);
}

test("PNG import builds one indexed frame and distinguishes opaque black from transparency", async () => {
  const image = png(
    5,
    1,
    6,
    // Filter byte, opaque black, hidden red, half-alpha green, faint blue, black again.
    Buffer.of(
      0,
      0,
      0,
      0,
      255,
      255,
      0,
      0,
      0,
      0,
      255,
      0,
      128,
      0,
      0,
      255,
      127,
      0,
      0,
      0,
      255,
    ),
  );
  const { sprite, format, userMessage } = await importSpriteFromFile(
    new File([image], "image"),
  );
  assert.equal(format, "PNG");
  assert.equal(userMessage, undefined);
  assert.equal(sprite.width, 5);
  assert.equal(sprite.height, 1);
  assert.equal(sprite.frameCount, 1);
  assert.deepEqual(sprite.palette.slice(0, 3), [null, 0, 0x00ff00]);
  assert.deepEqual(sprite.frames, [
    { delay: DEFAULT_FRAME_DELAY_MS, pixels: [1, 0, 2, 0, 1] },
  ]);
});

test("PNG import handles indexed PNG files with a transparent palette entry", async () => {
  const image = png(2, 1, 3, Buffer.of(0, 1, 0), [
    chunk("PLTE", Buffer.of(255, 0, 0, 0, 0, 255)),
    chunk("tRNS", Buffer.of(0)),
  ]);
  const { sprite } = await importRasterFromFile(
    new File([image], "indexed.png"),
  );
  assert.deepEqual(sprite.palette.slice(0, 2), [null, 0x0000ff]);
  assert.deepEqual(sprite.frames[0].pixels, [1, 0]);
});

test("PNG import fits oversized images proportionally with nearest-neighbor sampling", async () => {
  const width = 512;
  const rows = Buffer.alloc((1 + width * 4) * 2);
  for (let x = 0; x < width; x++) {
    rows.set(x % 2 === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255], 1 + x * 4);
  }
  const image = png(width, 2, 6, rows);
  const { sprite, userMessage } = await importRasterFromFile(
    new File([image], "wide.png"),
  );
  assert.equal(sprite.width, 256);
  assert.equal(sprite.height, 1);
  assert.equal(sprite.palette[1], 0xff0000);
  assert.deepEqual(sprite.frames[0].pixels, Array(256).fill(1));
  assert.equal(userMessage, "Scaled from 512×2 to 256×1.");
});

test("PNG import rejects an incomplete PNG and an oversized source before decoding", async () => {
  const image = png(1, 1, 6, Buffer.of(0, 255, 0, 0, 255));
  await assert.rejects(
    importRasterFromFile(new File([image.subarray(0, -1)], "truncated.png")),
    /Invalid PNG/,
  );
  const oversized = png(4096, 4097, 6, Buffer.of(0));
  await assert.rejects(
    importRasterFromFile(new File([oversized], "oversized.png")),
    /PNG is too large to decode/,
  );
});

const red = [255, 0, 0, 255];
const green = [0, 255, 0, 255];
const blue = [0, 0, 255, 255];
const transparent = [0, 0, 0, 0];

const animationControl = (frameCount) =>
  chunk("acTL", Buffer.concat([uint32(frameCount), uint32(0)]));

function frameControl(sequence, width, x, delay, dispose = 0, blend = 0) {
  return chunk(
    "fcTL",
    Buffer.concat([
      uint32(sequence),
      uint32(width),
      uint32(1),
      uint32(x),
      uint32(0),
      Buffer.of(0, delay, 0, 100, dispose, blend),
    ]),
  );
}

const frameData = (sequence, ...rgba) =>
  chunk(
    "fdAT",
    Buffer.concat([uint32(sequence), deflateSync(Buffer.of(0, ...rgba))]),
  );

const colorsOf = ({ palette, frames }) =>
  frames.map(({ pixels }) => pixels.map((index) => palette[index]));

test("APNG restore-to-previous preserves the state after the preceding frame was cleared", async () => {
  const image = png(
    2,
    1,
    6,
    Buffer.of(0, ...red, ...red),
    [animationControl(3), frameControl(0, 2, 0, 9, 1)],
    [
      frameControl(1, 1, 0, 13, 2),
      frameData(2, ...green),
      frameControl(3, 1, 1, 18),
      frameData(4, ...blue),
    ],
  );
  const { sprite, format } = await importRasterFromFile(
    new File([image], "animation.png"),
  );
  assert.equal(format, "APNG");
  assert.deepEqual(
    sprite.frames.map((frame) => frame.delay),
    [90, 130, 180],
  );
  assert.deepEqual(sprite.palette.slice(0, 4), [
    null,
    0xff0000,
    0x00ff00,
    0x0000ff,
  ]);
  assert.deepEqual(
    sprite.frames.map((frame) => frame.pixels),
    [
      [1, 1],
      [2, 0],
      [0, 3],
    ],
  );
});

test("APNG excludes a separate poster and composites over before reducing alpha", async () => {
  const image = png(
    2,
    1,
    6,
    Buffer.of(0, ...blue, ...blue),
    [animationControl(3)],
    [
      frameControl(0, 1, 1, 8),
      frameData(1, ...red),
      frameControl(2, 1, 1, 9, 0, 1),
      frameData(3, 0, 255, 0, 128),
      frameControl(4, 1, 1, 10),
      frameData(5, ...transparent),
    ],
  );
  const { sprite } = await importRasterFromFile(
    new File([image], "poster.apng"),
  );
  assert.deepEqual(colorsOf(sprite), [
    [null, 0xff0000],
    [null, 0x7f8000],
    [null, null],
  ]);
});

function gif(...blocks) {
  return Buffer.concat([
    Buffer.from("GIF89a"),
    Buffer.of(2, 0, 1, 0, 0x80, 0, 0, 0, 255, 0, 255, 0, 0),
    ...blocks,
    Buffer.of(0x3b),
  ]);
}

const graphicControl = (delay, disposal, transparentIndex) =>
  Buffer.of(
    0x21,
    0xf9,
    4,
    (disposal << 2) | Number(transparentIndex !== undefined),
    delay,
    0,
    transparentIndex ?? 0,
    0,
  );

// One-pixel image with LZW codes for clear, the color index, then end-of-data.
const gifPixel = (x, index) =>
  Buffer.of(0x2c, x, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44 | (index << 3), 1, 0);

test("GIF Graphic Control applies once and cannot leak transparency or delay to the next frame", async () => {
  const image = gif(
    graphicControl(7, 1, 0),
    gifPixel(0, 1),
    gifPixel(0, 0),
    graphicControl(13, 1, 0),
    Buffer.of(0x21, 0xfe, 1, 0x41, 0),
    gifPixel(1, 0),
  );
  const { sprite, format } = await importRasterFromFile(
    new File([image], "renamed.png"),
  );
  assert.equal(format, "GIF");
  assert.deepEqual(
    sprite.frames.map((frame) => frame.delay),
    [70, 100, 130],
  );
  assert.deepEqual(colorsOf(sprite), [
    [0xff0000, null],
    [0x00ff00, null],
    [0x00ff00, null],
  ]);
});

test("GIF restores transparent areas after a frame with a transparent background index", async () => {
  const image = gif(
    graphicControl(7, 2, 0),
    gifPixel(0, 1),
    graphicControl(13, 1, 0),
    gifPixel(1, 1),
  );
  const { sprite } = await importRasterFromFile(
    new File([image], "dispose.gif"),
  );
  assert.deepEqual(colorsOf(sprite), [
    [0xff0000, null],
    [null, 0xff0000],
  ]);
});

test("the raster importer rejects unsupported files by signature", async () => {
  await assert.rejects(
    importRasterFromFile(new File(["not a PNG or GIF"], "renamed.png")),
    /Choose a PNG or GIF/,
  );
});
