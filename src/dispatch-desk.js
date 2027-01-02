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

 <div class="storeSteps">
  <div>
   <h2>2. Edit and test in VS Code</h2>
   <p>Open <b>docs/dispatch</b> in VS Code. Both this desk and the <a href="./dispatch/worker.test.mjs" target="_blank" rel="noopener">Node starter test</a> import the same editable <a href="./dispatch/worker.mjs" target="_blank" rel="noopener">worker.mjs</a> (see <a href="./dispatch/README.md" target="_blank" rel="noopener">README.md</a>). Your original exercise in <code>exercises/02-worker/</code> stays untouched.</p>
   ${code("Set-Location 'docs/dispatch'\nnode --test worker.test.mjs", true)}
   <p>Expect 1 passing test before editing: the starter sends <b>E1</b> only once, so it misses duplicate retries.</p>
  </div>
  <div>
   <h2>3. Fix and reload live</h2>
   <p>Add a test in <b>docs/dispatch/worker.test.mjs</b> that sends <code>E1</code>, retries <code>{ ...payment }</code> as a new object, and sends <code>E2</code> for <code>B</code> expecting <code>['A', 'B']</code>. Watch it fail with <code>['A', 'A', 'B']</code>.</p>
   <p>Then guard duplicate IDs in <b>docs/dispatch/worker.mjs</b> using <code>seen.has(event.id)</code>, rerun <code>node --test worker.test.mjs</code>, and click <b>Reload worker ↻</b> above to verify <b>A, B</b> live.</p>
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
  const buttons = [
    doc.getElementById('sendE1'),
    doc.getElementById('retryE1'),
    doc.getElementById('sendE2'),
    doc.getElementById('replayAll'),
    doc.getElementById('resetDispatch')
  ]

  let session = null
  let reloadCount = 0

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

  async function loadLiveWorker() {
    reloadCount += 1
    setDisabled(true)
    if (loc.protocol === 'file:') {
      session = createDispatchSession(starterCreateWorker)
      if (loadStatus) {
        loadStatus.textContent = 'Opened via file:// — using built-in starter copy. Serve over HTTP to load live VS Code edits to docs/dispatch/worker.mjs.'
        loadStatus.className = 'dispatchStatus predictMismatch'
      }
      setDisabled(false)
      render(session.snapshot())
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
      if (loadStatus) {
        loadStatus.textContent = `Loaded live docs/dispatch/worker.mjs (load #${reloadCount}) — clean queue ready.`
        loadStatus.className = 'dispatchStatus match'
      }
      setDisabled(false)
      render(session.snapshot())
    } catch (err) {
      if (loadStatus && 'isConnected' in loadStatus && !loadStatus.isConnected) return
      session = null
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
  bind('sendE1', () => session.send('e1'))
  bind('retryE1', () => session.send('retry-e1'))
  bind('sendE2', () => session.send('e2'))
  bind('replayAll', () => session.replayScenario())
  bind('resetDispatch', () => session.reset())
  if (reloadBtn) reloadBtn.onclick = () => { loadLiveWorker() }

  return loadLiveWorker()
}
