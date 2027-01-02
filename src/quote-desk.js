export const QUOTE_ROUTES = Object.freeze([
  Object.freeze({
    id: 'paid',
    zip: '33602',
    name: 'Tampa Hub',
    zone: 'Standard ground',
    carrierCents: 500,
    expectedLabel: '$5.00',
    promise: 'Standard paid rate (500 cents)'
  }),
  Object.freeze({
    id: 'free',
    zip: '33601',
    name: 'Local Pickup Zone',
    zone: 'Same-city free delivery',
    carrierCents: 0,
    expectedLabel: 'Free',
    promise: 'Zero-dollar free delivery (0 cents)'
  }),
  Object.freeze({
    id: 'none',
    zip: '99950',
    name: 'Remote Island',
    zone: 'Outside carrier network',
    carrierCents: null,
    expectedLabel: 'Unavailable',
    promise: 'No carrier route (null)'
  })
])

const ROUTES_BY_ID = new Map(QUOTE_ROUTES.map(r => [r.id, r]))
const ROUTES_BY_ZIP = new Map(QUOTE_ROUTES.map(r => [r.zip, r]))

export const FREE_QUOTE_DIAGNOSIS_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'falsy-zero',
    label: '!cents treats 0 (number) as falsy just like null, returning "Unavailable" before cents === 0 runs'
  }),
  Object.freeze({
    id: 'carrier-null',
    label: 'The local fixture carrier returned null for ZIP 33601 instead of 0'
  }),
  Object.freeze({
    id: 'string-zero',
    label: 'The carrier returned the string "0", which fails the strict cents === 0 check'
  }),
  Object.freeze({
    id: 'divide-zero',
    label: 'Dividing 0 / 100 throws an error that falls back to "Unavailable"'
  })
])

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function fixtureCarrier(zip) {
  const route = ROUTES_BY_ZIP.get(String(zip))
  return route ? route.carrierCents : null
}

function starterShippingLabel(zip, quote) {
  const cents = quote(zip)
  if (!cents) return 'Unavailable'
  if (cents === 0) return 'Free'
  return '$' + (cents / 100).toFixed(2)
}

export function describeCarrierValue(value) {
  const rawText = value === null
    ? 'null'
    : value === undefined
      ? 'undefined'
      : typeof value === 'string'
        ? JSON.stringify(value)
        : String(value)
  const typeLabel = value === null ? 'object (null)' : typeof value
  const isFalsy = !value
  const falsyText = isFalsy ? 'true (falsy)' : 'false (truthy)'
  return { rawText, typeLabel, isFalsy, falsyText }
}

