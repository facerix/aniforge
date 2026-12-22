/**
 * UpdateNotification Web Component
 * Displays a notification when a service worker update is available
 * Uses Shadow DOM with encapsulated styles
 */

class UpdateNotification extends HTMLElement {
  pendingWorker: ServiceWorker | null;
  isVisible: boolean;
  isUpdating: boolean;
  boundHandleUpdateNow: () => void;
  boundHandleUpdateLater: () => void;
  _updateProgressHandler?:
    | ((event: WindowEventMap["sw-update-progress"]) => void)
    | null;
  constructor() {
    super();
    this.pendingWorker = null;
    this.isVisible = false;
    this.isUpdating = false;
    this.boundHandleUpdateNow = this.handleUpdateNow.bind(this);
    this.boundHandleUpdateLater = this.handleUpdateLater.bind(this);

    this.attachShadow({ mode: "open" });
  }

  connectedCallback() {
    this.render();
    this.setupEventListeners();
  }

  disconnectedCallback() {
    this.cleanupEventListeners();
    if (this._updateProgressHandler) {
      window.removeEventListener(
        "sw-update-progress",
        this._updateProgressHandler,
      );
      this._updateProgressHandler = null;
    }
  }

  render() {
    this.shadowRoot!.innerHTML = `
      <style>
        .update-notification {
          position: fixed;
          top: 20px;
          right: 20px;
          background: linear-gradient(135deg, var(--bg-primary) 0%, var(--bg-secondary) 50%, var(--bg-primary) 100%);
          border: 1px solid var(--border-subtle);
          color: var(--accent-color);
          padding: 15px;
          border-radius: 8px;
          box-shadow: 0 4px 12px var(--backdrop-color);
          z-index: 1000;
          max-width: 300px;
          display: none;
        }
        
        .update-notification strong {
          display: block;
          margin-bottom: 8px;
        }
        
        .update-notification p {
          margin: 12px 0;
        }
        
        .update-notification button {
          background: var(--bg-primary);
          border: 1px solid var(--border-subtle);
          color: var(--text-primary);
          padding: 8px 16px;
          border-radius: 4px;
          margin: 8px 8px 0 0;
          cursor: pointer;
          font-weight: bold;
          font-size: 14px;
        }
        
        .update-notification button:hover:not(:disabled) {
          background: var(--accent-color);
          color: var(--bg-primary);
        }
        
        .update-notification button:active:not(:disabled) {
          transform: scale(0.98);
        }
        
        .update-notification button:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        
        .updating-state {
          display: none;
        }
        
        .updating-state.active {
          display: block;
        }
        
        .update-actions {
          display: block;
        }
        
        .update-actions.hidden {
          display: none;
        }
        
        .spinner {
          display: inline-block;
          width: 16px;
          height: 16px;
          border: 2px solid var(--backdrop-color);
          border-top-color: white;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
          vertical-align: middle;
          margin-right: 8px;
        }
        
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        
        .update-status {
          font-size: 13px;
          opacity: 0.9;
          margin-top: 8px;
        }
      </style>
      <div class="update-notification">
        <strong class="title">Update Available!</strong>
        <p class="message">A new version is ready.</p>
        <div class="update-actions">
          <button class="update-now">Update Now</button>
          <button class="update-later">Later</button>
        </div>
        <div class="updating-state">
          <div class="spinner"></div>
          <p class="update-status">Please wait while we install the update.</p>
        </div>
      </div>
    `;
  }

  setupEventListeners() {
    const updateNowBtn = this.shadowRoot!.querySelector(".update-now");
    const updateLaterBtn = this.shadowRoot!.querySelector(".update-later");

    if (updateNowBtn) {
      updateNowBtn.addEventListener("click", this.boundHandleUpdateNow);
    }

    if (updateLaterBtn) {
      updateLaterBtn.addEventListener("click", this.boundHandleUpdateLater);
    }
  }

