/**
 * PalettePicker Web Component
 *
 * Swatch grid for a sprite's palette, plus a color input that edits the selected
 * slot. No DataStore dependency. The transparent entry is not shown.
 *
 * Properties: palette ([null, ...packed RGB]), selectedIndex
 * Events: palette-select { index }, palette-color-change { index, rgb }
 *
 * Usage:
 *   <palette-picker></palette-picker>
 *   picker.palette = sprite.palette; // assign again after in-place changes
 *   picker.addEventListener('palette-select', (e) => { index = e.detail.index; });
 */

import { h, pluralize } from "/src/domUtils.js";
import { assertColorSlot, colorHex } from "/src/palette.js";
import { hexToRgb } from "/src/utils.js";

/** Palettes above this size scroll. */
const MAX_VISIBLE_SWATCHES = 36;
const SWATCH_COLUMNS = 3;
const SWATCH_MOVEMENT = new Map([
  ["ArrowLeft", -1],
  ["ArrowRight", 1],
  ["ArrowUp", -SWATCH_COLUMNS],
  ["ArrowDown", SWATCH_COLUMNS],
]);

import type { ComponentEventListener } from "/src/domUtils.js";
import type { Palette } from "/src/spriteTypes.js";

interface PaletteEvents {
  "palette-select": { index: number };
  "palette-color-change": { index: number; rgb: number };
}

const CSS = `
:host {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

#palette-count {
  width: 60px;
  font-size: 0.75rem;
  text-align: center;
}

#palette-count:empty {
  display: none;
}

.grid {
  display: grid;
  grid-template-columns: repeat(${SWATCH_COLUMNS}, 20px);
  grid-auto-rows: 20px;
  width: max-content;

  /* "transparent" placeholder for non-swatch background */
  background-image: conic-gradient( #cccccc 90deg, #ffffff 90deg 180deg, #cccccc 180deg 270deg, #ffffff 270deg );
  background-size: 6px 6px;
  background-position: bottom right;
}

.grid.scrolls {
  max-height: 240px;
  overflow-y: scroll;
  scrollbar-width: thin;
}

.swatch {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  border: 1px solid rgba(128, 128, 128, 0.5);
  border-radius: 0;
  cursor: pointer;
}

.swatch[aria-pressed="true"] {
  border: 2px solid #fff;
  outline: 2px solid #000;
  outline-offset: -3px;
}

.swatch:focus-visible {
  outline: 2px solid var(--accent-color, #333);
  outline-offset: -1px;
}

input {
  box-sizing: border-box;
  width: 60px;
  height: 32px;
  margin: 0;
  padding: 2px;
  border: 2px solid var(--accent-color, #333);
  border-radius: 0;
  background-color: #fff;
  cursor: pointer;
}
`;

class PalettePicker extends HTMLElement {
  declare addEventListener: ComponentEventListener<PaletteEvents>;
  #palette: Palette = [null];
  #selectedIndex = 1;
  #count = h("span", { id: "palette-count" });
  #grid = h("div", { className: "grid" });
  #input = h("input", { type: "color", title: "Edit selected color" });

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).append(
      h("style", { textContent: CSS }),
      this.#grid,
      this.#count,
      this.#input,
    );
    this.#grid.setAttribute("role", "group");
    this.#grid.setAttribute("aria-label", "Palette");
    this.#grid.setAttribute("aria-describedby", this.#count.id);
    this.#input.setAttribute("aria-label", "Edit selected color");
    this.#input.disabled = true;

    this.#grid.addEventListener("click", (event) => {
      const swatch =
        event.target instanceof Element &&
        event.target.closest<HTMLButtonElement>("button.swatch");
      if (!swatch) return;
      this.#selectSwatch(Number(swatch.dataset.index));
    });
    this.#grid.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
        return;
      const movement = SWATCH_MOVEMENT.get(event.key);
      if (movement === undefined) return;
      event.preventDefault();

      const index = this.#selectedIndex + movement;
      if (index > 0 && index < this.#palette.length) this.#selectSwatch(index);
    });
    // "change" fires once the color is chosen; "input" fires on every drag.
    this.#input.addEventListener("change", () => {
      this.#emit("palette-color-change", {
        index: this.#selectedIndex,
        rgb: hexToRgb(this.#input.value),
      });
    });
  }

  get palette() {
    return this.#palette;
  }

  /** Resets the selection to 1 if the new palette has no such slot. */
  set palette(value: Palette) {
    this.#palette = value;
    if (this.#selectedIndex >= value.length) {
      this.#selectedIndex = 1;
    }
    this.#render();
  }

  get selectedIndex() {
    return this.#selectedIndex;
  }

  set selectedIndex(value: number) {
    assertColorSlot(this.#palette, value);
    this.#selectedIndex = value;
    this.#render();
  }

  /** Scroll a large palette so the selected swatch is visible. */
  revealSelected() {
    this.#grid
      .querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }

  #selectSwatch(index: number) {
    this.selectedIndex = index;
    this.#emit("palette-select", { index });
  }

  #emit<K extends keyof PaletteEvents>(name: K, detail: PaletteEvents[K]) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, detail }));
  }

  /** Runs for every pixel drawn, so swatches are reused; this also keeps focus. */
  #render() {
    const focused = this.shadowRoot!.activeElement;
    const hadSwatchFocus = this.#grid.contains(focused);
    const count = this.#palette.length - 1;
    const label = pluralize(count, "color").trim();
    if (this.#count.textContent !== label) this.#count.textContent = label;

    if (this.#grid.childElementCount !== count) {
      this.#grid.replaceChildren(
        ...Array.from({ length: count }, (_, i) => {
          const swatch = h("button", { type: "button", className: "swatch" });
          swatch.dataset.index = String(i + 1);
          return swatch;
        }),
      );
      this.#grid.classList.toggle("scrolls", count > MAX_VISIBLE_SWATCHES);
    }

    const swatches = this.#grid.querySelectorAll("button");
    for (const swatch of swatches) {
      const index = Number(swatch.dataset.index);
      const hex = colorHex(this.#palette, index);
      if (swatch.dataset.color !== hex) {
        swatch.dataset.color = hex;
        swatch.style.backgroundColor = hex;
        swatch.title = hex;
        swatch.setAttribute("aria-label", `Color ${index}: ${hex}`);
      }
      const selected = index === this.#selectedIndex;
      swatch.tabIndex = selected ? 0 : -1;
      const pressed = String(selected);
      if (swatch.getAttribute("aria-pressed") !== pressed) {
        swatch.setAttribute("aria-pressed", pressed);
      }
    }

    this.#input.disabled = count === 0;
    if (count > 0) {
      this.#input.value = colorHex(this.#palette, this.#selectedIndex);
      const selected = swatches[this.#selectedIndex - 1];
      if (hadSwatchFocus && selected !== focused) selected.focus();
    }
  }
}

customElements.define("palette-picker", PalettePicker);

declare global {
  interface HTMLElementTagNameMap {
    "palette-picker": PalettePicker;
  }
}

export default PalettePicker;