export function createQuoteSession(shippingLabelFn) {
  let labelFn = shippingLabelFn
  let selectedRouteId = 'paid'
  let latest = null
  let history = []
  let byRoute = new Map()

  function assertService(fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('docs/quotes/service.mjs must export shippingLabel(zip, quote)')
    }
  }

  function selectRoute(routeId) {
    if (!ROUTES_BY_ID.has(routeId)) throw new RangeError('Unknown quote route: ' + routeId)
    selectedRouteId = routeId
    return snapshot()
  }

  function requestQuote(routeId = selectedRouteId) {
    const route = ROUTES_BY_ID.get(routeId)
    if (!route) throw new RangeError('Unknown quote route: ' + routeId)
    selectedRouteId = route.id

    let observedZip = null
    let rawValue = undefined
    let called = false
    let customerLabel = null
    let error = null

    try {
      const result = labelFn(route.zip, zip => {
        called = true
        observedZip = zip
        rawValue = fixtureCarrier(zip)
        return rawValue
      })
      customerLabel = String(result)
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }

    const described = called
      ? describeCarrierValue(rawValue)
      : { rawText: 'not called', typeLabel: 'none', isFalsy: false, falsyText: 'n/a' }

    const matches = !error && customerLabel === route.expectedLabel
    const isFalsyZeroBug = !error && called && rawValue === 0 && customerLabel === 'Unavailable'

    let verdict = 'match'
    let branchNote = ''
    if (error) {
      verdict = 'error'
      branchNote = 'shippingLabel threw an error: ' + error
    } else if (!called) {
      verdict = 'mismatch'
      branchNote = 'shippingLabel did not call the carrier quote(zip) function.'
    } else if (isFalsyZeroBug) {
      verdict = 'falsy-zero'
      branchNote = 'Carrier returned 0 (number), not null. Because !0 is true in JavaScript, if (!cents) returned "Unavailable" before reaching if (cents === 0).'
    } else if (rawValue === 0 && customerLabel === 'Free') {
      verdict = 'match'
      branchNote = 'Carrier returned 0 (number). Narrowing the null guard let execution reach if (cents === 0) and show "Free".'
    } else if (rawValue === null && customerLabel === 'Unavailable') {
      verdict = 'match'
      branchNote = 'Carrier returned null (no route). The unavailable guard returned "Unavailable" as expected.'
    } else if (typeof rawValue === 'number' && rawValue > 0 && matches) {
      verdict = 'match'
      branchNote = `Carrier returned ${rawValue} (number, truthy). Neither early return ran, formatting "${customerLabel}".`
    } else {
      verdict = 'mismatch'
      branchNote = `Returned "${customerLabel}" for raw value ${described.rawText} (${described.typeLabel}); expected "${route.expectedLabel}".`
    }

    const entry = {
      seq: history.length + 1,
      routeId: route.id,
      zip: route.zip,
      name: route.name,
      zone: route.zone,
      called,
      observedZip,
      rawValue,
      rawText: described.rawText,
      typeLabel: described.typeLabel,
      isFalsy: described.isFalsy,
      falsyText: described.falsyText,
      customerLabel: error ? 'Error' : customerLabel,
      expectedLabel: route.expectedLabel,
      matches,
      isFalsyZeroBug,
      verdict,
      branchNote,
      error
    }

    latest = entry
    history.push(entry)
    byRoute.set(route.id, entry)
    return snapshot()
  }

  function checkAllRoutes() {
    for (const route of QUOTE_ROUTES) requestQuote(route.id)
    selectedRouteId = 'free'
    return snapshot()
  }

  function reset(nextFn) {
    if (nextFn !== undefined) {
      assertService(nextFn)
      labelFn = nextFn
    }
    latest = null
    history = []
    byRoute = new Map()
    return snapshot()
  }

  function snapshot() {
    const selectedRoute = ROUTES_BY_ID.get(selectedRouteId)
    const routeResults = QUOTE_ROUTES.map(route => ({
      route,
      entry: byRoute.get(route.id) ? { ...byRoute.get(route.id) } : null
    }))
    const checkedCount = byRoute.size
    const freeEntry = byRoute.get('free') || null
    const allMatched = checkedCount === QUOTE_ROUTES.length && routeResults.every(r => r.entry.matches)
    const hasDefect = routeResults.some(r => r.entry && !r.entry.matches)

    let status = 'idle'
    let summary = 'Select a destination and request a delivery quote to compare the customer label with the local fixture carrier.'
    if (latest) {
      if (latest.error) {
        status = 'error'
        summary = latest.branchNote
      } else if (latest.isFalsyZeroBug) {
        status = 'defect'
        summary = `Mismatch on ${latest.name} (${latest.zip}): customer sees "Unavailable", but fixtureCarrier returned 0 (number) — expected "Free".`
      } else if (!latest.matches) {
        status = 'mismatch'
        summary = `Mismatch on ${latest.name} (${latest.zip}): customer sees "${latest.customerLabel}", expected "${latest.expectedLabel}".`
      } else if (allMatched) {
        status = 'verified-all'
        summary = 'All 3 routes verified: paid ($5.00), free (0 → Free), and no route (null → Unavailable) all match.'
      } else if (hasDefect) {
        status = 'defect'
        summary = `${latest.name} (${latest.zip}) matches "${latest.customerLabel}", while another checked route still has a mismatch.`
      } else {
        status = 'verified'
        summary = `${latest.name} (${latest.zip}) matches "${latest.customerLabel}" for carrier value ${latest.rawText} (${latest.typeLabel}).`
      }
    }

    return {
      selectedRouteId,
      selectedRoute,
      latest: latest ? { ...latest } : null,
      history: history.map(e => ({ ...e })),
      routeResults,
      checkedCount,
      freeEntry: freeEntry ? { ...freeEntry } : null,
      allMatched,
      hasDefect,
      status,
      summary
    }
  }

  assertService(labelFn)
  return { selectRoute, requestQuote, checkAllRoutes, reset, snapshot }
}

