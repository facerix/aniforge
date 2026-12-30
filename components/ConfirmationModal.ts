/**
 * ConfirmationModal Web Component
 * Generic-styled confirmation dialog. Uses CSS variables for theming.
 *
 * Usage:
 *   const modal = document.querySelector('confirmation-modal');
 *   if (await modal.confirm('Are you sure you want to delete this?')) { ... }
 *
 * CSS variables for customization (set on :host or a parent):
 *   --confirmation-primary: #4a4a4a
 *   --confirmation-border: rgba(0, 0, 0, 0.12)
 *   --confirmation-focus: rgba(74, 74, 74, 0.4)
 *   --confirmation-bg: #ffffff
 *   --confirmation-header-bg: #f5f5f5
 */

import { h, CreateSvg } from "../src/domUtils.js";

const closeIconSvg = CreateSvg(
  '<path d="M18 6L6 18M6 6l12 12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  "24",
  "24",
);

const CSS = `
:host {
  --confirmation-primary: #4a4a4a;
  --confirmation-border: rgba(0, 0, 0, 0.12);
  --confirmation-focus: rgba(74, 74, 74, 0.4);
  --confirmation-bg: #ffffff;
  --confirmation-header-bg: #f5f5f5;

  dialog[open] {
    display: flex;
    flex-direction: column;
    min-width: 30vw;
    max-width: 480px;
    width: 90vw;
    padding: 0;
    border: 1px solid var(--confirmation-border);
    border-radius: 8px;
    background-color: var(--confirmation-bg);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  }

  ::backdrop {
    background-color: rgba(0, 0, 0, 0.5);
  }

  header {
    padding: 1em 1.5em;
    background-color: var(--confirmation-header-bg);
    border-bottom: 1px solid var(--confirmation-border);
    display: flex;
    justify-content: space-between;
    align-items: center;

    h3 {
      margin: 0;
      font-size: 1.25em;
      color: var(--confirmation-primary);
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
      color: var(--confirmation-primary);
    }

    #close-modal:hover {
      opacity: 0.7;
    }

    #close-modal:focus {
      outline: none;
    }

    #close-modal:focus-visible {
      outline: 2px solid var(--confirmation-focus);
      outline-offset: 2px;
    }
  }

  form {
    flex: 1;
    padding: 1.5em;
    display: flex;
    flex-direction: column;
    gap: 1.25em;

    #message {
      margin: 0;
      color: var(--text-primary, #303030);
      font-size: 1em;
      line-height: 1.5;
    }

    .actions {
      display: flex;
      gap: 0.75em;
      justify-content: flex-end;
      margin-top: 0.25em;
    }

    input[type="button"],
    input[type="submit"] {
      padding: 0.5em 1.25em;
      border: 1px solid var(--confirmation-border);
      border-radius: 6px;
      font-size: 0.95em;
      font-family: inherit;
      cursor: pointer;
      font-weight: 500;
      transition: background-color 0.2s ease, border-color 0.2s ease;
    }

    input:focus {
      outline: none;
    }

    input:focus-visible {
      outline: 2px solid var(--confirmation-focus);
      outline-offset: 2px;
    }

    #btnCancel {
      background-color: transparent;
      color: var(--confirmation-primary);
    }

    #btnCancel:hover {
      background-color: rgba(0, 0, 0, 0.05);
      border-color: var(--confirmation-primary);
    }

    #btnOk {
      background-color: var(--confirmation-primary);
      color: white;
      border: none;
    }

    #btnOk:hover {
      opacity: 0.9;
    }

    #btnOk:active {
      transform: scale(0.98);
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
      animation: confirmationSlideIn 0.25s ease;
    }
  }

  @keyframes confirmationSlideIn {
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

class ConfirmationModal extends HTMLElement {
  #modal: HTMLDialogElement | null = null;
  #messageEl: HTMLParagraphElement | null = null;
  /** Answers the pending confirm(), if any. */
  #resolve: ((confirmed: boolean) => void) | null = null;

  constructor() {
    super();
  }

  get isOpen() {
    return this.#modal?.open ?? false;
  }

  connectedCallback() {
    const shadow = this.attachShadow({ mode: "open" });
    shadow.appendChild(h("style", { textContent: CSS }));

    const closeIcon = closeIconSvg.cloneNode(true);

    this.#modal = h("dialog", { closedBy: "any" }, [
      h("header", {}, [
        h("h3", { innerText: "Confirmation" }),
        h("button", { id: "close-modal" }, [closeIcon]),
      ]),
      h("form", { method: "dialog", autocomplete: "off" }, [
        (this.#messageEl = h("p", { id: "message" })),
        h("div", { className: "actions" }, [
          h("input", { type: "button", id: "btnCancel", value: "Cancel" }),
          h("input", { type: "submit", id: "btnOk", value: "OK" }),
        ]),
      ]),
    ]);
    shadow.appendChild(this.#modal);

    for (const id of ["close-modal", "btnCancel"]) {
      shadow
        .getElementById(id)!
        .addEventListener("click", () => this.#close(""));
    }
    shadow.querySelector("form")!.addEventListener("submit", (event) => {
      event.preventDefault();
      this.#close("OK");
    });
    // Covers Escape. This event is queued, so it may be left over from an
    // earlier dialog; ignore it if another one is open.
    this.#modal.addEventListener("close", () => {
      if (!this.#modal?.open) this.#settle();
    });
  }

  /** Answers right away instead of waiting for the "close" event. */
  #close(returnValue: string) {
    this.#modal?.close(returnValue);
    this.#settle();
  }

  #settle() {
    this.#resolve?.(this.#modal?.returnValue === "OK");
    this.#resolve = null;
  }

  /**
   * Ask the user to confirm. Every way of dismissing the dialog other than OK
   * resolves to false.
   */
  confirm(message: string): Promise<boolean> {
    if (!this.#modal || !this.#messageEl)
      throw new Error("Confirmation dialog is not mounted");
    if (this.#modal.open) {
      throw new Error("A confirmation is already open");
    }
    // The last dialog's "close" event may not have arrived yet. Answer it before
    // its returnValue is reset.
    this.#settle();
    this.#messageEl.innerText = message;
    this.#modal.returnValue = "";
    this.#modal.showModal();
    return new Promise((resolve) => {
      this.#resolve = resolve;
    });
  }
}

customElements.define("confirmation-modal", ConfirmationModal);

declare global {
  interface HTMLElementTagNameMap {
    "confirmation-modal": ConfirmationModal;
  }
}

export default ConfirmationModal;
