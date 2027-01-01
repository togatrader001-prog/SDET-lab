export const FREE_SHIPPING_THRESHOLD_CENTS = 5000;
export const STANDARD_SHIPPING_CENTS = 500;

/**
 * Calculate order totals in integer cents.
 * Orders of $50.00 (5000 cents) or more qualify for free shipping;
 * smaller non-empty orders pay $5.00 (500 cents) standard shipping.
 *
 * @param {number} subtotalCents
 * @returns {{ subtotal: number, shipping: number, total: number }}
 */
export function quote(subtotalCents) {
  if (typeof subtotalCents !== 'number' || !Number.isInteger(subtotalCents)) {
    throw new TypeError('subtotalCents must be an integer number of cents');
  }
  if (subtotalCents < 0) {
    throw new RangeError('subtotalCents must be non-negative');
  }

  const shipping =
    subtotalCents === 0 || subtotalCents > FREE_SHIPPING_THRESHOLD_CENTS
      ? 0
      : STANDARD_SHIPPING_CENTS;

  return {
    subtotal: subtotalCents,
    shipping,
    total: subtotalCents + shipping,
  };
}
