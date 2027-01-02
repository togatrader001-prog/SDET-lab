import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  INVENTORY_ITEM,
  INVENTORY_RULE,
  INVENTORY_SCENARIOS,
  createInventory,
  purchaseItem,
} from '../docs/storefront/inventory.mjs';
import { quote } from '../docs/storefront/pricing.mjs';
import { initStorefront } from '../docs/storefront/ui.mjs';
import { BASKETS, connectStore, storefront } from '../src/storefront.js';
import { savedProgress } from '../src/progress.js';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TESTS_DIR, '..');
const STOREFRONT_DIR = join(REPO_ROOT, 'docs', 'storefront');
const STOREFRONT_HTML_PATH = join(STOREFRONT_DIR, 'index.html');
const INVENTORY_MODULE_PATH = join(STOREFRONT_DIR, 'inventory.mjs');
const PRICING_MODULE_PATH = join(STOREFRONT_DIR, 'pricing.mjs');
const PRICING_TEST_PATH = join(STOREFRONT_DIR, 'pricing.test.mjs');

function createOfflineStorefrontDom({ search = '' } = {}) {
  const html = readFileSync(STOREFRONT_HTML_PATH, 'utf8');
  const byId = new Map();
  const allElements = [];

  function makeElement(tag, id = '') {
    const attrs = new Map();
    const listeners = new Map();
    const classSet = new Set();
    const datasetBacking = {};
    const datasetListeners = [];

    const dataset = new Proxy(datasetBacking, {
      set(target, prop, value) {
        target[prop] = String(value);
        for (const fn of datasetListeners) fn(String(prop), String(value));
        return true;
      },
    });

    const el = {
      tagName: tag.toUpperCase(),
      id,
      className: '',
      hidden: false,
      disabled: false,
      focused: false,
      isConnected: true,
      style: {},
      children: [],
      parentNode: null,
      _text: '',
      _innerHTML: '',
      dataset,
      _onDatasetChange(fn) {
        datasetListeners.push(fn);
      },
      classList: {
        add(...names) {
          for (const n of names) classSet.add(n);
        },
        remove(...names) {
          for (const n of names) classSet.delete(n);
        },
        contains(name) {
          return classSet.has(name);
        },
      },
      get textContent() {
        if (this.children.length) {
          return this.children.map((c) => c.textContent).join(' ');
        }
        return this._text;
      },
      set textContent(v) {
        this.children = [];
        this._text = String(v);
      },
      get innerHTML() {
        return this._innerHTML;
      },
      set innerHTML(v) {
        this._innerHTML = String(v);
      },
      setAttribute(name, value) {
        attrs.set(name, String(value));
      },
      getAttribute(name) {
        return attrs.has(name) ? attrs.get(name) : null;
      },
      removeAttribute(name) {
        attrs.delete(name);
      },
      hasAttribute(name) {
        return attrs.has(name);
      },
      append(...nodes) {
        for (const node of nodes) {
          if (node && node._isFragment) {
            this.append(...node.children);
            continue;
          }
          if (typeof node === 'string') {
            this.children.push({ textContent: node });
          } else if (node) {
            node.parentNode = this;
            this.children.push(node);
            if (node.id) byId.set(node.id, node);
          }
        }
      },
      appendChild(node) {
        this.append(node);
        return node;
      },
      replaceChildren(...nodes) {
        this.children = [];
        this._text = '';
        this.append(...nodes);
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      click() {
        if (this.disabled) return;
        for (const fn of listeners.get('click') || []) {
          fn({ target: this, preventDefault() {} });
        }
      },
      closest() {
        return null;
      },
      querySelector() {
        return null;
      },
      focus() {
        doc.activeElement = this;
        this.focused = true;
      },
      scrollIntoView() {},
    };

    if (id) byId.set(id, el);
    allElements.push(el);
    return el;
  }

  const doc = {
    activeElement: null,
    createElement(tag) {
      return makeElement(tag);
    },
    createDocumentFragment() {
      return {
        _isFragment: true,
        children: [],
        append(...nodes) {
          for (const n of nodes) this.children.push(n);
        },
        appendChild(node) {
          this.children.push(node);
          return node;
        },
      };
    },
    getElementById(id) {
      return byId.get(id) || null;
    },
    querySelectorAll(selector) {
      if (selector === '[data-preset]') {
        return allElements.filter((el) => el.dataset.preset !== undefined);
      }
      if (selector === '[data-stock-preset]') {
        return allElements.filter((el) => el.dataset.stockPreset !== undefined);
      }
      return [];
    },
  };

  // Parse real elements with IDs and attributes from docs/storefront/index.html
  const tagRe = /<([a-z0-9]+)\b([^>]*)>/gi;
  for (const match of html.matchAll(tagRe)) {
    const [, tag, rawAttrs] = match;
    const idMatch = rawAttrs.match(/\bid="([^"]+)"/);
    if (!idMatch) continue;
    const el = makeElement(tag, idMatch[1]);
    if (/\bhidden\b/.test(rawAttrs)) el.hidden = true;
    if (/\bdisabled\b/.test(rawAttrs)) el.disabled = true;
    for (const attrMatch of rawAttrs.matchAll(/\b([a-z0-9-]+)="([^"]*)"/gi)) {
      const [, attrName, attrValue] = attrMatch;
      el.setAttribute(attrName, attrValue);
      if (attrName.startsWith('data-')) {
        const camel = attrName.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        el.dataset[camel] = attrValue;
      }
    }
  }

  const win = {
    location: { search },
    setTimeout(fn) {
      // Keep tests deterministic without leaving open timers.
      void fn;
      return 1;
    },
    clearTimeout() {},
  };

  return { doc, win, html };
}

