import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';

// Run from practice/storefront:
//   node --test pricing.test.mjs

test('charges $5.00 shipping on a $10.00 order', () => {
  assert.deepEqual(quote(1000), {
    subtotal: 1000,
    shipping: 500,
    total: 1500,
  });
});

// Your turn:
// A shop rule promises free shipping on orders of $50.00 (5000 cents) or more.
// Add a regression test below checking the boundary at 4999, 5000, and 5001 cents.
// Run the tests before editing pricing.mjs. Which case exposes the defect?
