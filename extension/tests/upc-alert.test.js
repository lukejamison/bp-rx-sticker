// Run with: node --test extension/tests/upc-alert.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createClassList(initial = []) {
  const values = new Set(initial);
  return {
    contains(name) {
      return values.has(name);
    },
  };
}

function matchesSelector(el, selector) {
  return selector.split(',').some((part) => {
    const sel = part.trim();
    if (sel === '.bootbox.modal' || sel === '.bootbox.bootbox-alert') {
      return el.classList.contains('bootbox') && (el.classList.contains('modal') || el.classList.contains('bootbox-alert'));
    }
    if (sel === '.bootbox-body') return el.classList.contains('bootbox-body');
    if (sel === '.modal-footer button[data-bb-handler="ok"]') {
      return el.tagName === 'BUTTON' && el.getAttribute('data-bb-handler') === 'ok';
    }
    if (sel === '.modal-footer button.btn.btn-primary') {
      return el.tagName === 'BUTTON' && el.classList.contains('btn') && el.classList.contains('btn-primary');
    }
    return false;
  });
}

function createElement(tagName, { classNames = [], attrs = {}, text = '' } = {}) {
  const children = [];
  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    classList: createClassList(classNames),
    attributes: { ...attrs },
    children,
    parent: null,
    isConnected: true,
    textContent: text,
    clicks: 0,
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    matches(selector) {
      return matchesSelector(this, selector);
    },
    appendChild(child) {
      child.parent = this;
      children.push(child);
      return child;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const found = [];
      const visit = (node) => {
        node.children.forEach((child) => {
          if (matchesSelector(child, selector) || selectorHasDescendantMatch(child, selector)) {
            if (matchesSelector(child, selector)) found.push(child);
          }
          visit(child);
        });
      };
      visit(this);
      if (selector.startsWith('.modal-footer ')) {
        const footer = this.children.find((child) => child.classList.contains('modal-footer'))
          || findDescendant(this, (node) => node.classList.contains('modal-footer'));
        if (!footer) return [];
        return footer.children.filter((child) => matchesSelector(child, selector));
      }
      return found;
    },
    click() {
      this.clicks += 1;
    },
  };
  return el;
}

function findDescendant(root, predicate) {
  for (const child of root.children) {
    if (predicate(child)) return child;
    const nested = findDescendant(child, predicate);
    if (nested) return nested;
  }
  return null;
}

function selectorHasDescendantMatch() {
  return false;
}

function buildAlertModal(text) {
  const modal = createElement('div', { classNames: ['bootbox', 'modal', 'fade', 'bootbox-alert', 'in'] });
  const dialog = createElement('div', { classNames: ['modal-dialog'] });
  const content = createElement('div', { classNames: ['modal-content'] });
  const bodyWrap = createElement('div', { classNames: ['modal-body'] });
  const body = createElement('div', { classNames: ['bootbox-body'], text });
  const footer = createElement('div', { classNames: ['modal-footer'] });
  const ok = createElement('button', {
    classNames: ['btn', 'btn-primary'],
    attrs: { 'data-bb-handler': 'ok', type: 'button' },
    text: 'OK',
  });

  bodyWrap.appendChild(body);
  footer.appendChild(ok);
  content.appendChild(bodyWrap);
  content.appendChild(footer);
  dialog.appendChild(content);
  modal.appendChild(dialog);
  modal.okButton = ok;
  modal.body = body;
  return modal;
}

function loadHelper({ hash = '#/ssccScanIn', hostname = 'onescan.lspedia.com' } = {}) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'content', 'upc-alert.js'), 'utf8');
  const documentElement = createElement('html');
  const body = createElement('body');
  documentElement.appendChild(body);

  const document = {
    readyState: 'complete',
    body,
    addEventListener() {},
    querySelector(selector) {
      return body.querySelector(selector);
    },
    querySelectorAll(selector) {
      return body.querySelectorAll(selector);
    },
  };

  const context = {
    BP_RX: {
      TARGET_HASH: '#/ssccScanIn',
      log() {},
    },
    location: { hostname, hash },
    document,
    window: { addEventListener() {} },
    Node: { ELEMENT_NODE: 1 },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    setTimeout,
    clearTimeout,
    console,
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(src, context);
  return { api: context.BP_RX_UPC_ALERT, document, body };
}

test('recognizes the OneScan UPC rejection text', () => {
  const { api } = loadHelper();
  assert.equal(api.isUpcNotAllowedAlertText('UPCs are not allowed in this page'), true);
  assert.equal(api.isUpcNotAllowedAlertText('  UPCs are not allowed in this page\n'), true);
  assert.equal(api.isUpcNotAllowedAlertText('SSCCs are not allowed in this page'), false);
  assert.equal(api.isUpcNotAllowedAlertText(''), false);
});

test('clicks OK only after the UPC rejection text is present', () => {
  const { api, body } = loadHelper();
  const modal = buildAlertModal('UPCs are not allowed in this page');
  body.appendChild(modal);

  assert.equal(api.findUpcNotAllowedOkButton(modal), modal.okButton);
  assert.equal(api.dismissUpcNotAllowedAlerts(body), 1);
  assert.equal(modal.okButton.clicks, 1);
});

test('does not dismiss a different Bootbox alert', () => {
  const { api, body } = loadHelper();
  const modal = buildAlertModal('Are you sure you want to continue?');
  body.appendChild(modal);

  assert.equal(api.findUpcNotAllowedOkButton(modal), null);
  assert.equal(api.dismissUpcNotAllowedAlerts(body), 0);
  assert.equal(modal.okButton.clicks, 0);
});

test('does not dismiss the UPC alert off the SSCC Scan In page', () => {
  const { api, body } = loadHelper({ hash: '#/dashboard' });
  const modal = buildAlertModal('UPCs are not allowed in this page');
  body.appendChild(modal);

  assert.equal(api.dismissUpcNotAllowedAlerts(body), 0);
  assert.equal(modal.okButton.clicks, 0);
});
