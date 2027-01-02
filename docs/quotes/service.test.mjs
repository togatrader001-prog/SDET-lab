import test from 'node:test'
import assert from 'node:assert/strict'
import { shippingLabel } from './service.mjs'

// Run from docs/quotes in VS Code's terminal:
//   node --test service.test.mjs

test('shows a five-dollar quote', () => {
  assert.equal(shippingLabel('33602', () => 500), '$5.00')
})

// Your turn:
// 1. Add a test keeping the ZIP fixed ('33602') and checking both:
//      shippingLabel('33602', () => null) === 'Unavailable'
//      shippingLabel('33602', () => 0)    === 'Free'
// 2. Run `node --test service.test.mjs` before editing service.mjs to see
//    the zero-dollar quote fail with actual 'Unavailable'.
// 3. Narrow `if (!cents)` to `if (cents === null)` in service.mjs, rerun
//    until green, then click Reload service in the Lesson 05 Quote desk.
