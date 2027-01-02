const ACTIONS = Object.freeze({
  e1: Object.freeze({ id: 'E1', orderId: 'A', label: 'Payment E1 → A' }),
  'retry-e1': Object.freeze({ id: 'E1', orderId: 'A', label: 'Retry E1 → A (new object)' }),
  e2: Object.freeze({ id: 'E2', orderId: 'B', label: 'Payment E2 → B' })
})

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const fmtList = list => '[' + list.join(', ') + ']'
const fmtCsv = list => (list.length ? list.join(', ') : 'none')

function starterCreateWorker(fulfill) {
  const seen = new Set()
  function handle(event) {
    fulfill(event.orderId)
  }
  function listen(source) {
    source.on('paid', handle)
  }
  return { handle, listen }
}

export function createDispatchSession(createWorkerFn) {
  let factory = createWorkerFn
  let worker = null
  let objectSeq = 0
  let currentDelivery = null
  let events = []
  let shipments = []
  let firstPayloadById = new Map()
  let firstRefById = new Map()
  let expectedOrder = []
  let expectedByEventId = new Set()
  let shippedEventIds = new Set()

  function initWorker() {
    worker = factory(orderId => {
      const eventId = currentDelivery ? currentDelivery.id : '?'
      const deliverySeq = currentDelivery ? currentDelivery.seq : 0
      const objectRef = currentDelivery ? currentDelivery.objectRef : 'direct'
      const duplicate = currentDelivery ? shippedEventIds.has(eventId) : false
      shippedEventIds.add(eventId)
      shipments.push({
        shipmentNo: shipments.length + 1,
        orderId: String(orderId),
        eventId,
        deliverySeq,
        objectRef,
        duplicate
      })
      if (currentDelivery) currentDelivery.shippedOrderIds.push(String(orderId))
    })
    if (!worker || typeof worker.handle !== 'function') {
      throw new TypeError('createWorker(fulfill) must return an object with handle(event)')
    }
  }

  function reset(nextFactory) {
    if (nextFactory) factory = nextFactory
    objectSeq = 0
    currentDelivery = null
    events = []
    shipments = []
    firstPayloadById = new Map()
    firstRefById = new Map()
    expectedOrder = []
    expectedByEventId = new Set()
    shippedEventIds = new Set()
    initWorker()
    return snapshot()
  }

  function send(actionKey) {
    const spec = ACTIONS[actionKey]
    if (!spec) throw new RangeError('Unknown dispatch action: ' + actionKey)
    objectSeq += 1
    const firstObj = firstPayloadById.get(spec.id)
    const isRetry = firstPayloadById.has(spec.id)
    const objectRef = 'obj#' + objectSeq
    const payload = firstObj ? { ...firstObj } : { id: spec.id, orderId: spec.orderId }
    if (!firstObj) {
      firstPayloadById.set(spec.id, payload)
      firstRefById.set(spec.id, objectRef)
    }
    const firstObjectRef = firstRefById.get(spec.id)
    const distinctFromFirst = isRetry && payload !== firstObj
    if (!expectedByEventId.has(spec.id)) {
      expectedByEventId.add(spec.id)
      expectedOrder.push(spec.orderId)
    }

    const delivery = {
      seq: events.length + 1,
      action: actionKey,
      objectRef,
      firstObjectRef,
      id: payload.id,
      orderId: payload.orderId,
      isRetry,
      distinctFromFirst,
      shippedOrderIds: [],
      duplicateShipped: false,
      missedShipment: false,
      error: null
    }

    currentDelivery = delivery
    try {
      worker.handle(payload)
    } catch (err) {
      delivery.error = err instanceof Error ? err.message : String(err)
    } finally {
      currentDelivery = null
    }

    delivery.duplicateShipped = isRetry && delivery.shippedOrderIds.length > 0
    delivery.missedShipment = !isRetry && delivery.shippedOrderIds.length === 0 && !delivery.error
    events.push(delivery)
    return snapshot()
  }

  function replayScenario() {
    reset()
    send('e1')
    send('retry-e1')
    send('e2')
    return snapshot()
  }

  function snapshot() {
    const actual = shipments.map(s => s.orderId)
    const expected = [...expectedOrder]
    const counts = {
      A: {
        actual: actual.filter(o => o === 'A').length,
        expected: expected.filter(o => o === 'A').length
      },
      B: {
        actual: actual.filter(o => o === 'B').length,
        expected: expected.filter(o => o === 'B').length
      }
    }
    const duplicates = shipments.filter(s => s.duplicate).length
    const errors = events.filter(e => e.error).length
    const matches = actual.length === expected.length && actual.every((v, i) => v === expected[i])
    const e1Count = events.filter(e => e.id === 'E1').length
    const e2Count = events.filter(e => e.id === 'E2').length
    const hasFullReplay = e1Count >= 2 && e2Count >= 1

    let status = 'idle'
    let summary = 'Clean queue ready. Send E1 for A, retry E1 as a new object, then send E2 for B.'
    if (errors > 0) {
      status = 'error'
      summary = 'Worker threw an error: ' + events.find(e => e.error).error
    } else if (events.length > 0) {
      if (duplicates > 0) {
        status = 'duplicate'
        summary = hasFullReplay
          ? `Mismatch: actual ${fmtCsv(actual)} vs expected ${fmtCsv(expected)} — ${counts.A.actual} shipments for A and ${counts.B.actual} for B (expected 1 each).`
          : `Duplicate shipment: actual ${fmtCsv(actual)} vs expected ${fmtCsv(expected)} — retry E1 arrived as a new object and shipped A again.`
      } else if (!matches && actual.length < expected.length) {
        status = 'missing'
        summary = `Missing shipment: actual ${fmtCsv(actual)} vs expected ${fmtCsv(expected)} — check event.id so new payments like E2 still ship.`
      } else if (!matches) {
        status = 'mismatch'
        summary = `Mismatch: actual ${fmtCsv(actual)} vs expected ${fmtCsv(expected)}.`
      } else if (hasFullReplay) {
        status = 'verified-full'
        summary = `Verified: actual ${fmtCsv(actual)} matches expected ${fmtCsv(expected)} — 1 shipment for A and 1 for B.`
      } else if (e1Count >= 2) {
        status = 'verified-partial'
        summary = `Retry E1 ignored: actual ${fmtCsv(actual)} matches expected ${fmtCsv(expected)}. Now send E2 for B to confirm new payments still ship.`
      } else if (e1Count === 1 && e2Count === 0) {
        status = 'verified-partial'
        summary = `First payment shipped (${fmtCsv(actual)}). Now retry E1 as a new object to expose duplicate handling.`
      } else {
        status = 'verified-partial'
        summary = `Actual ${fmtCsv(actual)} matches expected ${fmtCsv(expected)} so far. Complete E1, retry E1, and E2 to compare full replay.`
      }
    }

    return {
      events: events.map(e => ({ ...e, shippedOrderIds: [...e.shippedOrderIds] })),
      shipments: shipments.map(s => ({ ...s })),
      actual,
      expected,
      counts,
      duplicates,
      errors,
      matches,
      hasFullReplay,
      status,
      summary
    }
  }

  initWorker()
  return { send, replayScenario, reset, snapshot }
}

