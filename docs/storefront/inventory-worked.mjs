// Optional worked regression for Ticket #2 (Last-item stock check).
// Try writing your own tests in inventory.test.mjs first, then compare or run:
//   node --test inventory-worked.mjs
//
// Expected before fixing inventory.mjs:
//   3 pass, 2 fail (the two last-item / repeated-purchase tests fail).
// Expected after fixing inventory.mjs (availableStock >= quantity):
//   5 pass, 0 fail.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInventory, purchaseItem } from './inventory.mjs';

test('buys 1 unit when 2 are in stock', () => {
  assert.deepEqual(purchaseItem(2, 1), {
    accepted: true,
    startingStock: 2,
    quantity: 1,
    remainingStock: 1,
    reason: 'ok',
  });
});

test('rejects an out-of-stock purchase at 0 and keeps stock unchanged', () => {
  assert.deepEqual(purchaseItem(0, 1), {
    accepted: false,
    startingStock: 0,
    quantity: 1,
    remainingStock: 0,
    reason: 'out-of-stock',
  });

  const tracker = createInventory(0);
  const first = tracker.purchase(1);
  const second = tracker.purchase(1);
  assert.equal(first.accepted, false);
  assert.equal(first.remainingStock, 0);
  assert.equal(second.accepted, false);
  assert.equal(second.remainingStock, 0);
  assert.equal(tracker.getStock(), 0);
});

test('buys the last item at 1 in stock and leaves 0 remaining', () => {
  assert.deepEqual(purchaseItem(1, 1), {
    accepted: true,
    startingStock: 1,
    quantity: 1,
    remainingStock: 0,
    reason: 'ok',
  });
});

test('allows repeated purchases from 2 down to 0 and keeps stock unchanged on rejection', () => {
  const tracker = createInventory(2);
  assert.equal(tracker.getStock(), 2);

  const first = tracker.purchase(1);
  assert.deepEqual(first, {
    accepted: true,
    startingStock: 2,
    quantity: 1,
    remainingStock: 1,
    reason: 'ok',
  });
  assert.equal(tracker.getStock(), 1);

  const second = tracker.purchase(1);
  assert.deepEqual(second, {
    accepted: true,
    startingStock: 1,
    quantity: 1,
    remainingStock: 0,
    reason: 'ok',
  });
  assert.equal(tracker.getStock(), 0);

  const third = tracker.purchase(1);
  assert.deepEqual(third, {
    accepted: false,
    startingStock: 0,
    quantity: 1,
    remainingStock: 0,
    reason: 'out-of-stock',
  });
  assert.equal(tracker.getStock(), 0);

  const fourth = tracker.purchase(1);
  assert.equal(fourth.accepted, false);
  assert.equal(fourth.remainingStock, 0);
  assert.equal(tracker.getStock(), 0);
});

test('rejects a multi-unit request above available stock without changing stock', () => {
  const tracker = createInventory(2);

  const rejected = tracker.purchase(3);
  assert.deepEqual(rejected, {
    accepted: false,
    startingStock: 2,
    quantity: 3,
    remainingStock: 2,
    reason: 'insufficient-stock',
  });
  assert.equal(tracker.getStock(), 2);

  const followUp = tracker.purchase(1);
  assert.deepEqual(followUp, {
    accepted: true,
    startingStock: 2,
    quantity: 1,
    remainingStock: 1,
    reason: 'ok',
  });
  assert.equal(tracker.getStock(), 1);
});
