import { h, requireElement } from "/src/domUtils.js";
import type { Sprite } from "/src/spriteTypes.js";
import { serviceWorkerManager } from "/src/ServiceWorkerManager.js";
import "/components/UpdateNotification.js";
import "/components/HistoryList.js";
import "/components/SpriteAnimationPreview.js";
import "/components/ConfirmationModal.js";
import "/components/ExportModal.js";
import "/components/HelpModal.js";
import "/components/GrowlToast.js";
import "/components/FrameNav.js";
import "/components/PalettePicker.js";
import "/components/WelcomeDialog.js";
import { SpriteEditorTools as TOOLS } from "/components/SpriteEditor.js";
import DataStore from "/src/DataStore.js";
import { ANVIL_SMASH_ANIM } from "/src/defaultSprites.js";
import { frameStepForKey } from "/src/frameShortcuts.js";
import { DEFAULT_FRAME_DELAY_MS } from "/src/frameTiming.js";
import { remapPixels, TRANSPARENT } from "/src/palette.js";
import {
  deserializeFrame,
  deserializeSprite,
  serializeFrame,
} from "/src/spriteCodec.js";
import { importSpriteFromFile } from "/src/spriteImport.js";

const whenLoaded = Promise.all([
  customElements.whenDefined("update-notification"),
  customElements.whenDefined("history-list"),
  customElements.whenDefined("sprite-animation-preview"),
  customElements.whenDefined("sprite-editor"),
  customElements.whenDefined("frame-nav"),
  customElements.whenDefined("palette-picker"),
  customElements.whenDefined("confirmation-modal"),
  customElements.whenDefined("export-modal"),
  customElements.whenDefined("help-modal"),
  customElements.whenDefined("welcome-dialog"),
]);