export function renderDispatchSvg(snap) {
  const cyan = '#62dcea'
  const orange = '#ff986a'
  const mint = '#91e8b0'
  const paper = '#e9f4f6'
  const dim = '#9db3bb'
  const visibleEvents = snap.events.slice(-4)
  const visibleShipments = snap.shipments.slice(-4)
  const workerColor = snap.status === 'duplicate' || snap.status === 'error' || snap.status === 'missing'
    ? orange
    : snap.status === 'verified-full' ? mint : cyan

  const head = `<text x="98" y="20" fill="${dim}" font-size="11" text-anchor="middle">INCOMING PAYMENTS</text>`
    + `<text x="320" y="20" fill="${dim}" font-size="11" text-anchor="middle">REAL WORKER</text>`
    + `<text x="542" y="20" fill="${dim}" font-size="11" text-anchor="middle">SHIPMENT RECORDS</text>`

  const workerBox = `<rect x="244" y="48" width="152" height="84" fill="#172731" stroke="${workerColor}" stroke-width="2"/>`
    + `<text x="320" y="75" fill="${paper}" font-size="13" font-weight="bold" text-anchor="middle">worker.handle()</text>`
    + `<text x="320" y="95" fill="${dim}" font-size="11" text-anchor="middle">docs/dispatch/worker.mjs</text>`
    + `<text x="320" y="117" fill="${workerColor}" font-size="11" text-anchor="middle">${
      snap.events.length === 0
        ? 'IDLE · 0 EVENTS'
        : snap.duplicates > 0
          ? snap.duplicates + ' DUPLICATE' + (snap.duplicates === 1 ? '' : 'S')
          : snap.status === 'verified-full'
            ? 'IDEMPOTENT ✓'
            : snap.events.length + ' DELIVERED'
    }</text>`

  const arrows = `<path d="M188 90H240M232 84L240 90 232 96" fill="none" stroke="${cyan}" stroke-width="2"/>`
    + `<path d="M396 90H448M440 84L448 90 440 96" fill="none" stroke="${workerColor}" stroke-width="2"/>`

  let left = ''
  if (!visibleEvents.length) {
    left = `<rect x="14" y="64" width="168" height="52" fill="#111b20" stroke="#36505b" stroke-dasharray="4 3"/>`
      + `<text x="98" y="87" fill="${dim}" font-size="12" text-anchor="middle">Queue empty</text>`
      + `<text x="98" y="104" fill="${dim}" font-size="10" text-anchor="middle">Send E1, Retry E1, E2</text>`
  } else {
    visibleEvents.forEach((ev, idx) => {
      const y = 32 + idx * 34
      const color = ev.duplicateShipped ? orange : ev.isRetry ? mint : cyan
      const tag = ev.isRetry ? 'retry ' + ev.objectRef : ev.objectRef
      left += `<rect x="14" y="${y}" width="168" height="27" fill="#122129" stroke="${color}"/>`
        + `<text x="24" y="${y + 17}" fill="${paper}" font-size="11">#${ev.seq} ${esc(ev.id)}→${esc(ev.orderId)}</text>`
        + `<text x="174" y="${y + 17}" fill="${color}" font-size="10" text-anchor="end">${esc(tag)}</text>`
    })
  }

  let right = ''
  if (!visibleShipments.length) {
    right = `<rect x="458" y="64" width="168" height="52" fill="#111b20" stroke="#36505b" stroke-dasharray="4 3"/>`
      + `<text x="542" y="87" fill="${dim}" font-size="12" text-anchor="middle">No shipments</text>`
      + `<text x="542" y="104" fill="${dim}" font-size="10" text-anchor="middle">fulfill() calls appear here</text>`
  } else {
    visibleShipments.forEach((sh, idx) => {
      const y = 32 + idx * 34
      const color = sh.duplicate ? orange : mint
      const badge = sh.duplicate ? 'DUP!' : 'OK'
      right += `<rect x="458" y="${y}" width="168" height="27" fill="${sh.duplicate ? '#352019' : '#122624'}" stroke="${color}"/>`
        + `<text x="468" y="${y + 17}" fill="${paper}" font-size="11">Ship #${sh.shipmentNo}: ${esc(sh.orderId)} (${esc(sh.eventId)})</text>`
        + `<text x="618" y="${y + 17}" fill="${color}" font-size="10" font-weight="bold" text-anchor="end">${badge}</text>`
    })
  }

  return `<svg viewBox="0 0 640 176" aria-hidden="true" font-family="Consolas,monospace">${head}${arrows}${left}${workerBox}${right}</svg>`
}

export function createEventBus() {
  const listeners = new Map()
  return {
    on(eventName, listener) {
      const name = String(eventName)
      let set = listeners.get(name)
      if (!set) {
        set = new Set()
        listeners.set(name, set)
      }
      set.add(listener)
      return this
    },
    emit(eventName, ...args) {
      const set = listeners.get(String(eventName))
      if (!set || !set.size) return false
      for (const fn of [...set]) fn(...args)
      return true
    },
    listenerCount(eventName) {
      return listeners.get(String(eventName))?.size ?? 0
    },
    listenerNames() {
      return [...listeners.entries()].filter(([, set]) => set.size > 0).map(([name]) => name)
    }
  }
}

