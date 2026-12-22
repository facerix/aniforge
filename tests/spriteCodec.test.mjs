import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deserializeFrame,
  deserializeSprite,
  pixelsToRows,
  rowsToPixels,
  serializeFrame,
  serializeSprite,
} from "../dist/src/spriteCodec.js";

// Copied from verminslayer src/canvas/sprites.ts
const GOTREK_PALETTE = [
  null,
  "#1b1516",
  "#623422",
  "#a13d28",
  "#dd642f",
  "#ffab51",
  "#8c563a",
  "#b87551",
  "#e2a577",
  "#f9cb99",
];
const GOTREK_ROWS = [
  ".......4........",
  "......445.......",
  "......454.......",
  ".....4544.......",
  ".....4543.......",
  "....2444542.....",
  "...177487781....",
  "..17884889971...",
  "..1811711981....",
  "..1811718111....",
  "...13879831.....",
  "..1344324341....",
  ".1634455543661..",
  "..16344455261...",
  "...113444211....",
  ".....13311......",
];

const hex = (rgb) => "#" + rgb.toString(16).padStart(6, "0");

function v2(overrides = {}) {
  return {
    formatVersion: 2,
    id: "a",
    width: 2,
    height: 2,
    frameCount: 1,
    palette: [null, "#000000", "#ff0000"],
    frames: [{ delay: 83, rows: [".1", "2."] }],
    ...overrides,
  };
}

/** Build a v1 sprite from RGB frames, migrate it, and check every pixel. */
function assertMigrates(width, height, rgbFrames) {
  const sprite = deserializeSprite({
    id: "v1",
    width,
    height,
    frameCount: rgbFrames.length,
    frames: rgbFrames.map((pixels) => ({
      delay: 50,
      pixels: pixels.map((p) => (p === null ? 0 : hex(p))),
    })),
  });
  // Through storage and back, so symbol limits are exercised as well.
  const stored = deserializeSprite(
    JSON.parse(JSON.stringify(serializeSprite(sprite))),
  );
  for (const result of [sprite, stored]) {
    assert.deepEqual(
      result.frames.map((f) => f.pixels.map((p) => result.palette[p])),
      rgbFrames,
    );
  }
  return sprite;
}

test("symbols follow verminslayer, then a-z, then U+0100", () => {
  const pixels = [0, 1, 9, 10, 35, 36, 61, 62, 63];
  assert.deepEqual(pixelsToRows(pixels, 9, 1, 64), [".19AZaz\u0100\u0101"]);
  assert.deepEqual(rowsToPixels([".19AZaz\u0100\u0101"], 9, 1, 64), pixels);
});

test("running out of symbols throws", () => {
  assert.throws(() => pixelsToRows([60000], 1, 1, 60001), RangeError);
});

test("pixelsToRows throws on wrong size and invalid pixels", () => {
  assert.throws(() => pixelsToRows([0, 0, 0], 2, 2, 2), RangeError);
  for (const bad of [null, undefined, -1, 2, 0.5]) {
    assert.throws(() => pixelsToRows([bad], 1, 1, 2), RangeError);
  }
});

test("v1 migration keeps black distinct from transparent", () => {
  const sprite = assertMigrates(2, 2, [[null, 0x000000, 0xff0000, null]]);
  assert.deepEqual(sprite.frames[0].pixels, [0, 1, 2, 0]);
  assert.equal(sprite.palette.length, 33);
});

for (const count of [40, 70, 300]) {
  test(`v1 migration is exact with ${count} colors`, () => {
    const colors = Array.from({ length: count }, (_, i) => i * 0x0101);
    const sprite = assertMigrates(count, 1, [colors, colors.toReversed()]);
    assert.equal(sprite.palette.length, count + 1);
  });
}

test("v1 migration converts legacy fps", () => {
  const sprite = deserializeSprite({
    id: "x",
    width: 1,
    height: 1,
    fps: 10,
    frames: [{ pixels: [0] }],
  });
  assert.equal(sprite.frames[0].delay, 100);
  assert.equal("fps" in sprite, false);
});

