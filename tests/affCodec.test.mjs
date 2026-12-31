import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  deserializeAff,
  importAffFromFile,
  serializeAff,
} from "../dist/src/affCodec.js";
import { importSpriteFromFile } from "../dist/src/spriteImport.js";

test("the sprite picker allows both AFF files and older JSON-suffixed downloads", () => {
  const html = readFileSync(
    new URL("../dist/index.html", import.meta.url),
    "utf8",
  );
  const input = html.match(/<input\b[^>]*\bid="sprite-file"[^>]*>/)?.[0];
  assert.ok(input, "Expected the sprite file input in the app shell");
  assert.match(input, /\btype="file"/);
  const accept = input.match(/\saccept="([^"]*)"/)?.[1];
  if (!accept) return;
  const types = accept.split(",").map((type) => type.trim().toLowerCase());
  assert.ok(types.includes(".aff"));
  assert.ok(types.includes(".json") || types.includes("application/json"));
});

const compactFile = {
  format: "aff",
  version: 1,
  width: 3,
  height: 2,
  palette: [null, "#010203", "#010203", "#abcdef"],
  frames: [
    { delayMs: 83, rows: [".21", "12."] },
    { delayMs: 1, rows: ["2..", "..."] },
  ],
};

function decode(data) {
  return deserializeAff(JSON.stringify(data));
}

test("sprite import recognizes AFF content despite a changed filename or MIME type", async () => {
  const bytes = JSON.stringify(compactFile);
  for (const [name, type] of [
    ["sprite.aff.json", "application/json"],
    ["sprite.json", "application/json"],
    ["sprite", ""],
    ["sprite.AFF", "application/x-aniforge"],
  ]) {
    const result = await importSpriteFromFile(
      new File([bytes], name, { type }),
    );
    assert.equal(result.format, "AFF");
    assert.deepEqual(result.sprite, decode(compactFile));
  }
});

test("sprite import reports AFF errors for malformed or unsupported AFF files", async () => {
  await assert.rejects(
    importSpriteFromFile(new File(["{"], "broken.aff.json")),
    /Invalid JSON in AFF file/,
  );
  await assert.rejects(
    importSpriteFromFile(
      new File([JSON.stringify({ ...compactFile, version: 2 })], "sprite.json"),
    ),
    /Unsupported AFF version/,
  );
});

test("sprite import rejects unrelated files with a message listing supported formats", async () => {
  for (const bytes of [
    '{"format":"other"}',
    "Not a sprite",
    Uint8Array.of(0xff),
  ]) {
    await assert.rejects(
      importSpriteFromFile(new File([bytes], "unknown")),
      /Choose an AFF, PNG, APNG, or GIF file/,
    );
  }
});

test("AFF round-trips compact rows with exact timing and palette slots", () => {
  const sprite = {
    width: 3,
    height: 2,
    frameCount: 2,
    palette: [null, 0x010203, 0x010203, 0xabcdef],
    frames: [
      { delay: 83, pixels: [0, 2, 1, 1, 2, 0] },
      { delay: 1, pixels: [2, 0, 0, 0, 0, 0] },
    ],
  };
  const text = serializeAff({ ...sprite, id: "local-only" });
  assert.deepEqual(JSON.parse(text), compactFile);
  assert.deepEqual(deserializeAff(text), sprite);
});

test("AFF uses every compact symbol through palette slot 61", () => {
  const pixels = Array.from({ length: 62 }, (_, index) => index);
  const sprite = {
    width: 62,
    height: 1,
    frameCount: 1,
    palette: [null, ...pixels.slice(1)],
    frames: [{ delay: 120, pixels }],
  };
  const text = serializeAff(sprite);
  assert.deepEqual(JSON.parse(text).frames[0], {
    delayMs: 120,
    rows: [".123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"],
  });
  assert.deepEqual(deserializeAff(text), sprite);
});

