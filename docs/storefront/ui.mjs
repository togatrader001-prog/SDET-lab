import { quote } from './pricing.mjs';
import {
  INVENTORY_ITEM,
  INVENTORY_RULE,
  createInventory,
  purchaseItem,
} from './inventory.mjs';

const FREE_SHIPPING_PROMISE_CENTS = 5000;
const MAX_ITEM_QTY = 99;

const CATALOG = [
  {
    id: 'field-notebook',
    name: 'Field Notebook',
    priceCents: 2500,
    desc: 'Sewn dot-grid pocket notebook, 64 thick cream pages, weatherproof cover.',
    art: `<svg viewBox="0 0 140 90" width="140" height="90" fill="none" aria-hidden="true">
      <rect x="34" y="10" width="66" height="72" rx="4" fill="#192723"/>
      <rect x="38" y="10" width="66" height="72" rx="4" fill="#005b54" stroke="#192723" stroke-width="2.5"/>
      <line x1="49" y1="10" x2="49" y2="82" stroke="#192723" stroke-width="2"/>
      <rect x="57" y="25" width="36" height="16" rx="2" fill="#f8f6ef" stroke="#192723" stroke-width="1.8"/>
      <line x1="63" y1="31" x2="87" y2="31" stroke="#192723" stroke-width="1.8" stroke-linecap="round"/>
      <line x1="63" y1="36" x2="79" y2="36" stroke="#ff6034" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="95" cy="71" r="3" fill="#ff6034"/>
    </svg>`,
  },
  {
    id: 'canvas-pouch',
    name: 'Waxed Canvas Pouch',
    priceCents: 2499,
    desc: 'Heavy cotton 6-slot tool pouch finished with a solid brass snap.',
    art: `<svg viewBox="0 0 140 90" width="140" height="90" fill="none" aria-hidden="true">
      <rect x="22" y="22" width="96" height="54" rx="8" fill="#d9c6a3" stroke="#192723" stroke-width="2.5"/>
      <path d="M22 34c0-6.6 5.4-12 12-12h72c6.6 0 12 5.4 12 12v8l-48 14-48-14v-8Z" fill="#c7ad82" stroke="#192723" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="70" cy="48" r="6" fill="#e0a93b" stroke="#192723" stroke-width="2"/>
      <circle cx="70" cy="48" r="2" fill="#192723"/>
    </svg>`,
  },
  {
    id: 'brass-ruler',
    name: 'Brass Pocket Ruler',
    priceCents: 1625,
    desc: 'Etched 15 cm solid brass straightedge with metric and inch ticks.',
    art: `<svg viewBox="0 0 140 90" width="140" height="90" fill="none" aria-hidden="true">
      <rect x="14" y="32" width="112" height="28" rx="3" fill="#e5b94c" stroke="#192723" stroke-width="2.5"/>
      <path d="M26 32v10M36 32v6M46 32v10M56 32v6M66 32v10M76 32v6M86 32v10M96 32v6M106 32v10" stroke="#192723" stroke-width="2" stroke-linecap="round"/>
      <circle cx="116" cy="46" r="4.5" fill="#f5f2e9" stroke="#192723" stroke-width="2"/>
    </svg>`,
  },
  {
    id: 'archival-pen',
    name: 'Archival Ink Pen',
    priceCents: 219,
    desc: '0.5 mm waterproof pigment fineliner for crisp grid sketches.',
    art: `<svg viewBox="0 0 140 90" width="140" height="90" fill="none" aria-hidden="true">
      <g transform="rotate(-14 70 45)">
        <rect x="22" y="38" width="82" height="14" rx="4" fill="#192723"/>
        <rect x="78" y="38" width="26" height="14" rx="3" fill="#ff6034" stroke="#192723" stroke-width="2"/>
        <path d="M22 41l-12 4 12 4v-8Z" fill="#e5b94c" stroke="#192723" stroke-width="1.8" stroke-linejoin="round"/>
        <path d="M84 34h16v4H84z" fill="#192723"/>
      </g>
    </svg>`,
  },
  {
    id: 'memo-pad',
    name: 'Graph Memo Pad',
    priceCents: 1250,
    desc: 'Tear-off 5 mm grid desk pad, 80 fountain-pen friendly sheets.',
    art: `<svg viewBox="0 0 140 90" width="140" height="90" fill="none" aria-hidden="true">
      <rect x="30" y="12" width="80" height="68" rx="4" fill="#ffffff" stroke="#192723" stroke-width="2.5"/>
      <rect x="30" y="12" width="80" height="14" rx="3" fill="#192723"/>
      <path d="M44 38h52M44 50h52M44 62h52M56 32v38M70 32v38M84 32v38" stroke="#c3cfc9" stroke-width="1.5"/>
      <path d="M44 62l12-12 14 4 14-14" stroke="#005b54" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  {
    id: 'woven-bookmark',
    name: 'Woven Bookmark',
    priceCents: 500,
    desc: 'Loom-woven cotton page marker with a slim brass page clip.',
    art: `<svg viewBox="0 0 140 90" width="140" height="90" fill="none" aria-hidden="true">
      <path d="M52 14h36v62l-18-11-18 11V14Z" fill="#ff6034" stroke="#192723" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="64" y="14" width="12" height="53" fill="#f8f6ef" opacity="0.85"/>
      <rect x="59" y="8" width="22" height="10" rx="3" fill="#e5b94c" stroke="#192723" stroke-width="2"/>
    </svg>`,
  },
];

const PRODUCT_BY_ID = new Map(CATALOG.map((item) => [item.id, item]));
const INVENTORY_STOCK_PRESETS = new Set([0, 1, 2]);

const PRESETS = {
  '4999': {
    label: '$49.99 basket',
    items: { 'field-notebook': 1, 'canvas-pouch': 1 },
  },
  '5000': {
    label: '$50.00 basket',
    items: { 'field-notebook': 2 },
  },
  '5001': {
    label: '$50.01 basket',
    items: { 'field-notebook': 1, 'brass-ruler': 1, 'archival-pen': 4 },
  },
  clear: {
    label: 'Empty bag',
    items: {},
  },
};

function formatStockCount(count) {
  return `${count} in stock`;
}

function defaultScenarioSummary(stock) {
  if (stock === 0) {
    return 'Starting at 0 in stock. Click Buy 1 unit to confirm out-of-stock rejection preserves 0 in stock.';
  }
  if (stock === 1) {
    return 'Starting at 1 in stock. Click Buy 1 unit to test buying the last item.';
  }
  return `Starting at ${stock} in stock. Click Buy 1 unit, then Repeat purchase to test buying the last item.`;
}

export function initStorefront({
  doc = document,
  win = window,
  quoteFn = quote,
  inventory = { createInventory, purchaseItem },
} = {}) {
  const state = {
    cart: new Map(),
    orderSeq: 1041,
    lastReceipt: null,
    feedback: '',
  };

  const els = {
    catalogGrid: doc.getElementById('catalog-grid'),
    presetButtons: Array.from(doc.querySelectorAll('[data-preset]')),
    bagPanel: doc.getElementById('bag-panel'),
    headerCartCount: doc.getElementById('header-cart-count'),
    headerCartTotal: doc.getElementById('header-cart-total'),
    bagItemCount: doc.getElementById('bag-item-count'),
    clearBagBtn: doc.getElementById('clear-bag-btn'),
    shippingMeter: doc.getElementById('shipping-meter'),
    shippingMeterAmount: doc.getElementById('shipping-meter-amount'),
    shippingProgress: doc.getElementById('shipping-progress'),
    shippingProgressFill: doc.getElementById('shipping-progress-fill'),
    shippingStatus: doc.getElementById('shipping-status'),
    cartItems: doc.getElementById('cart-items'),
    cartEmpty: doc.getElementById('cart-empty'),
    pricingError: doc.getElementById('pricing-error'),
    totalsBox: doc.getElementById('totals-box'),
    subtotalValue: doc.getElementById('subtotal-value'),
    shippingValue: doc.getElementById('shipping-value'),
    shippingBadge: doc.getElementById('shipping-badge'),
    totalValue: doc.getElementById('total-value'),
    placeOrderBtn: doc.getElementById('place-order-btn'),
    liveFeedback: doc.getElementById('live-feedback'),
    orderReceipt: doc.getElementById('order-receipt'),
    receiptId: doc.getElementById('receipt-id'),
    receiptLines: doc.getElementById('receipt-lines'),
    receiptSubtotal: doc.getElementById('receipt-subtotal'),
    receiptShipping: doc.getElementById('receipt-shipping'),
    receiptTotal: doc.getElementById('receipt-total'),
    dismissReceiptBtn: doc.getElementById('dismiss-receipt-btn'),
    inventoryHeaderToggle: doc.getElementById('inventory-header-toggle'),
    inventoryTicketToggle: doc.getElementById('inventory-ticket-toggle'),
    inventoryTicketPanel: doc.getElementById('inventory-ticket-panel'),
    inventoryItemName: doc.getElementById('inventory-item-name'),
    inventoryItemSku: doc.getElementById('inventory-item-sku'),
    inventoryRuleText: doc.getElementById('inventory-rule-text'),
    inventoryPresetButtons: Array.from(doc.querySelectorAll('[data-stock-preset]')),
    inventoryBuyBtn: doc.getElementById('inventory-buy-btn'),
    inventoryRepeatBtn: doc.getElementById('inventory-repeat-btn'),
    inventoryResetBtn: doc.getElementById('inventory-reset-btn'),
    inventoryError: doc.getElementById('inventory-error'),
    inventoryFeedback: doc.getElementById('inventory-feedback'),
    inventoryStartingStock: doc.getElementById('inventory-starting-stock'),
    inventoryAction: doc.getElementById('inventory-action'),
    inventoryResult: doc.getElementById('inventory-result'),
    inventoryRemainingStock: doc.getElementById('inventory-remaining-stock'),
    inventorySummary: doc.getElementById('inventory-summary'),
    inventoryHistoryWrap: doc.getElementById('inventory-history-wrap'),
    inventoryHistory: doc.getElementById('inventory-history'),
  };

  let pulseTimer = 0;

  function formatCents(cents) {
    const sign = cents < 0 ? '-' : '';
    const abs = Math.abs(cents);
    return `${sign}$${(abs / 100).toFixed(2)}`;
  }

  function getCartEntries() {
    const entries = [];
    for (const product of CATALOG) {
      const qty = state.cart.get(product.id) || 0;
      if (qty > 0) {
        entries.push({
          product,
          qty,
          lineCents: product.priceCents * qty,
        });
      }
    }
    return entries;
  }

  function computeSubtotalCents(entries) {
    return entries.reduce((sum, entry) => sum + entry.lineCents, 0);
  }

  function safeQuote(subtotalCents) {
    try {
      const result = quoteFn(subtotalCents);
      if (
        !result ||
        typeof result !== 'object' ||
        !Number.isInteger(result.subtotal) ||
        !Number.isInteger(result.shipping) ||
        !Number.isInteger(result.total)
      ) {
        return {
          ok: false,
          error: 'pricing.mjs quote() must return integer cents for { subtotal, shipping, total }.',
        };
      }
      return { ok: true, value: result };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  function matchesPreset(presetKey) {
    const preset = PRESETS[presetKey];
    if (!preset) return false;
    const expected = preset.items;
    const expectedKeys = Object.keys(expected);
    const actualEntries = getCartEntries();
    if (actualEntries.length !== expectedKeys.length) return false;
    return actualEntries.every(({ product, qty }) => expected[product.id] === qty);
  }

  function pulseTotals() {
    if (!els.totalsBox || !els.totalsBox.classList) return;
    els.totalsBox.classList.remove('is-updated');
    // Force reflow so rapid consecutive clicks visibly pulse.
    void els.totalsBox.offsetWidth;
    els.totalsBox.classList.add('is-updated');
    if (typeof win.clearTimeout === 'function') {
      win.clearTimeout(pulseTimer);
    }
    if (typeof win.setTimeout === 'function') {
      pulseTimer = win.setTimeout(() => {
        els.totalsBox.classList.remove('is-updated');
      }, 420);
    }
  }

  function setQuantity(productId, nextQty, announce = true) {
    const product = PRODUCT_BY_ID.get(productId);
    if (!product) return;

    const clamped = Math.max(0, Math.min(MAX_ITEM_QTY, Math.trunc(nextQty)));
    const prevQty = state.cart.get(productId) || 0;
    if (clamped === prevQty) return;

    if (clamped === 0) {
      state.cart.delete(productId);
    } else {
      state.cart.set(productId, clamped);
    }

    state.lastReceipt = null;

    if (announce) {
      if (clamped === 0) {
        state.feedback = `Removed ${product.name} from your bag.`;
      } else if (prevQty === 0) {
        state.feedback = `Added ${product.name} (${formatCents(product.priceCents)}) to your bag.`;
      } else if (clamped > prevQty) {
        state.feedback = `${product.name} quantity increased to ${clamped}.`;
      } else {
        state.feedback = `${product.name} quantity decreased to ${clamped}.`;
      }
    }

    render();
    pulseTotals();
  }

  function applyPreset(presetKey, announce = true) {
    const preset = PRESETS[presetKey];
    if (!preset) return;

    state.cart.clear();
    for (const [id, qty] of Object.entries(preset.items)) {
      if (PRODUCT_BY_ID.has(id) && qty > 0) {
        state.cart.set(id, qty);
      }
    }
    state.lastReceipt = null;

    const entries = getCartEntries();
    const subtotal = computeSubtotalCents(entries);
    const quoted = safeQuote(subtotal);

    if (announce) {
      if (presetKey === 'clear') {
        state.feedback = 'Cleared all items from your bag.';
      } else if (quoted.ok) {
        state.feedback = `Loaded ${preset.label}: subtotal ${formatCents(quoted.value.subtotal)}, shipping ${formatCents(quoted.value.shipping)}, total ${formatCents(quoted.value.total)}.`;
      } else {
        state.feedback = `Loaded ${preset.label}.`;
      }
    }

    render();
    if (announce) {
      pulseTotals();
    }
  }

  function placeOrder() {
    const entries = getCartEntries();
    if (entries.length === 0) return;

    const subtotalCents = computeSubtotalCents(entries);
    const quoted = safeQuote(subtotalCents);
    if (!quoted.ok) return;

    state.orderSeq += 1;
    state.lastReceipt = {
      id: `#FS-${state.orderSeq}`,
      entries: entries.map((e) => ({
        name: e.product.name,
        qty: e.qty,
        lineCents: e.lineCents,
      })),
      quote: quoted.value,
    };
    state.feedback = `Order ${state.lastReceipt.id} placed — total ${formatCents(quoted.value.total)}.`;
    render();
  }

  function renderCatalog() {
    const fragment = doc.createDocumentFragment();

    for (const product of CATALOG) {
      const qty = state.cart.get(product.id) || 0;
      const card = doc.createElement('article');
      card.className = `product-card${qty > 0 ? ' in-cart' : ''}`;
      card.dataset.productId = product.id;

      const artWrap = doc.createElement('div');
      artWrap.className = 'product-art';
      artWrap.innerHTML = product.art;

      if (qty > 0) {
        const badge = doc.createElement('span');
        badge.className = 'in-bag-badge';
        badge.textContent = `${qty} in bag`;
        artWrap.appendChild(badge);
      }

      const body = doc.createElement('div');
      body.className = 'product-body';

      const meta = doc.createElement('div');
      meta.className = 'product-meta';

      const title = doc.createElement('h2');
      title.className = 'product-name';
      title.textContent = product.name;

      const price = doc.createElement('span');
      price.className = 'product-price';
      price.textContent = formatCents(product.priceCents);

      meta.append(title, price);

      const desc = doc.createElement('p');
      desc.className = 'product-desc';
      desc.textContent = product.desc;

      const controls = doc.createElement('div');
      controls.className = 'product-controls';

      if (qty === 0) {
        const addBtn = doc.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'add-btn';
        addBtn.dataset.action = 'add';
        addBtn.dataset.productId = product.id;
        addBtn.textContent = `Add to bag · ${formatCents(product.priceCents)}`;
        controls.appendChild(addBtn);
      } else {
        const stepper = doc.createElement('div');
        stepper.className = 'stepper';

        const decBtn = doc.createElement('button');
        decBtn.type = 'button';
        decBtn.className = 'stepper-btn';
        decBtn.dataset.action = 'dec';
        decBtn.dataset.productId = product.id;
        decBtn.setAttribute('aria-label', `Decrease quantity of ${product.name}`);
        decBtn.textContent = '−';

        const qtySpan = doc.createElement('span');
        qtySpan.className = 'stepper-qty';
        qtySpan.textContent = String(qty);

        const incBtn = doc.createElement('button');
        incBtn.type = 'button';
        incBtn.className = 'stepper-btn';
        incBtn.dataset.action = 'inc';
        incBtn.dataset.productId = product.id;
        incBtn.setAttribute('aria-label', `Increase quantity of ${product.name}`);
        incBtn.textContent = '+';

        stepper.append(decBtn, qtySpan, incBtn);

        const lineSum = doc.createElement('span');
        lineSum.className = 'product-subtotal';
        lineSum.textContent = formatCents(product.priceCents * qty);

        controls.append(stepper, lineSum);
      }

      body.append(meta, desc, controls);
      card.append(artWrap, body);
      fragment.appendChild(card);
    }

    els.catalogGrid.replaceChildren(fragment);
  }

  function renderCartItems(entries) {
    els.cartEmpty.hidden = entries.length > 0;
    els.cartItems.hidden = entries.length === 0;

    const fragment = doc.createDocumentFragment();

    for (const { product, qty, lineCents } of entries) {
      const li = doc.createElement('li');
      li.className = 'cart-item';
      li.dataset.productId = product.id;

      const info = doc.createElement('div');
      info.className = 'cart-item-info';

      const name = doc.createElement('p');
      name.className = 'cart-item-name';
      name.textContent = product.name;

      const unit = doc.createElement('p');
      unit.className = 'cart-item-unit';
      unit.textContent = `${formatCents(product.priceCents)} each`;

      info.append(name, unit);

      const lineTotal = doc.createElement('span');
      lineTotal.className = 'cart-item-line-total';
      lineTotal.textContent = formatCents(lineCents);

      const actions = doc.createElement('div');
      actions.className = 'cart-item-actions';

      const stepper = doc.createElement('div');
      stepper.className = 'stepper';

      const decBtn = doc.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'stepper-btn';
      decBtn.dataset.action = 'dec';
      decBtn.dataset.productId = product.id;
      decBtn.setAttribute('aria-label', `Decrease ${product.name} in bag`);
      decBtn.textContent = '−';

      const qtySpan = doc.createElement('span');
      qtySpan.className = 'stepper-qty';
      qtySpan.textContent = String(qty);

      const incBtn = doc.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'stepper-btn';
      incBtn.dataset.action = 'inc';
      incBtn.dataset.productId = product.id;
      incBtn.setAttribute('aria-label', `Increase ${product.name} in bag`);
      incBtn.textContent = '+';

      stepper.append(decBtn, qtySpan, incBtn);

      const removeBtn = doc.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'remove-btn';
      removeBtn.dataset.action = 'remove';
      removeBtn.dataset.productId = product.id;
      removeBtn.setAttribute('aria-label', `Remove ${product.name} from bag`);
      removeBtn.textContent = 'Remove';

      actions.append(stepper, removeBtn);
      li.append(info, lineTotal, actions);
      fragment.appendChild(li);
    }

    els.cartItems.replaceChildren(fragment);
  }

  function renderShippingMeter(subtotalCents, quoted) {
    const clamped = Math.min(FREE_SHIPPING_PROMISE_CENTS, Math.max(0, subtotalCents));
    const pct = Math.round((clamped / FREE_SHIPPING_PROMISE_CENTS) * 100);

    els.shippingMeterAmount.textContent = `${formatCents(subtotalCents)} / ${formatCents(FREE_SHIPPING_PROMISE_CENTS)}`;
    els.shippingProgress.setAttribute('aria-valuenow', String(clamped));
    els.shippingProgressFill.style.width = `${pct}%`;

    if (!quoted.ok) {
      els.shippingMeter.dataset.state = 'error';
      els.shippingStatus.textContent = 'Check pricing.mjs to restore live shipping quotes.';
      return;
    }

    const { subtotal, shipping } = quoted.value;

    if (subtotal === 0) {
      els.shippingMeter.dataset.state = 'empty';
      els.shippingStatus.textContent = 'Add $50.00 of goods to qualify for free standard shipping.';
    } else if (shipping === 0) {
      els.shippingMeter.dataset.state = 'free';
      els.shippingStatus.textContent = 'Free shipping applied — $0.00 delivery on this order.';
    } else if (subtotal < FREE_SHIPPING_PROMISE_CENTS) {
      const remaining = FREE_SHIPPING_PROMISE_CENTS - subtotal;
      els.shippingMeter.dataset.state = 'below';
      els.shippingStatus.textContent = `Add ${formatCents(remaining)} more to reach the $50.00 free shipping threshold.`;
    } else {
      els.shippingMeter.dataset.state = 'charged-at-threshold';
      els.shippingStatus.textContent = `Subtotal reached ${formatCents(FREE_SHIPPING_PROMISE_CENTS)} — shipping is quoted at ${formatCents(shipping)}.`;
    }
  }

  function renderReceipt() {
    const receipt = state.lastReceipt;
    if (!receipt) {
      els.orderReceipt.hidden = true;
      return;
    }

    els.orderReceipt.hidden = false;
    els.receiptId.textContent = receipt.id;

    const fragment = doc.createDocumentFragment();
    for (const line of receipt.entries) {
      const li = doc.createElement('li');
      const left = doc.createElement('span');
      left.textContent = `${line.qty} × ${line.name}`;
      const right = doc.createElement('span');
      right.textContent = formatCents(line.lineCents);
      li.append(left, right);
      fragment.appendChild(li);
    }
    els.receiptLines.replaceChildren(fragment);

    els.receiptSubtotal.textContent = formatCents(receipt.quote.subtotal);
    els.receiptShipping.textContent =
      receipt.quote.shipping === 0 ? '$0.00 (Free)' : formatCents(receipt.quote.shipping);
    els.receiptTotal.textContent = formatCents(receipt.quote.total);
  }

  function captureFocusTarget() {
    const active = doc.activeElement;
    if (!active || typeof active.closest !== 'function') return null;
    const container = active.closest('#catalog-grid, #cart-items');
    if (!container) return null;
    const { productId, action } = active.dataset || {};
    if (!productId || !action) return null;
    return { containerId: container.id, productId, action };
  }

  function restoreFocusTarget(target) {
    if (!target) return;
    const container = doc.getElementById(target.containerId);
    if (!container || typeof container.querySelector !== 'function') return;
    const preferredAction = target.action === 'add' ? 'inc' : target.action;
    const exact = container.querySelector(
      `button[data-product-id="${target.productId}"][data-action="${preferredAction}"]`
    );
    if (exact && typeof exact.focus === 'function') {
      exact.focus({ preventScroll: true });
      return;
    }
    const fallback = container.querySelector(
      `button[data-product-id="${target.productId}"]`
    );
    if (fallback && typeof fallback.focus === 'function') {
      fallback.focus({ preventScroll: true });
    }
  }

  function render() {
    const focusTarget = captureFocusTarget();
    const entries = getCartEntries();
    const totalItems = entries.reduce((sum, entry) => sum + entry.qty, 0);
    const subtotalCents = computeSubtotalCents(entries);
    const quoted = safeQuote(subtotalCents);

    renderCatalog();
    renderCartItems(entries);

    for (const btn of els.presetButtons) {
      const key = btn.dataset.preset;
      btn.setAttribute('aria-pressed', String(matchesPreset(key)));
    }

    els.headerCartCount.textContent = String(totalItems);
    els.bagItemCount.textContent = `${totalItems} ${totalItems === 1 ? 'item' : 'items'}`;
    els.clearBagBtn.disabled = totalItems === 0;

    renderShippingMeter(subtotalCents, quoted);

    if (quoted.ok) {
      const { subtotal, shipping, total } = quoted.value;
      els.pricingError.hidden = true;
      els.pricingError.textContent = '';

      els.subtotalValue.textContent = formatCents(subtotal);
      els.shippingValue.textContent = formatCents(shipping);
      els.shippingBadge.hidden = !(subtotal > 0 && shipping === 0);
      els.totalValue.textContent = formatCents(total);
      els.headerCartTotal.textContent = formatCents(total);
      els.placeOrderBtn.disabled = totalItems === 0;
    } else {
      els.pricingError.hidden = false;
      els.pricingError.textContent = `Pricing unavailable: ${quoted.error}`;

      els.subtotalValue.textContent = formatCents(subtotalCents);
      els.shippingValue.textContent = '—';
      els.shippingBadge.hidden = true;
      els.totalValue.textContent = '—';
      els.headerCartTotal.textContent = formatCents(subtotalCents);
      els.placeOrderBtn.disabled = true;
    }

    els.liveFeedback.textContent = state.feedback;
    els.bagPanel.dataset.quote = JSON.stringify(quoted.ok ? quoted.value : {});
    renderReceipt();
    restoreFocusTarget(focusTarget);
  }

  function handleActionClick(event) {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;

    const { action, productId } = btn.dataset;
    const currentQty = state.cart.get(productId) || 0;

    if (action === 'add' || action === 'inc') {
      setQuantity(productId, currentQty + 1);
    } else if (action === 'dec') {
      setQuantity(productId, currentQty - 1);
    } else if (action === 'remove') {
      setQuantity(productId, 0);
    }
  }

  // Separate opt-in Ticket #2: Last-item inventory controller (strictly isolated from bag & pricing).
  function createSafeTracker(initialStock) {
    if (inventory && typeof inventory.createInventory === 'function') {
      return inventory.createInventory(initialStock);
    }
    const buyFn = inventory?.purchaseItem;
    let stock = initialStock;
    return {
      getStock: () => stock,
      purchase(quantity = 1) {
        const result = buyFn(stock, quantity);
        if (result && Number.isInteger(result.remainingStock) && result.remainingStock >= 0) {
          stock = result.remainingStock;
        }
        return result;
      },
      reset(nextStock = initialStock) {
        stock = nextStock;
        return stock;
      },
    };
  }

  let inventoryTracker = null;
  let trackerInitError = '';
  try {
    inventoryTracker = createSafeTracker(1);
  } catch (err) {
    trackerInitError = err instanceof Error ? err.message : String(err);
  }

  const inventoryState = {
    open: false,
    scenarioStock: 1,
    currentStock: inventoryTracker ? inventoryTracker.getStock() : 1,
    startingStockDisplay: formatStockCount(1),
    actionText: 'Waiting — click Buy 1 unit',
    resultText: trackerInitError ? 'Error' : 'Ready',
    remainingStockDisplay: formatStockCount(1),
    feedbackState: trackerInitError ? 'error' : 'ready',
    summaryText: trackerInitError
      ? 'Check inventory.mjs to restore live stock checks.'
      : defaultScenarioSummary(1),
    errorText: trackerInitError ? `Inventory unavailable: ${trackerInitError}` : '',
    attempts: [],
    observedByStock: {},
  };

  function validateInventoryResult(result) {
    if (
      !result ||
      typeof result !== 'object' ||
      typeof result.accepted !== 'boolean' ||
      !Number.isInteger(result.startingStock) ||
      result.startingStock < 0 ||
      !Number.isInteger(result.quantity) ||
      result.quantity < 1 ||
      !Number.isInteger(result.remainingStock) ||
      result.remainingStock < 0
    ) {
      return {
        ok: false,
        error:
          'inventory.mjs purchaseItem() must return { accepted: boolean, startingStock, quantity, remainingStock } with valid integer stock counts.',
      };
    }
    return { ok: true, value: result };
  }

  function renderInventory() {
    if (!els.inventoryTicketPanel) return;

    els.inventoryTicketPanel.hidden = !inventoryState.open;
    const expanded = String(inventoryState.open);
    if (els.inventoryHeaderToggle) {
      els.inventoryHeaderToggle.setAttribute('aria-expanded', expanded);
    }
    if (els.inventoryTicketToggle) {
      els.inventoryTicketToggle.setAttribute('aria-expanded', expanded);
      els.inventoryTicketToggle.textContent = inventoryState.open
        ? 'Hide stock ticket'
        : 'Open stock ticket';
    }

    if (els.inventoryItemName) {
      els.inventoryItemName.textContent = INVENTORY_ITEM.name;
    }
    if (els.inventoryItemSku) {
      els.inventoryItemSku.textContent = `SKU ${INVENTORY_ITEM.sku} · Separate from shipping checkout`;
    }
    if (els.inventoryRuleText && !els.inventoryRuleText.textContent.trim()) {
      els.inventoryRuleText.textContent = `Business rule: ${INVENTORY_RULE}`;
    }

    for (const btn of els.inventoryPresetButtons) {
      const presetStock = Number(btn.dataset.stockPreset);
      btn.setAttribute('aria-pressed', String(presetStock === inventoryState.scenarioStock));
    }

    if (els.inventoryRepeatBtn) {
      els.inventoryRepeatBtn.disabled = inventoryState.attempts.length === 0;
    }

    if (els.inventoryError) {
      els.inventoryError.hidden = !inventoryState.errorText;
      els.inventoryError.textContent = inventoryState.errorText;
    }

    if (els.inventoryFeedback) {
      els.inventoryFeedback.dataset.state = inventoryState.feedbackState;
    }
    if (els.inventoryStartingStock) {
      els.inventoryStartingStock.textContent = inventoryState.startingStockDisplay;
    }
    if (els.inventoryAction) {
      els.inventoryAction.textContent = inventoryState.actionText;
    }
    if (els.inventoryResult) {
      els.inventoryResult.textContent = inventoryState.resultText;
    }
    if (els.inventoryRemainingStock) {
      els.inventoryRemainingStock.textContent = inventoryState.remainingStockDisplay;
    }
    if (els.inventorySummary) {
      els.inventorySummary.textContent = inventoryState.summaryText;
    }

    if (els.inventoryHistoryWrap && els.inventoryHistory) {
      els.inventoryHistoryWrap.hidden = inventoryState.attempts.length === 0;
      const fragment = doc.createDocumentFragment();
      for (const attempt of inventoryState.attempts) {
        const li = doc.createElement('li');
        li.dataset.state = attempt.matchesRule
          ? attempt.accepted
            ? 'accepted'
            : 'rejected'
          : 'mismatch';
        const remainingNote = attempt.accepted
          ? `${attempt.remainingStock} remaining`
          : `${attempt.remainingStock} remaining (unchanged)`;
        const ruleNote = attempt.matchesRule
          ? 'matches rule'
          : `disagrees with rule: expected ${attempt.expectedAccepted ? 'Accepted' : 'Rejected'}, ${attempt.expectedRemaining} remaining`;
        li.textContent = `Start ${attempt.startingStock} → ${attempt.action} → ${attempt.resultLabel} → ${remainingNote} (${ruleNote})`;
        fragment.appendChild(li);
      }
      els.inventoryHistory.replaceChildren(fragment);
    }

    els.inventoryTicketPanel.dataset.inventory = JSON.stringify({
      open: inventoryState.open,
      scenarioStock: inventoryState.scenarioStock,
      currentStock: inventoryState.currentStock,
      attempts: inventoryState.attempts.length,
      lastState: inventoryState.feedbackState,
      observed: inventoryState.observedByStock,
      error: inventoryState.errorText || '',
    });
  }

  function setInventoryOpen(nextOpen, { focusPanel = false } = {}) {
    inventoryState.open = Boolean(nextOpen);
    renderInventory();
    if (inventoryState.open && focusPanel) {
      if (typeof els.inventoryTicketPanel?.scrollIntoView === 'function') {
        els.inventoryTicketPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      if (typeof els.inventoryBuyBtn?.focus === 'function') {
        els.inventoryBuyBtn.focus({ preventScroll: true });
      }
    }
  }

  function selectInventoryScenario(stock, { isReset = false } = {}) {
    if (!INVENTORY_STOCK_PRESETS.has(stock)) return;
    inventoryState.scenarioStock = stock;
    inventoryState.attempts = [];
    inventoryState.errorText = '';
    try {
      if (!inventoryTracker) {
        inventoryTracker = createSafeTracker(stock);
      } else {
        inventoryTracker.reset(stock);
      }
      inventoryState.currentStock = inventoryTracker.getStock();
      inventoryState.startingStockDisplay = formatStockCount(stock);
      inventoryState.remainingStockDisplay = formatStockCount(inventoryState.currentStock);
      inventoryState.actionText = isReset
        ? `Reset stock to ${stock}`
        : `Set starting stock to ${stock}`;
      inventoryState.resultText = isReset ? 'Reset' : 'Ready';
      inventoryState.feedbackState = 'ready';
      inventoryState.summaryText = isReset
        ? `Stock reset to ${formatStockCount(stock)} (starting stock ${stock}). Ready to test Buy 1 unit.`
        : defaultScenarioSummary(stock);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      inventoryState.errorText = `Inventory unavailable: ${msg}`;
      inventoryState.resultText = 'Error';
      inventoryState.feedbackState = 'error';
      inventoryState.summaryText = 'Check inventory.mjs to restore live stock checks.';
    }
    renderInventory();
  }

  function runInventoryPurchase({ isRepeat = false } = {}) {
    const attemptNumber = inventoryState.attempts.length + 1;
    const actionLabel =
      isRepeat || attemptNumber > 1
        ? `Repeat purchase #${attemptNumber} (buy 1 unit)`
        : 'Buy 1 unit';

    if (!inventoryTracker) {
      try {
        inventoryTracker = createSafeTracker(inventoryState.scenarioStock);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        inventoryState.actionText = actionLabel;
        inventoryState.resultText = 'Error';
        inventoryState.feedbackState = 'error';
        inventoryState.errorText = `Inventory unavailable: ${msg}`;
        inventoryState.summaryText = 'Check inventory.mjs to restore live stock checks.';
        renderInventory();
        return;
      }
    }

    const beforeStock = inventoryTracker.getStock();
    let rawResult;
    try {
      rawResult = inventoryTracker.purchase(1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      inventoryState.startingStockDisplay = formatStockCount(beforeStock);
      inventoryState.actionText = actionLabel;
      inventoryState.resultText = 'Error';
      inventoryState.remainingStockDisplay = formatStockCount(beforeStock);
      inventoryState.feedbackState = 'error';
      inventoryState.errorText = `Inventory unavailable: ${msg}`;
      inventoryState.summaryText = 'Check inventory.mjs to restore live stock checks.';
      if (INVENTORY_STOCK_PRESETS.has(beforeStock)) {
        inventoryState.observedByStock[beforeStock] = {
          startingStock: beforeStock,
          quantity: 1,
          error: msg,
          matchesRule: false,
        };
      }
      renderInventory();
      return;
    }

    const checked = validateInventoryResult(rawResult);
    if (!checked.ok) {
      inventoryState.startingStockDisplay = formatStockCount(beforeStock);
      inventoryState.actionText = actionLabel;
      inventoryState.resultText = 'Error';
      inventoryState.remainingStockDisplay = formatStockCount(beforeStock);
      inventoryState.feedbackState = 'error';
      inventoryState.errorText = `Inventory unavailable: ${checked.error}`;
      inventoryState.summaryText = 'Check inventory.mjs to restore live stock checks.';
      if (INVENTORY_STOCK_PRESETS.has(beforeStock)) {
        inventoryState.observedByStock[beforeStock] = {
          startingStock: beforeStock,
          quantity: 1,
          error: checked.error,
          matchesRule: false,
        };
      }
      renderInventory();
      return;
    }

    const result = checked.value;
    const expectedAccepted = beforeStock >= 1;
    const expectedRemaining = expectedAccepted ? beforeStock - 1 : beforeStock;
    const preservedOnReject = !result.accepted && result.remainingStock === beforeStock;
    const matchesRule =
      result.accepted === expectedAccepted && result.remainingStock === expectedRemaining;
    const resultLabel = result.accepted ? 'Accepted' : 'Rejected';

    let feedbackState;
    if (!matchesRule) {
      feedbackState = 'mismatch';
    } else if (result.accepted) {
      feedbackState = 'accepted';
    } else {
      feedbackState = 'rejected';
    }

    let summaryText;
    if (result.accepted && matchesRule) {
      if (beforeStock === 1) {
        summaryText =
          'Accepted at 1 in stock. Matches rule: last item purchased and remaining stock is now 0.';
      } else if (result.remainingStock === 1) {
        summaryText = `Accepted at ${beforeStock} in stock. Matches rule: 1 unit purchased and remaining stock is now 1. Click Repeat purchase to test buying the last item.`;
      } else {
        summaryText = `Accepted at ${beforeStock} in stock. Matches rule: 1 unit purchased and remaining stock is now ${result.remainingStock}.`;
      }
    } else if (!result.accepted && matchesRule) {
      summaryText = `Rejected at ${beforeStock} in stock. Matches rule: out-of-stock purchase rejected and remaining stock stayed unchanged at ${result.remainingStock}.`;
    } else if (!result.accepted && !matchesRule) {
      summaryText = preservedOnReject
        ? `Rejected at ${beforeStock} in stock. Disagrees with rule: buying the last item should be Accepted and leave ${expectedRemaining} in stock; rejection preserved remaining stock at ${result.remainingStock}.`
        : `Rejected at ${beforeStock} in stock. Disagrees with rule: expected Accepted with ${expectedRemaining} remaining (observed ${result.remainingStock}).`;
    } else {
      summaryText = `Accepted at ${beforeStock} in stock. Disagrees with rule: expected ${expectedAccepted ? 'Accepted' : 'Rejected'} with ${expectedRemaining} remaining (observed ${result.remainingStock}).`;
    }

    inventoryState.currentStock = result.remainingStock;
    inventoryState.startingStockDisplay =
      attemptNumber > 1 && inventoryState.scenarioStock !== result.startingStock
        ? `${formatStockCount(result.startingStock)} (scenario started at ${inventoryState.scenarioStock})`
        : formatStockCount(result.startingStock);
    inventoryState.actionText = actionLabel;
    inventoryState.resultText = resultLabel;
    inventoryState.remainingStockDisplay = result.accepted
      ? formatStockCount(result.remainingStock)
      : `${formatStockCount(result.remainingStock)} (unchanged)`;
    inventoryState.feedbackState = feedbackState;
    inventoryState.summaryText = summaryText;
    inventoryState.errorText = '';
    inventoryState.attempts.push({
      number: attemptNumber,
      action: actionLabel,
      startingStock: result.startingStock,
      quantity: result.quantity,
      accepted: result.accepted,
      resultLabel,
      remainingStock: result.remainingStock,
      expectedAccepted,
      expectedRemaining,
      matchesRule,
      preservedOnReject,
    });
    if (INVENTORY_STOCK_PRESETS.has(result.startingStock)) {
      inventoryState.observedByStock[result.startingStock] = {
        startingStock: result.startingStock,
        quantity: result.quantity,
        accepted: result.accepted,
        remainingStock: result.remainingStock,
        expectedAccepted,
        expectedRemaining,
        matchesRule,
        preservedOnReject,
      };
    }

    renderInventory();
  }

  els.catalogGrid.addEventListener('click', handleActionClick);
  els.cartItems.addEventListener('click', handleActionClick);

  for (const btn of els.presetButtons) {
    btn.addEventListener('click', () => {
      applyPreset(btn.dataset.preset);
    });
  }

  els.clearBagBtn.addEventListener('click', () => {
    applyPreset('clear');
  });

  els.placeOrderBtn.addEventListener('click', placeOrder);

  els.dismissReceiptBtn.addEventListener('click', () => {
    state.lastReceipt = null;
    state.feedback = 'Receipt dismissed.';
    render();
  });

  if (els.inventoryHeaderToggle) {
    els.inventoryHeaderToggle.addEventListener('click', () => {
      setInventoryOpen(!inventoryState.open, { focusPanel: !inventoryState.open });
    });
  }

  if (els.inventoryTicketToggle) {
    els.inventoryTicketToggle.addEventListener('click', () => {
      setInventoryOpen(!inventoryState.open);
    });
  }

  for (const btn of els.inventoryPresetButtons) {
    btn.addEventListener('click', () => {
      selectInventoryScenario(Number(btn.dataset.stockPreset));
    });
  }

  if (els.inventoryBuyBtn) {
    els.inventoryBuyBtn.addEventListener('click', () => {
      runInventoryPurchase({ isRepeat: false });
    });
  }

  if (els.inventoryRepeatBtn) {
    els.inventoryRepeatBtn.addEventListener('click', () => {
      runInventoryPurchase({ isRepeat: true });
    });
  }

  if (els.inventoryResetBtn) {
    els.inventoryResetBtn.addEventListener('click', () => {
      selectInventoryScenario(inventoryState.scenarioStock, { isReset: true });
    });
  }

  // Initialize from optional ?basket=4999|5000|5001|clear and ?ticket=inventory query params.
  const params = new URLSearchParams(win.location?.search || '');
  const initialPreset = params.get('basket');
  if (initialPreset && Object.prototype.hasOwnProperty.call(PRESETS, initialPreset)) {
    applyPreset(initialPreset, false);
  } else {
    applyPreset('5000', false);
  }

  inventoryState.open = params.get('ticket') === 'inventory';
  renderInventory();

  return {
    applyPreset,
    placeOrder,
    setInventoryOpen,
    selectInventoryScenario,
    runInventoryPurchase,
    getCartState: () => ({
      entries: getCartEntries().map((e) => ({ id: e.product.id, qty: e.qty, lineCents: e.lineCents })),
      lastReceipt: state.lastReceipt,
      quoteAttr: els.bagPanel.dataset.quote,
    }),
    getInventoryState: () => ({
      open: inventoryState.open,
      scenarioStock: inventoryState.scenarioStock,
      currentStock: inventoryState.currentStock,
      attempts: inventoryState.attempts.map((a) => ({ ...a })),
      feedbackState: inventoryState.feedbackState,
    }),
  };
}

if (typeof document !== 'undefined' && document.getElementById('catalog-grid')) {
  initStorefront();
}
