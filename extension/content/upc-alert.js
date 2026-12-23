(function () {
  const UPC_NOT_ALLOWED_TEXT = 'UPCs are not allowed in this page';
  const dismissed = new WeakSet();
  let observer = null;
  let retryTimer = null;

  function isTargetPage() {
    return (
      location.hostname === 'onescan.lspedia.com' &&
      location.hash.toLowerCase().startsWith(BP_RX.TARGET_HASH.toLowerCase())
    );
  }

  function normalizeAlertText(text) {
    return String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isUpcNotAllowedAlertText(text) {
    return normalizeAlertText(text) === UPC_NOT_ALLOWED_TEXT;
  }

  function findUpcNotAllowedOkButton(modal) {
    if (!modal || modal.nodeType !== Node.ELEMENT_NODE) return null;

    const body = modal.querySelector('.bootbox-body');
    if (!body || !isUpcNotAllowedAlertText(body.textContent)) return null;

    return (
      modal.querySelector('.modal-footer button[data-bb-handler="ok"]') ||
      modal.querySelector('.modal-footer button.btn.btn-primary')
    );
  }

  function collectBootboxModals(root = document) {
    const modals = [];
    if (root.nodeType === Node.ELEMENT_NODE && root.matches?.('.bootbox.modal, .bootbox.bootbox-alert')) {
      modals.push(root);
    }
    root.querySelectorAll?.('.bootbox.modal, .bootbox.bootbox-alert').forEach((modal) => {
      if (!modals.includes(modal)) modals.push(modal);
    });
    return modals;
  }

  function dismissUpcNotAllowedAlerts(root = document) {
    if (!isTargetPage()) return 0;

    let dismissedCount = 0;
    collectBootboxModals(root).forEach((modal) => {
      if (dismissed.has(modal)) return;

      const body = modal.querySelector('.bootbox-body');
      if (!body || !isUpcNotAllowedAlertText(body.textContent)) return;

      const okButton = findUpcNotAllowedOkButton(modal);
      if (!okButton) return;

      dismissed.add(modal);
      BP_RX.log('Auto-dismissing OneScan alert', { text: UPC_NOT_ALLOWED_TEXT });
      okButton.click();
      dismissedCount += 1;

      // If Bootbox ignores the first click while the fade-in is still running,
      // retry once after the dialog is fully shown. Do not keep retrying.
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (!modal.isConnected) return;
        const retryButton = findUpcNotAllowedOkButton(modal);
        if (!retryButton) return;
        BP_RX.log('Retrying OneScan UPC alert dismiss');
        retryButton.click();
      }, 300);
    });

    return dismissedCount;
  }

  function stopWatching() {
    observer?.disconnect();
    observer = null;
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  function startWatching() {
    if (!isTargetPage()) {
      stopWatching();
      return;
    }

    dismissUpcNotAllowedAlerts(document);

    if (observer || !document.body) return;

    observer = new MutationObserver((mutations) => {
      if (!isTargetPage()) return;
      for (const mutation of mutations) {
        if (mutation.type === 'characterData' || mutation.type === 'childList') {
          dismissUpcNotAllowedAlerts(document);
          return;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  function boot() {
    startWatching();
    window.addEventListener('hashchange', startWatching);
  }

  // Exposed for unit tests and the local fixture page.
  globalThis.BP_RX_UPC_ALERT = {
    UPC_NOT_ALLOWED_TEXT,
    normalizeAlertText,
    isUpcNotAllowedAlertText,
    findUpcNotAllowedOkButton,
    dismissUpcNotAllowedAlerts,
  };

  if (typeof document !== 'undefined' && typeof location !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})();
