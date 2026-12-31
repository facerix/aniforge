/**
 * ExportModal Web Component
 * Export a sprite as a PNG spritesheet, GIF, APNG, or AFF file.
 *
 * Usage:
 *   const modal = document.querySelector('export-modal');
 *   modal.addEventListener('export', (evt) => { evt.detail.blob, evt.detail.filename, evt.detail.approximated });
 *   modal.addEventListener('cancel', () => { ... });
 *   modal.showModal(sprite: Sprite | null);
 */

import { serializeAff } from "/src/affCodec.js";
import { h, CreateSvg } from "/src/domUtils.js";
import {
  exportDelayMsForApng,
  exportDelayMsForGif,
  frameDelayOrDefault,
} from "/src/frameTiming.js";
import { colorHex, toGifColorTable, TRANSPARENT } from "/src/palette.js";

import type { ComponentEventListener } from "/src/domUtils.js";
import type { Palette, Sprite, SpriteFrame } from "/src/spriteTypes.js";

interface ExportEvents {
  export: { blob: Blob; filename: string; approximated: boolean };
  growl: { message: string };
}

const closeIconSvg = CreateSvg(
  '<path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  "24",
  "24",
);

const FORMATS = [
  { id: "png", label: "PNG", ext: ".png", mime: "image/png" },
  { id: "gif", label: "GIF", ext: ".gif", mime: "image/gif" },
  {
    id: "apng",
    label: "APNG",
    ext: ".png",
    mime: "image/png",
  },
  { id: "aff", label: "AFF", ext: ".aff", mime: "application/x-aniforge" },
];

/** GIF color table limit, including the transparent entry. */
const GIF_MAX_COLORS = 256;

const CSS = `
:host {
  --export-primary: #4a4a4a;
  --export-border: rgba(0, 0, 0, 0.12);
  --export-focus: rgba(74, 74, 74, 0.4);
  --export-bg: #ffffff;
  --export-header-bg: #f5f5f5;

  dialog[open] {
    display: flex;
    flex-direction: column;
    min-width: 320px;
    max-width: 520px;
    width: 90vw;
    padding: 0;
    border: 1px solid var(--export-border);
    border-radius: 8px;
    background-color: var(--export-bg);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  }

  ::backdrop {
    background-color: rgba(0, 0, 0, 0.5);
  }

  header {
    padding: 1em 1.5em;
    background-color: var(--export-header-bg);
    border-bottom: 1px solid var(--export-border);
    display: flex;
    justify-content: space-between;
    align-items: center;

    h3 {
      margin: 0;
      font-size: 1.25em;
      color: var(--export-primary);
      font-weight: 500;
    }

    #close-modal {
      background: none;
      border: none;
      padding: 0;
      width: 1.5em;
      height: 1.5em;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: var(--export-primary);
    }

    #close-modal:hover {
      opacity: 0.7;
    }

    #close-modal:focus {
      outline: none;
    }

    #close-modal:focus-visible {
      outline: 2px solid var(--export-focus);
      outline-offset: 2px;
    }
  }

  form {
    flex: 1;
    padding: 1.5em;
    display: flex;
    flex-direction: column;
    gap: 1.25em;

    .preview-section {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;

      label {
        font-size: 0.9em;
        color: var(--export-primary);
      }

      .preview-wrap {
        border: 1px solid var(--export-border);
        background: #fff;
        max-width: 100%;
        overflow: auto;
        max-height: 180px;

        canvas {
          display: block;
          image-rendering: pixelated;
          image-rendering: crisp-edges;
        }
      }
    }

    .format-row,
    .filename-row {
      display: flex;
      flex-direction: column;
      gap: 6px;

      label {
        font-size: 0.9em;
        color: var(--export-primary);
      }

      select,
      input {
        padding: 0.5em 0.75em;
        border: 2px solid var(--export-border);
        border-radius: 6px;
        font-size: 0.95em;
        font-family: inherit;
      }

      select:focus,
      input:focus {
        outline: none;
        border-color: var(--export-focus);
      }

      select option:disabled {
        color: #999;
      }

      #aff-help {
        margin: 0;
        color: var(--export-primary);
        font-size: 0.875em;
        line-height: 1.45;
      }
    }

    .actions {
      display: flex;
      gap: 0.75em;
      justify-content: flex-end;
      margin-top: 0.25em;

      button {
        padding: 0.5em 1.25em;
        border: 1px solid var(--export-border);
        border-radius: 6px;
        font-size: 0.95em;
        font-family: inherit;
        cursor: pointer;
        font-weight: 500;
      }

      button:focus {
        outline: none;
      }

      button:focus-visible {
        outline: 2px solid var(--export-focus);
        outline-offset: 2px;
      }

      #btnCancel {
        background-color: transparent;
        color: var(--export-primary);
      }

      #btnCancel:hover {
        background-color: rgba(0, 0, 0, 0.05);
        border-color: var(--export-primary);
      }

      #btnExport {
        background-color: var(--export-primary);
        color: white;
        border: none;
      }

      #btnExport:hover:not(:disabled) {
        opacity: 0.9;
      }

      #btnExport:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }
  }

  dialog,
  ::backdrop {
    transition: opacity 0.25s allow-discrete;
    opacity: 0;
  }

  dialog[open],
  dialog[open]::backdrop {
    opacity: 1;
  }

  @starting-style {
    dialog[open],
    dialog[open]::backdrop {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    @starting-style {
      dialog[open] {
        transform: translateY(-12px);
      }

      dialog[open],
      dialog[open]::backdrop {
        opacity: 0;
      }
    }

    dialog[open] {
      animation: exportSlideIn 0.25s ease;
    }
  }

  @keyframes exportSlideIn {
    from {
      transform: translateY(-12px);
      opacity: 0;
    }
    to {
      transform: translateY(0);
      opacity: 1;
    }
  }
}
`;

