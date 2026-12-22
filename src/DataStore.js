// singleton class to manage the user's data

import { v4WithTimestamp } from "./uuid.js";
import {
  clampStoredFrameDelayMs,
  DEFAULT_FRAME_DELAY_MS,
  migrateSpriteTiming,
} from "./frameTiming.js";
import {
  assertColorSlot,
  assertPixel,
  DEFAULT_PALETTE,
  TRANSPARENT,
} from "./palette.js";
import { deserializeSprite, serializeSprite } from "./spriteCodec.js";
import { UndoStack } from "./UndoStack.js";

/* SpriteFrame data structure:
{
  delay: number; // ms; how long this frame is shown in preview/export
  pixels: number[]; // width*height palette indexes; 0 = transparent
}
*/

/* Sprite data structure:
{
  id: string;
  width: number;
  height: number;
  frameCount: number;
  palette: [null, ...number[]]; // packed RGB; length never changes
  frames: SpriteFrame[];
}
*/

/* Undo snapshots share frames and palettes with the sprite. Never change a frame,
its pixels, or a palette in place; replace it, inside #edit().
*/

/* LocalStorage will retain (format in spriteCodec.js):
currentSprite.v2: Sprite;
spriteHistory.v2: Sprite[];

The v1 keys are only read, for migration. Never write or delete them: a stale
tab may still be using them, and they are the backup.
*/

const STORAGE_KEY_CURRENT = "currentSprite.v2";
const STORAGE_KEY_HISTORY = "spriteHistory.v2";
const STORAGE_KEY_CURRENT_V1 = "currentSprite";
const STORAGE_KEY_HISTORY_V1 = "spriteHistory";

const SPRITE_DIM_MIN = 1;
const SPRITE_DIM_MAX = 256;

/**
 * Copy pixels from one rectangle into another (top-left aligned); new cells are transparent.
 * @param {number} oldW
 * @param {number} oldH
 * @param {number} newW
 * @param {number} newH
 * @param {number[]} pixels
 * @returns {number[]}
 */
function resizePixelGrid(oldW, oldH, newW, newH, pixels) {
  const next = new Array(newW * newH).fill(TRANSPARENT);
  const copyW = Math.min(oldW, newW);
  const copyH = Math.min(oldH, newH);
  for (let y = 0; y < copyH; y++) {
    for (let x = 0; x < copyW; x++) {
      const from = x + y * oldW;
      const to = x + y * newW;
      next[to] = pixels[from];
    }
  }
  return next;
}

function clampSpriteDimension(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) {
    return SPRITE_DIM_MIN;
  }
  return Math.min(SPRITE_DIM_MAX, Math.max(SPRITE_DIM_MIN, v));
}

function createDefaultSprite(width = 16, height = 16, frameCount = 1) {
  const pixels = new Array(width * height).fill(TRANSPARENT);

  const frames = [];
  for (let i = 0; i < frameCount; i++) {
    frames.push({
      delay: DEFAULT_FRAME_DELAY_MS,
      pixels: [...pixels],
    });
  }

  return {
    id: v4WithTimestamp(),
    width,
    height,
    frameCount,
    palette: [...DEFAULT_PALETTE],
    frames,
  };
}

/** Stored value from the v2 key, else the v1 key, else undefined. */
function readStored(key, v1Key) {
  const { localStorage } = window;
  const json = localStorage.getItem(key) ?? localStorage.getItem(v1Key);
  return json === null ? undefined : JSON.parse(json);
}

function isStored(key) {
  return window.localStorage.getItem(key) !== null;
}

function parseSprite(data) {
  const sprite = deserializeSprite(data);
  sprite.id ||= v4WithTimestamp();
  return sprite;
}

function parseHistory(data) {
  if (!Array.isArray(data)) {
    throw new TypeError("Sprite history must be a list");
  }
  return data.map(parseSprite);
}

/** Cheap copy of everything undo restores. Shares frames and the palette. */
function takeSnapshot({ width, height, palette, frames }) {
  return { width, height, palette, frames: [...frames] };
}

function sameList(a, b) {
  return (
    a === b || (a.length === b.length && a.every((value, i) => value === b[i]))
  );
}