async function withFixedInventoryModule(fn) {
  const originalSource = readFileSync(INVENTORY_MODULE_PATH, 'utf8');
  const fixedSource = originalSource.replace(
    'const accepted = availableStock > quantity;',
    'const accepted = availableStock >= quantity;'
  );
  assert.notEqual(fixedSource, originalSource, 'expected starter inventory.mjs to contain strict > defect');

  const tempDir = mkdtempSync(join(tmpdir(), 'sdet-s07-fixed-inv-'));
  try {
    const fixedPath = join(tempDir, 'inventory.fixed.mjs');
    writeFileSync(fixedPath, fixedSource, 'utf8');
    const fixedModule = await import(pathToFileURL(fixedPath).href);
    return await fn(fixedModule);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
    // Confirm original starter inventory.mjs stayed untouched
    assert.equal(readFileSync(INVENTORY_MODULE_PATH, 'utf8'), originalSource);
  }
}

test('shared inventory.mjs documents the business rule and reproduces the last-item defect while preserving stock on rejection', () => {
  assert.equal(INVENTORY_ITEM.sku, 'FS-BRS-01');
  assert.deepEqual(
    INVENTORY_SCENARIOS.map((s) => s.stock),
    [0, 1, 2]
  );
  assert.match(INVENTORY_RULE, /last item at 1 in stock, leaving 0/i);
  assert.match(INVENTORY_RULE, /remaining stock stays unchanged/i);

  // Stock 0: rejected, stock preserved at 0
  assert.deepEqual(purchaseItem(0, 1), {
    accepted: false,
    startingStock: 0,
    quantity: 1,
    remainingStock: 0,
    reason: 'out-of-stock',
  });

  // Stock 1: intentional starter defect wrongly rejects last-item purchase and preserves stock at 1
  assert.deepEqual(purchaseItem(1, 1), {
    accepted: false,
    startingStock: 1,
    quantity: 1,
    remainingStock: 1,
    reason: 'insufficient-stock',
  });

  // Stock 2: accepted, remaining stock becomes 1
  assert.deepEqual(purchaseItem(2, 1), {
    accepted: true,
    startingStock: 2,
    quantity: 1,
    remainingStock: 1,
    reason: 'ok',
  });

  // Multi-unit rejection preserves stock unchanged
  assert.deepEqual(purchaseItem(2, 3), {
    accepted: false,
    startingStock: 2,
    quantity: 3,
    remainingStock: 2,
    reason: 'insufficient-stock',
  });

  // Stateful repeated purchases from stock 2: 2 -> 1 (accepted), then 1 -> 1 (wrongly rejected, preserved)
  const tracker = createInventory(2);
  assert.equal(tracker.getStock(), 2);

  const first = tracker.purchase(1);
  assert.equal(first.accepted, true);
  assert.equal(first.startingStock, 2);
  assert.equal(first.remainingStock, 1);
  assert.equal(tracker.getStock(), 1);

  const second = tracker.purchase(1);
  assert.equal(second.accepted, false);
  assert.equal(second.startingStock, 1);
  assert.equal(second.remainingStock, 1);
  assert.equal(tracker.getStock(), 1);

  const third = tracker.purchase(1);
  assert.equal(third.accepted, false);
  assert.equal(third.remainingStock, 1);
  assert.equal(tracker.getStock(), 1);

  // Reset restores initial or requested stock
  assert.equal(tracker.reset(), 2);
  assert.equal(tracker.getStock(), 2);
  assert.equal(tracker.reset(0), 0);
  assert.equal(tracker.getStock(), 0);

  // Input validation rejects invalid stock or quantity values
  assert.throws(() => purchaseItem(-1, 1), RangeError);
  assert.throws(() => purchaseItem(1.5, 1), TypeError);
  assert.throws(() => purchaseItem('1', 1), TypeError);
  assert.throws(() => purchaseItem(1, 0), RangeError);
  assert.throws(() => purchaseItem(1, -2), RangeError);
  assert.throws(() => purchaseItem(1, 1.2), TypeError);
  assert.throws(() => createInventory(-1), RangeError);
  assert.throws(() => createInventory('2'), TypeError);
  assert.throws(() => tracker.reset(-1), RangeError);
});

