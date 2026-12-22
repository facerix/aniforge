import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PALETTE } from "../src/palette.js";

const CURRENT_V1 = "currentSprite";
const HISTORY_V1 = "spriteHistory";
const CURRENT_V2 = "currentSprite.v2";
const HISTORY_V2 = "spriteHistory.v2";

let stored;
let writes;
let moduleCount = 0;

beforeEach(() => {
  stored = new Map();
  writes = [];
  globalThis.window = {
    localStorage: {
      getItem: (key) => stored.get(key) ?? null,
      setItem: (key, value) => {
        writes.push(key);
        stored.set(key, String(value));
      },
    },
  };
});

/** DataStore is a singleton per module, so each test loads its own copy. */
async function freshStore() {
  return (await import(`../src/DataStore.js?copy=${moduleCount++}`)).default;
}

async function readyStore() {
  const store = await freshStore();
  await store.init();
  return store;
}

const v1Sprite = (id, pixels) => ({
  id,
  width: 2,
  height: 1,
  frameCount: 1,
  frames: [{ delay: 83, pixels }],
});

test("first run creates a default sprite and writes only v2 keys", async () => {
  const store = await readyStore();
  assert.deepEqual(store.palette, [...DEFAULT_PALETTE]);
  assert.ok(store.getFrame(0).pixels.every((p) => p === 0));
  assert.equal(store.currentSpriteIsEmpty, true);
  assert.deepEqual([...stored.keys()].sort(), [CURRENT_V2, HISTORY_V2].sort());
});

test("sprites do not share the default palette array", async () => {
  const store = await readyStore();
  store.setPaletteColor(1, 0x123456);
  store.newSprite();
  assert.deepEqual(store.palette, [...DEFAULT_PALETTE]);
});

test("v1 data migrates and v1 keys stay unchanged", async () => {
  const current = JSON.stringify(v1Sprite("c", [0, "#000000"]));
  const history = JSON.stringify([v1Sprite("h", ["#ff0000", 0])]);
  stored.set(CURRENT_V1, current);
  stored.set(HISTORY_V1, history);

  const store = await readyStore();
  assert.deepEqual(store.getFrame(0).pixels, [0, 1]);
  assert.equal(store.palette[1], 0x000000);
  assert.equal(store.spriteHistory[0].palette[1], 0xff0000);

  store.setPixel(0, 0, 2);
  store.saveToHistory();
  assert.equal(stored.get(CURRENT_V1), current);
  assert.equal(stored.get(HISTORY_V1), history);
  assert.equal(JSON.parse(stored.get(CURRENT_V2)).formatVersion, 2);
  assert.equal(JSON.parse(stored.get(HISTORY_V2)).length, 2);
});

test("v2 data wins over v1 data", async () => {
  const first = await readyStore();
  const { id } = first.currentSprite;
  stored.set(CURRENT_V1, JSON.stringify(v1Sprite("old", [0, 0])));
  stored.set(HISTORY_V1, "not json");
  const second = await readyStore();
  assert.equal(second.currentSprite.id, id);
});

const UNREADABLE = {
  "v1 current": { [CURRENT_V1]: "{oops" },
  "v1 history": {
    [CURRENT_V1]: JSON.stringify(v1Sprite("c", [0, 0])),
    [HISTORY_V1]: "{oops",
  },
  "v1 history that is not a list": { [HISTORY_V1]: "{}" },
  "v2 current": { [CURRENT_V2]: '{"formatVersion":99}' },
  "empty v2 current": { [CURRENT_V2]: "" },
  "v2 history": { [HISTORY_V2]: '[{"formatVersion":99}]' },
};
for (const [name, data] of Object.entries(UNREADABLE)) {
  test(`unreadable ${name}: init rejects, nothing is written`, async () => {
    for (const [key, value] of Object.entries(data)) stored.set(key, value);
    const store = await freshStore();
    await assert.rejects(store.init());

    assert.throws(() => store.newSprite());
    assert.throws(() => store.clearHistory());
    assert.throws(() => store.import(JSON.stringify(v1Sprite("i", [0, 0]))));
    assert.throws(() => {
      store.currentSprite = { id: "x" };
    });
    assert.equal(store.currentSprite, null);
    assert.deepEqual(writes, []);
    assert.deepEqual(Object.fromEntries(stored), data);
  });
}

test("saves stay blocked when migration cannot be written", async () => {
  stored.set(CURRENT_V1, JSON.stringify(v1Sprite("c", [0, "#ff0000"])));
  window.localStorage.setItem = () => {
    throw new Error("quota");
  };
  const store = await freshStore();
  await assert.rejects(store.init(), /quota/);
  window.localStorage.setItem = () => writes.push("late write");
  assert.throws(() => store.newSprite());
  assert.deepEqual(writes, []);
});