/**
 * Render a single frame's pixels to a 2D context at the given offset.
 */
function drawFrameToContext(
  ctx: CanvasRenderingContext2D,
  frame: SpriteFrame,
  palette: Palette,
  frameWidth: number,
  offsetX: number,
  scale = 1,
) {
  const w = frameWidth;
  for (let i = 0; i < frame.pixels.length; i++) {
    const pixel = frame.pixels[i];
    if (pixel === TRANSPARENT) continue;
    const x = (i % w) * scale + offsetX;
    const y = Math.floor(i / w) * scale;
    ctx.fillStyle = colorHex(palette, pixel);
    ctx.fillRect(x, y, scale, scale);
  }
}

/**
 * Build sprite-sheet dimensions: all frames in a horizontal row.
 */
function spriteSheetLayout(sprite: Sprite, scale = 1, gap = 1) {
  const fw = sprite.width * scale;
  const fh = sprite.height * scale;
  const n = sprite.frames.length;
  const sheetWidth = n * fw + (n - 1) * gap;
  const sheetHeight = fh;
  return { sheetWidth, sheetHeight, frameWidth: fw, frameHeight: fh, gap };
}

/**
 * Create sprite-sheet canvas (1:1 pixel scale for export quality).
 */
function createSpriteSheetCanvas(sprite: Sprite, scale = 1) {
  const gap = scale;
  const {
    sheetWidth,
    sheetHeight,
    frameWidth,
    gap: layoutGap,
  } = spriteSheetLayout(sprite, scale, gap);
  const canvas = h("canvas", { width: sheetWidth, height: sheetHeight });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create a 2D canvas context");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, sheetWidth, sheetHeight);

  let x = 0;
  for (const frame of sprite.frames) {
    drawFrameToContext(ctx, frame, sprite.palette, sprite.width, x, scale);
    x += frameWidth + layoutGap;
  }
  return canvas;
}

/**
 * Convert sprite frames to RGBA Uint8Array.
 */
function spriteToRgbaFrames(sprite: Sprite) {
  const w = sprite.width;
  const h = sprite.height;
  const stride = w * h * 4;
  return sprite.frames.map((frame) => {
    const buf = new Uint8Array(stride);
    for (let i = 0; i < frame.pixels.length; i++) {
      const pixel = frame.pixels[i];
      if (pixel === TRANSPARENT) continue; // the buffer starts out transparent
      const rgb = sprite.palette[pixel]!;
      const j = i * 4;
      buf[j] = (rgb >> 16) & 255;
      buf[j + 1] = (rgb >> 8) & 255;
      buf[j + 2] = rgb & 255;
      buf[j + 3] = 255;
    }
    return buf;
  });
}

class ExportModal extends HTMLElement {
  declare addEventListener: ComponentEventListener<ExportEvents>;
  #ready = false;
  #sprite: Sprite | null = null;
  #modal: HTMLDialogElement | null = null;
  #previewCanvas: HTMLCanvasElement | null = null;
  #formatSelect: HTMLSelectElement | null = null;
  #affHelp: HTMLParagraphElement | null = null;
  #filenameInput: HTMLInputElement | null = null;
  #btnExport: HTMLButtonElement | null = null;

  get isOpen() {
    return this.#modal?.open ?? false;
  }

