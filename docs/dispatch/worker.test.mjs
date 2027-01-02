import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createWorker } from './worker.mjs'

// Run from docs/dispatch in VS Code's terminal:
//   node --test worker.test.mjs

const payment = { id: 'E1', orderId: 'A' }

test('one payment ships A', () => {
  const shipped = []
  const worker = createWorker(order => shipped.push(order))
  worker.handle(payment)
  assert.deepEqual(shipped, ['A'])
})

// Your turn:
// 1. Add a test that sends E1, retries E1 as a new object ({ ...payment }),
//    then sends { id: 'E2', orderId: 'B' }, and asserts ['A', 'B'].
// 2. Run `node --test worker.test.mjs` before editing worker.mjs to see ['A', 'A', 'B'].
// 3. Fix handle() in worker.mjs, rerun until green, then click Reload worker in Lesson 02.
