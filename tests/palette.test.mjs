import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildPaletteFromRgbFrames,
  colorHex,
  DEFAULT_PALETTE,
  remapPixels,
  toGifColorTable,
  TRANSPARENT,
  pixelsToRgba,
} from "../dist/src/palette.js";

test("default palette is transparent plus 32 distinct colors", () => {
  assert.equal(TRANSPARENT, 0);
  assert.equal(DEFAULT_PALETTE.length, 33);
  assert.equal(DEFAULT_PALETTE[0], null);
  assert.equal(new Set(DEFAULT_PALETTE).size, 33);
});

test("colorHex looks up colors, including black", () => {
  assert.equal(colorHex([null, 0x000000, 0x00ff80], 1), "#000000");
  assert.equal(colorHex([null, 0x000000, 0x00ff80], 2), "#00ff80");
});

test("colorHex throws for transparent, out of range, and non-indexes", () => {
  for (const bad of [0, 2, -1, 1.5, null, undefined, "1"]) {
    assert.throws(() => colorHex([null, 0x123456], bad), RangeError);
  }
});

test("buildPaletteFromRgbFrames puts used colors first, then unused DB32", () => {
  const db32Color = DEFAULT_PALETTE[5];
  const palette = buildPaletteFromRgbFrames([
    { pixels: [null, 0x123456, db32Color] },
    { pixels: [0x123456, 0x000000, 0xabcdef] },
  ]);
  assert.deepEqual(palette.slice(0, 5), [
    null,
    0x123456,
    db32Color,
    0x000000,
    0xabcdef,
  ]);
  assert.equal(palette.length, 33);
  assert.equal(new Set(palette).size, 33);
});

test("buildPaletteFromRgbFrames gives one slot per color above 32", () => {
  const pixels = Array.from({ length: 40 }, (_, i) => i * 1000);
  const palette = buildPaletteFromRgbFrames([{ pixels }]);
  assert.deepEqual(palette, [null, ...pixels]);
});

test("remapPixels matches exact colors and keeps transparency", () => {
  assert.deepEqual(
    remapPixels([0, 1, 2, 1], [null, 0xff0000, 0], [null, 0, 0xff0000]),
    { pixels: [0, 2, 1, 2], approximated: 0 },
  );
});

test("remapPixels uses nearest color and counts distinct approximations", () => {
  const from = [null, 0xfe0000, 0x0000f0, 0x00ff00];
  const to = [null, 0x0000ff, 0xff0000, 0x00ff00];
  assert.deepEqual(remapPixels([1, 1, 2, 3, 0], from, to), {
    pixels: [2, 2, 1, 3, 0],
    approximated: 2,
  });
});

test("remapPixels keeps the slot when duplicate colors exist", () => {
  const palette = [null, 0xff0000, 0xff0000];
  assert.deepEqual(remapPixels([2, 1], palette, palette).pixels, [2, 1]);
});

test("remapPixels throws on a pixel outside the source palette", () => {
  assert.throws(() => remapPixels([2], [null, 0], [null, 0]), RangeError);
});

test("toGifColorTable has a transparent entry 0 and exact colors", () => {
  const table = toGifColorTable([null, 0x1b1516, 0xffab51]);
  assert.equal(table.length, 3);
  assert.equal(table[0].length, 3);
  assert.deepEqual(table.slice(1), [
    [0x1b, 0x15, 0x16],
    [0xff, 0xab, 0x51],
  ]);
});

test("pixelsToRgba is opaque color, with transparent as zero alpha", () => {
  const rgba = pixelsToRgba([null, 0x000000, 0x123456], [0, 1, 2]);
  assert.deepEqual([...rgba], [0, 0, 0, 0, 0, 0, 0, 255, 18, 52, 86, 255]);
});

test("pixelsToRgba throws on a pixel outside the palette", () => {
  assert.throws(() => pixelsToRgba([null, 0], [2]), RangeError);
});
