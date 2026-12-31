import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { serializeAff } from "../dist/src/affCodec.js";
import { ANVIL_SMASH_ANIM } from "../dist/src/defaultSprites.js";
import { DEFAULT_PALETTE } from "../dist/src/palette.js";
import { deserializeSprite } from "../dist/src/spriteCodec.js";
import { importSpriteFromFile } from "../dist/src/spriteImport.js";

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
  return (await import(`../dist/src/DataStore.js?copy=${moduleCount++}`))
    .default;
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

test("first run starts blank and writes nothing until a sprite is chosen", async () => {
  const store = await readyStore();
  assert.equal(store.isFirstRun, true);
  assert.deepEqual(store.palette, [...DEFAULT_PALETTE]);
  assert.ok(store.getFrame(0).pixels.every((p) => p === 0));
  assert.equal(store.currentSpriteIsEmpty, true);
  assert.deepEqual(writes, []);
  // Reloading before choosing is still a first run.
  assert.equal((await readyStore()).isFirstRun, true);

  store.newSprite();
  assert.deepEqual([...stored.keys()], [CURRENT_V2]);
  assert.equal((await readyStore()).isFirstRun, false);
});

test("choosing the sample animation saves it with its own id", async () => {
  const store = await readyStore();
  const sample = deserializeSprite(ANVIL_SMASH_ANIM);
  store.importNewSprite(sample);
  assert.notEqual(store.currentSprite.id, sample.id);
  assert.deepEqual(store.spriteHistory, []);

  const reloaded = await readyStore();
  assert.equal(reloaded.isFirstRun, false);
  assert.deepEqual(reloaded.frames, sample.frames);
  assert.deepEqual(reloaded.palette, sample.palette);
});

for (const [key, value] of [
  [CURRENT_V1, v1Sprite("c", [0, 0])],
  [HISTORY_V1, [v1Sprite("h", [0, 0])]],
]) {
  test(`saved v1 ${key} is not a first run`, async () => {
    stored.set(key, JSON.stringify(value));
    assert.equal((await readyStore()).isFirstRun, false);
  });
}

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
  first.newSprite();
  first.clearHistory();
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

/** Everything undo restores, copied so later mutation cannot hide a bug. */
const contentOf = ({ currentSprite: s }) =>
  structuredClone({
    width: s.width,
    height: s.height,
    frameCount: s.frameCount,
    palette: s.palette,
    frames: s.frames,
  });

/** Two 2x1 frames with an empty undo stack. */
async function undoStore() {
  const store = await readyStore();
  store.import(
    JSON.stringify({
      ...v1Sprite("u", ["#ff0000", 0]),
      frameCount: 2,
      frames: [
        { delay: 83, pixels: ["#ff0000", 0] },
        { delay: 50, pixels: [0, "#ff0000"] },
      ],
    }),
  );
  return store;
}

const EDITS = {
  setPixel: (store) => store.setPixel(1, 0, 2),
  setFrame: (store) => store.setFrame(1, { delay: 10, pixels: [2, 2] }),
  setFrameDelay: (store) => store.setFrameDelay(1, 999),
  addFrame: (store) => store.addFrame(1),
  "addFrame at the end": (store) => store.addFrame(),
  deleteFrame: (store) => store.deleteFrame(0),
  "resizeSprite smaller": (store) => store.resizeSprite(1, 1),
  "resizeSprite larger": (store) => store.resizeSprite(3, 2),
  setPaletteColor: (store) => store.setPaletteColor(1, 0x123456),
};
for (const [name, edit] of Object.entries(EDITS)) {
  test(`undo and redo ${name}`, async () => {
    const store = await undoStore();
    const { currentSprite } = store;
    const before = contentOf(store);
    edit(store);
    const after = contentOf(store);
    assert.notDeepEqual(after, before);

    // Twice, to catch a restored snapshot being changed by later steps.
    for (let i = 0; i < 2; i++) {
      assert.equal(store.undo(), true);
      assert.deepEqual(contentOf(store), before);
      assert.equal(store.canUndo, false);
      assert.equal(store.redo(), true);
      assert.deepEqual(contentOf(store), after);
      assert.equal(store.canRedo, false);
    }
    assert.equal(store.currentSprite, currentSprite);
  });
}