  cleanupEventListeners() {
    const updateNowBtn = this.shadowRoot!.querySelector(".update-now");
    const updateLaterBtn = this.shadowRoot!.querySelector(".update-later");

    if (updateNowBtn) {
      updateNowBtn.removeEventListener("click", this.boundHandleUpdateNow);
    }

    if (updateLaterBtn) {
      updateLaterBtn.removeEventListener("click", this.boundHandleUpdateLater);
    }
  }

  show(pendingWorker: ServiceWorker | null) {
    this.pendingWorker = pendingWorker;
    const notification = this.shadowRoot!.querySelector<HTMLElement>(
      ".update-notification",
    );

    if (notification) {
      this.style.display = "block";
      notification.style.display = "block";
      this.isVisible = true;

      this.dispatchEvent(
        new CustomEvent("update-notification-shown", {
          detail: { pendingWorker },
          bubbles: true,
          composed: true,
        }),
      );
    } else {
      console.error(
        "[UpdateNotification] Could not find .update-notification element",
      );
    }
  }

  hide() {
    const notification = this.shadowRoot!.querySelector<HTMLElement>(
      ".update-notification",
    );

    if (notification) {
      this.style.display = "none";
      notification.style.display = "none";
      this.isVisible = false;

      this.dispatchEvent(
        new CustomEvent("update-notification-hidden", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  showUpdating(status = "Please wait while we install the update.") {
    this.isUpdating = true;
    const notification = this.shadowRoot!.querySelector<HTMLElement>(
      ".update-notification",
    );
    const actions = this.shadowRoot!.querySelector(".update-actions");
    const updatingState = this.shadowRoot!.querySelector(".updating-state");
    const statusText = this.shadowRoot!.querySelector(".update-status");
    const title = this.shadowRoot!.querySelector(".title");
    const message = this.shadowRoot!.querySelector<HTMLElement>(".message");

    if (notification && actions && updatingState) {
      actions.classList.add("hidden");
      updatingState.classList.add("active");
      if (statusText) {
        statusText.textContent = status;
      }
      if (title) {
        title.textContent = "Updating...";
      }
      if (message) {
        message.style.display = "none";
      }

      const buttons = this.shadowRoot!.querySelectorAll("button");
      buttons.forEach((btn) => {
        btn.disabled = true;
      });
    }
  }

  handleUpdateNow() {
    this.showUpdating("Activating new service worker...");

    this.dispatchEvent(
      new CustomEvent("update-accepted", {
        detail: { pendingWorker: this.pendingWorker },
        bubbles: true,
        composed: true,
      }),
    );

    if (window.serviceWorkerManager) {
      const handleUpdateProgress = (
        event: WindowEventMap["sw-update-progress"],
      ) => {
        if (event.detail && event.detail.status) {
          this.showUpdating(event.detail.status);
        }
      };

      this._updateProgressHandler = handleUpdateProgress;
      window.addEventListener("sw-update-progress", handleUpdateProgress);

      window.serviceWorkerManager
        .handleUpdateNow(this.pendingWorker)
        .catch((error) => {
          console.error("[UpdateNotification] Update failed:", error);
          this.showUpdating("Update failed. Please try again.");
          this.isUpdating = false;
          const buttons = this.shadowRoot!.querySelectorAll("button");
          buttons.forEach((btn) => {
            btn.disabled = false;
          });
          if (this._updateProgressHandler) {
            window.removeEventListener(
              "sw-update-progress",
              this._updateProgressHandler,
            );
            this._updateProgressHandler = null;
          }
        });
    } else {
      console.error("[UpdateNotification] ServiceWorkerManager not available");
      this.hide();
    }
  }

  handleUpdateLater() {
    this.dispatchEvent(
      new CustomEvent("update-dismissed", {
        bubbles: true,
        composed: true,
      }),
    );

    this.hide();
  }

  get visible() {
    return this.isVisible;
  }

  get pendingWorkerInstance() {
    return this.pendingWorker;
  }
}

customElements.define("update-notification", UpdateNotification);

declare global {
  interface HTMLElementTagNameMap {
    "update-notification": UpdateNotification;
  }
}

export default UpdateNotification;
