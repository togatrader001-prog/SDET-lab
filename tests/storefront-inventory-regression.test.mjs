import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { initStorefront } from '../docs/storefront/ui.mjs';
import { savedProgress } from '../src/progress.js';

const TESTS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(TESTS_DIR, '..');
const STOREFRONT_DIR = join(REPO_ROOT, 'docs', 'storefront');
const INVENTORY_MODULE_PATH = join(STOREFRONT_DIR, 'inventory.mjs');
const STARTER_TEST_PATH = join(STOREFRONT_DIR, 'inventory.test.mjs');
const WORKED_REGRESSION_PATH = join(STOREFRONT_DIR, 'inventory-worked.mjs');
const STOREFRONT_HTML_PATH = join(STOREFRONT_DIR, 'index.html');
const STOREFRONT_README_PATH = join(STOREFRONT_DIR, 'README.md');
const PRICING_MODULE_PATH = join(STOREFRONT_DIR, 'pricing.mjs');
const PRICING_TEST_PATH = join(STOREFRONT_DIR, 'pricing.test.mjs');
const FIXTURE_PREFIX = 'sdet-s08-fixture-';

function makeFixedInventorySource(originalSource) {
  const fixedSource = originalSource.replace(
    'const accepted = availableStock > quantity;',
    'const accepted = availableStock >= quantity;'
  );
  assert.notEqual(
    fixedSource,
    originalSource,
    'expected starter inventory.mjs to preserve intentional strict > defect'
  );
  return fixedSource;
}

function cleanChildEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function makeStockCorruptingInventorySource(originalSource) {
  const fixed = makeFixedInventorySource(originalSource);
  const mutated = fixed.replace(
    'remainingStock: availableStock,',
    'remainingStock: availableStock - quantity,'
  );
  assert.notEqual(mutated, fixed, 'expected mutation to change rejected remainingStock');
  return mutated;
}