export function evaluateFreeQuoteDiagnosis(choiceId, snap) {
  if (!choiceId) {
    return {
      state: 'invalid',
      headline: 'Choose an explanation before checking.',
      detail: 'Request a quote for Local Pickup Zone (33601) and inspect its raw carrier value and typeof.'
    }
  }
  const freeObs = snap?.freeEntry || null
  if (choiceId === 'falsy-zero') {
    if (freeObs) {
      return {
        state: 'correct',
        headline: 'Correct — !cents collapses 0 (number) and null into the same Unavailable branch.',
        detail: freeObs.matches
          ? 'Your reloaded service.mjs now separates 0 from null: ZIP 33601 returns 0 (number) and displays "Free", while ZIP 99950 returns null and stays "Unavailable".'
          : 'You observed fixtureCarrier("33601") return 0 (number), yet !0 evaluated to true and exited early with "Unavailable". Narrowing if (!cents) to if (cents === null) lets 0 reach "Free".'
      }
    }
    return {
      state: 'correct-unverified',
      headline: 'Right cause — now request Local Pickup Zone (33601) above to verify it live.',
      detail: 'Check the Carrier X-Ray for 33601 to see raw value 0 with typeof number alongside !cents === true.'
    }
  }
  if (choiceId === 'carrier-null') {
    return {
      state: 'incorrect',
      headline: 'Not quite — check the raw carrier value for Local Pickup Zone (33601).',
      detail: 'Remote Island (99950) returns null, but Local Pickup Zone (33601) returns 0 (typeof number). The bug is inside shippingLabel, not the carrier.'
    }
  }
  if (choiceId === 'string-zero') {
    return {
      state: 'incorrect',
      headline: 'Not quite — look at typeof in the Carrier X-Ray.',
      detail: 'fixtureCarrier("33601") returns numeric 0 (typeof number), not the string "0". Even before cents === 0 runs, the earlier if (!cents) branch exits.'
    }
  }
  return {
    state: 'incorrect',
    headline: 'Not quite — shippingLabel never reaches cents / 100 for 0.',
    detail: 'In JavaScript, 0 / 100 is 0 (no error). Execution stops earlier at if (!cents) because 0 is falsy.'
  }
}