test('changing > to >= in an isolated copy of inventory.mjs passes stock 0, 1, 2, and repeated purchases cleanly', async () => {
  await withFixedInventoryModule((fixed) => {
    // Stock 0: still rejected, stock preserved at 0
    assert.deepEqual(fixed.purchaseItem(0, 1), {
      accepted: false,
      startingStock: 0,
      quantity: 1,
      remainingStock: 0,
      reason: 'out-of-stock',
    });

    // Stock 1: last item purchase now succeeds, leaving 0
    assert.deepEqual(fixed.purchaseItem(1, 1), {
      accepted: true,
      startingStock: 1,
      quantity: 1,
      remainingStock: 0,
      reason: 'ok',
    });

    // Stock 2 + repeated purchases: 2 -> 1 -> 0 (both accepted), 3rd at 0 rejected & preserved
    const tracker = fixed.createInventory(2);
    assert.deepEqual(tracker.purchase(1), {
      accepted: true,
      startingStock: 2,
      quantity: 1,
      remainingStock: 1,
      reason: 'ok',
    });
    assert.deepEqual(tracker.purchase(1), {
      accepted: true,
      startingStock: 1,
      quantity: 1,
      remainingStock: 0,
      reason: 'ok',
    });
    assert.deepEqual(tracker.purchase(1), {
      accepted: false,
      startingStock: 0,
      quantity: 1,
      remainingStock: 0,
      reason: 'out-of-stock',
    });
    assert.equal(tracker.getStock(), 0);
  });
});