export const MISSING_DIAGNOSIS_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'bypasses-subscription',
    label: "Direct worker.handle() skips worker.listen(source), so a disconnected or misspelled 'paid' subscription is never tested."
  }),
  Object.freeze({
    id: 'handler-broken',
    label: 'worker.handle() is broken and refuses to ship order A until a retry arrives.'
  }),
  Object.freeze({
    id: 'dedup-blocked',
    label: "The worker's seen Set blocked the very first 'paid' event for E1."
  }),
  Object.freeze({
    id: 'emitter-drops-sync',
    label: "Emitting 'paid' runs asynchronously and drops payloads unless you await emit()."
  })
])

export function createMissingShipmentSession(createWorkerFn, { disconnected = true } = {}) {
  let factory = createWorkerFn
  let isDisconnected = Boolean(disconnected)
  let direct = null
  let subscribed = null

  function createFreshWorker(calls) {
    const worker = factory(orderId => { calls.push(String(orderId)) })
    if (!worker || typeof worker.handle !== 'function') {
      throw new TypeError('createWorker(fulfill) must return an object with handle(event)')
    }
    return worker
  }

  function runDirect() {
    const fulfillCalls = []
    const payload = { id: 'E1', orderId: 'A' }
    let error = null
    try {
      const worker = createFreshWorker(fulfillCalls)
      worker.handle(payload)
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
    direct = {
      entry: 'worker.handle(E1)',
      payload,
      fulfillCalls,
      shipped: fulfillCalls.length > 0,
      passed: !error && fulfillCalls.length === 1 && fulfillCalls[0] === 'A',
      error
    }
    return snapshot()
  }

  function runSubscribed() {
    const fulfillCalls = []
    const payload = { id: 'E1', orderId: 'A' }
    const bus = createEventBus()
    let listenCalled = false
    let deliveredToListener = false
    let error = null
    try {
      const worker = createFreshWorker(fulfillCalls)
      if (!isDisconnected) {
        if (typeof worker.listen !== 'function') {
          throw new TypeError('createWorker(fulfill) must return an object with listen(source)')
        }
        worker.listen(bus)
        listenCalled = true
      }
      deliveredToListener = bus.emit('paid', payload)
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }
    subscribed = {
      entry: "bus.emit('paid', E1)",
      payload,
      disconnected: isDisconnected,
      listenCalled,
      paidListenerCount: bus.listenerCount('paid'),
      registeredChannels: bus.listenerNames(),
      deliveredToListener,
      fulfillCalls,
      shipped: fulfillCalls.length > 0,
      passed: !error && fulfillCalls.length === 1 && fulfillCalls[0] === 'A',
      error
    }
    return snapshot()
  }

  function compareBoth() {
    runDirect()
    runSubscribed()
    return snapshot()
  }

  function setDisconnected(flag) {
    isDisconnected = Boolean(flag)
    direct = null
    subscribed = null
    return snapshot()
  }

  function reset(nextFactory) {
    if (nextFactory) factory = nextFactory
    direct = null
    subscribed = null
    return snapshot()
  }

  function snapshot() {
    const d = direct ? { ...direct, payload: { ...direct.payload }, fulfillCalls: [...direct.fulfillCalls] } : null
    const s = subscribed
      ? {
          ...subscribed,
          payload: { ...subscribed.payload },
          fulfillCalls: [...subscribed.fulfillCalls],
          registeredChannels: [...subscribed.registeredChannels]
        }
      : null

    let status = 'idle'
    let summary = isDisconnected
      ? "Disconnected listener selected. Run both paths to compare direct worker.handle(E1) against bus.emit('paid', E1)."
      : "Connected listener selected (real worker.listen). Run both paths to verify 'paid' events reach fulfillment."

    if (d?.error || s?.error) {
      status = 'error'
      summary = 'Worker error: ' + (d?.error || s?.error)
    } else if (d && s) {
      if (d.passed && !s.shipped) {
        status = 'split-pass'
        if (s.disconnected) {
          summary = "Split outcome: direct worker.handle(E1) called fulfill('A') (direct test stays GREEN), but bus.emit('paid', E1) hit 0 listeners and called fulfill() 0 times — order A never shipped."
        } else if (s.registeredChannels.length > 0) {
          summary = `Split outcome: direct worker.handle(E1) shipped ['A'], but real worker.listen() subscribed to ${fmtList(s.registeredChannels)} instead of 'paid' — 0 fulfillment calls on 'paid'.`
        } else {
          summary = "Split outcome: direct worker.handle(E1) shipped ['A'], but real worker.listen() registered 0 'paid' listeners — order A never shipped."
        }
      } else if (d.passed && s.passed) {
        status = 'both-shipped'
        summary = "Both paths reached fulfill('A'): direct worker.handle(E1) shipped ['A'] and real worker.listen(bus) delivered 'paid' to ship ['A']."
      } else if (!d.shipped && !s.shipped) {
        status = 'both-missed'
        summary = "Neither path reached fulfill(): direct returned [] and 'paid' event returned [] — check worker.handle()."
      } else {
        status = 'mismatch'
        summary = `Unexpected fulfillment calls: direct ${fmtList(d.fulfillCalls)} vs 'paid' event ${fmtList(s.fulfillCalls)}.`
      }
    } else if (d) {
      status = 'partial'
      summary = d.passed
        ? "Direct call shipped ['A'] (direct test GREEN). Now emit 'paid' through the event bus to check whether real orders ship."
        : `Direct call returned ${fmtList(d.fulfillCalls)}. Now emit 'paid' to compare both paths.`
    } else if (s) {
      status = 'partial'
      summary = s.shipped
        ? `Subscribed 'paid' event shipped ${fmtList(s.fulfillCalls)} (${s.paidListenerCount} listener on 'paid'). Run direct worker.handle(E1) to compare.`
        : "Subscribed 'paid' event reached 0 fulfillment calls (order never shipped). Run direct worker.handle(E1) to see why a direct test still passes."
    }

    return {
      disconnected: isDisconnected,
      direct: d,
      subscribed: s,
      contrastObserved: status === 'split-pass',
      status,
      summary
    }
  }

  return { runDirect, runSubscribed, compareBoth, setDisconnected, reset, snapshot }
}

export function evaluateMissingShipmentDiagnosis(choiceId, snap) {
  const chosen = MISSING_DIAGNOSIS_OPTIONS.find(o => o.id === choiceId)
  if (!chosen) {
    return {
      state: 'invalid',
      headline: 'Pick a diagnosis first.',
      detail: "Select why a direct worker.handle(E1) test stays green while a 'paid' event ships nothing."
    }
  }
  const hasSplit = Boolean(snap?.contrastObserved)
  const bothShipped = snap?.status === 'both-shipped'
  if (chosen.id === 'bypasses-subscription') {
    if (hasSplit) {
      return {
        state: 'correct',
        headline: 'Correct diagnosis — confirmed by your live comparison.',
        detail: "Direct worker.handle(E1) called fulfill('A') directly and bypassed worker.listen(source), while bus.emit('paid', E1) hit 0 listeners (fulfill calls: []). Add a test in docs/dispatch/worker.test.mjs using new EventEmitter(), worker.listen(source), and source.emit('paid', payment) so broken wiring fails loudly."
      }
    }
    return {
      state: 'correct-unverified',
      headline: 'Right reasoning — now reproduce the split live.',
      detail: bothShipped
        ? "Right: direct handle() bypasses worker.listen(source). Switch to Disconnected listener above and click Compare direct vs 'paid' event to watch direct stay ['A'] while 'paid' drops to []."
        : "Right: direct handle() bypasses worker.listen(source). Click Compare direct vs 'paid' event with Disconnected listener selected to verify ['A'] vs [] firsthand."
    }
  }
  if (chosen.id === 'handler-broken') {
    return {
      state: 'incorrect',
      headline: 'Check the direct call evidence.',
      detail: snap?.direct?.passed
        ? "worker.handle(E1) already called fulfill('A') on the first try with no retry needed. The handler works — the break is between the 'paid' event source and handle()."
        : "Run direct worker.handle(E1) above: it ships ['A'] immediately, which rules out a broken handler and points to the missing 'paid' subscription."
    }
  }
  if (chosen.id === 'dedup-blocked') {
    return {
      state: 'incorrect',
      headline: 'seen did not block a fresh first event.',
      detail: "Each path runs on a fresh worker where E1 has never been seen. With a disconnected listener, 0 listeners receive 'paid' so handle() never even executes."
    }
  }
  return {
    state: 'incorrect',
    headline: "EventEmitter.emit('paid', event) is synchronous.",
    detail: "Switch to Connected listener (real worker.listen) and emit 'paid': bus.emit('paid', E1) synchronously calls handle() and fulfills ['A'] without any await. The missing shipment happened because nothing was listening on 'paid'."
  }
}

export function renderMissingShipmentSvg(snap) {
  const cyan = '#62dcea'
  const orange = '#ff986a'
  const mint = '#91e8b0'
  const paper = '#e9f4f6'
  const dim = '#9db3bb'

  const d = snap.direct
  const s = snap.subscribed
  const dColor = !d ? dim : d.passed ? mint : orange
  const sWireColor = snap.disconnected || (s && s.paidListenerCount === 0) ? orange : mint
  const sOutColor = !s ? dim : s.passed ? mint : orange

  const directText = !d ? 'NOT RUN' : d.error ? 'ERROR' : `fulfill ${fmtList(d.fulfillCalls)}`
  const directBadge = !d ? 'IDLE' : d.passed ? 'TEST GREEN' : 'FAIL'

  const wireLabel = snap.disconnected
    ? 'DISCONNECTED'
    : s
      ? (s.paidListenerCount > 0 ? "listen('paid') ✓" : `0 ON 'paid'`)
      : "worker.listen('paid')"
  const wireSub = snap.disconnected
    ? "0 listeners on 'paid'"
    : s
      ? (s.paidListenerCount > 0
          ? `${s.paidListenerCount} listener attached`
          : (s.registeredChannels.length ? 'only ' + s.registeredChannels.join(',') : 'not subscribed'))
      : 'real subscription active'

  const subText = !s ? 'NOT RUN' : s.error ? 'ERROR' : `fulfill ${fmtList(s.fulfillCalls)}`
  const subBadge = !s ? 'IDLE' : s.passed ? 'SHIPPED' : 'NEVER SHIPPED'

  const lane1 = `<text x="16" y="20" fill="${dim}" font-size="11">DIRECT CALL PATH (UNIT TEST)</text>`
    + `<rect x="14" y="28" width="136" height="44" fill="#122129" stroke="${cyan}"/>`
    + `<text x="82" y="47" fill="${paper}" font-size="11" text-anchor="middle">Payment E1 → A</text>`
    + `<text x="82" y="63" fill="${dim}" font-size="10" text-anchor="middle">worker.handle(E1)</text>`
    + `<path d="M150 50H234M226 44L234 50 226 56" fill="none" stroke="${dColor}" stroke-width="2"/>`
    + `<rect x="238" y="28" width="152" height="44" fill="#172731" stroke="${dColor}"/>`
    + `<text x="314" y="47" fill="${paper}" font-size="12" font-weight="bold" text-anchor="middle">worker.handle()</text>`
    + `<text x="314" y="63" fill="${dim}" font-size="10" text-anchor="middle">skips worker.listen()</text>`
    + `<path d="M390 50H454M446 44L454 50 446 56" fill="none" stroke="${dColor}" stroke-width="2"/>`
    + `<rect x="458" y="28" width="168" height="44" fill="${d?.passed ? '#122624' : '#111b20'}" stroke="${dColor}"/>`
    + `<text x="542" y="47" fill="${paper}" font-size="11" text-anchor="middle">${esc(directText)}</text>`
    + `<text x="542" y="63" fill="${dColor}" font-size="10" font-weight="bold" text-anchor="middle">${esc(directBadge)}</text>`

  const brokenGap = snap.disconnected || (s && s.paidListenerCount === 0)
  const subArrow2 = brokenGap
    ? `<path d="M390 134H454" fill="none" stroke="${orange}" stroke-width="2" stroke-dasharray="4 4"/>`
      + `<text x="422" y="128" fill="${orange}" font-size="12" font-weight="bold" text-anchor="middle">✕</text>`
    : `<path d="M390 134H454M446 128L454 134 446 140" fill="none" stroke="${sOutColor}" stroke-width="2"/>`

  const lane2 = `<text x="16" y="104" fill="${dim}" font-size="11">SUBSCRIBED 'paid' EVENT PATH (PRODUCTION)</text>`
    + `<rect x="14" y="112" width="136" height="44" fill="#122129" stroke="${cyan}"/>`
    + `<text x="82" y="131" fill="${paper}" font-size="11" text-anchor="middle">bus.emit('paid')</text>`
    + `<text x="82" y="147" fill="${dim}" font-size="10" text-anchor="middle">E1 → A</text>`
    + `<path d="M150 134H234M226 128L234 134 226 140" fill="none" stroke="${cyan}" stroke-width="2"/>`
    + `<rect x="238" y="112" width="152" height="44" fill="${brokenGap ? '#352019' : '#172731'}" stroke="${sWireColor}" ${brokenGap ? 'stroke-dasharray="5 3"' : ''}/>`
    + `<text x="314" y="131" fill="${sWireColor}" font-size="11" font-weight="bold" text-anchor="middle">${esc(wireLabel)}</text>`
    + `<text x="314" y="147" fill="${dim}" font-size="10" text-anchor="middle">${esc(wireSub)}</text>`
    + subArrow2
    + `<rect x="458" y="112" width="168" height="44" fill="${s ? (s.passed ? '#122624' : '#352019') : '#111b20'}" stroke="${sOutColor}"/>`
    + `<text x="542" y="131" fill="${paper}" font-size="11" text-anchor="middle">${esc(subText)}</text>`
    + `<text x="542" y="147" fill="${sOutColor}" font-size="10" font-weight="bold" text-anchor="middle">${esc(subBadge)}</text>`

  return `<svg viewBox="0 0 640 176" aria-hidden="true" font-family="Consolas,monospace">${lane1}${lane2}</svg>`
}

export function dispatchDesk(code) {
  return `<article class="dispatchDesk">
 <div class="between">
  <h2>1. Replay duplicate payments</h2>
  <button id="reloadDispatchWorker" type="button">Reload worker ↻</button>
 </div>
 <p>Send payment <b>E1</b> for order <b>A</b>, retry <b>E1</b> as a brand-new object (same <code>id</code>, new reference), then send <b>E2</b> for order <b>B</b>. Every click runs the real <code>createWorker</code> exported by <a href="./dispatch/worker.mjs" target="_blank" rel="noopener">docs/dispatch/worker.mjs</a>.</p>
 <p id="dispatchLoadStatus" class="dispatchStatus" role="status" aria-live="polite">Loading docs/dispatch/worker.mjs…</p>

 <section class="dispatchConsole" aria-labelledby="dispatchControlsHeading">
  <div class="between">
   <h3 id="dispatchControlsHeading">Payment dispatch controls</h3>
   <span class="predictRule">Target replay: E1 → Retry E1 (new object) → E2</span>
  </div>
  <div class="dispatchActions">
   <button type="button" id="sendE1" class="dispatchPrimary">Send E1 → A</button>
   <button type="button" id="retryE1" class="dispatchWarn">Retry E1 → A (new object)</button>
   <button type="button" id="sendE2" class="dispatchSecondary">Send E2 → B</button>
   <button type="button" id="replayAll" class="dispatchSecondary">Run E1, Retry E1, E2</button>
   <button type="button" id="resetDispatch" class="dispatchGhost">Reset queue</button>
  </div>
  <div id="dispatchPipeline" class="dispatchPipeline" aria-label="Live payment to shipment pipeline"></div>
  <div id="dispatchCompare" class="dispatchCompare" data-state="idle" role="status" aria-live="polite">
   <div class="dispatchCompareGrid">
    <div class="dispatchStat">
     <span class="predictRule">Actual shipments</span>
     <strong id="dispatchActual">[]</strong>
    </div>
    <div class="dispatchStat">
     <span class="predictRule">Expected shipments</span>
     <strong id="dispatchExpected">[]</strong>
    </div>
    <div class="dispatchStat">
     <span class="predictRule">Order counts (actual vs expected)</span>
     <strong id="dispatchCounts">A: 0 / 0 · B: 0 / 0</strong>
    </div>
   </div>
   <p id="dispatchVerdict">Clean queue ready. Send E1 for A, retry E1 as a new object, then send E2 for B.</p>
  </div>
 </section>

 <div class="dispatchLedgers">
  <section class="comparePanel" aria-labelledby="deliveryLogHeading">
   <div class="between">
    <h3 id="deliveryLogHeading">Delivered payment events</h3>
    <span id="deliveryCount" class="predictRule">0 events</span>
   </div>
   <div class="compareTableWrap">
    <table class="compareTable">
     <thead>
      <tr>
       <th scope="col">#</th>
       <th scope="col">Event</th>
       <th scope="col">Object</th>
       <th scope="col">Worker effect</th>
      </tr>
     </thead>
     <tbody id="deliveryRows">
      <tr><td colspan="4">No payments sent yet.</td></tr>
     </tbody>
    </table>
   </div>
  </section>

  <section class="comparePanel" aria-labelledby="shipmentLogHeading">
   <div class="between">
    <h3 id="shipmentLogHeading">Live shipment records</h3>
    <span id="shipmentCount" class="predictRule">0 shipments</span>
   </div>
   <div class="compareTableWrap">
    <table class="compareTable">
     <thead>
      <tr>
       <th scope="col">Ship #</th>
       <th scope="col">Order</th>
       <th scope="col">From event</th>
       <th scope="col">Status</th>
      </tr>
     </thead>
     <tbody id="shipmentRows">
      <tr><td colspan="4">No shipments recorded yet.</td></tr>
     </tbody>
    </table>
   </div>
  </section>
 </div>

 <section class="dispatchConsole" aria-labelledby="missingShipmentHeading">
  <div class="between">
   <h2 id="missingShipmentHeading">2. Investigate a missing shipment</h2>
   <span id="missingListenerBadge" class="predictRule">Listener: disconnected (0 on 'paid')</span>
  </div>
  <p>A customer paid for order <b>A</b>, yet nothing shipped — even though the direct unit test passed. Compare a direct <code>worker.handle(E1)</code> call against emitting a real <code>'paid'</code> event through <code>worker.listen(source)</code> on fresh instances of your live worker.</p>

  <div class="missingModeRow" role="group" aria-label="Subscription wiring mode">
   <span class="predictRule">Listener wiring:</span>
   <button type="button" id="listenerDisconnectedBtn" class="dispatchToggle" aria-pressed="true">Disconnected listener (broken 'paid' wiring)</button>
   <button type="button" id="listenerConnectedBtn" class="dispatchToggle" aria-pressed="false">Connected listener (real worker.listen)</button>
  </div>

  <div class="dispatchActions">
   <button type="button" id="comparePathsBtn" class="dispatchPrimary">Compare direct vs 'paid' event</button>
   <button type="button" id="runDirectBtn" class="dispatchSecondary">Call worker.handle(E1)</button>
   <button type="button" id="runSubscribedBtn" class="dispatchWarn">Emit 'paid' event</button>
   <button type="button" id="resetMissingBtn" class="dispatchGhost">Reset comparison</button>
  </div>

  <div id="missingPipeline" class="dispatchPipeline" aria-label="Direct call versus subscribed event pipeline"></div>

  <div id="missingCompare" class="dispatchCompare" data-state="idle" role="status" aria-live="polite">
   <div class="missingCompareGrid">
    <div class="dispatchStat">
     <span class="predictRule">Direct call · worker.handle(E1)</span>
     <strong id="missingDirectResult">Not run</strong>
    </div>
    <div class="dispatchStat">
     <span class="predictRule">Subscribed event · bus.emit('paid', E1)</span>
     <strong id="missingSubscribedResult">Not run</strong>
    </div>
   </div>
   <p id="missingVerdict">Disconnected listener selected. Run both paths to compare direct worker.handle(E1) against bus.emit('paid', E1).</p>
  </div>

  <div class="compareTableWrap">
   <table class="compareTable">
    <thead>
     <tr>
      <th scope="col">Delivery path</th>
      <th scope="col">Subscription</th>
      <th scope="col">Actual fulfill() calls</th>
      <th scope="col">Outcome</th>
     </tr>
    </thead>
    <tbody id="missingRows">
     <tr><td colspan="4">Run either path or click Compare direct vs 'paid' event.</td></tr>
    </tbody>
   </table>
  </div>

  <div class="missingDiagnosis">
   <div class="challengeField">
    <label for="missingDiagnosisSelect">Diagnose: why does a direct <code>worker.handle(E1)</code> test stay green while the order never ships?</label>
    <select id="missingDiagnosisSelect">
     <option value="">Choose a diagnosis…</option>
     ${MISSING_DIAGNOSIS_OPTIONS.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}
    </select>
   </div>
   <div class="challengeActions">
    <button type="button" id="checkMissingDiagnosis" class="dispatchPrimary">Check diagnosis</button>
    <button type="button" id="resetMissingDiagnosis" class="dispatchGhost">Clear</button>
   </div>
   <div id="missingDiagnosisFeedback" class="challengeFeedback" data-state="idle" role="status" aria-live="polite">
    <p id="missingDiagnosisHeadline">Compare both paths above, then explain why a passing direct test did not catch the missing shipment.</p>
    <p id="missingDiagnosisDetail" class="predictDetail"></p>
   </div>
  </div>
 </section>

 <div class="storeSteps">
  <div>
   <h2>3. Edit and test in VS Code</h2>
   <p>Open <b>docs/dispatch</b> in VS Code. Both this desk and the <a href="./dispatch/worker.test.mjs" target="_blank" rel="noopener">Node starter test</a> import the same editable <a href="./dispatch/worker.mjs" target="_blank" rel="noopener">worker.mjs</a> (see <a href="./dispatch/README.md" target="_blank" rel="noopener">README.md</a>). Your original exercise in <code>exercises/02-worker/</code> stays untouched.</p>
   ${code("Set-Location 'docs/dispatch'\nnode --test worker.test.mjs", true)}
   <p>Expect 1 passing test before editing: the starter sends <b>E1</b> only once via <code>worker.handle()</code>, so it misses duplicate retries and never exercises <code>worker.listen()</code>.</p>
  </div>
  <div>
   <h2>4. Fix and reload live</h2>
   <p>Add tests in <b>docs/dispatch/worker.test.mjs</b> for duplicate retries (<code>['A', 'B']</code>) and a real <code>EventEmitter</code> subscribed via <code>worker.listen(source)</code> emitting <code>'paid'</code>.</p>
   <p>Guard duplicate IDs in <b>docs/dispatch/worker.mjs</b> using <code>seen.has(event.id)</code>, rerun <code>node --test worker.test.mjs</code>, and click <b>Reload worker ↻</b> above to verify both investigations live.</p>
  </div>
 </div>
 <footer><a href="#lesson-2-2">← Practice</a><a href="#lesson-2-3">Review →</a></footer>
</article>`
}

async function defaultImportWorker(loc, reloadCount) {
  const url = new URL('./dispatch/worker.mjs', loc.href)
  url.searchParams.set('reload', String(reloadCount))
  const mod = await import(url.href)
  if (typeof mod?.createWorker !== 'function') {
    throw new TypeError('docs/dispatch/worker.mjs must export createWorker(fulfill)')
  }
  return mod.createWorker
}

export function connectDispatchDesk({
  doc = document,
  loc = location,
  loadWorker = defaultImportWorker
} = {}) {
  const loadStatus = doc.getElementById('dispatchLoadStatus')
  const pipeline = doc.getElementById('dispatchPipeline')
  const compareBox = doc.getElementById('dispatchCompare')
  const actualEl = doc.getElementById('dispatchActual')
  const expectedEl = doc.getElementById('dispatchExpected')
  const countsEl = doc.getElementById('dispatchCounts')
  const verdictEl = doc.getElementById('dispatchVerdict')
  const deliveryCountEl = doc.getElementById('deliveryCount')
  const shipmentCountEl = doc.getElementById('shipmentCount')
  const deliveryRows = doc.getElementById('deliveryRows')
  const shipmentRows = doc.getElementById('shipmentRows')
  const reloadBtn = doc.getElementById('reloadDispatchWorker')
  const missingListenerBadge = doc.getElementById('missingListenerBadge')
  const listenerDisconnectedBtn = doc.getElementById('listenerDisconnectedBtn')
  const listenerConnectedBtn = doc.getElementById('listenerConnectedBtn')
  const missingPipeline = doc.getElementById('missingPipeline')
  const missingCompare = doc.getElementById('missingCompare')
  const missingDirectResult = doc.getElementById('missingDirectResult')
  const missingSubscribedResult = doc.getElementById('missingSubscribedResult')
  const missingVerdict = doc.getElementById('missingVerdict')
  const missingRows = doc.getElementById('missingRows')
  const diagnosisSelect = doc.getElementById('missingDiagnosisSelect')
  const checkDiagnosisBtn = doc.getElementById('checkMissingDiagnosis')
  const resetDiagnosisBtn = doc.getElementById('resetMissingDiagnosis')
  const diagnosisFeedback = doc.getElementById('missingDiagnosisFeedback')
  const diagnosisHeadline = doc.getElementById('missingDiagnosisHeadline')
  const diagnosisDetail = doc.getElementById('missingDiagnosisDetail')
  const buttons = [
    doc.getElementById('sendE1'),
    doc.getElementById('retryE1'),
    doc.getElementById('sendE2'),
    doc.getElementById('replayAll'),
    doc.getElementById('resetDispatch'),
    listenerDisconnectedBtn,
    listenerConnectedBtn,
    doc.getElementById('comparePathsBtn'),
    doc.getElementById('runDirectBtn'),
    doc.getElementById('runSubscribedBtn'),
    doc.getElementById('resetMissingBtn')
  ]

  let session = null
  let missingSession = null
  let reloadCount = 0
  let diagnosisSubmitted = false

  function setDisabled(disabled) {
    buttons.forEach(btn => { if (btn) btn.disabled = disabled })
  }

  function render(snap) {
    if (pipeline) pipeline.innerHTML = renderDispatchSvg(snap)
    if (actualEl) {
      actualEl.textContent = fmtList(snap.actual)
      actualEl.className = snap.events.length === 0 ? '' : snap.matches ? 'match' : 'miss'
    }
    if (expectedEl) expectedEl.textContent = fmtList(snap.expected)
    if (countsEl) {
      countsEl.textContent = `A: ${snap.counts.A.actual} / ${snap.counts.A.expected} · B: ${snap.counts.B.actual} / ${snap.counts.B.expected}`
    }
    if (compareBox) compareBox.dataset.state = snap.status
    if (verdictEl) {
      verdictEl.textContent = snap.summary
      verdictEl.className = snap.status === 'verified-full' || snap.status === 'verified-partial'
        ? 'match'
        : snap.status === 'duplicate' || snap.status === 'missing' || snap.status === 'mismatch' || snap.status === 'error'
          ? 'miss'
          : 'predictDetail'
    }
    if (deliveryCountEl) {
      deliveryCountEl.textContent = snap.events.length + (snap.events.length === 1 ? ' event' : ' events')
    }
    if (shipmentCountEl) {
      shipmentCountEl.textContent = snap.shipments.length + (snap.shipments.length === 1 ? ' shipment' : ' shipments')
    }
    if (deliveryRows) {
      deliveryRows.innerHTML = snap.events.length
        ? snap.events.map(ev => {
            const state = ev.error || ev.duplicateShipped || ev.missedShipment
              ? 'mismatch'
              : ev.isRetry ? 'fixed' : 'baseline'
            const objNote = ev.distinctFromFirst ? `${ev.objectRef} (new ≠ ${ev.firstObjectRef})` : ev.objectRef
            const effect = ev.error
              ? 'Error: ' + ev.error
              : ev.duplicateShipped
                ? `Shipped ${ev.shippedOrderIds.join(', ')} (duplicate!)`
                : ev.isRetry
                  ? 'Ignored retry (0 shipments)'
                  : ev.missedShipment
                    ? 'No shipment recorded'
                    : `Shipped ${ev.shippedOrderIds.join(', ')}`
            return `<tr data-state="${state}"><th>#${ev.seq}</th><td>${esc(ev.id)} → ${esc(ev.orderId)}${ev.isRetry ? ' (retry)' : ''}</td><td>${esc(objNote)}</td><td>${esc(effect)}</td></tr>`
          }).join('')
        : '<tr><td colspan="4">No payments sent yet.</td></tr>'
    }
    if (shipmentRows) {
      shipmentRows.innerHTML = snap.shipments.length
        ? snap.shipments.map(sh => {
            const state = sh.duplicate ? 'mismatch' : 'fixed'
            const label = sh.duplicate ? 'Duplicate shipment' : 'Expected (1st for ' + sh.eventId + ')'
            return `<tr data-state="${state}"><th>#${sh.shipmentNo}</th><td>Order ${esc(sh.orderId)}</td><td>${esc(sh.eventId)} (${esc(sh.objectRef)})</td><td>${esc(label)}</td></tr>`
          }).join('')
        : '<tr><td colspan="4">No shipments recorded yet.</td></tr>'
    }
  }

  function renderDiagnosis() {
    if (!diagnosisFeedback) return
    if (!diagnosisSubmitted) {
      diagnosisFeedback.dataset.state = 'idle'
      if (diagnosisHeadline) {
        diagnosisHeadline.textContent = 'Compare both paths above, then explain why a passing direct test did not catch the missing shipment.'
      }
      if (diagnosisDetail) diagnosisDetail.textContent = ''
      return
    }
    const result = evaluateMissingShipmentDiagnosis(diagnosisSelect?.value || '', missingSession?.snapshot())
    diagnosisFeedback.dataset.state = result.state
    if (diagnosisHeadline) diagnosisHeadline.textContent = result.headline
    if (diagnosisDetail) diagnosisDetail.textContent = result.detail
  }

  function renderMissing(snap) {
    if (listenerDisconnectedBtn && typeof listenerDisconnectedBtn.setAttribute === 'function') {
      listenerDisconnectedBtn.setAttribute('aria-pressed', snap.disconnected ? 'true' : 'false')
    }
    if (listenerConnectedBtn && typeof listenerConnectedBtn.setAttribute === 'function') {
      listenerConnectedBtn.setAttribute('aria-pressed', snap.disconnected ? 'false' : 'true')
    }
    if (missingListenerBadge) {
      missingListenerBadge.textContent = snap.disconnected
        ? "Listener: disconnected (0 on 'paid')"
        : snap.subscribed
          ? `Listener: real worker.listen (${snap.subscribed.paidListenerCount} on 'paid')`
          : 'Listener: real worker.listen(source)'
    }
    if (missingPipeline) missingPipeline.innerHTML = renderMissingShipmentSvg(snap)
    if (missingCompare) missingCompare.dataset.state = snap.status
    if (missingDirectResult) {
      const d = snap.direct
      missingDirectResult.textContent = !d
        ? 'Not run'
        : d.error
          ? 'Error: ' + d.error
          : `${fmtList(d.fulfillCalls)} · ${d.passed ? 'direct test GREEN' : 'failed'}`
      missingDirectResult.className = !d ? '' : d.passed ? 'match' : 'miss'
    }
    if (missingSubscribedResult) {
      const s = snap.subscribed
      missingSubscribedResult.textContent = !s
        ? 'Not run'
        : s.error
          ? 'Error: ' + s.error
          : `${fmtList(s.fulfillCalls)} · ${s.passed ? 'shipped' : 'never shipped'}`
      missingSubscribedResult.className = !s ? '' : s.passed ? 'match' : 'miss'
    }
    if (missingVerdict) {
      missingVerdict.textContent = snap.summary
      missingVerdict.className = snap.status === 'both-shipped'
        ? 'match'
        : snap.status === 'split-pass' || snap.status === 'both-missed' || snap.status === 'mismatch' || snap.status === 'error'
          ? 'miss'
          : 'predictDetail'
    }
    if (missingRows) {
      const rows = []
      if (snap.direct) {
        const d = snap.direct
        const state = d.passed ? 'fixed' : 'mismatch'
        const outcome = d.error ? 'Error: ' + d.error : d.passed ? 'Direct test passes (order A fulfilled)' : 'Did not fulfill A'
        rows.push(`<tr data-state="${state}"><th>${esc(d.entry)}</th><td>Bypassed (not called)</td><td>${esc(fmtList(d.fulfillCalls))} (${d.fulfillCalls.length})</td><td>${esc(outcome)}</td></tr>`)
      }
      if (snap.subscribed) {
        const s = snap.subscribed
        const state = s.passed ? 'fixed' : 'mismatch'
        const subDesc = s.disconnected
          ? "Disconnected (0 listeners on 'paid')"
          : s.paidListenerCount > 0
            ? `worker.listen → 'paid' (${s.paidListenerCount} listener)`
            : s.registeredChannels.length
              ? `worker.listen → ${fmtList(s.registeredChannels)} (0 on 'paid')`
              : "worker.listen → 0 listeners on 'paid'"
        const outcome = s.error
          ? 'Error: ' + s.error
          : s.passed
            ? 'Order A shipped via real event'
            : 'Order A never shipped (0 calls)'
        rows.push(`<tr data-state="${state}"><th>${esc(s.entry)}</th><td>${esc(subDesc)}</td><td>${esc(fmtList(s.fulfillCalls))} (${s.fulfillCalls.length})</td><td>${esc(outcome)}</td></tr>`)
      }
      missingRows.innerHTML = rows.length
        ? rows.join('')
        : "<tr><td colspan=\"4\">Run either path or click Compare direct vs 'paid' event.</td></tr>"
    }
    if (diagnosisSubmitted) renderDiagnosis()
  }

  async function loadLiveWorker() {
    reloadCount += 1
    setDisabled(true)
    const keepDisconnected = missingSession ? missingSession.snapshot().disconnected : true
    if (loc.protocol === 'file:') {
      session = createDispatchSession(starterCreateWorker)
      missingSession = createMissingShipmentSession(starterCreateWorker, { disconnected: keepDisconnected })
      if (loadStatus) {
        loadStatus.textContent = 'Opened via file:// — using built-in starter copy. Serve over HTTP to load live VS Code edits to docs/dispatch/worker.mjs.'
        loadStatus.className = 'dispatchStatus predictMismatch'
      }
      setDisabled(false)
      render(session.snapshot())
      renderMissing(missingSession.snapshot())
      return
    }
    if (loadStatus) {
      loadStatus.textContent = 'Loading docs/dispatch/worker.mjs…'
      loadStatus.className = 'dispatchStatus predictDetail'
    }
    try {
      const createWorkerFn = await loadWorker(loc, reloadCount)
      if (loadStatus && 'isConnected' in loadStatus && !loadStatus.isConnected) return
      session = createDispatchSession(createWorkerFn)
      missingSession = createMissingShipmentSession(createWorkerFn, { disconnected: keepDisconnected })
      if (loadStatus) {
        loadStatus.textContent = `Loaded live docs/dispatch/worker.mjs (load #${reloadCount}) — clean queue ready.`
        loadStatus.className = 'dispatchStatus match'
      }
      setDisabled(false)
      render(session.snapshot())
      renderMissing(missingSession.snapshot())
    } catch (err) {
      if (loadStatus && 'isConnected' in loadStatus && !loadStatus.isConnected) return
      session = null
      missingSession = null
      if (loadStatus) {
        loadStatus.textContent = 'Could not load docs/dispatch/worker.mjs: ' + (err instanceof Error ? err.message : String(err)) + '. Fix the file and click Reload worker ↻.'
        loadStatus.className = 'dispatchStatus miss'
      }
    }
  }

  const bind = (id, fn) => {
    const el = doc.getElementById(id)
    if (el) el.onclick = () => { if (session) render(fn()) }
  }
  const bindMissing = (id, fn) => {
    const el = doc.getElementById(id)
    if (el) el.onclick = () => { if (missingSession) renderMissing(fn()) }
  }
  bind('sendE1', () => session.send('e1'))
  bind('retryE1', () => session.send('retry-e1'))
  bind('sendE2', () => session.send('e2'))
  bind('replayAll', () => session.replayScenario())
  bind('resetDispatch', () => session.reset())
  bindMissing('listenerDisconnectedBtn', () => missingSession.setDisconnected(true))
  bindMissing('listenerConnectedBtn', () => missingSession.setDisconnected(false))
  bindMissing('comparePathsBtn', () => missingSession.compareBoth())
  bindMissing('runDirectBtn', () => missingSession.runDirect())
  bindMissing('runSubscribedBtn', () => missingSession.runSubscribed())
  bindMissing('resetMissingBtn', () => missingSession.reset())
  if (checkDiagnosisBtn) {
    checkDiagnosisBtn.onclick = () => {
      diagnosisSubmitted = true
      renderDiagnosis()
    }
  }
  if (resetDiagnosisBtn) {
    resetDiagnosisBtn.onclick = () => {
      diagnosisSubmitted = false
      if (diagnosisSelect) diagnosisSelect.value = ''
      renderDiagnosis()
    }
  }
  if (reloadBtn) reloadBtn.onclick = () => { loadLiveWorker() }

  return loadLiveWorker()
}