function sameFrame(a, b) {
  return a === b || (a.delay === b.delay && sameList(a.pixels, b.pixels));
}

function sameSize(a, b) {
  return a.width === b.width && a.height === b.height;
}

function sameSnapshot(a, b) {
  return (
    sameSize(a, b) &&
    sameList(a.palette, b.palette) &&
    a.frames.length === b.frames.length &&
    a.frames.every((frame, i) => sameFrame(frame, b.frames[i]))
  );
}

/**
 * Frame to show after going from one snapshot to another, or null to stay put.
 * Unchanged frames are shared, so comparing references is enough.
 */
function changedFrameIndex(from, to) {
  if (!sameSize(from, to)) return null;
  const last = to.frames.length - 1;
  const index = to.frames.findIndex((frame, i) => frame !== from.frames[i]);
  if (index !== -1) return index;
  return from.frames.length > to.frames.length ? last : null;
}

let instance;
class DataStore extends EventTarget {
  #currentSprite = null;
  #spriteHistory = [];
  /** False until init() succeeds, so unreadable data is never overwritten. */
  #ready = false;
  /** True while changes from setPixel, undo or redo are not in localStorage. */
  #unsavedPixels = false;
  #undoStack = new UndoStack();
  /** Snapshot from beginEdit(); null when no edit is open. */
  #openEdit = null;

  constructor() {
    if (instance) {
      throw new Error("New instance cannot be created!!");
    }
    super();

    instance = this;
  }

  /**
   * Rejects, without writing anything, if stored data cannot be read. Unless
   * this succeeds, the store refuses all saves.
   */
  async init() {
    // Read everything before the first write.
    const current = readStored(STORAGE_KEY_CURRENT, STORAGE_KEY_CURRENT_V1);
    const history = readStored(STORAGE_KEY_HISTORY, STORAGE_KEY_HISTORY_V1);
    const currentSprite =
      current === undefined ? createDefaultSprite() : parseSprite(current);
    const spriteHistory = history === undefined ? [] : parseHistory(history);

    if (!isStored(STORAGE_KEY_CURRENT)) {
      this.#writeCurrentSprite(currentSprite);
    }
    if (!isStored(STORAGE_KEY_HISTORY)) {
      this.#writeHistory(spriteHistory);
    }

    this.#currentSprite = currentSprite;
    this.#spriteHistory = spriteHistory;
    this.#ready = true;

    setTimeout(() => {
      this.#emitChangeEvent("init", ["*"]);
    }, 0);
  }