whenLoaded.then(async () => {
  let currentSprite: Sprite | null = null;
  let currentFrame = 0;

  const spriteEditor = requireElement(
    document,
    "sprite-editor",
    "#sprite-editor",
  );
  const spritePreview = requireElement(
    document,
    "sprite-animation-preview",
    "#sprite-preview",
  );
  spriteEditor.onSetPixel = (frameIndex, pixelIndex, pixel) => {
    DataStore.setPixel(frameIndex, pixelIndex, pixel);
  };
  spriteEditor.onStrokeStart = () => DataStore.beginEdit();
  spriteEditor.onStrokeEnd = () => DataStore.commitEdit();
  // Closing or reloading mid-stroke must not lose it.
  window.addEventListener("pagehide", () => DataStore.flush());
  spriteEditor.onSetFrame = (frameIndex, frame) => {
    DataStore.setFrame(frameIndex, frame);
  };

  const spriteWidthInput = requireElement(document, "input", "#sprite-width");
  const spriteHeightInput = requireElement(document, "input", "#sprite-height");

  function syncSpriteDimensionsFromStore() {
    spriteWidthInput.value = String(DataStore.width);
    spriteHeightInput.value = String(DataStore.height);
  }

  function applySpriteDimensionsFromInputs() {
    const w = Number(spriteWidthInput.value);
    const h = Number(spriteHeightInput.value);
    DataStore.resizeSprite(w, h);
    syncSpriteDimensionsFromStore();
  }

  // init menu bar
  const confirmationModal = requireElement(document, "confirmation-modal");
  const growlToast = requireElement(document, "growl-toast");
  const newButton = requireElement(document, "button", "#btn-new");
  newButton.addEventListener("click", async () => {
    if (!DataStore.currentSpriteIsEmpty) {
      if (!(await confirmationModal.confirm("Start a new sprite?"))) return;
      DataStore.saveToHistory();
    }
    DataStore.newSprite();
  });

  const importButton = requireElement(document, "button", "#btn-import");
  const spriteFileInput = requireElement(document, "input", "#sprite-file");
  importButton.addEventListener("click", () => spriteFileInput.click());
  spriteFileInput.addEventListener("change", async () => {
    const file = spriteFileInput.files?.[0];
    spriteFileInput.value = "";
    if (!file || importButton.disabled) return;

    importButton.disabled = true;
    try {
      const { sprite, format, userMessage } = await importSpriteFromFile(file);
      if (
        !DataStore.currentSpriteIsEmpty &&
        !(await confirmationModal.confirm(
          "Replace the current sprite? It will be saved to history.",
        ))
      ) {
        return;
      }
      DataStore.importNewSprite(sprite);
      growlToast.show(
        userMessage
          ? `Imported ${format}. ${userMessage}`
          : `Imported ${format}.`,
      );
    } catch (error) {
      console.warn("Could not import sprite.", error);
      growlToast.show(
        error instanceof Error ? error.message : "Import failed.",
      );
    } finally {
      importButton.disabled = false;
    }
  });

  const exportModal = requireElement(document, "export-modal");
  const helpModal = requireElement(document, "help-modal");
  const helpButton = requireElement(document, "button", "#btn-help");
  helpButton.addEventListener("click", () => helpModal.showModal());
  const welcomeDialog = requireElement(document, "welcome-dialog");
  const saveButton = requireElement(document, "button", "#btn-save");
  saveButton.addEventListener("click", () => {
    exportModal.showModal(DataStore.currentSprite);
  });
  exportModal.addEventListener("export", (evt) => {
    const { blob, filename, approximated } = evt.detail;
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: filename });
    a.click();
    URL.revokeObjectURL(url);
    growlToast?.show(
      `Exported ${filename}${approximated ? " (colors approximated)" : ""}`,
    );
  });
  exportModal.addEventListener("growl", (evt) => {
    growlToast?.show(evt.detail?.message ?? "Error");
  });

  spriteWidthInput.addEventListener("change", () => {
    applySpriteDimensionsFromInputs();
  });
  spriteHeightInput.addEventListener("change", () => {
    applySpriteDimensionsFromInputs();
  });

  // init undo and redo
  const undoButton = requireElement(document, "button", "#btn-undo");
  const redoButton = requireElement(document, "button", "#btn-redo");
  DataStore.addEventListener("undostatechange", () => {
    undoButton.disabled = !DataStore.canUndo;
    redoButton.disabled = !DataStore.canRedo;
  });
  function performUndo() {
    // The marquee may no longer be over the pixels it was drawn around.
    if (DataStore.canUndo) spriteEditor.clearSelection();
    DataStore.undo();
  }
  function performRedo() {
    if (DataStore.canRedo) spriteEditor.clearSelection();
    DataStore.redo();
  }
  undoButton.addEventListener("click", performUndo);
  redoButton.addEventListener("click", performRedo);

  /** Typing that has not been applied yet; the browser's own undo handles it. */
  function hasUnappliedTyping(target: EventTarget | null) {
    if (!(target instanceof HTMLInputElement)) return false;
    switch (target) {
      case spriteWidthInput:
        return target.value !== String(DataStore.width);
      case spriteHeightInput:
        return target.value !== String(DataStore.height);
      case frameDelayInput:
        return target.value !== String(DataStore.getFrame(currentFrame)?.delay);
      default:
        return false;
    }
  }
  function isModalOpen() {
    return (
      confirmationModal.isOpen ||
      exportModal.isOpen ||
      helpModal.isOpen ||
      welcomeDialog.isOpen
    );
  }
  document.addEventListener("keydown", (event) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    if (isModalOpen()) return;
    const key = event.key.toLowerCase();
    const isUndo = key === "z" && !event.shiftKey;
    const isRedo =
      (key === "z" && event.shiftKey) ||
      (key === "y" && event.ctrlKey && !event.shiftKey);
    if (!isUndo && !isRedo) return;
    if (hasUnappliedTyping(event.target)) return;
    event.preventDefault();
    if (isUndo) {
      performUndo();
    } else {
      performRedo();
    }
  });

  // init controls
  const pencilButton = requireElement(document, "button", "#pencil");
  const eraserButton = requireElement(document, "button", "#eraser");
  const paintBucketButton = requireElement(document, "button", "#paint-bucket");
  const palettePicker = requireElement(document, "palette-picker");
  palettePicker.addEventListener("palette-select", (event) => {
    spriteEditor.colorIndex = event.detail.index;
  });
  palettePicker.addEventListener("palette-color-change", (event) => {
    DataStore.setPaletteColor(event.detail.index, event.detail.rgb);
  });
  spriteEditor.onPickColor = (index) => {
    palettePicker.selectedIndex = index;
    palettePicker.revealSelected();
    spriteEditor.colorIndex = index;
  };
  function syncPalettePicker() {
    if (!currentSprite) return;
    palettePicker.palette = currentSprite.palette;
    // The picker resets its selection if this palette has no such slot.
    spriteEditor.colorIndex = palettePicker.selectedIndex;
  }
  let currentToolButton = pencilButton;
  pencilButton.addEventListener("click", () => {
    currentToolButton.classList.remove("active");
    spriteEditor.tool = TOOLS.PENCIL;
    pencilButton.classList.add("active");
    currentToolButton = pencilButton;
  });
  eraserButton.addEventListener("click", () => {
    currentToolButton.classList.remove("active");
    spriteEditor.tool = TOOLS.ERASER;
    eraserButton.classList.add("active");
    currentToolButton = eraserButton;
  });
  paintBucketButton.addEventListener("click", () => {
    currentToolButton.classList.remove("active");
    spriteEditor.tool = TOOLS.FILL;
    paintBucketButton.classList.add("active");
    currentToolButton = paintBucketButton;
  });
  const marqueeButton = requireElement(document, "button", "#marquee");
  marqueeButton.addEventListener("click", () => {
    currentToolButton.classList.remove("active");
    spriteEditor.tool = TOOLS.MARQUEE;
    marqueeButton.classList.add("active");
    currentToolButton = marqueeButton;
  });
  const dropperButton = requireElement(document, "button", "#dropper");
  dropperButton.addEventListener("click", () => {
    currentToolButton.classList.remove("active");
    spriteEditor.tool = TOOLS.EYEDROPPER;
    dropperButton.classList.add("active");
    currentToolButton = dropperButton;
  });

  const frameNav = requireElement(document, "frame-nav");
  function syncFrameNav() {
    frameNav.dimensions = {
      width: currentSprite?.width ?? 16,
      height: currentSprite?.height ?? 16,
    };
    frameNav.palette = currentSprite?.palette ?? [null];
    frameNav.frames = currentSprite?.frames ?? [];
    frameNav.frameIndex = currentFrame;
    frameNav.frameTotal = currentSprite?.frameCount ?? 1;
  }
  syncFrameNav();
  const frameDelayInput = requireElement(
    document,
    "input",
    "#sprite-frame-delay",
  );
  function syncFrameDelayFromStore() {
    const d = DataStore.getFrame(currentFrame)?.delay;
    frameDelayInput.value = String(
      typeof d === "number" && Number.isFinite(d) ? d : DEFAULT_FRAME_DELAY_MS,
    );
  }
  frameNav.addEventListener("frame-select", (e) => {
    currentFrame = e.detail.index;
    spriteEditor.frameIndex = currentFrame;
    spritePreview.frameIndex = currentFrame;
    syncFrameNav();
    syncFrameDelayFromStore();
  });
  document.addEventListener("keydown", (event) => {
    const step = frameStepForKey(event);
    if (!step || !currentSprite || isModalOpen()) return;
    event.preventDefault();
    frameNav.stepFrame(step);
  });
  frameNav.addEventListener("frame-previous", () => {
    currentFrame = Math.max(currentFrame - 1, 0);
    spriteEditor.frameIndex = currentFrame;
    spritePreview.frameIndex = currentFrame;
    syncFrameNav();
    syncFrameDelayFromStore();
  });
  frameNav.addEventListener("frame-next", () => {
    currentFrame = Math.min(
      currentFrame + 1,
      (currentSprite?.frameCount ?? 1) - 1,
    );
    spriteEditor.frameIndex = currentFrame;
    spritePreview.frameIndex = currentFrame;
    syncFrameNav();
    syncFrameDelayFromStore();
  });
  frameNav.addEventListener("frame-add", () => {
    DataStore.addFrame(currentFrame + 1);
    currentFrame = Math.min(
      currentFrame + 1,
      (currentSprite?.frameCount ?? 1) - 1,
    );
    spriteEditor.frameIndex = currentFrame;
    spritePreview.frameIndex = currentFrame;
    syncFrameNav();
    syncFrameDelayFromStore();
  });
  frameNav.addEventListener("frame-remove", () => {
    if ((currentSprite?.frameCount ?? 1) <= 1) {
      growlToast?.show("You must have at least one frame");
      return;
    }
    const deletedFrameIndex = currentFrame;
    DataStore.deleteFrame(deletedFrameIndex);
    // The store's change listener may already have clamped currentFrame.
    currentFrame = Math.max(deletedFrameIndex - 1, 0);
    spriteEditor.frameIndex = currentFrame;
    spritePreview.frameIndex = currentFrame;
    syncFrameNav();
    syncFrameDelayFromStore();
  });
  frameDelayInput.addEventListener("change", () => {
    DataStore.setFrameDelay(currentFrame, frameDelayInput.value);
    syncFrameDelayFromStore();
  });

  const frameCopyButton = requireElement(document, "button", "#frame-copy");
  frameCopyButton.addEventListener("click", async () => {
    const sprite = DataStore.currentSprite;
    if (!sprite) return;
    const frame = serializeFrame(sprite, currentFrame);
    await navigator.clipboard.writeText(JSON.stringify(frame));
    growlToast?.show("Frame copied to clipboard");
  });

  async function pasteFrame() {
    const clipboardData = await navigator.clipboard.readText();
    let frame;
    try {
      frame = deserializeFrame(JSON.parse(clipboardData));
    } catch (error) {
      console.warn("Cannot paste clipboard data as a frame.", error);
      growlToast?.show("Clipboard does not contain a valid frame");
      return;
    }
    const sprite = DataStore.currentSprite;
    if (!sprite) return;
    const { width, height, palette } = sprite;
    if (frame.width !== width || frame.height !== height) {
      growlToast?.show(
        `Cannot paste a ${frame.width}x${frame.height} frame into a ${width}x${height} sprite`,
      );
      return;
    }
    const { pixels, approximated } = remapPixels(
      frame.pixels,
      frame.palette,
      palette,
    );
    DataStore.setFrame(currentFrame, { delay: frame.delay, pixels });
    if (approximated > 0) {
      growlToast?.show(
        `${approximated} ${approximated === 1 ? "color" : "colors"} approximated to fit this palette`,
      );
    }
  }
  const framePasteButton = requireElement(document, "button", "#frame-paste");
  framePasteButton.addEventListener("click", async () => {
    const frame = DataStore.getFrame(currentFrame);
    if (!frame) return;
    const currentFrameIsEmpty = frame.pixels.every(
      (pixel) => pixel === TRANSPARENT,
    );
    if (
      !currentFrameIsEmpty &&
      !(await confirmationModal.confirm(
        "Overwrite current frame with clipboard data?",
      ))
    ) {
      return;
    }
    await pasteFrame();
  });

  const historyList = requireElement(document, "history-list");
  historyList.addEventListener("select", (event) => {
    const id = event.detail.id;
    DataStore.loadFromHistory(id);
    currentSprite = DataStore.currentSprite;
    historyList.items = DataStore.spriteHistory;
    spriteEditor.sprite = currentSprite;
    spritePreview.sprite = currentSprite;
    spriteEditor.frameIndex = currentFrame;
    spritePreview.frameIndex = currentFrame;
  });
  historyList.addEventListener("remove", (event) => {
    DataStore.deleteFromHistoryById(event.detail.id);
  });
  // end controls init

  // init service worker
  const updateNotification = requireElement(document, "update-notification");

  window.addEventListener("sw-update-available", (event) => {
    console.log("Service worker update available, showing notification");
    updateNotification.show(event.detail.pendingWorker);
  });

  await serviceWorkerManager.register();
  // end service worker init

  // init data store
  DataStore.addEventListener("change", async (evt) => {
    switch (evt.detail.changeType) {
      case "init":
        currentSprite = evt.detail.currentSprite;
        spriteEditor.sprite = currentSprite;
        spritePreview.sprite = currentSprite;

        // populate history list
        historyList.items = evt.detail.spriteHistory ?? [];
        syncFrameNav();
        syncPalettePicker();
        syncFrameDelayFromStore();
        syncSpriteDimensionsFromStore();
        spriteEditor.frameIndex = currentFrame;
        spritePreview.frameIndex = currentFrame;
        break;
      case "add":
        if (evt.detail.affectedRecords?.includes("spriteHistory")) {
          historyList.items = evt.detail.spriteHistory ?? [];
        }
        break;
      case "update":
        if (evt.detail.affectedRecords?.includes("currentSprite")) {
          currentSprite = evt.detail.currentSprite;
          // Undo and redo show the frame they changed.
          currentFrame = evt.detail.focusFrame ?? currentFrame;
          spriteEditor.sprite = currentSprite;
          spritePreview.sprite = currentSprite;
          const frameCount = currentSprite?.frameCount ?? 1;
          currentFrame = Math.min(Math.max(currentFrame, 0), frameCount - 1);
          syncFrameNav();
          syncPalettePicker();
          syncFrameDelayFromStore();
          syncSpriteDimensionsFromStore();
          spriteEditor.frameIndex = currentFrame;
          spritePreview.frameIndex = currentFrame;
        }
        break;
      case "load":
        if (evt.detail.affectedRecords?.includes("spriteHistory")) {
          historyList.items = evt.detail.spriteHistory ?? [];
        }
        if (evt.detail.affectedRecords?.includes("currentSprite")) {
          currentSprite = evt.detail.currentSprite;
          spriteEditor.sprite = currentSprite;
          spritePreview.sprite = currentSprite;
          const frameCount = currentSprite?.frameCount ?? 1;
          currentFrame = Math.min(Math.max(currentFrame, 0), frameCount - 1);
          syncFrameNav();
          syncPalettePicker();
          syncFrameDelayFromStore();
          syncSpriteDimensionsFromStore();
          spriteEditor.frameIndex = currentFrame;
          spritePreview.frameIndex = currentFrame;
        }
        break;
      case "delete":
        if (evt.detail.affectedRecords?.includes("spriteHistory")) {
          historyList.items = evt.detail.spriteHistory ?? [];
        }
        break;
      default:
        // no action to take otherwise
        break;
    }
  });

  try {
    await DataStore.init();
  } catch (error) {
    // Not a toast: any click dismisses those, and the app stays unusable.
    requireElement(document, "p", "#load-error").hidden = false;
    throw error;
  }
  // end data store init

  if (DataStore.isFirstRun) {
    const sample = {
      ...deserializeSprite(ANVIL_SMASH_ANIM),
      id: ANVIL_SMASH_ANIM.id,
    };
    // Either choice saves a sprite, so the dialog does not come back.
    if ((await welcomeDialog.choose(sample)) === "sample") {
      DataStore.importNewSprite(sample);
    } else {
      DataStore.newSprite();
    }
  }
});
