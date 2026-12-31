import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createWorker } from './worker.mjs'

const payment = { id: 'E1', orderId: 'A' }

test('one payment ships A', () => {
  const shipped = []
  const worker = createWorker(order => shipped.push(order))
  worker.handle(payment)
  assert.deepEqual(shipped, ['A'])
})

// Type both tests below.
