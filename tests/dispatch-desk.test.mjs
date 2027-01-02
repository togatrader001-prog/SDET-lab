import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorker } from '../docs/dispatch/worker.mjs'
import {
  createDispatchSession,
  createMissingShipmentSession,
  evaluateMissingShipmentDiagnosis,
  createDelayedRetrySession,
  parseShipmentPrediction,
  dispatchDesk,
  connectDispatchDesk,
  renderDispatchSvg,
  renderMissingShipmentSvg
} from '../src/dispatch-desk.js'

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

test('S11 missing-shipment session contrasts direct handle() vs real worker.listen paid events and disconnected toggle', () => {
  const session = createMissingShipmentSession(createWorker)

  // Default disconnected listener reproduces the missing shipment while direct test stays green
  let snap = session.compareBoth()
  assert.equal(snap.disconnected, true)
  assert.deepEqual(snap.direct.fulfillCalls, ['A'])
  assert.equal(snap.direct.passed, true)
  assert.equal(snap.subscribed.paidListenerCount, 0)
  assert.deepEqual(snap.subscribed.fulfillCalls, [])
  assert.equal(snap.subscribed.shipped, false)
  assert.equal(snap.status, 'split-pass')
  assert.equal(snap.contrastObserved, true)

  const splitSvg = renderMissingShipmentSvg(snap)
  assert.match(splitSvg, /TEST GREEN/)
  assert.match(splitSvg, /DISCONNECTED/)
  assert.match(splitSvg, /NEVER SHIPPED/)

  // Toggling to connected uses real worker.listen(bus) so 'paid' reaches fulfillment
  session.setDisconnected(false)
  snap = session.compareBoth()
  assert.equal(snap.disconnected, false)
  assert.equal(snap.subscribed.paidListenerCount, 1)
  assert.deepEqual(snap.direct.fulfillCalls, ['A'])
  assert.deepEqual(snap.subscribed.fulfillCalls, ['A'])
  assert.equal(snap.status, 'both-shipped')

  // Misspelled real worker.listen channel still exposes split-pass even when connected
  const wrongChannelWorker = fulfill => ({
    handle(event) { fulfill(event.orderId) },
    listen(source) { source.on('payment', this.handle) }
  })
  const wrongSnap = createMissingShipmentSession(wrongChannelWorker, { disconnected: false }).compareBoth()
  assert.equal(wrongSnap.status, 'split-pass')
  assert.equal(wrongSnap.subscribed.paidListenerCount, 0)
  assert.deepEqual(wrongSnap.subscribed.registeredChannels, ['payment'])
  assert.match(wrongSnap.summary, /payment/)
})

