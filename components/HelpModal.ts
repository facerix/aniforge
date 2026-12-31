import { h } from "/src/domUtils.js";

interface HelpEntry {
  name: string;
  description: string;
  icon?: string;
}

const SECTIONS: { title: string; entries: HelpEntry[] }[] = [
  {
    title: "Drawing and color",
    entries: [
      {
        name: "Pencil",
        icon: "/images/pencil.svg",
        description: "Click or drag to draw pixels in the selected color.",
      },
      {
        name: "Eraser",
        icon: "/images/eraser.svg",
        description: "Click or drag to make pixels transparent.",
      },
      {
        name: "Fill",
        icon: "/images/paint-bucket.svg",
        description:
          "Click to fill a connected area of the same color or transparency with the selected color.",
      },
      {
        name: "Selection",
        icon: "/images/border-none.svg",
        description:
          "Drag a rectangle around pixels, then drag inside it to move them.",
      },
      {
        name: "Eyedropper",
        icon: "/images/eyedropper.svg",
        description: "Click a colored pixel to select its palette swatch.",
      },
      {
        name: "Palette",
        description:
          "Click a swatch or use the arrow keys in the palette to choose a color. Edit the selected swatch to recolor every pixel that uses it across all frames.",
      },
      {
        name: "Undo and Redo",
        icon: "/images/undo.svg",
        description:
          "Undo with Ctrl+Z or ⌘Z. Redo with Ctrl+Shift+Z, Ctrl+Y, or ⇧⌘Z. Switching sprites or reloading clears undo and redo.",
      },
    ],
  },
  {
    title: "Frames and playback",
    entries: [
      {
        name: "Frame navigation",
        description:
          "Click a thumbnail to select a frame. Use the previous and next buttons or the Left and Right arrow keys to step through frames.",
      },
      {
        name: "Add Frame",
        icon: "/images/plus.svg",
        description: "Insert a blank frame after the selected frame.",
      },
      {
        name: "Remove Frame",
        icon: "/images/minus.svg",
        description:
          "Delete the selected frame. Each sprite needs at least one frame.",
      },
      {
        name: "Frame delay (ms)",
        description:
          "Set how long the selected frame stays on screen, in milliseconds.",
      },
      {
        name: "Copy Frame",
        icon: "/images/copy.svg",
        description: "Copy the selected frame and its delay to the clipboard.",
      },
      {
        name: "Paste Frame",
        icon: "/images/paste.svg",
        description:
          "Replace the selected frame with a copied frame of the same dimensions. Colors are matched to the current palette.",
      },
      {
        name: "Preview",
        icon: "/images/play.svg",
        description: "Play or pause the looping animation in the sidebar.",
      },
    ],
  },
  {
    title: "Sprites and files",
    entries: [
      {
        name: "New Sprite",
        icon: "/images/new.svg",
        description:
          "Start a blank sprite. A sprite with artwork is saved to History when you start over.",
      },
      {
        name: "Width and Height",
        description:
          "Use W and H to resize every frame. The top-left stays fixed, added space is transparent, and shrinking crops pixels on the right or bottom.",
      },
      {
        name: "Import Sprite",
        icon: "/images/import.svg",
        description:
          "Open an editable AFF file, a PNG image, or an animated PNG (APNG) or GIF.",
      },
      {
        name: "Export Sprite",
        icon: "/images/export.svg",
        description:
          "Download a PNG sprite sheet, a GIF or APNG animation, or an editable AFF file that keeps your palette, frames, and timing.",
      },
      {
        name: "Autosave and History",
        description:
          "AniForge saves edits in this browser as you work. Select a saved sprite from History to reopen it, or use its remove button to take it out of the list.",
      },
      {
        name: "Install and use offline",
        description:
          "Use your browser’s install option, if available, to add AniForge to your device. You can edit offline after AniForge has cached its files.",
      },
    ],
  },
];

const CSS = `
dialog {
  box-sizing: border-box;
  width: min(42rem, calc(100% - 2rem));
  max-height: 85dvh;
  padding: 0;
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  background-color: var(--bg-primary);
  color: var(--text-primary);
  box-shadow: 0 4px 20px rgb(0 0 0 / 15%);
}

dialog[open] {
  display: flex;
  flex-direction: column;
}

dialog::backdrop {
  background-color: var(--backdrop-color);
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  gap: 1rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--border-subtle);
  background-color: var(--bg-secondary);
}

h2, h3 {
  margin: 0;
  font-family: "SilkscreenNormal", Arial, Gadget, sans-serif;
  font-weight: normal;
}

h2 {
  font-size: 1.25rem;
}

h3 {
  padding-bottom: 0.45rem;
  border-bottom: 1px solid var(--accent-color);
  font-size: 1rem;
}

button {
  padding: 0.35em 0.75em;
  border: 2px solid var(--accent-color);
  background-color: #fff;
  color: #3e0101;
  font: inherit;
  cursor: pointer;
}

button:hover {
  background-color: var(--button-hover-bg);
}

button:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 2px;
}

.content {
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 1.25rem;
  line-height: 1.5;
}

.content:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: -3px;
}

section + section {
  margin-top: 1.5rem;
}

dl {
  display: grid;
  grid-template-columns: minmax(12ch, 11rem) minmax(0, 1fr);
  gap: 0.75rem 1rem;
  margin: 0.75rem 0 0;
}

dt {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  font-weight: bold;
}

dt img {
  flex: none;
  width: 1.5rem;
  height: 1.5rem;
  padding: 2px;
  box-sizing: border-box;
  border: 1px solid var(--accent-color);
  background-color: #fff;
}

dd {
  margin: 0;
}

@media (max-width: 32rem) {
  dl {
    grid-template-columns: 1fr;
    gap: 0.25rem;
  }

  dd + dt {
    margin-top: 0.5rem;
  }
}
`;

class HelpModal extends HTMLElement {
  #dialog: HTMLDialogElement;
  #content: HTMLElement;

  constructor() {
    super();
    const close = h("button", {
      type: "button",
      autofocus: true,
      textContent: "Close",
    });
    this.#content = h(
      "div",
      { className: "content", tabIndex: 0, role: "region" },
      SECTIONS.map(({ title, entries }) =>
        h("section", {}, [
          h("h3", { textContent: title }),
          h(
            "dl",
            {},
            entries.flatMap(({ name, description, icon }) => [
              h("dt", {}, [
                ...(icon ? [h("img", { src: icon, alt: "" })] : []),
                h("span", { textContent: name }),
              ]),
              h("dd", { textContent: description }),
            ]),
          ),
        ]),
      ),
    );
    this.#content.setAttribute("aria-label", "Tools and features");
    this.#dialog = h("dialog", { closedBy: "any" }, [
      h("header", {}, [
        h("h2", { id: "help-title", textContent: "AniForge Help" }),
        close,
      ]),
      this.#content,
    ]);
    this.#dialog.setAttribute("aria-labelledby", "help-title");
    close.addEventListener("click", () => this.#dialog.close());
    this.attachShadow({ mode: "open" }).append(
      h("style", { textContent: CSS }),
      this.#dialog,
    );
  }

  get isOpen() {
    return this.#dialog.open;
  }

  showModal() {
    this.#dialog.showModal();
    this.#content.scrollTop = 0;
  }
}

customElements.define("help-modal", HelpModal);

declare global {
  interface HTMLElementTagNameMap {
    "help-modal": HelpModal;
  }
}