  #assertReady() {
    if (!this.#ready) {
      throw new Error("Saved sprites are not loaded; refusing to change them");
    }
  }

  #writeCurrentSprite(sprite) {
    window.localStorage.setItem(
      STORAGE_KEY_CURRENT,
      JSON.stringify(serializeSprite(sprite)),
    );
  }

  #writeHistory(sprites) {
    window.localStorage.setItem(
      STORAGE_KEY_HISTORY,
      JSON.stringify(sprites.map(serializeSprite)),
    );
  }

  #saveCurrentSprite() {
    this.#assertReady();
    this.#writeCurrentSprite(this.#currentSprite);
    this.#unsavedPixels = false;
  }

  /** Save pixels drawn with setPixel. commitEdit() does this too. */
  flush() {
    if (this.#unsavedPixels) this.#saveCurrentSprite();
  }

  #saveHistory() {
    this.#assertReady();
    this.#deduplicateHistory();
    this.#writeHistory(this.#spriteHistory);
  }

  #deduplicateHistory() {
    const seen = new Set();
    this.#spriteHistory = this.#spriteHistory.filter((sprite) => {
      if (seen.has(sprite.id)) {
        return false;
      }
      seen.add(sprite.id);
      return true;
    });
  }

  /** Group every change until commitEdit() into one undo entry. */
  beginEdit() {
    this.#assertReady();
    if (this.#openEdit) {
      throw new Error("An edit is already open");
    }
    this.#openEdit = takeSnapshot(this.#currentSprite);
  }

  /** Close the edit, then save. If saving throws, it can still be undone. */
  commitEdit() {
    if (!this.#openEdit) {
      throw new Error("No edit is open");
    }
    const before = this.#openEdit;
    this.#openEdit = null;
    this.#recordEdit(before);
    this.flush();
  }

  /**
   * Every change to the current sprite goes through here to be undoable. Joins
   * the open edit, if any. `change` must validate before it changes anything.
   * @param {() => void} change
   */
  #edit(change) {
    if (this.#openEdit) {
      change();
      return;
    }
    const before = takeSnapshot(this.#currentSprite);
    change();
    this.#recordEdit(before);
  }

  #recordEdit(before) {
    if (sameSnapshot(before, this.#currentSprite)) {
      // Go back to the shared frames, which changedFrameIndex() relies on.
      this.#restore(before);
      return;
    }
    this.#undoStack.push(before);
    this.#emitUndoStateChange();
  }

  /**
   * Keeps the sprite object: after loadFromHistory() it is also a history row.
   */
  #restore({ width, height, palette, frames }) {
    Object.assign(this.#currentSprite, {
      width,
      height,
      palette,
      frames: [...frames],
      frameCount: frames.length,
    });
  }

  get canUndo() {
    return !this.#openEdit && this.#undoStack.canUndo;
  }

  get canRedo() {
    return !this.#openEdit && this.#undoStack.canRedo;
  }

  /** @returns {boolean} false if there was nothing to undo */
  undo() {
    return this.canUndo && this.#step("undo");
  }

  /** @returns {boolean} false if there was nothing to redo */
  redo() {
    return this.canRedo && this.#step("redo");
  }

  /** @param {"undo" | "redo"} direction */
  #step(direction) {
    const from = takeSnapshot(this.#currentSprite);
    const to = this.#undoStack[direction](from);
    this.#restore(to);
    this.#unsavedPixels = true;
    this.#emitUndoStateChange();
    this.#emitChangeEvent("update", ["currentSprite"], {
      focusFrame: changedFrameIndex(from, to),
    });
    // Last, so the screen matches memory even if saving throws.
    this.flush();
    return true;
  }

  #clearUndo() {
    this.#undoStack.clear();
    this.#emitUndoStateChange();
  }

  /** Call before switching sprites, while nothing has changed yet. */
  #assertNoOpenEdit() {
    if (this.#openEdit) {
      throw new Error("Cannot switch sprites during an edit");
    }
  }

  #emitUndoStateChange() {
    this.dispatchEvent(new CustomEvent("undostatechange"));
  }

  #emitChangeEvent(changeType, affectedRecords, extra = {}) {
    const changeEvent = new CustomEvent("change", {
      detail: {
        currentSprite: this.#currentSprite,
        spriteHistory: this.#spriteHistory,
        changeType,
        affectedRecords,
        ...extra,
      },
    });
    this.dispatchEvent(changeEvent);
  }

  get currentSprite() {
    return this.#currentSprite;
  }

  set currentSprite(sprite) {
    this.#assertReady();
    this.#assertNoOpenEdit();
    if (!sprite.id) {
      sprite.id = v4WithTimestamp();
    }
    migrateSpriteTiming(sprite);
    this.#currentSprite = sprite;
    this.#clearUndo();
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  get palette() {
    return this.#currentSprite?.palette ?? null;
  }

  /**
   * Recolor every pixel that uses a palette slot.
   * @param {number} index
   * @param {number} rgb packed RGB
   */
  setPaletteColor(index, rgb) {
    this.#assertReady();
    const { palette } = this.#currentSprite;
    assertColorSlot(palette, index);
    if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) {
      throw new RangeError(`Invalid color: ${rgb}`);
    }
    if (palette[index] === rgb) {
      return;
    }
    this.#edit(() => {
      this.#currentSprite.palette = palette.map((old, i) =>
        i === index ? rgb : old,
      );
    });
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  get spriteHistory() {
    return this.#spriteHistory;
  }

  get width() {
    return this.#currentSprite?.width ?? 16;
  }

  get height() {
    return this.#currentSprite?.height ?? 16;
  }

  /**
   * Resize the sprite and all frames; pixel data is preserved top-left, new area is transparent.
   * @param {number} newWidth
   * @param {number} newHeight
   */
  resizeSprite(newWidth, newHeight) {
    if (!this.#currentSprite) {
      return;
    }
    const newW = clampSpriteDimension(newWidth);
    const newH = clampSpriteDimension(newHeight);
    const oldW = this.#currentSprite.width;
    const oldH = this.#currentSprite.height;
    if (newW === oldW && newH === oldH) {
      return;
    }

    this.#edit(() => {
      const sprite = this.#currentSprite;
      sprite.frames = sprite.frames.map((frame) => ({
        ...frame,
        pixels: resizePixelGrid(oldW, oldH, newW, newH, frame.pixels),
      }));
      sprite.width = newW;
      sprite.height = newH;
    });
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  get frameCount() {
    return this.#currentSprite?.frameCount ?? 1;
  }

  get frames() {
    return this.#currentSprite?.frames ?? [];
  }

  get currentSpriteIsEmpty() {
    return (
      this.#currentSprite?.frames?.every((frame) =>
        frame.pixels.every((pixel) => pixel === TRANSPARENT),
      ) ?? true
    );
  }

  getFrame(index) {
    return this.#currentSprite?.frames?.[index] ?? null;
  }

  #requireFrame(index) {
    this.#assertReady();
    const frame = this.#currentSprite.frames[index];
    if (!frame) {
      throw new RangeError(`No frame at index ${index}`);
    }
    return frame;
  }

  setFrame(index, image) {
    const prev = this.#requireFrame(index);
    const { width, height, palette, frames } = this.#currentSprite;
    const pixels = image.pixels ?? prev.pixels;
    if (pixels.length !== width * height) {
      throw new RangeError(
        `Expected ${width * height} pixels, got ${pixels.length}`,
      );
    }
    pixels.forEach((pixel) => assertPixel(pixel, palette.length));
    this.#edit(() => {
      frames[index] = {
        delay: clampStoredFrameDelayMs(image.delay ?? prev.delay),
        pixels: [...pixels],
      };
    });
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  /**
   * @param {number} index
   * @param {unknown} valueMs
   */
  setFrameDelay(index, valueMs) {
    const frame = this.#currentSprite?.frames?.[index];
    if (!frame) {
      return;
    }
    const delay = clampStoredFrameDelayMs(valueMs);
    if (delay === frame.delay) {
      return;
    }
    this.#edit(() => {
      this.#currentSprite.frames[index] = { ...frame, delay };
    });
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  addFrame(index = -1) {
    if (this.#currentSprite) {
      const { frames } = this.#currentSprite;
      const ref =
        index === -1
          ? frames[frames.length - 1]
          : frames[Math.max(0, index - 1)];
      const delay = clampStoredFrameDelayMs(
        ref?.delay ?? DEFAULT_FRAME_DELAY_MS,
      );
      const newFrame = {
        delay,
        pixels: new Array(
          this.#currentSprite.width * this.#currentSprite.height,
        ).fill(TRANSPARENT),
      };
      this.#edit(() => {
        if (index === -1) {
          frames.push(newFrame);
        } else {
          frames.splice(index, 0, newFrame);
        }
        this.#currentSprite.frameCount = frames.length;
      });
      this.#saveCurrentSprite();
      this.#emitChangeEvent("update", ["currentSprite"]);
    }
  }

  deleteFrame(index) {
    if (
      this.#currentSprite &&
      this.#currentSprite.frames.length > 1 &&
      index >= 0 &&
      index < this.#currentSprite.frames.length
    ) {
      this.#edit(() => {
        const { frames } = this.#currentSprite;
        frames.splice(index, 1);
        this.#currentSprite.frameCount = frames.length;
      });
      this.#saveCurrentSprite();
      this.#emitChangeEvent("update", ["currentSprite"]);
    }
  }

  getPixel(frameIndex, pixelIndex) {
    return (
      this.#currentSprite?.frames?.[frameIndex]?.pixels?.[pixelIndex] ??
      TRANSPARENT
    );
  }

  /** Does not save, because a stroke sets many pixels; call commitEdit() or flush() after it. */
  setPixel(frameIndex, pixelIndex, pixel) {
    const frame = this.#requireFrame(frameIndex);
    const { pixels } = frame;
    if (pixels[pixelIndex] === undefined) {
      throw new RangeError(`No pixel at index ${pixelIndex}`);
    }
    assertPixel(pixel, this.#currentSprite.palette.length);
    if (pixels[pixelIndex] === pixel) {
      return;
    }
    this.#edit(() => {
      const nextPixels = pixels.slice();
      nextPixels[pixelIndex] = pixel;
      this.#currentSprite.frames[frameIndex] = { ...frame, pixels: nextPixels };
    });
    this.#unsavedPixels = true;
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  saveToHistory() {
    if (!this.currentSpriteIsEmpty) {
      const copy = JSON.parse(JSON.stringify(this.#currentSprite));
      if (!copy.id) {
        copy.id = v4WithTimestamp();
      }
      this.#spriteHistory.unshift(copy);
      this.#saveHistory();
      this.#emitChangeEvent("add", ["spriteHistory"]);
    }
  }

  loadFromHistory(id) {
    // Already the active sprite: history[0] and currentSprite share one object
    // after a prior load. Re-"loading" would push a clone then the same object,
    // duplicating the top history row.
    if (this.#currentSprite?.id === id) {
      return;
    }

    const spriteIndex = this.#spriteHistory.findIndex(
      (sprite) => sprite.id === id,
    );
    if (spriteIndex === -1) {
      console.warn("[DataStore] Sprite not found in history.", id);
      return;
    }

    this.#assertNoOpenEdit();
    const sprite = this.#spriteHistory[spriteIndex];

    // Remove the selected sprite from its current position
    this.#spriteHistory.splice(spriteIndex, 1);

    // Snapshot outgoing work only if it isn't already a history row (same object
    // ref). After a prior load, currentSprite === history[0]; unshifting a copy
    // here would leave the original next to the clone at indices 1 and 2.
    if (
      this.#currentSprite &&
      !this.currentSpriteIsEmpty &&
      !this.#spriteHistory.includes(this.#currentSprite)
    ) {
      const copy = JSON.parse(JSON.stringify(this.#currentSprite));
      if (!copy.id) {
        copy.id = v4WithTimestamp();
      }
      this.#spriteHistory.unshift(copy);
    }

    // Selected sprite becomes the front of the list (after optional snapshot)
    this.#spriteHistory.unshift(sprite);

    // Load the selected sprite as current
    this.#currentSprite = sprite;
    this.#clearUndo();
    this.#saveCurrentSprite();
    this.#saveHistory();
    this.#emitChangeEvent("load", ["currentSprite", "spriteHistory"]);
  }

  deleteFromHistory(index) {
    if (index >= 0 && index < this.#spriteHistory.length) {
      this.#spriteHistory.splice(index, 1);
      this.#saveHistory();
      this.#emitChangeEvent("delete", ["spriteHistory"]);
    }
  }

  deleteFromHistoryById(id) {
    const index = this.#spriteHistory.findIndex((sprite) => sprite.id === id);
    if (index !== -1) {
      this.#spriteHistory.splice(index, 1);
      this.#saveHistory();
      this.#emitChangeEvent("delete", ["spriteHistory"]);
    }
  }

  clearHistory() {
    this.#assertReady();
    this.#spriteHistory = [];
    this.#saveHistory();
    this.#emitChangeEvent("delete", ["spriteHistory"]);
  }

  newSprite(width = 16, height = 16, frameCount = 1) {
    this.#assertReady();
    this.#assertNoOpenEdit();
    this.#currentSprite = createDefaultSprite(width, height, frameCount);
    this.#clearUndo();
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  /** Throws if the JSON is not a readable sprite. */
  import(jsonData) {
    this.#assertReady();
    this.#assertNoOpenEdit();
    this.#currentSprite = parseSprite(JSON.parse(jsonData));
    this.#clearUndo();
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  export() {
    return JSON.stringify(serializeSprite(this.#currentSprite));
  }
}

const singleton = Object.freeze(new DataStore());

export default singleton;