test('docs/storefront/index.html exposes discoverable opt-in inventory ticket controls and keeps ordinary checkout markup intact', () => {
  const html = readFileSync(STOREFRONT_HTML_PATH, 'utf8');

  // Opt-in toggles collapsed by default and linked via aria-controls
  assert.match(html, /id="inventory-header-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="inventory-ticket-panel"/);
  assert.match(html, /id="inventory-ticket-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="inventory-ticket-panel"/);
  assert.match(html, /id="inventory-ticket-panel"[^>]*hidden/);

  // Documented business rule and shared module reference
  assert.match(html, /id="inventory-rule-text"/);
  assert.match(html, /Business rule:[\s\S]*1 in stock[\s\S]*leaving 0[\s\S]*preserve remaining stock/i);
  assert.match(html, /<code>inventory\.mjs<\/code>/);

  // Stock presets (0, 1, 2), actions (buy, repeat, reset), accessible live feedback, error alert, history
  assert.match(html, /id="stock-preset-0"[^>]*data-stock-preset="0"/);
  assert.match(html, /id="stock-preset-1"[^>]*data-stock-preset="1"/);
  assert.match(html, /id="stock-preset-2"[^>]*data-stock-preset="2"/);
  assert.match(html, /id="inventory-buy-btn"/);
  assert.match(html, /id="inventory-repeat-btn"[^>]*disabled/);
  assert.match(html, /id="inventory-reset-btn"/);
  assert.match(html, /id="inventory-error"[^>]*role="alert"[^>]*hidden/);
  assert.match(html, /id="inventory-feedback"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /id="inventory-starting-stock"/);
  assert.match(html, /id="inventory-action"/);
  assert.match(html, /id="inventory-result"/);
  assert.match(html, /id="inventory-remaining-stock"/);
  assert.match(html, /id="inventory-summary"/);
  assert.match(html, /id="inventory-history"/);

  // Existing shipping checkout markup preserved
  assert.match(html, /id="preset-4999"/);
  assert.match(html, /id="preset-5000"/);
  assert.match(html, /id="preset-5001"/);
  assert.match(html, /id="bag-panel"/);
  assert.match(html, /id="place-order-btn"/);
  assert.match(html, /id="order-receipt"/);
});

test('real storefront UI supports opt-in toggle, stock 0/1/2, repeat, reset, and accessible feedback against real inventory.mjs', () => {
  const { doc, win } = createOfflineStorefrontDom();
  const app = initStorefront({ doc, win });

  const headerToggle = doc.getElementById('inventory-header-toggle');
  const ticketToggle = doc.getElementById('inventory-ticket-toggle');
  const panel = doc.getElementById('inventory-ticket-panel');
  const preset0 = doc.getElementById('stock-preset-0');
  const preset1 = doc.getElementById('stock-preset-1');
  const preset2 = doc.getElementById('stock-preset-2');
  const buyBtn = doc.getElementById('inventory-buy-btn');
  const repeatBtn = doc.getElementById('inventory-repeat-btn');
  const resetBtn = doc.getElementById('inventory-reset-btn');
  const feedback = doc.getElementById('inventory-feedback');
  const startingEl = doc.getElementById('inventory-starting-stock');
  const actionEl = doc.getElementById('inventory-action');
  const resultEl = doc.getElementById('inventory-result');
  const remainingEl = doc.getElementById('inventory-remaining-stock');
  const summaryEl = doc.getElementById('inventory-summary');
  const historyWrap = doc.getElementById('inventory-history-wrap');
  const historyEl = doc.getElementById('inventory-history');

  // 1. Closed by default (opt-in)
  assert.equal(panel.hidden, true);
  assert.equal(headerToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(ticketToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(ticketToggle.textContent, 'Open stock ticket');
  assert.equal(repeatBtn.disabled, true);

  // 2. Open via header button (syncs both toggles and focuses Buy button)
  headerToggle.click();
  assert.equal(panel.hidden, false);
  assert.equal(headerToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(ticketToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(ticketToggle.textContent, 'Hide stock ticket');
  assert.equal(doc.activeElement, buyBtn);

  // 3. Stock 1 (default): reproduces last-item defect — rejected & stock preserved at 1
  assert.equal(preset1.getAttribute('aria-pressed'), 'true');
  buyBtn.click();
  assert.equal(feedback.dataset.state, 'mismatch');
  assert.equal(startingEl.textContent, '1 in stock');
  assert.equal(actionEl.textContent, 'Buy 1 unit');
  assert.equal(resultEl.textContent, 'Rejected');
  assert.equal(remainingEl.textContent, '1 in stock (unchanged)');
  assert.match(summaryEl.textContent, /Disagrees with rule.*last item.*Accepted.*leave 0.*preserved remaining stock at 1/i);
  assert.equal(repeatBtn.disabled, false);
  assert.equal(historyWrap.hidden, false);
  assert.equal(historyEl.children.length, 1);

  // 4. Stock 0: out-of-stock control — rejected & stock preserved at 0, matches rule
  preset0.click();
  assert.equal(preset0.getAttribute('aria-pressed'), 'true');
  assert.equal(preset1.getAttribute('aria-pressed'), 'false');
  assert.equal(repeatBtn.disabled, true);
  assert.equal(historyWrap.hidden, true);

  buyBtn.click();
  assert.equal(feedback.dataset.state, 'rejected');
  assert.equal(startingEl.textContent, '0 in stock');
  assert.equal(actionEl.textContent, 'Buy 1 unit');
  assert.equal(resultEl.textContent, 'Rejected');
  assert.equal(remainingEl.textContent, '0 in stock (unchanged)');
  assert.match(summaryEl.textContent, /Matches rule.*out-of-stock.*unchanged at 0/i);

  // Repeat at 0 still rejects and preserves 0
  repeatBtn.click();
  assert.equal(feedback.dataset.state, 'rejected');
  assert.equal(actionEl.textContent, 'Repeat purchase #2 (buy 1 unit)');
  assert.equal(resultEl.textContent, 'Rejected');
  assert.equal(remainingEl.textContent, '0 in stock (unchanged)');
  assert.equal(historyEl.children.length, 2);

  // 5. Stock 2 -> Buy 1 (Accepted, 1 left) -> Repeat purchase (Rejected at 1, preserved at 1)
  preset2.click();
  assert.equal(preset2.getAttribute('aria-pressed'), 'true');
  assert.equal(startingEl.textContent, '2 in stock');
  assert.equal(remainingEl.textContent, '2 in stock');

  buyBtn.click();
  assert.equal(feedback.dataset.state, 'accepted');
  assert.equal(startingEl.textContent, '2 in stock');
  assert.equal(actionEl.textContent, 'Buy 1 unit');
  assert.equal(resultEl.textContent, 'Accepted');
  assert.equal(remainingEl.textContent, '1 in stock');
  assert.match(summaryEl.textContent, /Matches rule.*remaining stock is now 1.*Repeat purchase/i);
  assert.equal(repeatBtn.disabled, false);

  repeatBtn.click();
  assert.equal(feedback.dataset.state, 'mismatch');
  assert.equal(startingEl.textContent, '1 in stock (scenario started at 2)');
  assert.equal(actionEl.textContent, 'Repeat purchase #2 (buy 1 unit)');
  assert.equal(resultEl.textContent, 'Rejected');
  assert.equal(remainingEl.textContent, '1 in stock (unchanged)');
  assert.match(summaryEl.textContent, /Disagrees with rule.*preserved remaining stock at 1/i);
  assert.equal(historyEl.children.length, 2);
  assert.equal(historyEl.children[0].dataset.state, 'accepted');
  assert.equal(historyEl.children[1].dataset.state, 'mismatch');
  assert.equal(app.getInventoryState().currentStock, 1);

  // 6. Reset restores stock to 2, clears attempt log, disables Repeat
  resetBtn.click();
  assert.equal(feedback.dataset.state, 'ready');
  assert.equal(startingEl.textContent, '2 in stock');
  assert.equal(actionEl.textContent, 'Reset stock to 2');
  assert.equal(resultEl.textContent, 'Reset');
  assert.equal(remainingEl.textContent, '2 in stock');
  assert.match(summaryEl.textContent, /Stock reset to 2 in stock/i);
  assert.equal(repeatBtn.disabled, true);
  assert.equal(historyWrap.hidden, true);
  assert.equal(app.getInventoryState().currentStock, 2);

  // 7. Closing via panel toggle hides panel cleanly
  ticketToggle.click();
  assert.equal(panel.hidden, true);
  assert.equal(headerToggle.getAttribute('aria-expanded'), 'false');
  assert.equal(ticketToggle.getAttribute('aria-expanded'), 'false');
});

test('real storefront UI passes last-item and repeated-purchase flows with a disposable fixed inventory.mjs and surfaces module errors safely', async () => {
  await withFixedInventoryModule((fixed) => {
    const { doc, win } = createOfflineStorefrontDom({ search: '?ticket=inventory' });
    initStorefront({ doc, win, inventory: fixed });

    // ?ticket=inventory opts in immediately
    assert.equal(doc.getElementById('inventory-ticket-panel').hidden, false);

    // Stock 1 -> Accepted, 0 remaining
    doc.getElementById('inventory-buy-btn').click();
    assert.equal(doc.getElementById('inventory-feedback').dataset.state, 'accepted');
    assert.equal(doc.getElementById('inventory-result').textContent, 'Accepted');
    assert.equal(doc.getElementById('inventory-remaining-stock').textContent, '0 in stock');

    // Stock 2 -> Buy 1 (2->1 Accepted) -> Repeat (1->0 Accepted) -> Repeat (0->0 Rejected)
    doc.getElementById('stock-preset-2').click();
    doc.getElementById('inventory-buy-btn').click();
    assert.equal(doc.getElementById('inventory-remaining-stock').textContent, '1 in stock');

    doc.getElementById('inventory-repeat-btn').click();
    assert.equal(doc.getElementById('inventory-feedback').dataset.state, 'accepted');
    assert.equal(doc.getElementById('inventory-result').textContent, 'Accepted');
    assert.equal(doc.getElementById('inventory-remaining-stock').textContent, '0 in stock');

    doc.getElementById('inventory-repeat-btn').click();
    assert.equal(doc.getElementById('inventory-feedback').dataset.state, 'rejected');
    assert.equal(doc.getElementById('inventory-result').textContent, 'Rejected');
    assert.equal(doc.getElementById('inventory-remaining-stock').textContent, '0 in stock (unchanged)');
  });

  // Broken inventory.mjs shows alert in ticket panel without breaking ordinary checkout
  const { doc, win } = createOfflineStorefrontDom({ search: '?ticket=inventory' });
  initStorefront({
    doc,
    win,
    inventory: {
      purchaseItem() {
        throw new Error('simulated syntax/runtime edit error');
      },
    },
  });
  doc.getElementById('inventory-buy-btn').click();
  assert.equal(doc.getElementById('inventory-error').hidden, false);
  assert.match(doc.getElementById('inventory-error').textContent, /simulated syntax\/runtime edit error/);
  assert.equal(doc.getElementById('inventory-feedback').dataset.state, 'error');

  // Ordinary bag checkout still works unaffected
  doc.getElementById('preset-4999').click();
  assert.equal(doc.getElementById('total-value').textContent, '$54.99');
  doc.getElementById('preset-5000').click();
  assert.equal(doc.getElementById('total-value').textContent, '$55.00');
});

test('inventory ticket is strictly isolated from ordinary checkout, receipts, pricing defect, Lesson 01 observations, and saved progress', () => {
  const pricingBefore = readFileSync(PRICING_MODULE_PATH, 'utf8');
  const pricingTestBefore = readFileSync(PRICING_TEST_PATH, 'utf8');

  const { doc: shopDoc, win: shopWin } = createOfflineStorefrontDom();
  const bagPanel = shopDoc.getElementById('bag-panel');
  let quoteWrites = 0;
  let quoteObserver = null;
  bagPanel._onDatasetChange((prop) => {
    if (prop === 'quote') {
      quoteWrites += 1;
      quoteObserver?.();
    }
  });

  const app = initStorefront({ doc: shopDoc, win: shopWin });

  // Confirm initial $50.00 basket still reproduces the intentional $55.00 shipping defect
  assert.deepEqual(quote(5000), { subtotal: 5000, shipping: 500, total: 5500 });
  assert.equal(shopDoc.getElementById('total-value').textContent, '$55.00');
  assert.equal(bagPanel.dataset.quote, JSON.stringify({ subtotal: 5000, shipping: 500, total: 5500 }));

  // Connect Lesson 01 Storefront wrapper (src/storefront.js) to this live storefront's #bag-panel
  const lessonById = new Map();
  const makeLessonEl = (tag, id = '') => {
    const attrs = new Map();
    const el = {
      tagName: tag.toUpperCase(),
      id,
      className: '',
      value: '',
      hidden: false,
      isConnected: true,
      dataset: {},
      children: [],
      _text: '',
      get textContent() {
        return this.children.length ? this.children.map((c) => c.textContent).join(' ') : this._text;
      },
      set textContent(v) {
        this.children = [];
        this._text = String(v);
      },
      setAttribute(k, v) {
        attrs.set(k, String(v));
      },
      getAttribute(k) {
        return attrs.has(k) ? attrs.get(k) : null;
      },
      removeAttribute(k) {
        attrs.delete(k);
      },
      hasAttribute(k) {
        return attrs.has(k);
      },
      append(...nodes) {
        for (const n of nodes) {
          if (typeof n === 'string') this.children.push({ textContent: n });
          else {
            this.children.push(n);
            if (n.id) lessonById.set(n.id, n);
          }
        }
      },
      replaceChildren(...nodes) {
        this.children = [];
        this._text = '';
        this.append(...nodes);
      },
    };
    if (id) lessonById.set(id, el);
    return el;
  };
  const lessonDoc = {
    createElement(tag) {
      return makeLessonEl(tag);
    },
    getElementById(id) {
      return lessonById.get(id) || null;
    },
  };
  const frame = makeLessonEl('iframe', 'shopFrame');
  const statusEl = makeLessonEl('p', 'shopStatus');
  makeLessonEl('div', 'basketEvidence');
  makeLessonEl('button', 'reloadShop');
  for (const b of BASKETS) {
    makeLessonEl('div', 'predictCard' + b.subtotal);
    makeLessonEl('input', 'predict' + b.subtotal);
    makeLessonEl('p', 'predictNote' + b.subtotal);
  }
  frame.contentDocument = shopDoc;

  class DirectObserver {
    constructor(cb) {
      this.cb = cb;
    }
    observe() {
      quoteObserver = this.cb;
    }
  }

  connectStore({ doc: lessonDoc, loc: { protocol: 'http:' }, Observer: DirectObserver });
  frame.onload();
  assert.equal(lessonDoc.getElementById('basket5000').textContent, '$50.00 → $55.00 ≠ $50.00');
  assert.equal(statusEl.textContent, 'Basket $50.00 · Store total $55.00 · Expected $50.00');

  // Place an ordinary order to verify receipt isolation
  shopDoc.getElementById('place-order-btn').click();
  const receiptIdBefore = shopDoc.getElementById('receipt-id').textContent;
  const receiptTotalBefore = shopDoc.getElementById('receipt-total').textContent;
  assert.equal(shopDoc.getElementById('order-receipt').hidden, false);
  assert.equal(receiptTotalBefore, '$55.00');

  const cartSnapshotBefore = app.getCartState();
  const quoteWritesBefore = quoteWrites;

  // Perform full inventory ticket workflow: open, buy at 1, switch to 0, buy, switch to 2, buy, repeat, reset
  shopDoc.getElementById('inventory-ticket-toggle').click();
  shopDoc.getElementById('inventory-buy-btn').click();
  shopDoc.getElementById('stock-preset-0').click();
  shopDoc.getElementById('inventory-buy-btn').click();
  shopDoc.getElementById('stock-preset-2').click();
  shopDoc.getElementById('inventory-buy-btn').click();
  shopDoc.getElementById('inventory-repeat-btn').click();

  // Ordinary checkout, receipt, #bag-panel[data-quote], and Lesson 01 observations are 100% untouched
  assert.equal(quoteWrites, quoteWritesBefore, 'inventory actions must never rewrite #bag-panel[data-quote]');
  assert.deepEqual(app.getCartState(), cartSnapshotBefore);
  assert.equal(shopDoc.getElementById('receipt-id').textContent, receiptIdBefore);
  assert.equal(shopDoc.getElementById('receipt-total').textContent, '$55.00');
  assert.equal(lessonDoc.getElementById('basket5000').textContent, '$50.00 → $55.00 ≠ $50.00');

  // Now operate ordinary checkout ($49.99, $50.01, clear) and verify inventory ticket state is untouched
  const invSnapshotBefore = app.getInventoryState();
  shopDoc.getElementById('preset-4999').click();
  assert.equal(lessonDoc.getElementById('basket4999').textContent, '$49.99 → $54.99 ✓');
  shopDoc.getElementById('preset-5001').click();
  assert.equal(lessonDoc.getElementById('basket5001').textContent, '$50.01 → $50.01 ✓');
  shopDoc.getElementById('clear-bag-btn').click();
  assert.equal(shopDoc.getElementById('total-value').textContent, '$0.00');

  assert.deepEqual(app.getInventoryState(), invSnapshotBefore);

  // Verify Lesson 01 navigation links and synthetic saved progress remain untouched
  const courseStoreHtml = storefront((s) => `<pre>${s}</pre>`);
  assert.match(courseStoreHtml, /href="\.\/storefront\/index\.html"/);
  assert.match(courseStoreHtml, /href="#lesson-1-2"/);
  assert.match(courseStoreHtml, /href="#lesson-1-3"/);

  const syntheticEntries = {
    'sdet-course-v1:last': '0-1',
    'sdet-course-v1:0-0': '1',
    'sdet-course-v1:notes0': 'synthetic learner note',
  };
  const syntheticStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(syntheticEntries, k) ? syntheticEntries[k] : null),
  };
  assert.deepEqual(
    savedProgress(syntheticStorage, ['01-checkout', '02-worker', '03-vitest', '04-price-range', '05-stubs']).entries,
    syntheticEntries
  );

  // Starter pricing files remain byte-for-byte unchanged
  assert.equal(readFileSync(PRICING_MODULE_PATH, 'utf8'), pricingBefore);
  assert.equal(readFileSync(PRICING_TEST_PATH, 'utf8'), pricingTestBefore);
});
