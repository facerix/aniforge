import { requireElement } from "/src/domUtils.js";
import { serviceWorkerManager } from "./src/ServiceWorkerManager.js";
import "/components/UpdateNotification.js";
import "/components/ConfirmationModal.js";

const whenLoaded = Promise.all([
  customElements.whenDefined("update-notification"),
  customElements.whenDefined("confirmation-modal"),
]);

whenLoaded.then(async () => {
  const updateNotification = requireElement(document, "update-notification");

  window.addEventListener("sw-update-available", (event) => {
    console.log("Service worker update available, showing notification");
    updateNotification.show(event.detail.pendingWorker);
  });

  await serviceWorkerManager.register();

  const version = requireElement(document, "span", "#version");
  const latestVersion = requireElement(document, "span", "#latestVersion");
  const latestVersionContainer = requireElement(
    document,
    "p",
    "#latestVersionContainer",
  );
  const noUpdateContainer = requireElement(document, "p", "#noUpdateContainer");
  const btnUpdate = requireElement(document, "button", "#btnUpdate");

  const currentVersion = await serviceWorkerManager.getVersion();
  if (currentVersion) {
    version.innerText = currentVersion;
  } else {
    version.innerText = "Not available";
  }

  const latestVersionInfo = await serviceWorkerManager.getLatestVersion();
  if (latestVersionInfo && latestVersionInfo !== currentVersion) {
    latestVersion.innerText = latestVersionInfo;
    latestVersionContainer.style.display = "flex";
    noUpdateContainer.style.display = "none";
  } else {
    latestVersionContainer.style.display = "none";
    if (currentVersion) {
      noUpdateContainer.style.display = "block";
    } else {
      noUpdateContainer.style.display = "none";
    }
  }

  btnUpdate.addEventListener("click", () => {
    const pendingWorker =
      updateNotification.pendingWorkerInstance ||
      serviceWorkerManager.getRegistration()?.waiting;
    if (pendingWorker) {
      serviceWorkerManager.handleUpdateNow(pendingWorker);
    } else {
      serviceWorkerManager.checkForUpdates();
    }
  });

  const btnClearCache = requireElement(document, "button", "#btnClearCache");
  const clearCacheStatus = requireElement(
    document,
    "span",
    "#clearCacheStatus",
  );

  const confirmationModal = requireElement(document, "confirmation-modal");
  btnClearCache.addEventListener("click", async () => {
    const confirmed = await confirmationModal.confirm(
      "This will clear all cached data and reload the page. Continue?",
    );
    if (!confirmed) return;

    btnClearCache.disabled = true;
    clearCacheStatus.innerText = "Clearing caches...";

    try {
      await serviceWorkerManager.clearAllCaches();
    } catch (error) {
      console.error("Failed to clear caches:", error);
      clearCacheStatus.innerText = "Failed to clear caches";
      btnClearCache.disabled = false;
    }
  });
});
