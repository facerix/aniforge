/**
 * HistoryList Web Component
 * Displays a list of sprites remembered in the edit history
 * Uses Shadow DOM with encapsulated styles
 */

import "/components/SpriteThumbnail.js";

import { h } from "/src/domUtils.js";
import type { ComponentEventListener } from "/src/domUtils.js";
import type { Sprite } from "/src/spriteTypes.js";

interface HistoryEvents {
  select: { id: string };
  remove: { id: string };
}

const CSS_TEMPLATE = `
:host > ul {
    width: 100px;
    list-style: none;
    padding: 0;
    margin: 0;
    flex: 1 1 auto;
    overflow-y: auto;

    li {
      margin: 8px auto;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;

      sprite-thumbnail {
        width: 80px;
        height: 80px;
        flex-shrink: 0;
        border: 1px dashed var(--accent-color-muted);
        border-radius: 4px;
        cursor: pointer;

        &:hover {
          background: var(--accent-color);
          border-color: var(--border-subtle);
        }
      }
    }

    .remove-from-history {
      border: none;
      margin: 0;
      padding: 0;
      width: 22px;
      height: 22px;
      border-radius: 4px;
      font: inherit;
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      color: #f1f1f1;
      background: rgba(60, 60, 60, 0.95);
    }

    .remove-from-history:hover {
      background: rgba(160, 45, 45, 0.95);
    }

    .remove-from-history:focus-visible {
      outline: 2px solid #6eb3ff;
      outline-offset: 2px;
    }
}
`;

class HistoryList extends HTMLElement {
  declare addEventListener: ComponentEventListener<HistoryEvents>;
  #items: readonly Sprite[] = [];
  #boundHandleClick: (event: Event) => void;
  #ready = false;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.#boundHandleClick = this.handleClick.bind(this);
  }

  connectedCallback() {
    if (this.#ready) return;
    const shadow = this.shadowRoot!;
    const style = h("style", { textContent: CSS_TEMPLATE });
    shadow.appendChild(style);

    const listContainer = h("ul");
    shadow.appendChild(listContainer);

    this.setupEventListeners();
    this.#ready = true;
  }

  disconnectedCallback() {
    this.cleanupEventListeners();
  }

  render() {
    if (!this.#ready) return;
    this.#regenerateHistoryListItems();
  }

  setupEventListeners() {
    this.shadowRoot!.addEventListener("click", this.#boundHandleClick);
  }

  cleanupEventListeners() {
    this.shadowRoot!.removeEventListener("click", this.#boundHandleClick);
  }

  handleClick(event: Event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const removeBtn = target.closest("button.remove-from-history");
    if (removeBtn) {
      event.preventDefault();
      const li = removeBtn.closest("li");
      if (li?.dataset.id) {
        this.dispatchEvent(
          new CustomEvent("remove", {
            detail: { id: li.dataset.id },
            bubbles: true,
            composed: true,
          }),
        );
      }
      return;
    }

    const li = target.closest("li");
    if (li?.dataset.id) {
      this.dispatchEvent(
        new CustomEvent("select", { detail: { id: li.dataset.id } }),
      );
    }
  }

  #regenerateHistoryListItems() {
    const listContainer = this.shadowRoot!.querySelector("ul")!;
    listContainer.innerHTML = "";
    this.#items.forEach((item) => {
      const li = h("li");
      li.dataset.id = item.id;

      const thumbnail = h("sprite-thumbnail");
      const { width, height, palette } = item;
      if (item.frames && item.frames.length > 0) {
        thumbnail.spriteData = { ...item.frames[0], width, height, palette };
      }
      li.appendChild(thumbnail);

      const removeBtn = h("button");
      removeBtn.type = "button";
      removeBtn.className = "remove-from-history";
      removeBtn.setAttribute("aria-label", "Remove from history");
      removeBtn.title = "Remove from history";
      removeBtn.textContent = "\u00D7";
      li.appendChild(removeBtn);

      listContainer.appendChild(li);
    });
  }

  set items(items: readonly Sprite[]) {
    this.#items = items;
    this.#regenerateHistoryListItems();
    this.render();
  }
}

// Register the custom element
customElements.define("history-list", HistoryList);

declare global {
  interface HTMLElementTagNameMap {
    "history-list": HistoryList;
  }
}

export default HistoryList;