test("AFF round-trips large palettes with one array per pixel row", () => {
  const sprite = {
    width: 3,
    height: 2,
    frameCount: 2,
    palette: [null, ...Array.from({ length: 300 }, (_, i) => i % 150)],
    frames: [
      { delay: 3_600_000, pixels: [0, 61, 62, 255, 256, 300] },
      { delay: 127, pixels: [2, 1, 0, 0, 2, 1] },
    ],
  };
  const text = serializeAff(sprite);
  assert.deepEqual(JSON.parse(text).frames, [
    {
      delayMs: 3_600_000,
      indices: [
        [0, 61, 62],
        [255, 256, 300],
      ],
    },
    {
      delayMs: 127,
      indices: [
        [2, 1, 0],
        [0, 2, 1],
      ],
    },
  ]);
  assert.match(text, /\[255, 256, 300\]/);
  assert.deepEqual(deserializeAff(text), sprite);
});

test("AFF reads integer rows for small palettes and ignores a file's local ID", () => {
  const sprite = decode({
    ...compactFile,
    id: "foreign-id",
    frames: [
      {
        delayMs: 83,
        indices: [
          [0, 2, 1],
          [1, 2, 0],
        ],
      },
      compactFile.frames[1],
    ],
  });
  assert.deepEqual(sprite, decode(compactFile));
});

test("AFF rejects malformed documents and unsupported versions", () => {
  assert.throws(() => deserializeAff("{"), /invalid JSON/i);
  for (const [overrides, error] of [
    [{ format: "other" }, /AFF format/],
    [{ version: 2 }, /AFF version/],
    [{ width: 0 }, /dimensions/],
    [{ width: 1.5 }, /dimensions/],
    [{ palette: ["#000000", "#112233"] }, /palette/i],
    [{ palette: [null, "#abc"] }, /color/],
    [{ frames: [] }, /at least one frame/],
  ]) {
    assert.throws(() => decode({ ...compactFile, ...overrides }), error);
  }
});

test("AFF rejects bad timing, invalid pixels and ambiguous frame encodings", () => {
  for (const [frame, error] of [
    [{ rows: ["...", "..."] }, /delayMs/],
    ...[0, 1.5, "83", 3_600_001].map((delayMs) => [
      { delayMs, rows: ["...", "..."] },
      /delayMs/,
    ]),
    [{ delayMs: 83 }, /exactly one/],
    [{ delayMs: 83, rows: ["...", "..."], indices: null }, /exactly one/],
    [{ delayMs: 83, rows: ["..."] }, /pixel rows/],
    [{ delayMs: 83, rows: ["..", "..."] }, /symbols/],
    [{ delayMs: 83, rows: ["..4", "..."] }, /palette entry/],
    [{ delayMs: 83, indices: [[0, 0, 0]] }, /index rows/],
    [
      {
        delayMs: 83,
        indices: [
          [0, 0, 0],
          [0, 0],
        ],
      },
      /indices per row/,
    ],
    ...[-1, 1.5, "1", null, 4].map((index) => [
      {
        delayMs: 83,
        indices: [
          [0, 0, 0],
          [0, 0, index],
        ],
      },
      /palette entry/,
    ]),
  ]) {
    assert.throws(() => decode({ ...compactFile, frames: [frame] }), error);
  }
});

test("AFF rows reject storage-only Unicode symbols, even with a large palette", () => {
  const palette = [null, ...Array.from({ length: 62 }, () => "#123456")];
  assert.throws(
    () =>
      decode({
        ...compactFile,
        palette,
        frames: [{ delayMs: 80, rows: ["..\u0100", "..."] }],
      }),
    /palette entry/,
  );
});

test("AFF reads UTF-8 files and rejects invalid UTF-8 bytes", async () => {
  const file = new File([JSON.stringify(compactFile)], "sprite.aff");
  assert.deepEqual(await importAffFromFile(file), decode(compactFile));
  await assert.rejects(
    importAffFromFile(new File([Uint8Array.of(0xff)], "bad.aff")),
    /UTF-8/,
  );
});