test("mixed edits undo in reverse order", async () => {
  const store = await undoStore();
  const states = [contentOf(store)];
  for (const edit of Object.values(EDITS)) {
    edit(store);
    states.push(contentOf(store));
  }
  for (const state of states.slice(0, -1).reverse()) {
    store.undo();
    assert.deepEqual(contentOf(store), state);
  }
  assert.equal(store.canUndo, false);
  for (const state of states.slice(1)) {
    store.redo();
    assert.deepEqual(contentOf(store), state);
  }
});

test("undo with nothing to undo changes nothing", async () => {
  const store = await undoStore();
  writes.length = 0;
  assert.equal(store.undo(), false);
  assert.equal(store.redo(), false);
  assert.deepEqual(writes, []);
});

test("everything between beginEdit and commitEdit is one entry", async () => {
  const store = await undoStore();
  const before = contentOf(store);
  writes.length = 0;
  store.beginEdit();
  store.setPixel(0, 0, 2);
  store.setPixel(0, 1, 2);
  assert.deepEqual(writes, []);
  store.commitEdit();
  assert.deepEqual(writes, [CURRENT_V2]);
  store.undo();
  assert.deepEqual(contentOf(store), before);
  assert.equal(store.canUndo, false);
});

test("undo and redo are unavailable during an edit", async () => {
  const store = await undoStore();
  store.setPixel(0, 0, 2);
  store.beginEdit();
  store.setPixel(0, 1, 2);
  assert.equal(store.canUndo, false);
  assert.equal(store.undo(), false);
  assert.equal(store.getPixel(0, 1), 2);
  store.commitEdit();
  assert.equal(store.canUndo, true);
});

test("edits that change nothing add no entry", async () => {
  const store = await undoStore();
  const { pixels, delay } = store.getFrame(0);
  store.setPixel(0, 0, pixels[0]);
  store.setFrameDelay(0, delay);
  store.setPaletteColor(1, store.palette[1]);
  store.setFrame(0, { delay, pixels: [...pixels] });
  store.resizeSprite(2, 1);
  store.beginEdit();
  store.commitEdit();
  store.beginEdit();
  store.setPixel(0, 0, 2);
  store.setPixel(0, 0, pixels[0]);
  store.commitEdit();
  assert.equal(store.canUndo, false);
});

test("a no-op edit keeps redo", async () => {
  const store = await undoStore();
  store.setPixel(0, 0, 2);
  store.undo();
  store.beginEdit();
  store.commitEdit();
  assert.equal(store.canRedo, true);
});

test("rejected edits add no entry", async () => {
  const store = await undoStore();
  assert.throws(() => store.setPixel(0, 0, 999));
  assert.throws(() => store.setPixel(0, 99, 1));
  assert.throws(() => store.setFrame(0, { pixels: [1] }));
  assert.throws(() => store.setPaletteColor(0, 1));
  assert.equal(store.canUndo, false);
});

test("setFrame does not keep the caller's pixel array", async () => {
  const store = await undoStore();
  const pixels = [2, 2];
  store.setFrame(0, { pixels });
  pixels[0] = 1;
  assert.deepEqual(store.getFrame(0).pixels, [2, 2]);
});

test("beginEdit and commitEdit must pair up", async () => {
  const store = await undoStore();
  assert.throws(() => store.commitEdit(), /No edit/);
  store.beginEdit();
  assert.throws(() => store.beginEdit(), /already/);
  store.commitEdit();
  assert.throws(() => store.commitEdit(), /No edit/);
});

test("beginEdit throws before init", async () => {
  const store = await freshStore();
  assert.throws(() => store.beginEdit());
});

const SWAPS = {
  newSprite: (store) => store.newSprite(),
  import: (store) => store.import(JSON.stringify(v1Sprite("i", [0, 0]))),
  importNewSprite: (store) => store.importNewSprite(importedSprite()),
  loadFromHistory: (store) => store.loadFromHistory("h"),
  "currentSprite setter": (store) => {
    store.currentSprite = JSON.parse(JSON.stringify(store.currentSprite));
  },
};

const importedSprite = () => ({
  width: 2,
  height: 1,
  frameCount: 1,
  palette: [null, 0x000000],
  frames: [{ delay: 83, pixels: [1, 0] }],
});