export function renderQuoteSvg(entry) {
  const cyan = '#62dcea'
  const orange = '#ff986a'
  const mint = '#91e8b0'
  const paper = '#e9f4f6'
  const dim = '#9db3bb'

  if (!entry) {
    return `<svg viewBox="0 0 640 132" role="img" aria-label="Quote flow waiting for a destination request">`
      + `<rect x="16" y="34" width="174" height="68" fill="#122129" stroke="${cyan}"/>`
      + `<text x="103" y="58" fill="${dim}" font-size="11" text-anchor="middle">DESTINATION</text>`
      + `<text x="103" y="81" fill="${paper}" font-size="13" font-weight="bold" text-anchor="middle">Pick a route</text>`
      + `<path d="M196 68H226M219 62L226 68 219 74" fill="none" stroke="${cyan}" stroke-width="2"/>`
      + `<rect x="232" y="34" width="176" height="68" fill="#122129" stroke="#45616c" stroke-dasharray="4 3"/>`
      + `<text x="320" y="58" fill="${dim}" font-size="11" text-anchor="middle">FIXTURE CARRIER</text>`
      + `<text x="320" y="81" fill="${dim}" font-size="12" text-anchor="middle">500 · 0 · null</text>`
      + `<path d="M414 68H444M437 62L444 68 437 74" fill="none" stroke="#45616c" stroke-width="2"/>`
      + `<rect x="450" y="34" width="174" height="68" fill="#122129" stroke="#45616c" stroke-dasharray="4 3"/>`
      + `<text x="537" y="58" fill="${dim}" font-size="11" text-anchor="middle">CUSTOMER LABEL</text>`
      + `<text x="537" y="81" fill="${dim}" font-size="12" text-anchor="middle">Awaiting quote</text>`
      + `</svg>`
  }

  const outColor = entry.matches ? mint : orange
  const carrierColor = entry.isFalsyZeroBug ? orange : cyan
  const statusLine = entry.matches
    ? 'Matches expected'
    : entry.isFalsyZeroBug
      ? 'FALSY 0 TRAP (!0)'
      : 'Expected ' + entry.expectedLabel

  return `<svg viewBox="0 0 640 132" role="img" aria-label="Quote trace for ${esc(entry.zip)}: carrier returned ${esc(entry.rawText)} (${esc(entry.typeLabel)}), customer sees ${esc(entry.customerLabel)}">`
    + `<rect x="16" y="24" width="174" height="84" fill="#122129" stroke="${cyan}" stroke-width="1.5"/>`
    + `<text x="103" y="46" fill="${dim}" font-size="11" text-anchor="middle">DESTINATION</text>`
    + `<text x="103" y="69" fill="${paper}" font-size="15" font-weight="bold" text-anchor="middle">ZIP ${esc(entry.zip)}</text>`
    + `<text x="103" y="91" fill="${dim}" font-size="11" text-anchor="middle">${esc(entry.name)}</text>`
    + `<path d="M196 66H226M219 60L226 66 219 72" fill="none" stroke="${cyan}" stroke-width="2"/>`
    + `<rect x="232" y="24" width="176" height="84" fill="#172731" stroke="${carrierColor}" stroke-width="2"/>`
    + `<text x="320" y="46" fill="${dim}" font-size="11" text-anchor="middle">FIXTURE CARRIER</text>`
    + `<text x="320" y="69" fill="${paper}" font-size="15" font-weight="bold" text-anchor="middle">${esc(entry.rawText)}</text>`
    + `<text x="320" y="91" fill="${carrierColor}" font-size="11" text-anchor="middle">typeof: ${esc(entry.typeLabel)}</text>`
    + `<path d="M414 66H444M437 60L444 66 437 72" fill="none" stroke="${outColor}" stroke-width="2"/>`
    + `<rect x="450" y="24" width="174" height="84" fill="#122129" stroke="${outColor}" stroke-width="2"/>`
    + `<text x="537" y="46" fill="${dim}" font-size="11" text-anchor="middle">CUSTOMER LABEL</text>`
    + `<text x="537" y="69" fill="${outColor}" font-size="16" font-weight="bold" text-anchor="middle">${esc(entry.customerLabel)}</text>`
    + `<text x="537" y="91" fill="${outColor}" font-size="11" text-anchor="middle">${esc(statusLine)}</text>`
    + `</svg>`
}