test("saves throw before init", async () => {
  const store = await freshStore();
  assert.throws(() => store.newSprite());
  assert.deepEqual(writes, []);
});

test("setPaletteColor recolors without touching pixels", async () => {
  const store = await readyStore();
  store.setPixel(0, 3, 2);
  const before = [...store.getFrame(0).pixels];
  const events = [];
  store.addEventListener("change", (e) => events.push(e.detail));

  store.setPaletteColor(2, 0xabcdef);
  assert.equal(store.palette[2], 0xabcdef);
  assert.deepEqual(store.getFrame(0).pixels, before);
  assert.equal(events.at(-1).changeType, "update");
  assert.deepEqual(events.at(-1).affectedRecords, ["currentSprite"]);
  assert.equal(JSON.parse(stored.get(CURRENT_V2)).palette[2], "#abcdef");
});

test("setPaletteColor rejects bad slots and colors", async () => {
  const store = await readyStore();
  const before = [...store.palette];
  for (const index of [0, 33, -1, 1.5]) {
    assert.throws(() => store.setPaletteColor(index, 0), RangeError);
  }
  for (const rgb of [-1, 0x1000000, null, NaN, "#fff"]) {
    assert.throws(() => store.setPaletteColor(1, rgb), RangeError);
  }
  assert.deepEqual(store.palette, before);
});

test("setPixel and setFrame reject invalid pixels and sizes", async () => {
  const store = await readyStore();
  const blank = new Array(256).fill(0);
  for (const bad of [null, 33, -1, 1.5]) {
    assert.throws(() => store.setPixel(0, 0, bad), RangeError);
    assert.throws(
      () => store.setFrame(0, { pixels: [bad, ...blank.slice(1)] }),
      RangeError,
    );
  }
  assert.throws(() => store.setFrame(0, { pixels: [0] }), RangeError);
  assert.deepEqual(store.getFrame(0).pixels, blank);
});

const storedPixelRows = () => JSON.parse(stored.get(CURRENT_V2)).frames[0].rows;

test("a stroke is written once, by flush", async () => {
  const store = await readyStore();
  store.resizeSprite(3, 1);
  writes.length = 0;
  let updates = 0;
  store.addEventListener("change", () => updates++);

  for (const i of [0, 1, 2]) store.setPixel(0, i, 1);
  assert.deepEqual(writes, []);
  assert.equal(updates, 3);

  store.flush();
  assert.deepEqual(writes, [CURRENT_V2]);
  assert.deepEqual(storedPixelRows(), ["111"]);

  store.flush();
  assert.deepEqual(writes, [CURRENT_V2]);
});

test("any other save includes the unflushed stroke", async () => {
  const store = await readyStore();
  store.resizeSprite(2, 1);
  store.setPixel(0, 0, 1);
  store.setPaletteColor(1, 0x123456);
  assert.deepEqual(storedPixelRows(), ["1."]);
  writes.length = 0;
  store.flush();
  assert.deepEqual(writes, []);
});

test("a stroke that failed to save is retried by the next flush", async () => {
  const store = await readyStore();
  store.resizeSprite(2, 1);
  store.setPixel(0, 0, 1);
  const { setItem } = window.localStorage;
  window.localStorage.setItem = () => {
    throw new Error("quota");
  };
  assert.throws(() => store.flush(), /quota/);
  window.localStorage.setItem = setItem;
  store.flush();
  assert.deepEqual(storedPixelRows(), ["1."]);
});

test("flush before a successful init writes nothing", async () => {
  stored.set(CURRENT_V2, "{oops");
  const store = await freshStore();
  store.flush();
  await assert.rejects(store.init());
  store.flush();
  assert.deepEqual(writes, []);
});

test("resize and addFrame fill with transparent", async () => {
  const store = await readyStore();
  store.resizeSprite(2, 1);
  store.setFrame(0, { pixels: [1, 2] });
  store.resizeSprite(3, 2);
  assert.deepEqual(store.getFrame(0).pixels, [1, 2, 0, 0, 0, 0]);
  store.addFrame();
  assert.deepEqual(store.getFrame(1).pixels, [0, 0, 0, 0, 0, 0]);
});

test("a history sprite keeps its own palette", async () => {
  const store = await readyStore();
  const { id } = store.currentSprite;
  store.setPaletteColor(1, 0x111111);
  store.setPixel(0, 0, 1);
  store.saveToHistory();
  store.newSprite();
  store.setPaletteColor(1, 0x222222);
  assert.equal(store.spriteHistory[0].palette[1], 0x111111);
  store.loadFromHistory(id);
  assert.equal(store.palette[1], 0x111111);
});
