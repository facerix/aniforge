import type { ServiceWorkerManager } from "./ServiceWorkerManager.js";

declare global {
  interface Window {
    serviceWorkerManager?: ServiceWorkerManager;
  }

  interface WindowEventMap {
    devicePixelRatioChange: Event;
    "sw-update-available": CustomEvent<{
      registration: ServiceWorkerRegistration | null;
      pendingWorker: ServiceWorker | null;
    }>;
    "sw-update-progress": CustomEvent<{ status: string }>;
  }
}
