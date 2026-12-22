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

let instance;
class DataStore extends EventTarget {
  #currentSprite = null;
  #spriteHistory = [];
  /** False until init() succeeds, so unreadable data is never overwritten. */
  #ready = false;
  /** True while setPixel changes are not yet in localStorage. */
  #unsavedPixels = false;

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

  /** Save pixels drawn with setPixel. Call when a stroke ends. */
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

  #emitChangeEvent(changeType, affectedRecords) {
    const changeEvent = new CustomEvent("change", {
      detail: {
        currentSprite: this.#currentSprite,
        spriteHistory: this.#spriteHistory,
        changeType,
        affectedRecords,
      },
    });
    this.dispatchEvent(changeEvent);
  }

  get currentSprite() {
    return this.#currentSprite;
  }

  set currentSprite(sprite) {
    this.#assertReady();
    if (!sprite.id) {
      sprite.id = v4WithTimestamp();
    }
    migrateSpriteTiming(sprite);
    this.#currentSprite = sprite;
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
    palette[index] = rgb;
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

    for (const frame of this.#currentSprite.frames) {
      frame.pixels = resizePixelGrid(oldW, oldH, newW, newH, frame.pixels);
    }

    this.#currentSprite.width = newW;
    this.#currentSprite.height = newH;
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
    frames[index] = {
      delay: clampStoredFrameDelayMs(image.delay ?? prev.delay),
      pixels,
    };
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
    frame.delay = clampStoredFrameDelayMs(valueMs);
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
      if (index === -1) {
        this.#currentSprite.frames.push(newFrame);
      } else {
        this.#currentSprite.frames.splice(index, 0, newFrame);
      }
      this.#currentSprite.frameCount = this.#currentSprite.frames.length;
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
      this.#currentSprite.frames.splice(index, 1);
      this.#currentSprite.frameCount = this.#currentSprite.frames.length;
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

  /** Does not save, because a stroke sets many pixels; call flush() after it. */
  setPixel(frameIndex, pixelIndex, pixel) {
    const { pixels } = this.#requireFrame(frameIndex);
    if (pixels[pixelIndex] === undefined) {
      throw new RangeError(`No pixel at index ${pixelIndex}`);
    }
    assertPixel(pixel, this.#currentSprite.palette.length);
    pixels[pixelIndex] = pixel;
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
    this.#currentSprite = createDefaultSprite(width, height, frameCount);
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  /** Throws if the JSON is not a readable sprite. */
  import(jsonData) {
    this.#assertReady();
    this.#currentSprite = parseSprite(JSON.parse(jsonData));
    this.#saveCurrentSprite();
    this.#emitChangeEvent("update", ["currentSprite"]);
  }

  export() {
    return JSON.stringify(serializeSprite(this.#currentSprite));
  }
}

const singleton = Object.freeze(new DataStore());

export default singleton;