function runNodeTestInFixture({ inventorySource, testFileName, testSource }) {
  const dir = mkdtempSync(join(tmpdir(), FIXTURE_PREFIX));
  try {
    writeFileSync(join(dir, 'inventory.mjs'), inventorySource, 'utf8');
    writeFileSync(join(dir, testFileName), testSource, 'utf8');
    const proc = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=tap', testFileName],
      {
        cwd: dir,
        env: cleanChildEnv(),
        encoding: 'utf8',
        timeout: 10000,
        windowsHide: true,
      }
    );
    return {
      status: proc.status,
      signal: proc.signal,
      stdout: proc.stdout,
      stderr: proc.stderr,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function parseTapSummary(tapOutput) {
  const readCount = (label) => {
    const m = tapOutput.match(new RegExp(`^# ${label} (\\d+)`, 'm'));
    return m ? Number(m[1]) : null;
  };
  const passedTitles = [];
  const failedTitles = [];
  for (const line of tapOutput.split(/\r?\n/)) {
    const passMatch = /^ok \d+ - (.+)$/.exec(line);
    if (passMatch) passedTitles.push(passMatch[1]);
    const failMatch = /^not ok \d+ - (.+)$/.exec(line);
    if (failMatch) failedTitles.push(failMatch[1]);
  }
  return {
    tests: readCount('tests'),
    pass: readCount('pass'),
    fail: readCount('fail'),
    passedTitles,
    failedTitles,
  };
}

function createOfflineStorefrontDom() {
  const html = readFileSync(STOREFRONT_HTML_PATH, 'utf8');
  const byId = new Map();
  const allElements = [];

  function makeElement(tag, id = '') {
    const attrs = new Map();
    const listeners = new Map();
    const classSet = new Set();
    const el = {
      tagName: tag.toUpperCase(),
      id,
      className: '',
      hidden: false,
      disabled: false,
      isConnected: true,
      style: {},
      children: [],
      dataset: {},
      _text: '',
      _innerHTML: '',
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
        return this.children.length
          ? this.children.map((c) => c.textContent).join(' ')
          : this._text;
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
      append(...nodes) {
        for (const node of nodes) {
          if (node && node._isFragment) {
            this.append(...node.children);
            continue;
          }
          if (typeof node === 'string') {
            this.children.push({ textContent: node });
          } else if (node) {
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
      focus() {},
      scrollIntoView() {},
    };
    if (id) byId.set(id, el);
    allElements.push(el);
    return el;
  }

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

  const doc = {
    activeElement: null,
    createElement: (tag) => makeElement(tag),
    createDocumentFragment: () => ({
      _isFragment: true,
      children: [],
      append(...nodes) {
        for (const n of nodes) this.children.push(n);
      },
      appendChild(node) {
        this.children.push(node);
        return node;
      },
    }),
    getElementById: (id) => byId.get(id) || null,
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

  const win = {
    location: { search: '' },
    setTimeout: () => 1,
    clearTimeout() {},
  };

  return { doc, win, html };
}

test('weak starter docs/storefront/inventory.test.mjs imports shared inventory.mjs, avoids spoilers, and passes both defective and fixed copies', () => {
  const inventoryBefore = readFileSync(INVENTORY_MODULE_PATH, 'utf8');
  const starterBefore = readFileSync(STARTER_TEST_PATH, 'utf8');
  const pricingBefore = readFileSync(PRICING_MODULE_PATH, 'utf8');
  const pricingTestBefore = readFileSync(PRICING_TEST_PATH, 'utf8');

  // Imports the exact same ./inventory.mjs module as Ticket #2 and uses node:test
  assert.match(starterBefore, /import test from ['"]node:test['"]/);
  assert.match(starterBefore, /import assert from ['"]node:assert\/strict['"]/);
  assert.match(starterBefore, /from ['"]\.\/inventory\.mjs['"]/);
  assert.match(starterBefore, /node --test inventory\.test\.mjs/);

  // No solution spoilers in starter
  assert.doesNotMatch(starterBefore, />=/);
  assert.doesNotMatch(starterBefore, /inventory-worked\.mjs/);
  assert.doesNotMatch(starterBefore, /purchaseItem\(\s*1\s*,/);

  // Direct execution from docs/storefront passes cleanly against the defective starter inventory.mjs
  const direct = spawnSync(
    process.execPath,
    ['--test', '--test-reporter=tap', 'inventory.test.mjs'],
    {
      cwd: STOREFRONT_DIR,
      env: cleanChildEnv(),
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
    }
  );
  assert.equal(direct.status, 0, direct.stderr || direct.stdout);
  const directSummary = parseTapSummary(direct.stdout);
  assert.equal(directSummary.tests, 1);
  assert.equal(directSummary.pass, 1);
  assert.equal(directSummary.fail, 0);

  // Disposable defective fixture: starter passes (demonstrates a weak green test)
  const defectiveRun = runNodeTestInFixture({
    inventorySource: inventoryBefore,
    testFileName: 'inventory.test.mjs',
    testSource: starterBefore,
  });
  assert.equal(defectiveRun.status, 0, defectiveRun.stderr || defectiveRun.stdout);
  const defectiveSummary = parseTapSummary(defectiveRun.stdout);
  assert.equal(defectiveSummary.pass, 1);
  assert.equal(defectiveSummary.fail, 0);

  // Disposable corrected fixture: starter also passes
  const fixedRun = runNodeTestInFixture({
    inventorySource: makeFixedInventorySource(inventoryBefore),
    testFileName: 'inventory.test.mjs',
    testSource: starterBefore,
  });
  assert.equal(fixedRun.status, 0, fixedRun.stderr || fixedRun.stdout);
  const fixedSummary = parseTapSummary(fixedRun.stdout);
  assert.equal(fixedSummary.pass, 1);
  assert.equal(fixedSummary.fail, 0);

  // Original files stayed byte-for-byte intact
  assert.equal(readFileSync(INVENTORY_MODULE_PATH, 'utf8'), inventoryBefore);
  assert.equal(readFileSync(STARTER_TEST_PATH, 'utf8'), starterBefore);
  assert.equal(readFileSync(PRICING_MODULE_PATH, 'utf8'), pricingBefore);
  assert.equal(readFileSync(PRICING_TEST_PATH, 'utf8'), pricingTestBefore);
});

test('separate worked regression fails on last-item cases before correction, passes after correction, and catches stock corruption on rejection', () => {
  const inventoryBefore = readFileSync(INVENTORY_MODULE_PATH, 'utf8');
  const workedSource = readFileSync(WORKED_REGRESSION_PATH, 'utf8');

  // Separate optional file (does not match *.test.mjs auto-discovery) importing ./inventory.mjs
  assert.notEqual(resolve(WORKED_REGRESSION_PATH), resolve(STARTER_TEST_PATH));
  assert.doesNotMatch(WORKED_REGRESSION_PATH, /\.test\.mjs$/);
  assert.match(workedSource, /from ['"]\.\/inventory\.mjs['"]/);
  assert.match(workedSource, /createInventory\(2\)/);

  // 1. Before correction (starter defective inventory.mjs): last-item boundary & repeated purchases fail
  const beforeFix = runNodeTestInFixture({
    inventorySource: inventoryBefore,
    testFileName: 'inventory-worked.mjs',
    testSource: workedSource,
  });
  assert.equal(beforeFix.status, 1);
  const beforeSummary = parseTapSummary(beforeFix.stdout);
  assert.equal(beforeSummary.tests, 5);
  assert.equal(beforeSummary.pass, 3);
  assert.equal(beforeSummary.fail, 2);
  assert.deepEqual(beforeSummary.failedTitles, [
    'buys the last item at 1 in stock and leaves 0 remaining',
    'allows repeated purchases from 2 down to 0 and keeps stock unchanged on rejection',
  ]);
  assert.deepEqual(beforeSummary.passedTitles, [
    'buys 1 unit when 2 are in stock',
    'rejects an out-of-stock purchase at 0 and keeps stock unchanged',
    'rejects a multi-unit request above available stock without changing stock',
  ]);

  // 2. After correction (>= in disposable fixture): all 5 tests pass (including 2 -> 1 -> 0 -> rejected(0))
  const afterFix = runNodeTestInFixture({
    inventorySource: makeFixedInventorySource(inventoryBefore),
    testFileName: 'inventory-worked.mjs',
    testSource: workedSource,
  });
  assert.equal(afterFix.status, 0, afterFix.stderr || afterFix.stdout);
  const afterSummary = parseTapSummary(afterFix.stdout);
  assert.equal(afterSummary.tests, 5);
  assert.equal(afterSummary.pass, 5);
  assert.equal(afterSummary.fail, 0);

  // 3. Rejection-preservation guard: mutating remainingStock on rejection fails even when >= is fixed
  const corruptedReject = runNodeTestInFixture({
    inventorySource: makeStockCorruptingInventorySource(inventoryBefore),
    testFileName: 'inventory-worked.mjs',
    testSource: workedSource,
  });
  assert.equal(corruptedReject.status, 1);
  const corruptedSummary = parseTapSummary(corruptedReject.stdout);
  assert.equal(corruptedSummary.tests, 5);
  assert.equal(corruptedSummary.fail, 3);
  assert.deepEqual(corruptedSummary.failedTitles, [
    'rejects an out-of-stock purchase at 0 and keeps stock unchanged',
    'allows repeated purchases from 2 down to 0 and keeps stock unchanged on rejection',
    'rejects a multi-unit request above available stock without changing stock',
  ]);

  // Original inventory.mjs and temp directories stay clean
  assert.equal(readFileSync(INVENTORY_MODULE_PATH, 'utf8'), inventoryBefore);
  const leftoverDirs = readdirSync(tmpdir()).filter((entry) => entry.startsWith(FIXTURE_PREFIX));
  assert.deepEqual(leftoverDirs, []);
});

test('Ticket #2 UI and storefront README direct learners to VS Code, node --test inventory.test.mjs, and optional worked regression without affecting checkout or saved progress', () => {
  const { doc, win, html } = createOfflineStorefrontDom();
  const readme = readFileSync(STOREFRONT_README_PATH, 'utf8');

  // Ticket #2 markup includes concise directions to VS Code and genuine node --test inventory.test.mjs
  const ticketPanelMatch = html.match(
    /<div class="inventory-ticket-panel" id="inventory-ticket-panel"[\s\S]*?<\/section>\s*<\/div>\s*<\/section>/
  );
  assert.ok(ticketPanelMatch, 'expected #inventory-ticket-panel section in docs/storefront/index.html');
  const ticketHtml = ticketPanelMatch[0];
  assert.match(ticketHtml, /id="inventory-test-guide"/);
  assert.match(ticketHtml, /VS Code/);
  assert.match(ticketHtml, /<code>docs\/storefront<\/code>/);
  assert.match(ticketHtml, /<code>inventory\.test\.mjs<\/code>/);
  assert.match(ticketHtml, /<code>node --test inventory\.test\.mjs<\/code>/);
  assert.match(ticketHtml, /Optional worked regression[\s\S]*<code>node --test inventory-worked\.mjs<\/code>/);
  assert.doesNotMatch(ticketHtml, /availableStock\s*>=/);

  // Storefront README documents Ticket #2 starter and optional worked regression while keeping pricing/challenge docs
  assert.match(readme, /node --test pricing\.test\.mjs/);
  assert.match(readme, /node challenge\.mjs/);
  assert.match(readme, /node --test inventory\.test\.mjs/);
  assert.match(readme, /node --test inventory-worked\.mjs/);

  // Offline UI interaction: Ticket #2 opens cleanly with guide inside panel, ordinary checkout stays isolated
  initStorefront({ doc, win });
  const panel = doc.getElementById('inventory-ticket-panel');
  const guide = doc.getElementById('inventory-test-guide');
  assert.equal(panel.hidden, true);
  assert.ok(guide, 'expected #inventory-test-guide element in offline DOM');

  doc.getElementById('inventory-ticket-toggle').click();
  assert.equal(panel.hidden, false);
  doc.getElementById('inventory-buy-btn').click();
  assert.equal(doc.getElementById('inventory-feedback').dataset.state, 'mismatch');
  assert.equal(doc.getElementById('inventory-remaining-stock').textContent, '1 in stock (unchanged)');

  // Ordinary $50.00 shipping checkout still reproduces intentional $55.00 defect
  assert.equal(doc.getElementById('total-value').textContent, '$55.00');

  // Synthetic saved progress stays intact
  const syntheticEntries = {
    'sdet-course-v1:last': '0-1',
    'sdet-course-v1:0-0': '1',
    'sdet-course-v1:notes0': 'synthetic S08 check',
  };
  const syntheticStorage = {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(syntheticEntries, k) ? syntheticEntries[k] : null),
  };
  assert.deepEqual(
    savedProgress(syntheticStorage, ['01-checkout', '02-worker', '03-vitest', '04-price-range', '05-stubs']).entries,
    syntheticEntries
  );
});