  connectedCallback() {
    const shadow = this.attachShadow({ mode: "open" });
    shadow.appendChild(h("style", { textContent: CSS }));

    const closeIcon = closeIconSvg.cloneNode(true);
    this.#formatSelect = h(
      "select",
      { id: "format-select" },
      FORMATS.map(({ id, label }) =>
        h("option", { value: id, textContent: label }),
      ),
    );
    this.#affHelp = h("p", {
      id: "aff-help",
      hidden: true,
      textContent:
        "AFF (Aniforge File Format) keeps your palette, frames, and timing editable. Use Import Sprite to reopen an .aff file.",
    });

    this.#filenameInput = h("input", {
      type: "text",
      id: "filename-input",
      placeholder: "sprite",
      autocomplete: "off",
    });

    this.#btnExport = h("button", {
      type: "button",
      id: "btnExport",
      innerText: "Export",
    });

    this.#modal = h("dialog", { closedBy: "any" }, [
      h("header", {}, [
        h("h3", { innerText: "Export Sprite" }),
        h("button", { id: "close-modal" }, [closeIcon]),
      ]),
      h("form", { method: "dialog", autocomplete: "off" }, [
        h("div", { className: "preview-section" }, [
          h("label", { innerText: "Sprite Sheet Preview" }),
          h("div", { className: "preview-wrap" }, [
            (this.#previewCanvas = h("canvas", {}, null)),
          ]),
        ]),
        h("div", { className: "format-row" }, [
          h("label", { htmlFor: "format-select", innerText: "Format" }),
          this.#formatSelect,
          this.#affHelp,
        ]),
        h("div", { className: "filename-row" }, [
          h("label", { htmlFor: "filename-input", innerText: "Filename" }),
          this.#filenameInput,
        ]),
        h("div", { className: "actions" }, [
          h("button", { type: "button", id: "btnCancel", innerText: "Cancel" }),
          this.#btnExport,
        ]),
      ]),
    ]);
    shadow.appendChild(this.#modal);
    this.#init();
  }

  #init() {
    if (this.#ready || !this.#formatSelect || !this.#btnExport || !this.#modal)
      return;
    const closeHandler = () => this.#onClose();
    this.shadowRoot!.querySelector("#close-modal")!.addEventListener(
      "click",
      closeHandler,
    );
    this.shadowRoot!.querySelector("#btnCancel")!.addEventListener(
      "click",
      closeHandler,
    );

    this.#formatSelect.addEventListener("change", () => this.#onFormatChange());
    this.#btnExport.addEventListener("click", () => this.#onExport());

    this.#modal.addEventListener("cancel", () => this.#onClose());
    this.#ready = true;
  }

  #onClose() {
    this.dispatchEvent(new CustomEvent("cancel", { bubbles: true }));
    this.#modal?.close();
  }

  #onFormatChange() {
    this.#updateFilenameExtension();
    if (!this.#formatSelect || !this.#affHelp) return;

    const isAff = this.#formatSelect.value === "aff";
    this.#affHelp.hidden = !isAff;
    if (isAff) {
      this.#formatSelect.setAttribute("aria-describedby", this.#affHelp.id);
    } else {
      this.#formatSelect.removeAttribute("aria-describedby");
    }
  }

  #updateFilenameExtension() {
    const format = this.#formatSelect?.value;
    const fmt = FORMATS.find((f) => f.id === format);
    const input = this.#filenameInput;
    if (!fmt || !input) return;
    let base = input.value.trim() || "sprite";
    const ext = fmt.ext;
    if (base.endsWith(ext)) {
      return;
    }
    const dot = base.lastIndexOf(".");
    if (dot >= 0) {
      base = base.slice(0, dot);
    }
    input.value = base + ext;
  }

  #renderPreview() {
    const sprite = this.#sprite;
    if (!sprite?.frames?.length || !this.#previewCanvas) return;

    const maxPreviewPx = 280;
    const scale = Math.max(
      1,
      Math.min(
        Math.floor(maxPreviewPx / (sprite.width * sprite.frames.length)),
        Math.floor(maxPreviewPx / sprite.height),
      ),
    );
    const canvas = createSpriteSheetCanvas(sprite, scale);
    this.#previewCanvas.width = canvas.width;
    this.#previewCanvas.height = canvas.height;
    const ctx = this.#previewCanvas.getContext("2d");
    ctx?.drawImage(canvas, 0, 0);
  }

  async #onExport() {
    const sprite = this.#sprite;
    const formatId = this.#formatSelect?.value;
    const fmt = FORMATS.find((f) => f.id === formatId);
    if (!sprite || !fmt || !this.#filenameInput) return;

    let base = this.#filenameInput.value.trim() || "sprite";
    if (!base.endsWith(fmt.ext)) {
      const dot = base.lastIndexOf(".");
      base = dot >= 0 ? base.slice(0, dot) + fmt.ext : base + fmt.ext;
    }

    let blob: Blob | null;
    let approximated = false;
    const filename = base;

    try {
      if (formatId === "aff") {
        blob = new Blob([serializeAff(sprite)], { type: fmt.mime });
      } else if (formatId === "png") {
        const canvas = createSpriteSheetCanvas(sprite, 1);
        blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
      } else if (formatId === "gif") {
        approximated = sprite.palette.length > GIF_MAX_COLORS;
        blob = approximated
          ? await this.#exportQuantizedGif(sprite)
          : await this.#exportGif(sprite);
      } else if (formatId === "apng") {
        blob = await this.#exportApng(sprite);
      } else {
        return;
      }
    } catch (err) {
      this.dispatchEvent(
        new CustomEvent("growl", {
          bubbles: true,
          detail: {
            message:
              "Export failed: " +
              (err instanceof Error ? err.message : String(err)),
          },
        }),
      );
      return;
    }

    if (blob) {
      this.dispatchEvent(
        new CustomEvent("export", {
          bubbles: true,
          detail: { blob, filename, approximated },
        }),
      );
      this.#onClose();
    }
  }

  async #exportGif(sprite: Sprite) {
    const { GIFEncoder } = await import("/vendor/gifenc.js");
    const palette = toGifColorTable(sprite.palette);
    const gif = GIFEncoder();
    for (const frame of sprite.frames) {
      gif.writeFrame(
        Uint8Array.from(frame.pixels),
        sprite.width,
        sprite.height,
        {
          palette,
          delay: exportDelayMsForGif(frameDelayOrDefault(frame)),
          transparent: true,
          transparentIndex: TRANSPARENT,
        },
      );
    }
    gif.finish();
    return new Blob([gif.bytes()], { type: "image/gif" });
  }

  /** For migrated sprites with more colors than a GIF color table can hold. */
  async #exportQuantizedGif(sprite: Sprite) {
    const { GIFEncoder, quantize, applyPalette } =
      await import("/vendor/gifenc.js");
    const w = sprite.width;
    const h = sprite.height;
    const rgbaFrames = spriteToRgbaFrames(sprite);

    const totalLen = rgbaFrames.reduce((s, f) => s + f.length, 0);
    const combined = new Uint8Array(totalLen);
    let off = 0;
    for (const f of rgbaFrames) {
      combined.set(f, off);
      off += f.length;
    }

    const palette = quantize(combined, 256, {
      format: "rgba4444",
      clearAlpha: false,
    });
    let transparentIndex = -1;
    for (let i = 0; i < palette.length; i++) {
      const c = palette[i];
      if (c.length >= 4 && c[3] === 0) {
        transparentIndex = i;
        break;
      }
    }

    const gif = GIFEncoder();
    let first = true;
    for (let i = 0; i < rgbaFrames.length; i++) {
      const rgba = rgbaFrames[i];
      const index = applyPalette(rgba, palette, "rgba4444");
      const delayMs = exportDelayMsForGif(
        frameDelayOrDefault(sprite.frames[i]),
      );
      gif.writeFrame(index, w, h, {
        palette,
        delay: delayMs,
        transparent: transparentIndex >= 0,
        transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
        first,
      });
      first = false;
    }
    gif.finish();
    const bytes = gif.bytes();
    return new Blob([bytes], { type: "image/gif" });
  }

  async #exportApng(sprite: Sprite) {
    const UPNG = await import("/vendor/upng-js.js").then((m) => m.default);
    const w = sprite.width;
    const h = sprite.height;
    const rgbaFrames = spriteToRgbaFrames(sprite);

    const bufs = rgbaFrames.map((arr) => arr.buffer);
    const dels = sprite.frames.map((f) =>
      exportDelayMsForApng(frameDelayOrDefault(f)),
    );

    const apngBuffer = UPNG.encode(bufs, w, h, 0, dels);
    return new Blob([apngBuffer], { type: "image/png" });
  }

  showModal(sprite: Sprite | null) {
    this.#sprite = sprite ?? null;
    if (!this.#sprite?.frames?.length) {
      return;
    }
    this.#renderPreview();
    if (!this.#formatSelect || !this.#btnExport || !this.#filenameInput) {
      throw new Error("Export dialog is not mounted");
    }
    this.#formatSelect.value = "png";
    this.#btnExport.disabled = false;
    this.#filenameInput.value = "sprite.png";
    this.#onFormatChange();
    this.#modal?.showModal();
  }
}

customElements.define("export-modal", ExportModal);

declare global {
  interface HTMLElementTagNameMap {
    "export-modal": ExportModal;
  }
}

export default ExportModal;