test("raster import saves the outgoing sprite and persists a new indexed sprite", async () => {
  const store = await undoStore();
  const original = contentOf(store);
  const originalId = store.currentSprite.id;
  const imported = importedSprite();
  const updates = [];
  store.addEventListener("change", (event) => updates.push(event.detail));

  store.importNewSprite(imported);
  imported.frames[0].pixels[0] = 0;
  const current = store.currentSprite;
  assert.notEqual(current.id, originalId);
  assert.deepEqual(current.frames[0].pixels, [1, 0]);
  assert.equal(updates.at(-1).focusFrame, 0);
  assert.equal(JSON.parse(stored.get(CURRENT_V2)).formatVersion, 2);
  assert.deepEqual(storedPixelRows(), ["1."]);
  assert.deepEqual((await readyStore()).currentSprite, current);

  store.loadFromHistory(originalId);
  assert.deepEqual(contentOf(store), original);
});

test("raster import from a blank sprite does not add an empty history row", async () => {
  const store = await readyStore();
  writes.length = 0;
  store.importNewSprite(importedSprite());
  assert.deepEqual(writes, [CURRENT_V2]);
  assert.deepEqual(store.spriteHistory, []);
});

test("AFF imports with an extra .json suffix survive storage and re-export", async () => {
  const store = await readyStore();
  const original = {
    width: 2,
    height: 1,
    palette: [null, ...Array.from({ length: 63 }, (_, i) => i % 30)],
    frames: [
      { delay: 101, pixels: [0, 63] },
      { delay: 79, pixels: [62, 61] },
    ],
  };
  const text = serializeAff(original);
  const file = new File([text], "sprite.aff.json", {
    type: "application/json",
  });

  store.importNewSprite((await importSpriteFromFile(file)).sprite);
  const firstId = store.currentSprite.id;
  store.importNewSprite((await importSpriteFromFile(file)).sprite);
  const secondId = store.currentSprite.id;
  assert.notEqual(secondId, firstId);
  assert.deepEqual(
    store.spriteHistory.map(({ id }) => id),
    [firstId],
  );

  const reloaded = await readyStore();
  assert.equal(reloaded.currentSprite.id, secondId);
  assert.equal(serializeAff(reloaded.currentSprite), text);
  assert.equal(serializeAff(reloaded.spriteHistory[0]), text);
});

test("invalid raster data leaves the editor, undo and storage intact", async () => {
  const store = await undoStore();
  store.setFrameDelay(1, 250);
  const current = store.currentSprite;
  const badSprite = importedSprite();
  badSprite.frames[0].pixels[0] = 99;
  writes.length = 0;

  assert.throws(() => store.importNewSprite(badSprite), /no palette entry/);
  assert.equal(store.currentSprite, current);
  assert.equal(store.canUndo, true);
  assert.deepEqual(writes, []);
  assert.deepEqual(store.spriteHistory, []);
});

test("raster import keeps the current sprite and undo if history cannot be saved", async () => {
  const store = await undoStore();
  store.setFrameDelay(1, 250);
  const current = store.currentSprite;
  const { setItem } = window.localStorage;
  window.localStorage.setItem = (key, value) => {
    if (key === HISTORY_V2) throw new Error("quota");
    setItem(key, value);
  };
  writes.length = 0;

  assert.throws(() => store.importNewSprite(importedSprite()), /quota/);
  assert.equal(store.currentSprite, current);
  assert.equal(store.canUndo, true);
  assert.deepEqual(store.spriteHistory, []);
  assert.deepEqual(writes, []);
});

test("raster import can retry a failed current-sprite write without duplicating history", async () => {
  const store = await undoStore();
  store.setFrameDelay(1, 250);
  const current = store.currentSprite;
  const previousStorage = stored.get(CURRENT_V2);
  const { setItem } = window.localStorage;
  window.localStorage.setItem = (key, value) => {
    if (key === CURRENT_V2) throw new Error("quota");
    setItem(key, value);
  };

  assert.throws(() => store.importNewSprite(importedSprite()), /quota/);
  assert.equal(store.currentSprite, current);
  assert.equal(store.canUndo, true);
  assert.equal(stored.get(CURRENT_V2), previousStorage);

  window.localStorage.setItem = setItem;
  store.importNewSprite(importedSprite());
  assert.deepEqual(
    store.spriteHistory.map(({ id }) => id),
    [current.id],
  );
  assert.deepEqual(
    JSON.parse(stored.get(HISTORY_V2)).map(({ id }) => id),
    [current.id],
  );
});

