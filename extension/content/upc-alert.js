(function () {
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

  function footerButtons(modal) {
    return [...(modal.querySelectorAll?.('.modal-footer button') || [])];
  }

  function findDismissibleAlertOkButton(modal) {
    if (!modal || modal.nodeType !== Node.ELEMENT_NODE) return null;

    const body = modal.querySelector('.bootbox-body');
    if (!body || !normalizeAlertText(body.textContent)) return null;

    // Confirm / prompt dialogs have Cancel (or more than one action). Leave
    // those for a person. Informational alerts only have OK.
    if (modal.querySelector('.modal-footer button[data-bb-handler="cancel"]')) return null;

    const buttons = footerButtons(modal);
    if (buttons.length !== 1) return null;

    return (
      modal.querySelector('.modal-footer button[data-bb-handler="ok"]') ||
      (buttons[0].classList?.contains('btn-primary') ? buttons[0] : null)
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

  function dismissOneScanAlerts(root = document) {
    if (!isTargetPage()) return 0;

    let dismissedCount = 0;
    collectBootboxModals(root).forEach((modal) => {
      if (dismissed.has(modal)) return;

      const okButton = findDismissibleAlertOkButton(modal);
      if (!okButton) return;

      const text = normalizeAlertText(modal.querySelector('.bootbox-body')?.textContent);
      dismissed.add(modal);
      BP_RX.log('Auto-dismissing OneScan alert', { text });
      okButton.click();
      dismissedCount += 1;

      // If Bootbox ignores the first click while the fade-in is still running,
      // retry once after the dialog is fully shown. Do not keep retrying.
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => {
        if (!modal.isConnected) return;
        const retryButton = findDismissibleAlertOkButton(modal);
        if (!retryButton) return;
        BP_RX.log('Retrying OneScan alert dismiss', { text });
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

    dismissOneScanAlerts(document);

    if (observer || !document.body) return;

    observer = new MutationObserver((mutations) => {
      if (!isTargetPage()) return;
      for (const mutation of mutations) {
        if (mutation.type === 'characterData' || mutation.type === 'childList') {
          dismissOneScanAlerts(document);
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
    normalizeAlertText,
    findDismissibleAlertOkButton,
    dismissOneScanAlerts,
    // Kept so older fixture pages and tests can still call the previous names.
    findUpcNotAllowedOkButton: findDismissibleAlertOkButton,
    dismissUpcNotAllowedAlerts: dismissOneScanAlerts,
  };

  if (typeof document !== 'undefined' && typeof location !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})();
