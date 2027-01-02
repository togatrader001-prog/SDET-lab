import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorker } from '../docs/dispatch/worker.mjs'
import { createDispatchSession, dispatchDesk, connectDispatchDesk, renderDispatchSvg } from '../src/dispatch-desk.js'

test('real starter worker reproduces A, A, B vs expected A, B on new-object retry and resets cleanly', () => {
  const session = createDispatchSession(createWorker)

  let snap = session.send('e1')
  assert.deepEqual(snap.actual, ['A'])
  assert.deepEqual(snap.expected, ['A'])

  snap = session.send('retry-e1')
  assert.equal(snap.events[1].isRetry, true)
  assert.equal(snap.events[1].distinctFromFirst, true)
  assert.deepEqual(snap.actual, ['A', 'A'])
  assert.deepEqual(snap.expected, ['A'])
  assert.equal(snap.duplicates, 1)

  snap = session.send('e2')
  assert.deepEqual(snap.actual, ['A', 'A', 'B'])
  assert.deepEqual(snap.expected, ['A', 'B'])
  assert.deepEqual(snap.counts, { A: { actual: 2, expected: 1 }, B: { actual: 1, expected: 1 } })
  assert.equal(snap.status, 'duplicate')
  assert.match(snap.summary, /A, A, B/)
  assert.match(snap.summary, /A, B/)

  const svg = renderDispatchSvg(snap)
  assert.match(svg, /DUP!/)
  assert.match(svg, /Ship #3: B/)

  const clean = session.reset()
  assert.deepEqual(clean.actual, [])
  assert.deepEqual(clean.expected, [])
  assert.equal(clean.events.length, 0)
  assert.equal(clean.shipments.length, 0)
  assert.equal(clean.status, 'idle')
})

test('fixed worker deduplicates new-object E1 retry and ships A, B; object-identity Set still duplicates', () => {
  const fixedWorker = fulfill => {
    const seen = new Set()
    return {
      handle(event) {
        if (seen.has(event.id)) return
        fulfill(event.orderId)
        seen.add(event.id)
      },
      listen(source) { source.on('paid', this.handle) }
    }
  }
  const fixedSnap = createDispatchSession(fixedWorker).replayScenario()
  assert.deepEqual(fixedSnap.actual, ['A', 'B'])
  assert.deepEqual(fixedSnap.expected, ['A', 'B'])
  assert.equal(fixedSnap.duplicates, 0)
  assert.equal(fixedSnap.status, 'verified-full')

  const refBugWorker = fulfill => {
    const seen = new Set()
    return {
      handle(event) {
        if (seen.has(event)) return
        fulfill(event.orderId)
        seen.add(event)
      }
    }
  }
  const refBugSnap = createDispatchSession(refBugWorker).replayScenario()
  assert.deepEqual(refBugSnap.actual, ['A', 'A', 'B'])
  assert.equal(refBugSnap.duplicates, 1)
})

test('dispatchDesk markup and connectDispatchDesk wire controls, VS Code paths, and clean reset', async () => {
  const html = dispatchDesk(s => '<pre>' + s + '</pre>')
  assert.match(html, /docs\/dispatch\/worker\.mjs/)
  assert.match(html, /docs\/dispatch\/worker\.test\.mjs/)
  assert.match(html, /node --test worker\.test\.mjs/)

  const els = new Map()
  const ids = [
    'dispatchLoadStatus', 'dispatchPipeline', 'dispatchCompare', 'dispatchActual',
    'dispatchExpected', 'dispatchCounts', 'dispatchVerdict', 'deliveryCount',
    'shipmentCount', 'deliveryRows', 'shipmentRows', 'reloadDispatchWorker',
    'sendE1', 'retryE1', 'sendE2', 'replayAll', 'resetDispatch'
  ]
  for (const id of ids) {
    els.set(id, { id, textContent: '', innerHTML: '', className: '', disabled: false, dataset: {}, isConnected: true, onclick: null })
  }

  await connectDispatchDesk({
    doc: { getElementById: id => els.get(id) ?? null },
    loc: { protocol: 'http:', href: 'http://localhost/index.html' },
    loadWorker: async () => createWorker
  })

  els.get('sendE1').onclick()
  els.get('retryE1').onclick()
  els.get('sendE2').onclick()
  assert.equal(els.get('dispatchActual').textContent, '[A, A, B]')
  assert.equal(els.get('dispatchExpected').textContent, '[A, B]')
  assert.equal(els.get('dispatchCounts').textContent, 'A: 2 / 1 · B: 1 / 1')
  assert.match(els.get('deliveryRows').innerHTML, /obj#2 \(new ≠ obj#1\)/)
  assert.match(els.get('shipmentRows').innerHTML, /Duplicate shipment/)

  els.get('resetDispatch').onclick()
  assert.equal(els.get('dispatchActual').textContent, '[]')
  assert.equal(els.get('dispatchExpected').textContent, '[]')
  assert.equal(els.get('shipmentCount').textContent, '0 shipments')
})
