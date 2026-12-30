/**
 * FrameNav Web Component
 *
 * Filmstrip view of sprite frames with navigation controls. No DataStore dependency.
 * Parent sets the properties below and listens to custom events. Only `frames`
 * redraws the filmstrip, so set `dimensions` and `palette` before it.
 *
 * Events: frame-previous, frame-next, frame-add, frame-remove, frame-select
 *
 * Usage:
 *   <frame-nav></frame-nav>
 *   frameNav.dimensions = { width: 16, height: 16 };
 *   frameNav.palette = [null, 0x000000, ...];
 *   frameNav.frames = [...];
 *   frameNav.frameIndex = 0;
 *   frameNav.frameTotal = 4;
 *   frameNav.addEventListener('frame-select', (e) => { currentFrame = e.detail.index; });
 */

import { h } from "/src/domUtils.js";
import { frameStepForKey } from "/src/frameShortcuts.js";
import "/components/SpriteThumbnail.js";

import type { ComponentEventListener } from "/src/domUtils.js";
import type { Palette, SpriteFrame } from "/src/spriteTypes.js";

const CSS = `
:host {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  gap: 8px;
  border-bottom: 1px solid var(--accent-color, #333);
  padding-bottom: 8px;
  margin-bottom: 4px;
}

.filmstrip {
  display: flex;
  gap: 6px;
  box-sizing: border-box;
  width: max-content;
  max-width: 100%;
  margin-inline: auto;
  padding: 6px;
  overflow-x: auto;
  background-color: var(--bg-primary);
  border: 1px solid var(--border-subtle);
  scroll-padding-inline: 6px;
  scrollbar-width: thin;
}

.filmstrip:empty {
  min-height: 74px;
  visibility: hidden;
}

.filmstrip-cell {
  box-sizing: border-box;
  width: 60px;
  height: 60px;
  flex-shrink: 0;
  padding: 2px;
  border: 2px solid var(--border-subtle);
  border-radius: 0;
  background-color: var(--bg-secondary);
  cursor: pointer;
}

.filmstrip-cell:hover {
  background-color: color-mix(in srgb, var(--accent-color) 12%, var(--bg-secondary));
}

.filmstrip-cell[aria-current="true"] {
  background-color: color-mix(in srgb, var(--accent-color) 25%, var(--bg-secondary));
  border-color: var(--accent-color);
  box-shadow: inset 0 0 0 1px var(--text-primary);
}

.filmstrip-cell:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 1px;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.frame-count {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.controls button {
  width: 32px;
  height: 32px;
  padding: 0;
  border: 2px solid var(--accent-color, #333);
  border-radius: 0;
  background-color: #fff;
  cursor: pointer;
}

.controls button:hover,
.controls button:focus-visible {
  background-color: var(--button-hover-bg);
}

.controls button:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 2px;
}

.controls img {
  width: 90%;
  height: 90%;
  display: block;
  margin: 0 auto;
}
`;

class FrameNav extends HTMLElement {
  #frameIndex = 0;
  #frameTotal = 1;
  declare addEventListener: ComponentEventListener<{
    "frame-select": { index: number };
  }>;
  #frames: readonly SpriteFrame[] = [];
  #dimensions: [number, number] = [16, 16];
  #palette: Palette = [null];
  #filmstripEl: HTMLDivElement | null = null;
  #numberEl: HTMLSpanElement | null = null;
  #totalEl: HTMLSpanElement | null = null;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }

  get dimensions(): [number, number] {
    return this.#dimensions;
  }

  set dimensions({ width, height }: { width: number; height: number }) {
    this.#dimensions = [width, height];
  }

  get palette() {
    return this.#palette;
  }

  set palette(value: Palette) {
    this.#palette = value;
  }

  get frames() {
    return this.#frames;
  }

  set frames(value: readonly SpriteFrame[]) {
    this.#frames = Array.isArray(value) ? value : [];
    this.#renderFilmstrip();
  }

  get frameIndex() {
    return this.#frameIndex;
  }

  set frameIndex(value: number) {
    const n = Number(value);
    if (Number.isNaN(n) || this.#frameIndex === n) return;
    this.#frameIndex = Math.max(0, n);
    this.#updateDisplay();
  }

  get frameTotal() {
    return this.#frameTotal;
  }

  set frameTotal(value: number) {
    const n = Number(value);
    if (Number.isNaN(n) || this.#frameTotal === n) return;
    this.#frameTotal = Math.max(1, n);
    this.#updateDisplay();
  }

  stepFrame(step: -1 | 1) {
    const index = this.#frameIndex + step;
    if (index >= 0 && index < this.#frames.length) this.#selectFrame(index);
  }

  connectedCallback() {
    if (!this.shadowRoot!.firstChild) {
      this.#render();
    }
  }

  #updateDisplay() {
    if (this.#numberEl) {
      this.#numberEl.textContent = String(this.#frameIndex + 1);
    }
    if (this.#totalEl) {
      this.#totalEl.textContent = String(this.#frameTotal);
    }
    const selected = this.#updateFilmstripSelection();
    if (!selected) return;
    if (this.#filmstripEl?.contains(this.shadowRoot!.activeElement)) {
      selected.focus({ preventScroll: true });
    }
    selected.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "smooth",
    });
  }