export function quoteDesk(code) {
  const routeButtons = QUOTE_ROUTES.map((r, idx) => `
    <button type="button" id="quoteRoute-${r.id}" class="quoteRouteCard" data-route="${r.id}" aria-pressed="${idx === 0 ? 'true' : 'false'}">
      <span class="quoteRouteTop">
        <strong>${esc(r.name)}</strong>
        <span class="quoteZipPill">ZIP ${esc(r.zip)}</span>
      </span>
      <span class="quoteRouteSub">${esc(r.zone)} · ${esc(r.promise)}</span>
    </button>
  `).join('')

  return `<article class="quoteDesk">
 <div class="between">
  <p>Select a destination below and request a delivery quote from the live editable <code>docs/quotes/service.mjs</code> module.</p>
  <button type="button" id="reloadQuoteService">Reload service ↻</button>
 </div>
 <p id="quoteLoadStatus" class="quoteStatus" role="status" aria-live="polite">Loading docs/quotes/service.mjs…</p>

 <section class="quoteWorkbench" aria-labelledby="quoteAppHeading">
  <div class="quoteCustomerCard" aria-labelledby="quoteAppHeading">
   <div class="between">
    <h2 id="quoteAppHeading">1. Customer Delivery Quote</h2>
    <span class="quoteTag">LIVE SERVICE</span>
   </div>
   <p class="quoteCustomerSub">Choose where to deliver your parcel, then request a shipping quote.</p>

   <div class="quoteRouteList" role="group" aria-label="Delivery destinations">
    ${routeButtons}
   </div>

   <div class="quoteActions">
    <button type="button" id="requestQuoteBtn" class="quotePrimary">Request delivery quote</button>
    <button type="button" id="checkAllQuotesBtn" class="quoteSecondaryLight">Check all 3 routes</button>
    <button type="button" id="resetQuotesBtn" class="quoteGhostLight">Clear</button>
   </div>

   <div id="customerQuoteBox" class="customerQuoteResult" data-state="idle" role="status" aria-live="polite">
    <div class="between">
     <span id="customerDestText" class="customerQuoteMeta">Tampa Hub · ZIP 33602</span>
     <span id="customerBadge" class="customerStatePill">Ready</span>
    </div>
    <div class="customerPriceRow">
     <span class="customerPriceLabel">Delivery shown to customer</span>
     <strong id="customerLabelOut">—</strong>
    </div>
    <p id="customerExpectText" class="customerQuoteMeta">Expected for Tampa Hub: $5.00. Click Request delivery quote.</p>
   </div>
  </div>

  <div class="quoteXrayCard" aria-labelledby="quoteXrayHeading">
   <div class="between">
    <h2 id="quoteXrayHeading">2. Carrier &amp; Branch X-Ray</h2>
    <span class="predictRule">fixtureCarrier(zip) → shippingLabel()</span>
   </div>

   <div id="quoteTraceSvg" class="quoteTraceWrap" aria-label="Carrier value to customer label diagram"></div>

   <div id="quoteXrayPanel" class="quoteXrayMetrics" data-state="idle" role="status" aria-live="polite">
    <div class="quoteMetricGrid">
     <div class="quoteMetric">
      <span class="predictRule">Carrier return value</span>
      <strong id="xrayRawValue">—</strong>
     </div>
     <div class="quoteMetric">
      <span class="predictRule">JavaScript typeof</span>
      <strong id="xrayTypeValue">—</strong>
     </div>
     <div class="quoteMetric">
      <span class="predictRule">!cents (falsy check)</span>
      <strong id="xrayFalsyValue">—</strong>
     </div>
    </div>
    <p id="xrayBranchNote" class="predictDetail">Request a quote to inspect the exact value and type returned by the local fixture carrier.</p>
   </div>
  </div>
 </section>

 <section class="quoteLedger" aria-labelledby="quoteCompareHeading">
  <div class="between">
   <h2 id="quoteCompareHeading">3. Route Comparison &amp; Investigation</h2>
   <span id="quoteSummaryBadge" class="predictRule">0 / 3 routes checked</span>
  </div>
  <p id="quoteOverallSummary" class="quoteStatus" role="status" aria-live="polite">Select a destination and request a delivery quote to compare the customer label with the local fixture carrier.</p>

  <div class="compareTableWrap">
   <table class="compareTable">
    <thead>
     <tr>
      <th scope="col">Destination (ZIP)</th>
      <th scope="col">Carrier value &amp; type</th>
      <th scope="col">!cents</th>
      <th scope="col">Customer label</th>
      <th scope="col">Expected</th>
      <th scope="col">Status</th>
     </tr>
    </thead>
    <tbody id="quoteCompareRows">
     <tr><td colspan="6">Request a quote or click Check all 3 routes above.</td></tr>
    </tbody>
   </table>
  </div>

  <div class="quoteDiagnosis">
   <div class="challengeField">
    <label for="freeQuoteDiagnosisSelect">Investigate: why does Local Pickup Zone (<code>33601</code>) display <code>Unavailable</code> instead of <code>Free</code>?</label>
    <select id="freeQuoteDiagnosisSelect">
     <option value="">Choose your explanation…</option>
     ${FREE_QUOTE_DIAGNOSIS_OPTIONS.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}
    </select>
   </div>
   <div class="challengeActions">
    <button type="button" id="checkFreeQuoteDiagnosis" class="quotePrimary">Check explanation</button>
    <button type="button" id="resetFreeQuoteDiagnosis" class="dispatchGhost">Clear</button>
   </div>
   <div id="freeQuoteDiagnosisFeedback" class="challengeFeedback" data-state="idle" role="status" aria-live="polite">
    <p id="freeQuoteDiagnosisHeadline">Request Local Pickup Zone (33601), compare its carrier value with Remote Island (99950), then pick the cause.</p>
    <p id="freeQuoteDiagnosisDetail" class="predictDetail"></p>
   </div>
  </div>
 </section>

 <div class="storeSteps">
  <div>
   <h2>4. Edit and test in VS Code</h2>
   <p>Open <b>docs/quotes</b> in VS Code. Both this Quote desk and the <a href="./quotes/service.test.mjs" target="_blank" rel="noopener">Node starter test</a> import the same editable <a href="./quotes/service.mjs" target="_blank" rel="noopener">service.mjs</a> (see <a href="./quotes/README.md" target="_blank" rel="noopener">README.md</a>). Existing Lesson 05 exercises stay untouched.</p>
   ${code("Set-Location 'docs/quotes'\nnode --test service.test.mjs", true)}
   <p>Expect 1 passing test before editing: the starter only checks a paid <code>500</code>-cent quote, so it misses the falsy-zero defect.</p>
  </div>
  <div>
   <h2>5. Fix and reload live</h2>
   <p>Add assertions in <b>docs/quotes/service.test.mjs</b> for both <code>() => null</code> (<code>'Unavailable'</code>) and <code>() => 0</code> (<code>'Free'</code>) and run <code>node --test service.test.mjs</code> to see the zero-dollar case fail with <code>'Unavailable'</code>.</p>
   <p>Narrow <code>if (!cents)</code> to <code>if (cents === null)</code> in <b>docs/quotes/service.mjs</b>, rerun until green, then click <b>Reload service ↻</b> above and re-check all 3 routes.</p>
  </div>
 </div>
 <footer><a href="#lesson-5-2">← Practice</a><a href="#lesson-5-3">Review →</a></footer>
</article>`
}

