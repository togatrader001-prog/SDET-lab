export const INVENTORY_ITEM = Object.freeze({
  id: 'limited-brass-sharpener',
  name: 'Limited Brass Pencil Sharpener',
  sku: 'FS-BRS-01',
  priceCents: 1800,
});

export const INVENTORY_SCENARIOS = Object.freeze([
  Object.freeze({
    stock: 0,
    label: '0 in stock',
    desc: 'Out-of-stock control',
  }),
  Object.freeze({
    stock: 1,
    label: '1 in stock',
    desc: 'Last item boundary',
  }),
  Object.freeze({
    stock: 2,
    label: '2 in stock',
    desc: 'Buy, then repeat to last item',
  }),
]);

export const INVENTORY_RULE =
  'A purchase succeeds when available stock is greater than or equal to the requested quantity (including the last item at 1 in stock, leaving 0). When available stock is below the requested quantity, the purchase is rejected and remaining stock stays unchanged.';

function assertNonNegativeInteger(value, name) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new TypeError(`${name} must be an integer`);
  }
  if (value < 0) {
    throw new RangeError(`${name} must be non-negative`);
  }
}

function assertPositiveInteger(value, name) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw new TypeError(`${name} must be an integer`);
  }
  if (value < 1) {
    throw new RangeError(`${name} must be at least 1`);
  }
}

/**
 * Attempt to purchase units from current available stock.
 *
 * Business rule:
 * - Orders for 1 or more units succeed whenever `availableStock >= quantity`,
 *   including buying the last item (`availableStock === 1`, `quantity === 1`,
 *   leaving `remainingStock === 0`).
 * - When `availableStock < quantity` (for example `0` in stock), the purchase
 *   is rejected and `remainingStock` stays unchanged (`availableStock`).
 *
 * @param {number} availableStock
 * @param {number} [quantity=1]
 * @returns {{
 *   accepted: boolean,
 *   startingStock: number,
 *   quantity: number,
 *   remainingStock: number,
 *   reason: 'ok' | 'out-of-stock' | 'insufficient-stock'
 * }}
 */
export function purchaseItem(availableStock, quantity = 1) {
  assertNonNegativeInteger(availableStock, 'availableStock');
  assertPositiveInteger(quantity, 'quantity');

  const accepted = availableStock > quantity;
  if (!accepted) {
    return {
      accepted: false,
      startingStock: availableStock,
      quantity,
      remainingStock: availableStock,
      reason: availableStock === 0 ? 'out-of-stock' : 'insufficient-stock',
    };
  }

  return {
    accepted: true,
    startingStock: availableStock,
    quantity,
    remainingStock: availableStock - quantity,
    reason: 'ok',
  };
}

/**
 * Create a small stateful stock tracker backed by `purchaseItem`.
 * Use this for repeated purchases and resets against the same rule.
 *
 * @param {number} initialStock
 * @returns {{
 *   getStock: () => number,
 *   purchase: (quantity?: number) => ReturnType<typeof purchaseItem>,
 *   reset: (nextStock?: number) => number
 * }}
 */
export function createInventory(initialStock) {
  assertNonNegativeInteger(initialStock, 'initialStock');
  let stock = initialStock;

  return {
    getStock() {
      return stock;
    },
    purchase(quantity = 1) {
      const result = purchaseItem(stock, quantity);
      stock = result.remainingStock;
      return result;
    },
    reset(nextStock = initialStock) {
      assertNonNegativeInteger(nextStock, 'nextStock');
      stock = nextStock;
      return stock;
    },
  };
}
