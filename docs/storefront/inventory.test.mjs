import test from 'node:test';
import assert from 'node:assert/strict';
import { createInventory, purchaseItem } from './inventory.mjs';

// Run from docs/storefront in VS Code's integrated terminal:
//   node --test inventory.test.mjs

test('buys 1 unit when 2 are in stock', () => {
  assert.deepEqual(purchaseItem(2, 1), {
    accepted: true,
    startingStock: 2,
    quantity: 1,
    remainingStock: 1,
    reason: 'ok',
  });
});

// Your turn:
// Stock rule: buying 1 unit succeeds whenever available stock is 1 or more
// (including the last item at 1 in stock, leaving 0). When stock is below the
// requested quantity, the purchase is rejected and remaining stock stays unchanged.
//
// Add regression tests below before editing inventory.mjs:
// 1. Buy the last item at 1 in stock and verify it is accepted with 0 remaining.
// 2. Use createInventory(2) for repeated purchases down to 0 and past 0,
//    verifying remaining stock stays unchanged when a purchase is rejected.
// 3. Reject an out-of-stock purchase at 0 without changing stock.
//
// Run `node --test inventory.test.mjs` first. Which case exposes the defect?
