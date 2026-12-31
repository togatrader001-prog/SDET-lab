import test from 'node:test'
import assert from 'node:assert/strict'
import { total } from './checkout.mjs'

test('small cart pays shipping', () => {
  assert.equal(total(1000), 1500)
})

// Type the new test here.