test('S11 diagnosis feedback and connectDispatchDesk wire missing-shipment controls live', async () => {
  const html = dispatchDesk(s => '<pre>' + s + '</pre>')
  assert.match(html, /Investigate a missing shipment/)
  assert.match(html, /listenerDisconnectedBtn/)
  assert.match(html, /missingDiagnosisSelect/)

  const els = new Map()
  const ids = [
    'dispatchLoadStatus', 'dispatchPipeline', 'dispatchCompare', 'dispatchActual',
    'dispatchExpected', 'dispatchCounts', 'dispatchVerdict', 'deliveryCount',
    'shipmentCount', 'deliveryRows', 'shipmentRows', 'reloadDispatchWorker',
    'sendE1', 'retryE1', 'sendE2', 'replayAll', 'resetDispatch',
    'missingListenerBadge', 'listenerDisconnectedBtn', 'listenerConnectedBtn',
    'comparePathsBtn', 'runDirectBtn', 'runSubscribedBtn', 'resetMissingBtn',
    'missingPipeline', 'missingCompare', 'missingDirectResult',
    'missingSubscribedResult', 'missingVerdict', 'missingRows',
    'missingDiagnosisSelect', 'checkMissingDiagnosis', 'resetMissingDiagnosis',
    'missingDiagnosisFeedback', 'missingDiagnosisHeadline', 'missingDiagnosisDetail'
  ]
  for (const id of ids) {
    const attrs = {}
    els.set(id, {
      id, value: '', textContent: '', innerHTML: '', className: '', disabled: false,
      dataset: {}, isConnected: true, onclick: null,
      setAttribute(k, v) { attrs[k] = v },
      getAttribute(k) { return attrs[k] }
    })
  }

  await connectDispatchDesk({
    doc: { getElementById: id => els.get(id) ?? null },
    loc: { protocol: 'http:', href: 'http://localhost/index.html' },
    loadWorker: async () => createWorker
  })

  // Disconnected comparison exposes direct [A] vs subscribed []
  els.get('comparePathsBtn').onclick()
  assert.match(els.get('missingDirectResult').textContent, /\[A\] · direct test GREEN/)
  assert.match(els.get('missingSubscribedResult').textContent, /\[\] · never shipped/)
  assert.equal(els.get('missingCompare').dataset.state, 'split-pass')

  // Diagnosis check distinguishes wrong vs right explanation
  els.get('missingDiagnosisSelect').value = 'handler-broken'
  els.get('checkMissingDiagnosis').onclick()
  assert.equal(els.get('missingDiagnosisFeedback').dataset.state, 'incorrect')

  els.get('missingDiagnosisSelect').value = 'bypasses-subscription'
  els.get('checkMissingDiagnosis').onclick()
  assert.equal(els.get('missingDiagnosisFeedback').dataset.state, 'correct')

  // Verify direct evaluation helper on empty and unverified states
  assert.equal(evaluateMissingShipmentDiagnosis('', null).state, 'invalid')
  assert.equal(evaluateMissingShipmentDiagnosis('bypasses-subscription', { contrastObserved: false, status: 'idle' }).state, 'correct-unverified')

  // Switch to connected listener and verify real worker.listen ships A
  els.get('listenerConnectedBtn').onclick()
  assert.equal(els.get('listenerConnectedBtn').getAttribute('aria-pressed'), 'true')
  els.get('comparePathsBtn').onclick()
  assert.equal(els.get('missingCompare').dataset.state, 'both-shipped')
  assert.match(els.get('missingSubscribedResult').textContent, /\[A\] · shipped/)
})