async function swapStore() {
  stored.set(HISTORY_V1, JSON.stringify([v1Sprite("h", ["#00ff00", 0])]));
  return undoStore();
}
for (const [name, swap] of Object.entries(SWAPS)) {
  test(`${name} clears undo and redo`, async () => {
    const store = await swapStore();
    store.setPixel(0, 0, 2);
    store.setPixel(0, 1, 2);
    store.undo();
    swap(store);
    assert.equal(store.canUndo, false);
    assert.equal(store.canRedo, false);
  });

  test(`${name} is refused during an edit`, async () => {
    const store = await swapStore();
    const { currentSprite } = store;
    const historyIds = store.spriteHistory.map((s) => s.id);
    store.beginEdit();
    assert.throws(() => swap(store), /during an edit/);
    assert.equal(store.currentSprite, currentSprite);
    assert.deepEqual(
      store.spriteHistory.map((s) => s.id),
      historyIds,
    );
  });
}

test("an import that cannot be read keeps the undo stack", async () => {
  const store = await undoStore();
  store.setPixel(0, 0, 2);
  assert.throws(() => store.import("{}"));
  assert.equal(store.canUndo, true);
});

test("undo keeps the sidebar row and current sprite linked", async () => {
  const store = await swapStore();
  store.loadFromHistory("h");
  store.setPixel(0, 1, 1);
  store.undo();
  assert.equal(store.spriteHistory[0], store.currentSprite);
  store.loadFromHistory("u");
  assert.deepEqual(
    store.spriteHistory.map((s) => s.id),
    ["u", "h"],
  );
});

test("undo saves the restored sprite", async () => {
  const store = await undoStore();
  const before = stored.get(CURRENT_V2);
  store.setPixel(0, 0, 2);
  store.flush();
  assert.notEqual(stored.get(CURRENT_V2), before);
  store.undo();
  assert.equal(stored.get(CURRENT_V2), before);
});

test("an edit that cannot be saved can still be undone", async () => {
  const store = await undoStore();
  const before = contentOf(store);
  const { setItem } = window.localStorage;
  window.localStorage.setItem = () => {
    throw new Error("quota");
  };
  store.beginEdit();
  store.setPixel(0, 0, 2);
  assert.throws(() => store.commitEdit(), /quota/);
  assert.throws(() => store.resizeSprite(3, 3), /quota/);

  // The screen follows memory even when the undone sprite cannot be saved.
  let updates = 0;
  store.addEventListener("change", () => updates++);
  assert.throws(() => store.undo(), /quota/);
  assert.equal(updates, 1);

  window.localStorage.setItem = setItem;
  store.flush();
  assert.deepEqual(storedPixelRows(), ["2."]);
  store.undo();
  assert.deepEqual(contentOf(store), before);
});

test("undo events say which frame changed", async () => {
  const store = await undoStore();
  const focused = [];
  store.addEventListener("change", (e) => focused.push(e.detail.focusFrame));
  const focusAfter = (action) => {
    focused.length = 0;
    action();
    return focused.at(-1);
  };

  assert.equal(
    focusAfter(() => store.setPixel(1, 0, 2)),
    undefined,
  );
  assert.equal(
    focusAfter(() => store.undo()),
    1,
  );
  assert.equal(
    focusAfter(() => store.redo()),
    1,
  );
  // Redoing the removal of the last frame leaves only frame 0 to show.
  store.deleteFrame(1);
  assert.equal(
    focusAfter(() => store.undo()),
    1,
  );
  assert.equal(
    focusAfter(() => store.redo()),
    0,
  );
  store.setPaletteColor(1, 0x123456);
  assert.equal(
    focusAfter(() => store.undo()),
    null,
  );
  store.resizeSprite(5, 5);
  assert.equal(
    focusAfter(() => store.undo()),
    null,
  );
});

test("a no-op edit does not mislead the frame focus of older entries", async () => {
  const store = await undoStore();
  store.setPixel(1, 0, 2);
  store.beginEdit();
  store.setPixel(0, 1, 2);
  store.setPixel(0, 1, 0);
  store.commitEdit();
  let focus;
  store.addEventListener("change", (e) => (focus = e.detail.focusFrame));
  store.undo();
  assert.equal(focus, 1);
});

test("undostatechange fires when availability may change", async () => {
  const store = await undoStore();
  const seen = [];
  store.addEventListener("undostatechange", () =>
    seen.push([store.canUndo, store.canRedo]),
  );
  store.beginEdit();
  store.setPixel(0, 0, 2);
  assert.deepEqual(seen, []);
  store.commitEdit();
  store.undo();
  store.redo();
  store.newSprite();
  assert.deepEqual(seen, [
    [true, false],
    [false, true],
    [true, false],
    [false, false],
  ]);
});