  #updateFilmstripSelection() {
    if (!this.#filmstripEl) return;
    const cells = this.#filmstripEl.querySelectorAll("button");
    const tabStopIndex = Math.min(this.#frameIndex, cells.length - 1);
    cells.forEach((cell, i) => {
      cell.ariaCurrent = String(i === this.#frameIndex);
      cell.tabIndex = i === tabStopIndex ? 0 : -1;
    });
    return cells[tabStopIndex];
  }

  #selectFrame(index: number) {
    this.dispatchEvent(
      new CustomEvent("frame-select", { bubbles: true, detail: { index } }),
    );
  }

  #renderFilmstrip() {
    if (!this.#filmstripEl) return;
    const [width, height] = this.#dimensions;
    // Keep thumbnail buttons in place so frame updates preserve keyboard focus.
    const cells = [...this.#filmstripEl.querySelectorAll("button")];
    const removed = cells.slice(this.#frames.length);
    const restoreFocus = removed.some(
      (cell) => cell === this.shadowRoot!.activeElement,
    );
    for (const cell of removed) cell.remove();

    for (let i = 0; i < this.#frames.length; i++) {
      const frame = this.#frames[i];
      let cell = cells[i];
      if (!cell) {
        cell = h(
          "button",
          {
            type: "button",
            className: "filmstrip-cell",
            ariaLabel: `Frame ${i + 1}`,
          },
          [h("sprite-thumbnail")],
        );
        cell.addEventListener("click", () => {
          this.#selectFrame(i);
        });
        this.#filmstripEl.appendChild(cell);
      }
      const thumb = cell.querySelector("sprite-thumbnail")!;
      thumb.spriteData = { ...frame, width, height, palette: this.#palette };
    }

    const selected = this.#updateFilmstripSelection();
    if (restoreFocus) selected?.focus();
  }

  #render() {
    const style = h("style", { textContent: CSS });

    this.#filmstripEl = h("div", {
      className: "filmstrip",
      role: "group",
      ariaLabel: "Frames",
    });
    this.#filmstripEl.addEventListener("keydown", (event) => {
      const step = frameStepForKey(event);
      if (!step) return;
      event.preventDefault();
      this.stepFrame(step);
    });
    this.#renderFilmstrip();

    this.#numberEl = h("span");
    this.#numberEl.textContent = String(this.#frameIndex + 1);

    const slash = document.createTextNode(" / ");

    this.#totalEl = h("span");
    this.#totalEl.textContent = String(this.#frameTotal);

    const prevBtn = h("button", { type: "button", title: "Previous Frame" }, [
      h("img", { src: "/images/prev.svg", alt: "Previous Frame" }),
    ]);
    prevBtn.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("frame-previous", { bubbles: true }));
    });

    const nextBtn = h("button", { type: "button", title: "Next Frame" }, [
      h("img", { src: "/images/next.svg", alt: "Next Frame" }),
    ]);
    nextBtn.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("frame-next", { bubbles: true }));
    });

    const addBtn = h("button", { type: "button", title: "Add Frame" }, [
      h("img", { src: "/images/plus.svg", alt: "Add Frame" }),
    ]);
    addBtn.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("frame-add", { bubbles: true }));
    });

    const removeBtn = h("button", { type: "button", title: "Remove Frame" }, [
      h("img", { src: "/images/minus.svg", alt: "Remove Frame" }),
    ]);
    removeBtn.addEventListener("click", () => {
      this.dispatchEvent(new CustomEvent("frame-remove", { bubbles: true }));
    });

    const controls = h("div", { className: "controls" }, [
      prevBtn,
      h("span", { className: "frame-count" }, [
        this.#numberEl,
        slash,
        this.#totalEl,
      ]),
      nextBtn,
      addBtn,
      removeBtn,
    ]);

    this.shadowRoot!.replaceChildren(style, this.#filmstripEl, controls);
  }
}

customElements.define("frame-nav", FrameNav);

declare global {
  interface HTMLElementTagNameMap {
    "frame-nav": FrameNav;
  }
}

export default FrameNav;
