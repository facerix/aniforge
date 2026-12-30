/**
 * WelcomeDialog Web Component
 * First-run introduction: what the app is for, a brief tutorial, and a choice
 * of starting point.
 *
 * Usage:
 *   const welcome = document.querySelector('welcome-dialog');
 *   const choice = await welcome.choose(sampleSprite); // "sample" | "blank"
 */

import { h } from "/src/domUtils.js";
import "/components/SpriteAnimationPreview.js";

import type { Sprite } from "/src/spriteTypes.js";

export type WelcomeChoice = "sample" | "blank";

const STEPS = [
  {
    icon: "/images/pencil.svg",
    title: "Draw",
    text: "Pick a color and a tool, then draw on the canvas.",
  },
  {
    icon: "/images/plus.svg",
    title: "Animate",
    text: "Add frames above the canvas, and set how long each one shows.",
  },
  {
    icon: "/images/play.svg",
    title: "Preview",
    text: "Press play in the sidebar to watch your animation.",
  },
  {
    icon: "/images/export.svg",
    title: "Export",
    text: "Save an editable AFF file or export a GIF, animated PNG, or PNG sprite sheet.",
  },
];

const CSS = `
:host {
  dialog {
    box-sizing: border-box;
    width: 90vw;
    max-width: 560px;
    max-height: 90vh;
    padding: 0;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background-color: var(--bg-primary);
    color: var(--text-primary);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
    overscroll-behavior: contain;
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
  }

  ::backdrop {
    background-color: var(--backdrop-color);
  }

  header,
  .actions {
    flex-shrink: 0;
    padding: 1em 1.5em;
    background-color: var(--bg-secondary);
  }

  header {
    border-bottom: 1px solid var(--border-subtle);
  }

  h2 {
    margin: 0;
    font-family: "SilkscreenNormal", Arial, Gadget, sans-serif;
    font-size: 1.5em;
    font-weight: normal;
  }

  /* Only this part scrolls, so the choices are always in view. */
  .content {
    min-height: 0;
    overflow-y: auto;
    padding: 1.5em;
    line-height: 1.5;
  }

  .intro {
    display: flex;
    align-items: flex-start;
    gap: 1.5em;

    sprite-animation-preview {
      flex-shrink: 0;
    }
  }

  p {
    margin: 0 0 1em;
  }

  ol {
    display: grid;
    gap: 0.75em;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75em;

    img {
      box-sizing: border-box;
      flex-shrink: 0;
      width: 36px;
      height: 36px;
      padding: 4px;
      border: 2px solid var(--accent-color);
      background-color: #fff;
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.75em;
    border-top: 1px solid var(--border-subtle);
  }

  .actions button {
    padding: 0.5em 1.25em;
    border: 2px solid var(--accent-color);
    background-color: #fff;
    color: #3e0101;
    font: inherit;
    cursor: pointer;
  }

  .actions #start-sample {
    background-color: var(--accent-color);
  }

  .actions button:hover {
    border-color: var(--border-subtle);
  }

  .actions button:focus-visible {
    outline: 2px solid var(--text-primary);
    outline-offset: 2px;
  }

  @media (max-width: 575px) {
    .intro {
      flex-direction: column-reverse;
      align-items: center;
      gap: 0;
    }

    .actions button {
      flex: 1 1 auto;
    }
  }
}
`;

class WelcomeDialog extends HTMLElement {
  #dialog: HTMLDialogElement | null = null;
  #preview: HTMLElementTagNameMap["sprite-animation-preview"] | null = null;
  /** Answers the pending choose(), if any. */
  #resolve: ((choice: WelcomeChoice) => void) | null = null;

  get isOpen() {
    return this.#dialog?.open ?? false;
  }

  connectedCallback() {
    const shadow = this.attachShadow({ mode: "open" });
    shadow.appendChild(h("style", { textContent: CSS }));

    this.#preview = h("sprite-animation-preview");
    // Focused first; otherwise focus would land on the preview's play button.
    const sampleButton = h("button", {
      type: "button",
      id: "start-sample",
      autofocus: true,
      textContent: "Open the sample animation",
    });
    const blankButton = h("button", {
      type: "button",
      id: "start-blank",
      textContent: "Start with an empty canvas",
    });

    // Not "any": a stray click outside should not skip the introduction.
    this.#dialog = h("dialog", { closedBy: "closerequest" }, [
      h("header", {}, [
        h("h2", { id: "title", textContent: "Welcome to AniForge" }),
      ]),
      h("div", { className: "content" }, [
        h("div", { className: "intro" }, [
          h("div", {}, [
            h("p", {
              textContent:
                "AniForge is a pixel art editor for making animated images and sprite sheets, right in your browser.",
            }),
            h("p", {
              textContent:
                "There is no account to create. Your work is saved on this device as you go.",
            }),
          ]),
          this.#preview,
        ]),
        h(
          "ol",
          {},
          STEPS.map(({ icon, title, text }) =>
            h("li", {}, [
              h("img", { src: icon, alt: "" }),
              h("span", {}, [
                h("strong", { textContent: `${title}: ` }),
                h("span", { textContent: text }),
              ]),
            ]),
          ),
        ),
      ]),
      h("div", { className: "actions" }, [blankButton, sampleButton]),
    ]);
    this.#dialog.setAttribute("aria-labelledby", "title");
    shadow.appendChild(this.#dialog);

    sampleButton.addEventListener("click", () => this.#answer("sample"));
    blankButton.addEventListener("click", () => this.#answer("blank"));
    // Covers Escape. After a button press, the choice is already answered.
    this.#dialog.addEventListener("close", () => this.#answer("blank"));
  }

  #answer(choice: WelcomeChoice) {
    this.#preview?.stopAnimation();
    this.#dialog?.close();
    this.#resolve?.(choice);
    this.#resolve = null;
  }

  /**
   * Show the introduction and wait for a choice. Escape means "blank".
   */
  choose(sample: Sprite): Promise<WelcomeChoice> {
    if (!this.#dialog || !this.#preview) {
      throw new Error("Welcome dialog is not mounted");
    }
    if (this.#dialog.open) {
      throw new Error("Welcome dialog is already open");
    }
    this.#dialog.showModal();
    // After opening, because the preview measures itself.
    this.#preview.sprite = sample;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.#preview.startAnimation();
    }
    return new Promise((resolve) => {
      this.#resolve = resolve;
    });
  }
}

customElements.define("welcome-dialog", WelcomeDialog);

declare global {
  interface HTMLElementTagNameMap {
    "welcome-dialog": WelcomeDialog;
  }
}

export default WelcomeDialog;