test('S12 delayed retry steps, reorders, replays, resets, and pinpoints first prediction and rule divergence', async () => {
  assert.equal(parseShipmentPrediction('bad!').state, 'invalid')
  assert.deepEqual(parseShipmentPrediction('a, b').list, ['A', 'B'])

  const html = dispatchDesk(s => '<pre>' + s + '</pre>')
  assert.match(html, /Trace a delayed retry/)
  assert.match(html, /delayedPredictionInput/)
  assert.match(html, /delayedStepBtn/)

  const els = new Map()
  const ids = [
    'dispatchLoadStatus', 'reloadDispatchWorker',
    'delayedStepBadge', 'delayedPredictionInput', 'delayedPredictionHint',
    'delayedPresetAB', 'delayedPresetBA', 'delayedPresetABA', 'delayedPresetClear',
    'delayedSlot0', 'delayedSlotLabel0', 'delayedUp0', 'delayedDown0',
    'delayedSlot1', 'delayedSlotLabel1', 'delayedUp1', 'delayedDown1',
    'delayedSlot2', 'delayedSlotLabel2', 'delayedUp2', 'delayedDown2',
    'delayedStepBtn', 'delayedReplayBtn', 'delayedResetRunBtn', 'delayedResetOrderBtn',
    'delayedCompare', 'delayedActual', 'delayedPredicted', 'delayedRuleExpected',
    'delayedPredDivergence', 'delayedRuleDivergence', 'delayedTraceRows'
  ]
  for (const id of ids) {
    const attrs = {}
    els.set(id, {
      id, value: '', textContent: '', innerHTML: '', className: '', disabled: false,
      dataset: {}, isConnected: true, onclick: null, oninput: null,
      setAttribute(k, v) { attrs[k] = v },
      getAttribute(k) { return attrs[k] }
    })
  }

  await connectDispatchDesk({
    doc: { getElementById: id => els.get(id) ?? null },
    loc: { protocol: 'http:', href: 'http://localhost/index.html' },
    loadWorker: async () => createWorker
  })

  // Predict A, B and step through E1 -> E2 -> delayed E1 on starter worker
  els.get('delayedPresetAB').onclick()
  els.get('delayedStepBtn').onclick()
  assert.equal(els.get('delayedActual').textContent, '[A]')
  assert.equal(els.get('delayedCompare').dataset.state, 'stepping')

  els.get('delayedStepBtn').onclick()
  assert.equal(els.get('delayedActual').textContent, '[A, B]')
  assert.equal(els.get('delayedCompare').dataset.state, 'stepping')

  els.get('delayedStepBtn').onclick()
  assert.equal(els.get('delayedActual').textContent, '[A, B, A]')
  assert.equal(els.get('delayedCompare').dataset.state, 'diverged')
  assert.match(els.get('delayedPredDivergence').textContent, /Call #3.*Step 3/)
  assert.match(els.get('delayedRuleDivergence').textContent, /Step 3.*call #3/)
  assert.match(els.get('delayedTraceRows').innerHTML, /FIRST RULE DIVERGENCE/)
  assert.match(els.get('delayedTraceRows').innerHTML, /FIRST PREDICTION DIVERGENCE/)

  // Predicting the buggy output matches prediction while still flagging the business-rule divergence
  els.get('delayedPresetABA').onclick()
  assert.match(els.get('delayedPredDivergence').textContent, /Matches your prediction \[A, B, A\]/)
  assert.match(els.get('delayedRuleDivergence').textContent, /Step 3.*call #3/)

  // Reorder: move E2 ahead of E1 -> rule order becomes [B, A], run resets to Step 0, replay produces [B, A, A]
  els.get('delayedUp1').onclick()
  assert.equal(els.get('delayedSlotLabel0').textContent, 'Payment E2 → B')
  assert.equal(els.get('delayedRuleExpected').textContent, '[B, A]')
  assert.equal(els.get('delayedActual').textContent, '[]')

  els.get('delayedPresetBA').onclick()
  els.get('delayedReplayBtn').onclick()
  assert.equal(els.get('delayedActual').textContent, '[B, A, A]')
  assert.match(els.get('delayedPredDivergence').textContent, /Call #3.*Step 3/)

  // Reset run and restore default order cleanly
  els.get('delayedResetRunBtn').onclick()
  assert.equal(els.get('delayedActual').textContent, '[]')
  els.get('delayedResetOrderBtn').onclick()
  assert.equal(els.get('delayedSlotLabel0').textContent, 'Payment E1 → A')
  assert.equal(els.get('delayedRuleExpected').textContent, '[A, B]')

  // Verify fixed worker matches both reordered prediction and business rule, and reordering retry earlier shifts divergence to Step 2
  const fixedWorker = fulfill => {
    const seen = new Set()
    return {
      handle(event) {
        if (seen.has(event.id)) return
        fulfill(event.orderId)
        seen.add(event.id)
      }
    }
  }
  const fixedSession = createDelayedRetrySession(fixedWorker)
  fixedSession.reorder(['e2', 'e1', 'delayed-e1'])
  fixedSession.setPrediction('B, A')
  const fixedSnap = fixedSession.replay()
  assert.deepEqual(fixedSnap.actual, ['B', 'A'])
  assert.equal(fixedSnap.firstRuleDivergence, null)
  assert.equal(fixedSnap.firstPredictionDivergence, null)
  assert.equal(fixedSnap.status, 'verified')

  const earlyRetrySession = createDelayedRetrySession(createWorker)
  earlyRetrySession.reorder(['e1', 'delayed-e1', 'e2'])
  earlyRetrySession.setPrediction('A, B')
  const earlySnap = earlyRetrySession.replay()
  assert.deepEqual(earlySnap.actual, ['A', 'A', 'B'])
  assert.equal(earlySnap.firstRuleDivergence.stepNo, 2)
  assert.equal(earlySnap.firstRuleDivergence.callNo, 2)
  assert.equal(earlySnap.firstPredictionDivergence.callNo, 2)
  assert.equal(earlySnap.firstPredictionDivergence.expected, 'B')
  assert.equal(earlySnap.firstPredictionDivergence.actual, 'A')
})