async function defaultImportService(loc, reloadCount) {
  const url = new URL('./quotes/service.mjs', loc.href)
  url.searchParams.set('reload', String(reloadCount))
  const mod = await import(url.href)
  if (typeof mod?.shippingLabel !== 'function') {
    throw new TypeError('docs/quotes/service.mjs must export shippingLabel(zip, quote)')
  }
  return mod.shippingLabel
}

export function connectQuoteDesk({
  doc = document,
  loc = location,
  loadService = defaultImportService
} = {}) {
  const loadStatus = doc.getElementById('quoteLoadStatus')
  const reloadBtn = doc.getElementById('reloadQuoteService')
  const routeButtons = QUOTE_ROUTES.map(r => doc.getElementById('quoteRoute-' + r.id))
  const requestBtn = doc.getElementById('requestQuoteBtn')
  const checkAllBtn = doc.getElementById('checkAllQuotesBtn')
  const resetBtn = doc.getElementById('resetQuotesBtn')
  const customerBox = doc.getElementById('customerQuoteBox')
  const customerDestText = doc.getElementById('customerDestText')
  const customerBadge = doc.getElementById('customerBadge')
  const customerLabelOut = doc.getElementById('customerLabelOut')
  const customerExpectText = doc.getElementById('customerExpectText')
  const traceSvg = doc.getElementById('quoteTraceSvg')
  const xrayPanel = doc.getElementById('quoteXrayPanel')
  const xrayRawValue = doc.getElementById('xrayRawValue')
  const xrayTypeValue = doc.getElementById('xrayTypeValue')
  const xrayFalsyValue = doc.getElementById('xrayFalsyValue')
  const xrayBranchNote = doc.getElementById('xrayBranchNote')
  const summaryBadge = doc.getElementById('quoteSummaryBadge')
  const overallSummary = doc.getElementById('quoteOverallSummary')
  const compareRows = doc.getElementById('quoteCompareRows')
  const diagnosisSelect = doc.getElementById('freeQuoteDiagnosisSelect')
  const checkDiagnosisBtn = doc.getElementById('checkFreeQuoteDiagnosis')
  const resetDiagnosisBtn = doc.getElementById('resetFreeQuoteDiagnosis')
  const diagnosisFeedback = doc.getElementById('freeQuoteDiagnosisFeedback')
  const diagnosisHeadline = doc.getElementById('freeQuoteDiagnosisHeadline')
  const diagnosisDetail = doc.getElementById('freeQuoteDiagnosisDetail')

  const controls = [...routeButtons, requestBtn, checkAllBtn, resetBtn].filter(Boolean)
  let session = null
  let reloadCount = 0
  let diagnosisSubmitted = false

  function setDisabled(disabled) {
    for (const btn of controls) btn.disabled = disabled
  }

  function renderDiagnosis() {
    if (!diagnosisFeedback) return
    if (!diagnosisSubmitted) {
      diagnosisFeedback.dataset.state = 'idle'
      if (diagnosisHeadline) {
        diagnosisHeadline.textContent = 'Request Local Pickup Zone (33601), compare its carrier value with Remote Island (99950), then pick the cause.'
      }
      if (diagnosisDetail) diagnosisDetail.textContent = ''
      return
    }
    const res = evaluateFreeQuoteDiagnosis(diagnosisSelect?.value || '', session?.snapshot())
    diagnosisFeedback.dataset.state = res.state
    if (diagnosisHeadline) diagnosisHeadline.textContent = res.headline
    if (diagnosisDetail) diagnosisDetail.textContent = res.detail
  }

  function render(snap) {
    routeButtons.forEach((btn, idx) => {
      if (!btn || typeof btn.setAttribute !== 'function') return
      btn.setAttribute('aria-pressed', snap.selectedRouteId === QUOTE_ROUTES[idx].id ? 'true' : 'false')
    })

    const sel = snap.selectedRoute
    const shown = snap.latest && snap.latest.routeId === sel.id
      ? snap.latest
      : snap.routeResults.find(r => r.route.id === sel.id)?.entry || null

    if (customerDestText) customerDestText.textContent = `${sel.name} · ZIP ${sel.zip}`
    if (customerBox) {
      customerBox.dataset.state = !shown
        ? 'idle'
        : shown.error
          ? 'error'
          : shown.matches ? 'match' : 'defect'
    }
    if (customerBadge) {
      customerBadge.textContent = !shown
        ? 'Ready'
        : shown.error
          ? 'Error'
          : shown.matches ? 'Matches rule' : 'Mismatch'
    }
    if (customerLabelOut) {
      customerLabelOut.textContent = shown ? shown.customerLabel : '—'
    }
    if (customerExpectText) {
      customerExpectText.textContent = !shown
        ? `Expected for ${sel.name}: ${sel.expectedLabel}. Click Request delivery quote.`
        : shown.matches
          ? `Expected "${shown.expectedLabel}" — matches customer label.`
          : `Expected "${shown.expectedLabel}", but customer sees "${shown.customerLabel}".`
    }

    const inspectEntry = shown || snap.latest
    if (traceSvg) traceSvg.innerHTML = renderQuoteSvg(inspectEntry)
    if (xrayPanel) {
      xrayPanel.dataset.state = !inspectEntry
        ? 'idle'
        : inspectEntry.matches ? 'match' : 'defect'
    }
    if (xrayRawValue) xrayRawValue.textContent = inspectEntry ? inspectEntry.rawText : '—'
    if (xrayTypeValue) xrayTypeValue.textContent = inspectEntry ? inspectEntry.typeLabel : '—'
    if (xrayFalsyValue) {
      xrayFalsyValue.textContent = inspectEntry ? inspectEntry.falsyText : '—'
      xrayFalsyValue.className = inspectEntry?.isFalsyZeroBug ? 'miss' : ''
    }
    if (xrayBranchNote) {
      xrayBranchNote.textContent = inspectEntry
        ? inspectEntry.branchNote
        : 'Request a quote to inspect the exact value and type returned by the local fixture carrier.'
      xrayBranchNote.className = !inspectEntry
        ? 'predictDetail'
        : inspectEntry.matches ? 'match' : 'miss'
    }

    if (summaryBadge) summaryBadge.textContent = `${snap.checkedCount} / ${QUOTE_ROUTES.length} routes checked`
    if (overallSummary) {
      overallSummary.textContent = snap.summary
      overallSummary.className = snap.status === 'defect' || snap.status === 'mismatch' || snap.status === 'error'
        ? 'quoteStatus miss'
        : snap.status === 'verified' || snap.status === 'verified-all'
          ? 'quoteStatus match'
          : 'quoteStatus predictDetail'
    }

    if (compareRows) {
      compareRows.innerHTML = snap.routeResults.map(({ route, entry }) => {
        if (!entry) {
          return `<tr data-state="baseline"><th>${esc(route.name)} (${esc(route.zip)})</th><td>Not requested</td><td>—</td><td>—</td><td>${esc(route.expectedLabel)}</td><td>Not checked</td></tr>`
        }
        const rowState = entry.matches ? 'fixed' : 'mismatch'
        const statusLabel = entry.isFalsyZeroBug
          ? 'Defect: 0 treated as falsy'
          : entry.matches ? 'Matches' : 'Mismatch'
        return `<tr data-state="${rowState}"><th>${esc(route.name)} (${esc(route.zip)})</th><td><code>${esc(entry.rawText)}</code> · ${esc(entry.typeLabel)}</td><td>${esc(entry.falsyText)}</td><td><strong>${esc(entry.customerLabel)}</strong></td><td>${esc(entry.expectedLabel)}</td><td>${esc(statusLabel)}</td></tr>`
      }).join('')
    }

    if (diagnosisSubmitted) renderDiagnosis()
  }

  async function loadLiveService() {
    reloadCount += 1
    setDisabled(true)
    const keepRoute = session ? session.snapshot().selectedRouteId : 'paid'
    if (loc.protocol === 'file:') {
      session = createQuoteSession(starterShippingLabel)
      session.selectRoute(keepRoute)
      if (loadStatus) {
        loadStatus.textContent = 'Opened via file:// — using built-in starter copy. Serve over HTTP to load live VS Code edits to docs/quotes/service.mjs.'
        loadStatus.className = 'quoteStatus predictMismatch'
      }
      setDisabled(false)
      render(session.snapshot())
      return
    }
    if (loadStatus) {
      loadStatus.textContent = 'Loading docs/quotes/service.mjs…'
      loadStatus.className = 'quoteStatus predictDetail'
    }
    try {
      const fn = await loadService(loc, reloadCount)
      if (loadStatus && 'isConnected' in loadStatus && !loadStatus.isConnected) return
      session = createQuoteSession(fn)
      session.selectRoute(keepRoute)
      if (loadStatus) {
        loadStatus.textContent = `Loaded live docs/quotes/service.mjs (load #${reloadCount}) — ready for quotes.`
        loadStatus.className = 'quoteStatus match'
      }
      setDisabled(false)
      render(session.snapshot())
    } catch (err) {
      if (loadStatus && 'isConnected' in loadStatus && !loadStatus.isConnected) return
      session = null
      if (loadStatus) {
        loadStatus.textContent = 'Could not load docs/quotes/service.mjs: ' + (err instanceof Error ? err.message : String(err)) + '. Fix the file and click Reload service ↻.'
        loadStatus.className = 'quoteStatus miss'
      }
    }
  }

  routeButtons.forEach((btn, idx) => {
    if (btn) {
      btn.onclick = () => {
        if (session) render(session.selectRoute(QUOTE_ROUTES[idx].id))
      }
    }
  })
  if (requestBtn) requestBtn.onclick = () => { if (session) render(session.requestQuote()) }
  if (checkAllBtn) checkAllBtn.onclick = () => { if (session) render(session.checkAllRoutes()) }
  if (resetBtn) resetBtn.onclick = () => { if (session) render(session.reset()) }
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
  if (reloadBtn) reloadBtn.onclick = () => { loadLiveService() }

  return loadLiveService()
}