test("v1 migration fits mis-sized frames, which v1 paste could create", () => {
  const sprite = deserializeSprite({
    id: "x",
    width: 2,
    height: 1,
    frames: [
      { delay: 1, pixels: ["#ff0000", 0, "#00ff00", "#00ff00"] },
      { delay: 1, pixels: ["#ff0000"] },
    ],
  });
  assert.deepEqual(
    sprite.frames.map((f) => f.pixels),
    [
      [1, 0],
      [1, 0],
    ],
  );
  assert.equal(sprite.frameCount, 2);
});

test("v1 migration throws on unreadable pixels", () => {
  for (const bad of [null, "red", "#12", 5]) {
    assert.throws(() =>
      deserializeSprite({
        id: "x",
        width: 1,
        height: 1,
        frames: [{ pixels: [bad] }],
      }),
    );
  }
});

test("v2 round trip", () => {
  assert.deepEqual(serializeSprite(deserializeSprite(v2())), v2());
});

test("v2 decodes to indexes and packed colors", () => {
  const sprite = deserializeSprite(v2());
  assert.deepEqual(sprite.palette, [null, 0x000000, 0xff0000]);
  assert.deepEqual(sprite.frames, [{ delay: 83, pixels: [0, 1, 2, 0] }]);
});

const BAD_V2 = {
  "unknown version": { formatVersion: 3 },
  "null version": { formatVersion: null },
  "bad symbol": { frames: [{ delay: 1, rows: [".?", ".."] }] },
  "symbol outside palette": { frames: [{ delay: 1, rows: [".3", ".."] }] },
  "short row": { frames: [{ delay: 1, rows: [".", ".."] }] },
  "missing row": { frames: [{ delay: 1, rows: [".."] }] },
  "missing rows": { frames: [{ delay: 1 }] },
  "no frames": { frames: [], frameCount: 0 },
  "wrong frame count": { frameCount: 2 },
  "bad width": { width: 0 },
  "missing palette": { palette: undefined },
  "palette without null": { palette: ["#000000", "#000000", "#ff0000"] },
  "palette without colors": {
    palette: [null],
    frames: [{ delay: 1, rows: ["..", ".."] }],
  },
  "bad palette color": { palette: [null, "#000", "#ff0000"] },
  "null palette color": { palette: [null, "#000000", null] },
};
for (const [name, overrides] of Object.entries(BAD_V2)) {
  test(`v2 throws: ${name}`, () => {
    assert.throws(() => deserializeSprite(v2(overrides)));
  });
}

test("non-object sprites throw", () => {
  for (const bad of [null, [], "x", 1]) {
    assert.throws(() => deserializeSprite(bad));
  }
});

test("verminslayer sprite re-encodes to identical palette and rows", () => {
  const sprite = deserializeSprite(
    v2({
      width: 16,
      height: 16,
      palette: GOTREK_PALETTE,
      frames: [{ delay: 83, rows: GOTREK_ROWS }],
    }),
  );
  const encoded = serializeSprite(sprite);
  assert.deepEqual(encoded.palette, GOTREK_PALETTE);
  assert.deepEqual(encoded.frames[0].rows, GOTREK_ROWS);
});

test("copied frame carries its size, delay, palette, and rows", () => {
  const sprite = deserializeSprite(v2());
  const copied = serializeFrame(sprite, 0);
  assert.deepEqual(copied, {
    formatVersion: 2,
    width: 2,
    height: 2,
    delay: 83,
    palette: [null, "#000000", "#ff0000"],
    rows: [".1", "2."],
  });
  assert.deepEqual(deserializeFrame(copied), {
    width: 2,
    height: 2,
    delay: 83,
    palette: [null, 0x000000, 0xff0000],
    pixels: [0, 1, 2, 0],
  });
});

test("deserializeFrame throws on anything but a v2 frame", () => {
  const good = serializeFrame(deserializeSprite(v2()), 0);
  assert.throws(() => deserializeFrame(null));
  assert.throws(() => deserializeFrame({ delay: 83, pixels: [null, 0] }));
  assert.throws(() => deserializeFrame({ ...good, rows: [".1"] }));
});
