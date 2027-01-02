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

export const WRONG_DESTINATION_ZIP = '90210'
export const OUTAGE_ERROR_MESSAGE = 'Carrier timeout (503): quote service unreachable'

export const STUB_PRESETS = Object.freeze([
  Object.freeze({ id: 'paid-500', label: '500 ($5.00)', value: 500, expectedLabel: '$5.00' }),
  Object.freeze({ id: 'free-0', label: '0 (Free)', value: 0, expectedLabel: 'Free' }),
  Object.freeze({ id: 'none-null', label: 'null (Unavailable)', value: null, expectedLabel: 'Unavailable' }),
  Object.freeze({ id: 'custom-1250', label: '1250 ($12.50)', value: 1250, expectedLabel: '$12.50' })
])

const ROUTES_BY_ID = new Map(QUOTE_ROUTES.map(r => [r.id, r]))
const ROUTES_BY_ZIP = new Map(QUOTE_ROUTES.map(r => [r.zip, r]))
const STUB_PRESETS_BY_ID = new Map(STUB_PRESETS.map(p => [p.id, p]))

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

export const SPY_DIAGNOSIS_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'stub-ignores-zip',
    label: 'The stub returns a fixed value (500) regardless of ZIP, so only a spy inspecting the call argument catches that 90210 was sent instead of the requested ZIP'
  }),
  Object.freeze({
    id: 'stub-checks-zip',
    label: 'A stub automatically verifies the ZIP argument and throws an error when the wrong destination is sent'
  }),
  Object.freeze({
    id: 'price-proves-zip',
    label: 'When the displayed price ($5.00) matches the expected label, the carrier must have received the customer ZIP'
  }),
  Object.freeze({
    id: 'spy-changes-price',
    label: 'The spy overrode the carrier return value to 500 and hid the wrong destination from shippingLabel'
  })
])

export const OUTAGE_DIAGNOSIS_OPTIONS = Object.freeze([
  Object.freeze({
    id: 'transport-vs-null',
    label: 'A thrown error is a transport failure (clear stale price and allow retry), whereas null is a valid carrier answer meaning no route ("Unavailable")'
  }),
  Object.freeze({
    id: 'show-unavailable',
    label: 'A carrier outage should display "Unavailable" just like null so the customer assumes the ZIP is outside the delivery area'
  }),
  Object.freeze({
    id: 'keep-stale-price',
    label: 'Keep showing the previous "$5.00" quote during an outage so checkout never looks blank'
  }),
  Object.freeze({
    id: 'retry-uses-cache',
    label: 'Retrying after an outage returns the cached price without calling the carrier again'
  })
])

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

export function fixtureCarrier(zip) {
  const route = ROUTES_BY_ZIP.get(String(zip))
  return route ? route.carrierCents : null
}

export function expectedLabelForCarrierValue(value) {
  if (value === null || value === undefined) return 'Unavailable'
  if (value === 0) return 'Free'
  if (typeof value === 'number') return '$' + (value / 100).toFixed(2)
  return String(value)
}

export function createQuoteSpy(provider) {
  const calls = []
  function fn(...args) {
    const zip = args[0]
    try {
      const returned = provider(...args)
      calls.push({
        seq: calls.length + 1,
        zip,
        args: [...args],
        outcome: 'returned',
        returned,
        error: null
      })
      return returned
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err)
      calls.push({
        seq: calls.length + 1,
        zip,
        args: [...args],
        outcome: 'threw',
        returned: undefined,
        error
      })
      throw err
    }
  }
  return {
    fn,
    calls,
    clear() {
      calls.length = 0
    }
  }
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
  let providerMode = 'fixture'
  let stubPresetId = 'paid-500'
  let workflowMode = 'normal'
  let outageState = 'idle'
  let outageRouteId = null
  let outageClearedPrice = null
  let latest = null
  let history = []
  let spyLog = []
  let byRoute = new Map()

  function assertService(fn) {
    if (typeof fn !== 'function') {
      throw new TypeError('docs/quotes/service.mjs must export shippingLabel(zip, quote)')
    }
  }

  function isNormalService() {
    return providerMode === 'fixture' && workflowMode === 'normal' && outageState === 'idle'
  }

  function selectRoute(routeId) {
    if (!ROUTES_BY_ID.has(routeId)) throw new RangeError('Unknown quote route: ' + routeId)
    selectedRouteId = routeId
    return snapshot()
  }

  function setProviderMode(mode) {
    if (mode !== 'fixture' && mode !== 'stub' && mode !== 'outage') {
      throw new RangeError('Unknown provider mode: ' + mode)
    }
    providerMode = mode
    if (mode === 'outage') {
      workflowMode = 'normal'
    } else if (mode === 'fixture') {
      outageState = 'idle'
      outageRouteId = null
      outageClearedPrice = null
    }
    return snapshot()
  }

  function setStubPreset(presetId) {
    if (!STUB_PRESETS_BY_ID.has(presetId)) throw new RangeError('Unknown stub preset: ' + presetId)
    stubPresetId = presetId
    providerMode = 'stub'
    outageState = 'idle'
    outageRouteId = null
    outageClearedPrice = null
    return snapshot()
  }

  function setWorkflowMode(mode) {
    if (mode !== 'normal' && mode !== 'wrong-zip') throw new RangeError('Unknown workflow mode: ' + mode)
    workflowMode = mode
    if (mode === 'wrong-zip' && providerMode === 'outage') {
      providerMode = 'fixture'
      outageState = 'idle'
      outageRouteId = null
      outageClearedPrice = null
    }
    return snapshot()
  }

  function restoreNormalService() {
    providerMode = 'fixture'
    workflowMode = 'normal'
    outageState = 'idle'
    outageRouteId = null
    outageClearedPrice = null
    latest = byRoute.get(selectedRouteId) || null
    return snapshot()
  }

  function clearSpyLog() {
    spyLog = []
    return snapshot()
  }

  function requestQuote(routeId = selectedRouteId, opts = {}) {
    const route = ROUTES_BY_ID.get(routeId)
    if (!route) throw new RangeError('Unknown quote route: ' + routeId)
    selectedRouteId = route.id

    const stubPreset = STUB_PRESETS_BY_ID.get(stubPresetId)
    const activeProviderMode = providerMode
    const activeWorkflowMode = workflowMode
    const isRetry = Boolean(opts.isRetry)

    const priorRouteEntry = byRoute.get(route.id) || null
    const priorShown = latest && latest.routeId === route.id && !latest.carrierOutage && !latest.error && latest.customerLabel && latest.customerLabel !== '—'
      ? latest.customerLabel
      : (priorRouteEntry && !priorRouteEntry.carrierOutage && !priorRouteEntry.error ? priorRouteEntry.customerLabel : null)

    const providerFn = activeProviderMode === 'outage'
      ? () => { throw new Error(OUTAGE_ERROR_MESSAGE) }
      : activeProviderMode === 'stub'
        ? () => stubPreset.value
        : fixtureCarrier
    const providerLabel = activeProviderMode === 'outage'
      ? 'Outage carrier (throws)'
      : activeProviderMode === 'stub'
        ? `Stub (${stubPreset.value === null ? 'null' : stubPreset.value})`
        : isRetry ? 'Fixture carrier (retry)' : 'Fixture carrier'
    const sentZip = activeWorkflowMode === 'wrong-zip' ? WRONG_DESTINATION_ZIP : route.zip

    const spy = createQuoteSpy(providerFn)
    let customerLabel = null
    let error = null

    try {
      const result = labelFn(sentZip, spy.fn)
      customerLabel = String(result)
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    }

    const called = spy.calls.length > 0
    const lastCall = called ? spy.calls[spy.calls.length - 1] : null
    const observedZip = lastCall ? lastCall.zip : null
    const carrierThrew = Boolean(lastCall && lastCall.outcome === 'threw')
    const carrierOutage = Boolean(carrierThrew && error)
    const rawValue = lastCall && !carrierThrew ? lastCall.returned : undefined

    const described = carrierThrew
      ? {
          rawText: 'THREW: ' + lastCall.error,
          typeLabel: 'exception (Error)',
          isFalsy: false,
          falsyText: 'not reached (threw)'
        }
      : called
        ? describeCarrierValue(rawValue)
        : { rawText: 'not called', typeLabel: 'none', isFalsy: false, falsyText: 'n/a' }

    const expectedLabel = activeProviderMode === 'stub'
      ? expectedLabelForCarrierValue(stubPreset.value)
      : route.expectedLabel

    const priceMatches = !error && !carrierOutage && customerLabel === expectedLabel
    const zipMatches = called && String(observedZip) === route.zip
    const wrongZipDetected = called && !zipMatches
    const wrongZipWithMatchingPrice = priceMatches && wrongZipDetected
    const matches = priceMatches && zipMatches
    const isFalsyZeroBug = !error && !carrierOutage && called && rawValue === 0 && customerLabel === 'Unavailable'
    const isRetryRecovered = isRetry && !error && !carrierOutage && matches
    const clearedStaleLabel = carrierOutage
      ? (opts.clearedStaleLabel !== undefined ? opts.clearedStaleLabel : priorShown)
      : null
    const priceCleared = carrierOutage
    const failureKind = carrierOutage
      ? 'transport-failure'
      : (called && !carrierThrew && rawValue === null ? 'no-route' : error ? 'service-error' : 'quote')

    let verdict = 'match'
    let branchNote = ''
    if (carrierOutage) {
      verdict = 'outage'
      const staleNote = clearedStaleLabel
        ? `Stale customer price "${clearedStaleLabel}" was cleared to "—". `
        : 'Customer price is cleared to "—". '
      branchNote = `Local carrier threw "${error}" for ZIP "${observedZip}" during shippingLabel(). ${staleNote}Unlike null (no route → "Unavailable"), a thrown error is a transport failure — retry the quote when the carrier recovers.`
      outageState = 'failed'
      outageRouteId = route.id
      outageClearedPrice = clearedStaleLabel
    } else if (error) {
      verdict = 'error'
      branchNote = 'shippingLabel threw an error: ' + error
    } else if (!called) {
      verdict = 'not-called'
      branchNote = 'Spy recorded 0 calls: shippingLabel did not call the carrier quote(zip) function.'
    } else if (wrongZipWithMatchingPrice) {
      verdict = 'wrong-zip-price-match'
      branchNote = `Displayed price "${customerLabel}" matches expected "${expectedLabel}", but the spy caught quote("${observedZip}") instead of requested ZIP "${route.zip}". ${activeProviderMode === 'stub' ? `The stub returned ${described.rawText} regardless of ZIP, so price alone hid the wrong destination.` : `Fixture returned ${described.rawText} for "${observedZip}", masking the wrong destination.`}`
    } else if (isFalsyZeroBug) {
      verdict = 'falsy-zero'
      branchNote = (isRetry
        ? `Retry reached the carrier for ZIP "${observedZip}" (outage cleared), but `
        : wrongZipDetected
          ? `Spy caught wrong ZIP "${observedZip}" (expected "${route.zip}"). `
          : '')
        + 'Carrier returned 0 (number), not null. Because !0 is true in JavaScript, if (!cents) returned "Unavailable" before reaching if (cents === 0).'
      if (isRetry) outageState = 'recovered'
    } else if (wrongZipDetected) {
      verdict = 'wrong-zip'
      branchNote = `Spy caught wrong ZIP "${observedZip}" (expected "${route.zip}"). ${providerLabel} returned ${described.rawText} (${described.typeLabel}) and customer saw "${customerLabel}" instead of "${expectedLabel}".`
    } else if (isRetryRecovered) {
      verdict = 'retry-recovered'
      outageState = 'recovered'
      branchNote = `Retry succeeded for ZIP "${observedZip}": ${providerLabel} returned ${described.rawText} (${described.typeLabel}) and customer now sees fresh "${customerLabel}" after the earlier outage.`
    } else if (rawValue === 0 && customerLabel === 'Free') {
      verdict = 'match'
      branchNote = `${providerLabel} received ZIP "${observedZip}" and returned 0 (number). Narrowing the null guard let execution reach if (cents === 0) and show "Free".`
    } else if (rawValue === null && customerLabel === 'Unavailable') {
      verdict = 'match'
      branchNote = `${providerLabel} received ZIP "${observedZip}" and returned null (no route). The unavailable guard returned "Unavailable" as expected.`
    } else if (typeof rawValue === 'number' && rawValue > 0 && matches) {
      verdict = 'match'
      branchNote = `${providerLabel} received ZIP "${observedZip}" and returned ${rawValue} (number, truthy). Neither early return ran, formatting "${customerLabel}".`
    } else {
      verdict = 'mismatch'
      branchNote = `Returned "${customerLabel}" for raw value ${described.rawText} (${described.typeLabel}); expected "${expectedLabel}".`
      if (isRetry) outageState = 'recovered'
    }

    const requestSeq = history.length + 1
    const displayedLabel = carrierOutage ? '—' : (error ? 'Error' : customerLabel)
    const entry = {
      seq: requestSeq,
      routeId: route.id,
      zip: route.zip,
      requestedZip: route.zip,
      sentZip,
      name: route.name,
      zone: route.zone,
      providerMode: activeProviderMode,
      providerLabel,
      stubPresetId: activeProviderMode === 'stub' ? stubPreset.id : null,
      workflowMode: activeWorkflowMode,
      called,
      callCount: spy.calls.length,
      calls: spy.calls.map(c => ({ ...c, args: [...c.args] })),
      observedZip,
      carrierThrew,
      carrierOutage,
      failureKind,
      priceCleared,
      clearedStaleLabel,
      isRetry,
      isRetryRecovered,
      rawValue,
      rawText: described.rawText,
      typeLabel: described.typeLabel,
      isFalsy: described.isFalsy,
      falsyText: described.falsyText,
      customerLabel: displayedLabel,
      expectedLabel,
      priceMatches,
      zipMatches,
      wrongZipDetected,
      wrongZipWithMatchingPrice,
      matches,
      isFalsyZeroBug,
      verdict,
      branchNote,
      error
    }

    if (spy.calls.length > 0) {
      for (const call of spy.calls) {
        const callThrew = call.outcome === 'threw'
        const callDescribed = callThrew
          ? { rawText: 'THREW: ' + call.error, typeLabel: 'exception (Error)' }
          : describeCarrierValue(call.returned)
        const callZipMatches = String(call.zip) === route.zip
        const callWrongZipPriceMatch = priceMatches && !callZipMatches
        spyLog.push({
          callSeq: spyLog.length + 1,
          requestSeq,
          routeId: route.id,
          routeName: route.name,
          requestedZip: route.zip,
          actualZip: call.zip,
          called: true,
          outcome: call.outcome,
          error: call.error,
          isRetry,
          clearedStaleLabel: callThrew ? clearedStaleLabel : null,
          failureKind: callThrew ? 'transport-failure' : (call.returned === null ? 'no-route' : 'quote'),
          zipMatches: callZipMatches,
          providerMode: activeProviderMode,
          providerLabel,
          workflowMode: activeWorkflowMode,
          rawValue: call.returned,
          rawText: callDescribed.rawText,
          typeLabel: callDescribed.typeLabel,
          customerLabel: entry.customerLabel,
          expectedLabel,
          priceMatches,
          wrongZipWithMatchingPrice: callWrongZipPriceMatch,
          verdict: callThrew
            ? 'outage'
            : error
              ? 'error'
              : isRetryRecovered && callZipMatches
                ? 'retry-recovered'
                : callWrongZipPriceMatch
                  ? 'wrong-zip-price-match'
                  : !callZipMatches
                    ? 'wrong-zip'
                    : priceMatches ? 'match' : 'mismatch'
        })
      }
    } else {
      spyLog.push({
        callSeq: spyLog.length + 1,
        requestSeq,
        routeId: route.id,
        routeName: route.name,
        requestedZip: route.zip,
        actualZip: null,
        called: false,
        outcome: 'not-called',
        error,
        isRetry,
        clearedStaleLabel: null,
        failureKind,
        zipMatches: false,
        providerMode: activeProviderMode,
        providerLabel,
        workflowMode: activeWorkflowMode,
        rawValue: undefined,
        rawText: 'not called',
        typeLabel: 'none',
        customerLabel: entry.customerLabel,
        expectedLabel,
        priceMatches,
        wrongZipWithMatchingPrice: false,
        verdict: error ? 'error' : 'not-called'
      })
    }

    latest = entry
    history.push(entry)
    if (activeProviderMode === 'fixture' && activeWorkflowMode === 'normal') {
      byRoute.set(route.id, entry)
    }
    return snapshot()
  }

  function runWrongDestinationCase(routeId = 'free') {
    if (!ROUTES_BY_ID.has(routeId)) throw new RangeError('Unknown quote route: ' + routeId)
    selectedRouteId = routeId
    providerMode = 'stub'
    stubPresetId = 'paid-500'
    workflowMode = 'wrong-zip'
    outageState = 'idle'
    outageRouteId = null
    outageClearedPrice = null
    return requestQuote(routeId)
  }

  function runOutageCase(routeId) {
    const targetId = routeId || (selectedRouteId === 'none' ? 'paid' : selectedRouteId)
    if (!ROUTES_BY_ID.has(targetId)) throw new RangeError('Unknown quote route: ' + targetId)
    selectedRouteId = targetId
    workflowMode = 'normal'

    const hasPriorSuccess = Boolean(
      latest &&
      latest.routeId === targetId &&
      !latest.carrierOutage &&
      !latest.error &&
      latest.rawValue !== null &&
      latest.customerLabel &&
      latest.customerLabel !== '—'
    )
    if (!hasPriorSuccess) {
      providerMode = 'fixture'
      outageState = 'idle'
      requestQuote(targetId)
    }
    const staleLabel = latest ? latest.customerLabel : null
    providerMode = 'outage'
    return requestQuote(targetId, { clearedStaleLabel: staleLabel })
  }

  function retryOutageQuote() {
    const targetId = outageRouteId || selectedRouteId
    selectedRouteId = targetId
    providerMode = 'fixture'
    workflowMode = 'normal'
    return requestQuote(targetId, { isRetry: true })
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
    spyLog = []
    byRoute = new Map()
    outageState = 'idle'
    outageRouteId = null
    outageClearedPrice = null
    return snapshot()
  }

  function snapshot() {
    const selectedRoute = ROUTES_BY_ID.get(selectedRouteId)
    const stubPreset = STUB_PRESETS_BY_ID.get(stubPresetId)
    const routeResults = QUOTE_ROUTES.map(route => ({
      route,
      entry: byRoute.get(route.id) ? { ...byRoute.get(route.id) } : null
    }))
    const checkedCount = byRoute.size
    const freeEntry = byRoute.get('free') || null
    const allMatched = checkedCount === QUOTE_ROUTES.length && routeResults.every(r => r.entry.matches)
    const hasDefect = routeResults.some(r => r.entry && !r.entry.matches)
    const wrongZipCount = spyLog.filter(c => c.called && !c.zipMatches).length
    const wrongZipMatchedPriceCount = spyLog.filter(c => c.wrongZipWithMatchingPrice).length
    const outageFailedCallCount = spyLog.filter(c => c.outcome === 'threw').length
    const outageRecoveredCallCount = spyLog.filter(c => c.isRetry && c.outcome === 'returned' && c.zipMatches).length
    const noRouteCallCount = spyLog.filter(c => c.outcome === 'returned' && c.rawValue === null).length

    let status = 'idle'
    let summary = 'Select a destination and request a delivery quote to compare the customer label with the local fixture carrier.'
    if (latest) {
      if (latest.carrierOutage) {
        status = 'outage'
        summary = latest.branchNote
      } else if (latest.error) {
        status = 'error'
        summary = latest.branchNote
      } else if (latest.wrongZipWithMatchingPrice) {
        status = 'wrong-zip-price-match'
        summary = `Displayed price "${latest.customerLabel}" matches expected "${latest.expectedLabel}", but the spy caught wrong ZIP "${latest.observedZip}" instead of "${latest.requestedZip}".`
      } else if (latest.isFalsyZeroBug) {
        status = 'defect'
        summary = `Mismatch on ${latest.name} (${latest.zip}): customer sees "Unavailable", but ${latest.providerLabel} returned 0 (number) — expected "Free".`
      } else if (latest.wrongZipDetected) {
        status = 'wrong-zip'
        summary = `Spy caught wrong ZIP "${latest.observedZip}" for ${latest.name} (requested "${latest.requestedZip}").`
      } else if (latest.isRetryRecovered) {
        status = 'retry-recovered'
        summary = `Retry succeeded for ${latest.name} (${latest.zip}): customer sees fresh "${latest.customerLabel}" after earlier carrier outage (spy recorded both failed and successful calls).`
      } else if (!latest.matches) {
        status = 'mismatch'
        summary = `Mismatch on ${latest.name} (${latest.zip}): customer sees "${latest.customerLabel}", expected "${latest.expectedLabel}".`
      } else if (isNormalService() && allMatched) {
        status = 'verified-all'
        summary = 'All 3 routes verified: paid ($5.00), free (0 → Free), and no route (null → Unavailable) all match.'
      } else if (isNormalService() && hasDefect) {
        status = 'defect'
        summary = `${latest.name} (${latest.zip}) matches "${latest.customerLabel}", while another checked route still has a mismatch.`
      } else {
        status = 'verified'
        summary = `${latest.name} (${latest.zip}) matches "${latest.customerLabel}" via ${latest.providerLabel} (returned ${latest.rawText}, spy saw ZIP ${latest.observedZip}).`
      }
    }

    return {
      selectedRouteId,
      selectedRoute,
      providerMode,
      stubPresetId,
      stubPreset,
      workflowMode,
      outageState,
      outageRouteId,
      outageClearedPrice,
      isNormalService: isNormalService(),
      latest: latest ? { ...latest } : null,
      history: history.map(e => ({ ...e })),
      spyLog: spyLog.map(c => ({ ...c })),
      spyCallCount: spyLog.length,
      wrongZipCount,
      wrongZipMatchedPriceCount,
      outageFailedCallCount,
      outageRecoveredCallCount,
      noRouteCallCount,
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
  return {
    selectRoute,
    setProviderMode,
    setStubPreset,
    setWorkflowMode,
    runWrongDestinationCase,
    runOutageCase,
    retryOutageQuote,
    restoreNormalService,
    clearSpyLog,
    requestQuote,
    checkAllRoutes,
    reset,
    snapshot
  }
}

export function evaluateFreeQuoteDiagnosis(choiceId, snap) {
  if (!choiceId) {
    return {
      state: 'invalid',
      headline: 'Choose an explanation before checking.',
      detail: 'Request a quote for Local Pickup Zone (33601) in normal fixture mode and inspect its raw carrier value and typeof.'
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
      headline: 'Right cause — now request Local Pickup Zone (33601) in normal fixture mode to verify it live.',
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

export function evaluateSpyDiagnosis(choiceId, snap) {
  if (!choiceId) {
    return {
      state: 'invalid',
      headline: 'Choose an explanation before checking.',
      detail: 'Run the wrong-destination investigation with the controllable stub and inspect the Call Spy log first.'
    }
  }
  const observed = (snap?.wrongZipMatchedPriceCount || 0) > 0
  if (choiceId === 'stub-ignores-zip') {
    if (observed) {
      return {
        state: 'correct',
        headline: 'Correct — a stub controls the return value, while a spy observes the actual ZIP argument.',
        detail: 'Because the stub always returned 500, shippingLabel formatted "$5.00" and passed the price check. Only the spy recording quote("90210") exposed that the wrong destination was sent.'
      }
    }
    return {
      state: 'correct-unverified',
      headline: 'Right distinction — now click Run wrong-destination case above to see it live in the Call Spy.',
      detail: 'Watch the customer label show "$5.00" (matching the stub) while the spy flags actual argument "90210" instead of "33601".'
    }
  }
  if (choiceId === 'stub-checks-zip') {
    return {
      state: 'incorrect',
      headline: 'Not quite — a stub only controls what the dependency returns.',
      detail: 'A simple stub like () => 500 ignores its arguments and returns 500 for any ZIP. Recording and checking arguments is the spy\'s job.'
    }
  }
  if (choiceId === 'price-proves-zip') {
    return {
      state: 'incorrect',
      headline: 'Not quite — matching output does not prove the right input was sent.',
      detail: 'With a stub returning 500, both quote("33601") and quote("90210") produce "$5.00". You must inspect the spy\'s recorded ZIP argument to detect the wrong destination.'
    }
  }
  return {
    state: 'incorrect',
    headline: 'Not quite — a spy observes calls without changing what the provider returns.',
    detail: 'The controllable stub supplied 500; the spy only wrapped it to record the actual ZIP argument ("90210") and returned value (500).'
  }
}

export function evaluateOutageDiagnosis(choiceId, snap) {
  if (!choiceId) {
    return {
      state: 'invalid',
      headline: 'Choose an explanation before checking.',
      detail: 'Reproduce a carrier outage after a quote, retry it, and compare the thrown failure with Remote Island (99950) returning null.'
    }
  }
  const observedOutage = (snap?.outageFailedCallCount || 0) > 0
  const observedRetry = (snap?.outageRecoveredCallCount || 0) > 0
  if (choiceId === 'transport-vs-null') {
    if (observedOutage && observedRetry) {
      return {
        state: 'correct',
        headline: 'Correct — a thrown error is a retryable transport failure with no valid price, while null is a valid "no route" answer.',
        detail: 'Clearing the stale price prevented showing an old quote during the outage, the spy recorded both the thrown lookup and the successful retry for the same ZIP, and Remote Island (99950) remains a distinct null no-route response ("Unavailable").'
      }
    }
    if (observedOutage) {
      return {
        state: 'correct-unverified',
        headline: 'Right distinction — now click Retry quote to verify recovery for the requested ZIP in the Call Spy.',
        detail: 'You observed the local carrier throw and clear the stale price. Click Retry quote next so the spy logs both the failed call and the successful retry.'
      }
    }
    return {
      state: 'correct-unverified',
      headline: 'Right distinction — now click Reproduce outage after quote and then Retry quote to verify both calls live.',
      detail: 'Watch the prior price clear to "—" on the thrown error (distinct from "Unavailable"), then recover on retry for the requested ZIP.'
    }
  }
  if (choiceId === 'show-unavailable') {
    return {
      state: 'incorrect',
      headline: 'Not quite — showing "Unavailable" confuses a temporary outage with an unsupported ZIP.',
      detail: 'Remote Island (99950) returns null because no carrier route exists. A thrown error means the carrier failed to answer right now, so the UI must clear any stale price and offer a retry.'
    }
  }
  if (choiceId === 'keep-stale-price') {
    return {
      state: 'incorrect',
      headline: 'Not quite — keeping a stale price hides the failed lookup from the customer.',
      detail: 'Once the carrier throws, the previous "$5.00" quote cannot be trusted. Clear the displayed price to "—" until a retry succeeds.'
    }
  }
  return {
    state: 'incorrect',
    headline: 'Not quite — check the Call Spy rows after clicking Retry quote.',
    detail: 'Retrying runs the real service workflow again and logs a fresh successful carrier call for the requested ZIP after the earlier thrown call.'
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
  const carrierColor = entry.carrierOutage || entry.isFalsyZeroBug || entry.wrongZipDetected
    ? orange
    : entry.isRetryRecovered ? mint : cyan
  const arrow1Color = entry.wrongZipDetected ? orange : entry.isRetryRecovered ? mint : cyan
  const providerHeading = entry.carrierOutage
    ? 'OUTAGE CARRIER + SPY'
    : entry.isRetryRecovered
      ? 'RETRY CARRIER + SPY'
      : entry.providerMode === 'stub' ? 'STUB CARRIER + SPY' : 'FIXTURE CARRIER'
  const carrierValueLine = entry.carrierOutage ? 'THREW ERROR' : entry.rawText
  const carrierSubline = entry.carrierOutage
    ? `spy zip: ${entry.observedZip} · threw`
    : entry.wrongZipDetected
      ? `SPY ARG: "${entry.observedZip}" (!= ${entry.zip})`
      : entry.isRetryRecovered
        ? `spy zip: ${entry.observedZip} · retry ok`
        : entry.providerMode === 'stub'
          ? `spy zip: ${entry.observedZip} · ${entry.typeLabel}`
          : `typeof: ${entry.typeLabel}`
  const customerValueLine = entry.carrierOutage ? '— (cleared)' : entry.customerLabel
  const statusLine = entry.carrierOutage
    ? 'TRANSPORT FAILURE'
    : entry.isRetryRecovered
      ? 'RECOVERED ON RETRY'
      : entry.matches
        ? 'Matches expected'
        : entry.wrongZipWithMatchingPrice
          ? 'PRICE OK · WRONG ZIP!'
          : entry.isFalsyZeroBug
            ? 'FALSY 0 TRAP (!0)'
            : entry.wrongZipDetected
              ? 'WRONG ZIP SENT'
              : 'Expected ' + entry.expectedLabel

  return `<svg viewBox="0 0 640 132" role="img" aria-label="Quote trace for ${esc(entry.zip)}: spy observed ZIP ${esc(entry.observedZip ?? 'none')}, carrier ${entry.carrierOutage ? 'threw error' : 'returned ' + esc(entry.rawText) + ' (' + esc(entry.typeLabel) + ')'}, customer sees ${esc(customerValueLine)}">`
    + `<rect x="16" y="24" width="174" height="84" fill="#122129" stroke="${cyan}" stroke-width="1.5"/>`
    + `<text x="103" y="46" fill="${dim}" font-size="11" text-anchor="middle">DESTINATION</text>`
    + `<text x="103" y="69" fill="${paper}" font-size="15" font-weight="bold" text-anchor="middle">ZIP ${esc(entry.zip)}</text>`
    + `<text x="103" y="91" fill="${dim}" font-size="11" text-anchor="middle">${esc(entry.name)}</text>`
    + `<path d="M196 66H226M219 60L226 66 219 72" fill="none" stroke="${arrow1Color}" stroke-width="2"/>`
    + `<rect x="232" y="24" width="176" height="84" fill="#172731" stroke="${carrierColor}" stroke-width="2"/>`
    + `<text x="320" y="46" fill="${dim}" font-size="11" text-anchor="middle">${esc(providerHeading)}</text>`
    + `<text x="320" y="69" fill="${paper}" font-size="15" font-weight="bold" text-anchor="middle">${esc(carrierValueLine)}</text>`
    + `<text x="320" y="91" fill="${carrierColor}" font-size="11" text-anchor="middle">${esc(carrierSubline)}</text>`
    + `<path d="M414 66H444M437 60L444 66 437 72" fill="none" stroke="${outColor}" stroke-width="2"/>`
    + `<rect x="450" y="24" width="174" height="84" fill="#122129" stroke="${outColor}" stroke-width="2"/>`
    + `<text x="537" y="46" fill="${dim}" font-size="11" text-anchor="middle">CUSTOMER LABEL</text>`
    + `<text x="537" y="69" fill="${outColor}" font-size="16" font-weight="bold" text-anchor="middle">${esc(customerValueLine)}</text>`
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

  const stubButtons = STUB_PRESETS.map((p, idx) => `
    <button type="button" id="stubPreset-${p.id}" class="dispatchToggle" data-preset="${p.id}" aria-pressed="${idx === 0 ? 'true' : 'false'}">${esc(p.label)}</button>
  `).join('')

  return `<article class="quoteDesk">
 <div class="between">
  <p>Select a destination below and request a delivery quote from the live editable <code>docs/quotes/service.mjs</code> module.</p>
  <button type="button" id="reloadQuoteService">Reload service ↻</button>
 </div>
 <p id="quoteLoadStatus" class="quoteStatus" role="status" aria-live="polite">Loading docs/quotes/service.mjs…</p>

 <div id="quoteModeBanner" class="quoteModeBanner" data-mode="normal" role="status" aria-live="polite">
  <span id="quoteModeText">Mode: Normal service · Fixture carrier (real docs/quotes/service.mjs)</span>
  <button type="button" id="restoreNormalServiceBtn" class="dispatchSecondary" disabled>Normal service active</button>
 </div>

 <section class="quoteWorkbench" aria-labelledby="quoteAppHeading">
  <div class="quoteCustomerCard" aria-labelledby="quoteAppHeading">
   <div class="between">
    <h2 id="quoteAppHeading">1. Customer Delivery Quote</h2>
    <span id="quoteServiceTag" class="quoteTag" data-mode="normal">LIVE SERVICE</span>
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
    <div id="customerRetryRow" class="customerRetryRow" hidden>
     <button type="button" id="customerRetryBtn" class="quotePrimary">Retry quote</button>
    </div>
   </div>
  </div>

  <div class="quoteXrayCard" aria-labelledby="quoteXrayHeading">
   <div class="between">
    <h2 id="quoteXrayHeading">2. Carrier &amp; Branch X-Ray</h2>
    <span id="quoteXrayRule" class="predictRule">fixtureCarrier(zip) → shippingLabel()</span>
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
    <p id="xrayBranchNote" class="predictDetail">Request a quote to inspect the exact value and type returned by the active carrier.</p>
   </div>
  </div>
 </section>

 <section class="quoteLedger" aria-labelledby="quoteSpyHeading">
  <div class="between">
   <h2 id="quoteSpyHeading">3. Carrier Stub, Outage &amp; Call Spy</h2>
   <span id="spyCountBadge" class="predictRule">0 carrier calls observed</span>
  </div>

  <div class="quoteDoubleRoles">
   <div class="quoteRoleBox" data-role="stub">
    <strong>Stub controls what returns (or throws)</strong>
    Swap the fixture carrier for a canned value (<code>500</code>, <code>0</code>, <code>null</code>, <code>1250</code>) or an outage error. A stub controls outputs, but does not verify which ZIP was passed.
   </div>
   <div class="quoteRoleBox" data-role="spy">
    <strong>Spy observes what was called</strong>
    Wraps the active carrier inside the real service workflow to record every call — exact <code>zip</code> argument, returned values, thrown errors, and retries.
   </div>
  </div>

  <div class="quoteStubControls">
   <div class="quoteControlGroup">
    <span class="quoteControlLabel">Quote provider (Stub / Outage)</span>
    <div class="missingModeRow" role="group" aria-label="Quote provider mode">
     <button type="button" id="providerFixtureBtn" class="dispatchToggle" aria-pressed="true">Fixture carrier (normal)</button>
     <button type="button" id="providerStubBtn" class="dispatchToggle" aria-pressed="false">Controllable stub</button>
     <button type="button" id="providerOutageBtn" class="dispatchToggle" aria-pressed="false">Outage carrier (throws)</button>
    </div>
    <div class="missingModeRow" role="group" aria-label="Stub return value">
     ${stubButtons}
    </div>
   </div>

   <div class="quoteControlGroup">
    <span class="quoteControlLabel">Wrong-destination investigation (Spy observes ZIP)</span>
    <div class="missingModeRow" role="group" aria-label="Service workflow mode">
     <button type="button" id="workflowNormalBtn" class="dispatchToggle" aria-pressed="true">Normal service</button>
     <button type="button" id="workflowWrongZipBtn" class="dispatchToggle" aria-pressed="false">Wrong-destination bug (sends ${WRONG_DESTINATION_ZIP})</button>
    </div>
    <div class="dispatchActions">
     <button type="button" id="runWrongDestCaseBtn" class="dispatchWarn">Run wrong-destination case</button>
     <button type="button" id="spyRestoreNormalBtn" class="dispatchSecondary">Back to normal service</button>
     <button type="button" id="clearSpyLogBtn" class="dispatchGhost">Clear spy log</button>
    </div>
   </div>
  </div>

  <div id="quoteOutageBox" class="quoteOutageBox" data-state="idle">
   <div class="between">
    <span class="quoteControlLabel">Optional carrier outage &amp; retry investigation</span>
    <span class="predictRule">throw Error (retryable) ≠ null (no route)</span>
   </div>
   <p class="quoteOutageContrast">Reproduce a local carrier throw after a successful quote: stale customer price clears to <code>—</code> (not <code>Unavailable</code>), then retry for the same requested ZIP and inspect both failed and successful calls in the Spy log below.</p>
   <div class="dispatchActions">
    <button type="button" id="runOutageCaseBtn" class="dispatchWarn">Reproduce outage after quote</button>
    <button type="button" id="retryOutageBtn" class="quotePrimary" disabled>Retry quote</button>
    <button type="button" id="outageRestoreNormalBtn" class="dispatchSecondary" disabled>Back to normal service</button>
   </div>
   <p id="outageSummary" class="quoteStatus predictDetail" role="status" aria-live="polite">Click Reproduce outage after quote to make the local carrier throw after a valid price, clear the stale price, and unlock Retry quote.</p>
  </div>

  <p id="spySummary" class="quoteStatus predictDetail" role="status" aria-live="polite">Every quote request runs through the live spy. Try Run wrong-destination case to see a matching $5.00 price hide ZIP ${WRONG_DESTINATION_ZIP}.</p>

  <div class="compareTableWrap">
   <table class="compareTable">
    <thead>
     <tr>
      <th scope="col">Call #</th>
      <th scope="col">Requested ZIP</th>
      <th scope="col">Actual ZIP arg (Spy)</th>
      <th scope="col">Provider &amp; Return</th>
      <th scope="col">Customer label</th>
      <th scope="col">Spy verdict</th>
     </tr>
    </thead>
    <tbody id="spyLogRows">
     <tr><td colspan="6">No carrier calls observed yet. Request a quote above or run the wrong-destination case.</td></tr>
    </tbody>
   </table>
  </div>

  <div class="quoteDiagnosis">
   <div class="challengeField">
    <label for="spyDiagnosisSelect">Investigate: with the controllable stub returning <code>500</code>, the customer sees <code>$5.00</code> as expected — why did the wrong destination (<code>${WRONG_DESTINATION_ZIP}</code>) slip past the price check?</label>
    <select id="spyDiagnosisSelect">
     <option value="">Choose your explanation…</option>
     ${SPY_DIAGNOSIS_OPTIONS.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}
    </select>
   </div>
   <div class="challengeActions">
    <button type="button" id="checkSpyDiagnosis" class="quotePrimary">Check explanation</button>
    <button type="button" id="resetSpyDiagnosis" class="dispatchGhost">Clear</button>
   </div>
   <div id="spyDiagnosisFeedback" class="challengeFeedback" data-state="idle" role="status" aria-live="polite">
    <p id="spyDiagnosisHeadline">Run the wrong-destination case above, compare the matching customer price with the Spy table, then pick the cause.</p>
    <p id="spyDiagnosisDetail" class="predictDetail"></p>
   </div>
  </div>

  <div class="quoteDiagnosis">
   <div class="challengeField">
    <label for="outageDiagnosisSelect">Investigate outage vs. no route: how should the quote desk handle a thrown carrier error differently from <code>null</code> (<code>99950</code>)?</label>
    <select id="outageDiagnosisSelect">
     <option value="">Choose your explanation…</option>
     ${OUTAGE_DIAGNOSIS_OPTIONS.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}
    </select>
   </div>
   <div class="challengeActions">
    <button type="button" id="checkOutageDiagnosis" class="quotePrimary">Check explanation</button>
    <button type="button" id="resetOutageDiagnosis" class="dispatchGhost">Clear</button>
   </div>
   <div id="outageDiagnosisFeedback" class="challengeFeedback" data-state="idle" role="status" aria-live="polite">
    <p id="outageDiagnosisHeadline">Reproduce an outage after a quote, click Retry quote, and compare the thrown failure with Remote Island (99950) returning null.</p>
    <p id="outageDiagnosisDetail" class="predictDetail"></p>
   </div>
  </div>
 </section>

 <section class="quoteLedger" aria-labelledby="quoteCompareHeading">
  <div class="between">
   <h2 id="quoteCompareHeading">4. Route Comparison &amp; Free-Quote Investigation</h2>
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
   <h2>5. Edit and test in VS Code</h2>
   <p>Open <b>docs/quotes</b> in VS Code. Both this Quote desk and the <a href="./quotes/service.test.mjs" target="_blank" rel="noopener">Node starter test</a> import the same editable <a href="./quotes/service.mjs" target="_blank" rel="noopener">service.mjs</a> (see <a href="./quotes/README.md" target="_blank" rel="noopener">README.md</a>). Existing Lesson 05 exercises stay untouched.</p>
   ${code("Set-Location 'docs/quotes'\nnode --test service.test.mjs", true)}
   <p>Expect 1 passing test before editing: the starter only checks a paid <code>500</code>-cent quote with a stub, so it misses both the falsy-zero defect and unspied ZIP arguments.</p>
  </div>
  <div>
   <h2>6. Fix and reload live</h2>
   <p>Add assertions in <b>docs/quotes/service.test.mjs</b> for both <code>() => null</code> (<code>'Unavailable'</code>) and <code>() => 0</code> (<code>'Free'</code>), and record the passed <code>zip</code> inside a spy function (<code>const seen = []; quote = zip =&gt; { seen.push(zip); return 500 }</code>) to verify the argument too.</p>
   <p>Narrow <code>if (!cents)</code> to <code>if (cents === null)</code> in <b>docs/quotes/service.mjs</b>, rerun until green, then click <b>Reload service ↻</b> above and re-check all 3 routes in normal service.</p>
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
  const modeBanner = doc.getElementById('quoteModeBanner')
  const modeText = doc.getElementById('quoteModeText')
  const restoreNormalBtn = doc.getElementById('restoreNormalServiceBtn')
  const serviceTag = doc.getElementById('quoteServiceTag')
  const xrayRule = doc.getElementById('quoteXrayRule')
  const routeButtons = QUOTE_ROUTES.map(r => doc.getElementById('quoteRoute-' + r.id))
  const requestBtn = doc.getElementById('requestQuoteBtn')
  const checkAllBtn = doc.getElementById('checkAllQuotesBtn')
  const resetBtn = doc.getElementById('resetQuotesBtn')
  const customerBox = doc.getElementById('customerQuoteBox')
  const customerDestText = doc.getElementById('customerDestText')
  const customerBadge = doc.getElementById('customerBadge')
  const customerLabelOut = doc.getElementById('customerLabelOut')
  const customerExpectText = doc.getElementById('customerExpectText')
  const customerRetryRow = doc.getElementById('customerRetryRow')
  const customerRetryBtn = doc.getElementById('customerRetryBtn')
  const traceSvg = doc.getElementById('quoteTraceSvg')
  const xrayPanel = doc.getElementById('quoteXrayPanel')
  const xrayRawValue = doc.getElementById('xrayRawValue')
  const xrayTypeValue = doc.getElementById('xrayTypeValue')
  const xrayFalsyValue = doc.getElementById('xrayFalsyValue')
  const xrayBranchNote = doc.getElementById('xrayBranchNote')

  const providerFixtureBtn = doc.getElementById('providerFixtureBtn')
  const providerStubBtn = doc.getElementById('providerStubBtn')
  const providerOutageBtn = doc.getElementById('providerOutageBtn')
  const stubPresetButtons = STUB_PRESETS.map(p => doc.getElementById('stubPreset-' + p.id))
  const workflowNormalBtn = doc.getElementById('workflowNormalBtn')
  const workflowWrongZipBtn = doc.getElementById('workflowWrongZipBtn')
  const runWrongDestCaseBtn = doc.getElementById('runWrongDestCaseBtn')
  const spyRestoreNormalBtn = doc.getElementById('spyRestoreNormalBtn')
  const clearSpyLogBtn = doc.getElementById('clearSpyLogBtn')
  const quoteOutageBox = doc.getElementById('quoteOutageBox')
  const runOutageCaseBtn = doc.getElementById('runOutageCaseBtn')
  const retryOutageBtn = doc.getElementById('retryOutageBtn')
  const outageRestoreNormalBtn = doc.getElementById('outageRestoreNormalBtn')
  const outageSummary = doc.getElementById('outageSummary')
  const spyCountBadge = doc.getElementById('spyCountBadge')
  const spySummary = doc.getElementById('spySummary')
  const spyLogRows = doc.getElementById('spyLogRows')
  const spyDiagnosisSelect = doc.getElementById('spyDiagnosisSelect')
  const checkSpyDiagnosisBtn = doc.getElementById('checkSpyDiagnosis')
  const resetSpyDiagnosisBtn = doc.getElementById('resetSpyDiagnosis')
  const spyDiagnosisFeedback = doc.getElementById('spyDiagnosisFeedback')
  const spyDiagnosisHeadline = doc.getElementById('spyDiagnosisHeadline')
  const spyDiagnosisDetail = doc.getElementById('spyDiagnosisDetail')
  const outageDiagnosisSelect = doc.getElementById('outageDiagnosisSelect')
  const checkOutageDiagnosisBtn = doc.getElementById('checkOutageDiagnosis')
  const resetOutageDiagnosisBtn = doc.getElementById('resetOutageDiagnosis')
  const outageDiagnosisFeedback = doc.getElementById('outageDiagnosisFeedback')
  const outageDiagnosisHeadline = doc.getElementById('outageDiagnosisHeadline')
  const outageDiagnosisDetail = doc.getElementById('outageDiagnosisDetail')

  const summaryBadge = doc.getElementById('quoteSummaryBadge')
  const overallSummary = doc.getElementById('quoteOverallSummary')
  const compareRows = doc.getElementById('quoteCompareRows')
  const diagnosisSelect = doc.getElementById('freeQuoteDiagnosisSelect')
  const checkDiagnosisBtn = doc.getElementById('checkFreeQuoteDiagnosis')
  const resetDiagnosisBtn = doc.getElementById('resetFreeQuoteDiagnosis')
  const diagnosisFeedback = doc.getElementById('freeQuoteDiagnosisFeedback')
  const diagnosisHeadline = doc.getElementById('freeQuoteDiagnosisHeadline')
  const diagnosisDetail = doc.getElementById('freeQuoteDiagnosisDetail')

  const controls = [
    ...routeButtons,
    requestBtn,
    checkAllBtn,
    resetBtn,
    customerRetryBtn,
    providerFixtureBtn,
    providerStubBtn,
    providerOutageBtn,
    ...stubPresetButtons,
    workflowNormalBtn,
    workflowWrongZipBtn,
    runWrongDestCaseBtn,
    spyRestoreNormalBtn,
    clearSpyLogBtn,
    runOutageCaseBtn,
    retryOutageBtn,
    outageRestoreNormalBtn
  ].filter(Boolean)

  let session = null
  let reloadCount = 0
  let diagnosisSubmitted = false
  let spyDiagnosisSubmitted = false
  let outageDiagnosisSubmitted = false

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

  function renderSpyDiagnosis() {
    if (!spyDiagnosisFeedback) return
    if (!spyDiagnosisSubmitted) {
      spyDiagnosisFeedback.dataset.state = 'idle'
      if (spyDiagnosisHeadline) {
        spyDiagnosisHeadline.textContent = 'Run the wrong-destination case above, compare the matching customer price with the Spy table, then pick the cause.'
      }
      if (spyDiagnosisDetail) spyDiagnosisDetail.textContent = ''
      return
    }
    const res = evaluateSpyDiagnosis(spyDiagnosisSelect?.value || '', session?.snapshot())
    spyDiagnosisFeedback.dataset.state = res.state
    if (spyDiagnosisHeadline) spyDiagnosisHeadline.textContent = res.headline
    if (spyDiagnosisDetail) spyDiagnosisDetail.textContent = res.detail
  }

  function renderOutageDiagnosis() {
    if (!outageDiagnosisFeedback) return
    if (!outageDiagnosisSubmitted) {
      outageDiagnosisFeedback.dataset.state = 'idle'
      if (outageDiagnosisHeadline) {
        outageDiagnosisHeadline.textContent = 'Reproduce an outage after a quote, click Retry quote, and compare the thrown failure with Remote Island (99950) returning null.'
      }
      if (outageDiagnosisDetail) outageDiagnosisDetail.textContent = ''
      return
    }
    const res = evaluateOutageDiagnosis(outageDiagnosisSelect?.value || '', session?.snapshot())
    outageDiagnosisFeedback.dataset.state = res.state
    if (outageDiagnosisHeadline) outageDiagnosisHeadline.textContent = res.headline
    if (outageDiagnosisDetail) outageDiagnosisDetail.textContent = res.detail
  }

  function render(snap) {
    routeButtons.forEach((btn, idx) => {
      if (!btn || typeof btn.setAttribute !== 'function') return
      btn.setAttribute('aria-pressed', snap.selectedRouteId === QUOTE_ROUTES[idx].id ? 'true' : 'false')
    })

    if (providerFixtureBtn && typeof providerFixtureBtn.setAttribute === 'function') {
      providerFixtureBtn.setAttribute('aria-pressed', snap.providerMode === 'fixture' ? 'true' : 'false')
    }
    if (providerStubBtn && typeof providerStubBtn.setAttribute === 'function') {
      providerStubBtn.setAttribute('aria-pressed', snap.providerMode === 'stub' ? 'true' : 'false')
    }
    if (providerOutageBtn && typeof providerOutageBtn.setAttribute === 'function') {
      providerOutageBtn.setAttribute('aria-pressed', snap.providerMode === 'outage' ? 'true' : 'false')
    }
    stubPresetButtons.forEach((btn, idx) => {
      if (!btn || typeof btn.setAttribute !== 'function') return
      const active = snap.providerMode === 'stub' && snap.stubPresetId === STUB_PRESETS[idx].id
      btn.setAttribute('aria-pressed', active ? 'true' : 'false')
    })
    if (workflowNormalBtn && typeof workflowNormalBtn.setAttribute === 'function') {
      workflowNormalBtn.setAttribute('aria-pressed', snap.workflowMode === 'normal' ? 'true' : 'false')
    }
    if (workflowWrongZipBtn && typeof workflowWrongZipBtn.setAttribute === 'function') {
      workflowWrongZipBtn.setAttribute('aria-pressed', snap.workflowMode === 'wrong-zip' ? 'true' : 'false')
    }

    if (modeBanner) modeBanner.dataset.mode = snap.isNormalService ? 'normal' : 'active'
    if (modeText) {
      if (snap.isNormalService) {
        modeText.textContent = 'Mode: Normal service · Fixture carrier (real docs/quotes/service.mjs)'
      } else if (snap.providerMode === 'outage' || snap.outageState === 'failed') {
        modeText.textContent = 'Mode: Carrier outage investigation (local carrier throws) · Stale price cleared · Call spy active'
      } else if (snap.outageState === 'recovered') {
        modeText.textContent = 'Mode: Outage recovered on retry · Call spy recorded failed + successful calls'
      } else {
        const providerPart = snap.providerMode === 'stub'
          ? `Controllable stub (returns ${snap.stubPreset.label})`
          : 'Fixture carrier'
        const workflowPart = snap.workflowMode === 'wrong-zip'
          ? `Wrong-destination bug (sends ZIP ${WRONG_DESTINATION_ZIP})`
          : 'Normal service'
        modeText.textContent = `Mode: ${providerPart} · ${workflowPart} · Call spy active`
      }
    }
    if (restoreNormalBtn) {
      restoreNormalBtn.disabled = snap.isNormalService
      restoreNormalBtn.textContent = snap.isNormalService ? 'Normal service active' : 'Back to normal service'
    }
    if (spyRestoreNormalBtn) {
      spyRestoreNormalBtn.disabled = snap.isNormalService
    }
    if (outageRestoreNormalBtn) {
      outageRestoreNormalBtn.disabled = snap.isNormalService
    }
    if (serviceTag) {
      if (snap.providerMode === 'outage' || snap.outageState === 'failed') {
        serviceTag.dataset.mode = 'bug'
        serviceTag.textContent = 'CARRIER OUTAGE'
      } else if (snap.outageState === 'recovered') {
        serviceTag.dataset.mode = 'recovered'
        serviceTag.textContent = 'RETRY RECOVERED'
      } else if (snap.workflowMode === 'wrong-zip') {
        serviceTag.dataset.mode = 'bug'
        serviceTag.textContent = 'WRONG-ZIP BUG'
      } else if (snap.providerMode === 'stub') {
        serviceTag.dataset.mode = 'stub'
        serviceTag.textContent = 'STUB + SPY'
      } else {
        serviceTag.dataset.mode = 'normal'
        serviceTag.textContent = 'LIVE SERVICE'
      }
    }
    if (xrayRule) {
      xrayRule.textContent = snap.providerMode === 'outage'
        ? 'spy(outageCarrier → throws Error) → shippingLabel()'
        : snap.providerMode === 'stub'
          ? `spy(stub → ${snap.stubPreset.value === null ? 'null' : snap.stubPreset.value}) → shippingLabel()`
          : 'spy(fixtureCarrier(zip)) → shippingLabel()'
    }

    const sel = snap.selectedRoute
    const normalShown = snap.routeResults.find(r => r.route.id === sel.id)?.entry || null
    const shown = snap.latest && snap.latest.routeId === sel.id && snap.latest.providerMode === snap.providerMode && snap.latest.workflowMode === snap.workflowMode
      ? snap.latest
      : (snap.isNormalService || snap.outageState === 'recovered') ? normalShown : null

    const expectedForMode = snap.providerMode === 'stub'
      ? snap.stubPreset.expectedLabel
      : sel.expectedLabel

    if (customerDestText) customerDestText.textContent = `${sel.name} · ZIP ${sel.zip}`
    if (customerBox) {
      customerBox.dataset.state = !shown
        ? 'idle'
        : shown.carrierOutage
          ? 'outage'
          : shown.error
            ? 'error'
            : shown.matches ? 'match' : 'defect'
    }
    if (customerBadge) {
      customerBadge.textContent = !shown
        ? 'Ready'
        : shown.carrierOutage
          ? 'Lookup failed · Retry'
          : shown.error
            ? 'Error'
            : shown.isRetryRecovered
              ? 'Recovered on retry'
              : shown.wrongZipWithMatchingPrice
                ? 'Price matches · Wrong ZIP'
                : shown.matches ? 'Matches rule' : 'Mismatch'
    }
    if (customerLabelOut) {
      customerLabelOut.textContent = shown ? shown.customerLabel : '—'
    }
    if (customerExpectText) {
      customerExpectText.textContent = !shown
        ? (snap.providerMode === 'outage'
          ? `Outage carrier armed for ${sel.name} (ZIP ${sel.zip}). Click Request delivery quote to reproduce a failed lookup.`
          : `Expected for ${sel.name}${snap.providerMode === 'stub' ? ` (stub ${snap.stubPreset.label})` : ''}: ${expectedForMode}. Click Request delivery quote.`)
        : shown.carrierOutage
          ? `Transport failure (${shown.error}) — ${shown.clearedStaleLabel ? `stale price "${shown.clearedStaleLabel}" cleared. ` : 'no price displayed. '}Not "Unavailable" (no route); retry when the carrier recovers.`
          : shown.isRetryRecovered
            ? `Retry succeeded for ZIP ${shown.observedZip}: carrier returned ${shown.rawText} → "${shown.customerLabel}" (fresh quote after earlier outage).`
            : shown.wrongZipWithMatchingPrice
              ? `Displayed "${shown.customerLabel}" matches expected "${shown.expectedLabel}", but the spy caught ZIP ${shown.observedZip} instead of ${shown.requestedZip}.`
              : shown.matches
                ? `Expected "${shown.expectedLabel}" — matches customer label (spy confirmed ZIP ${shown.observedZip}).`
                : `Expected "${shown.expectedLabel}", but customer sees "${shown.customerLabel}".`
    }
    if (customerRetryRow) {
      customerRetryRow.hidden = !(shown && shown.carrierOutage)
    }
    if (customerRetryBtn) {
      customerRetryBtn.disabled = !(shown && shown.carrierOutage)
      customerRetryBtn.textContent = shown && shown.carrierOutage
        ? `Retry quote for ZIP ${shown.requestedZip}`
        : 'Retry quote'
    }

    if (quoteOutageBox) {
      quoteOutageBox.dataset.state = snap.outageState
    }
    if (retryOutageBtn) {
      const canRetry = snap.outageState === 'failed'
      retryOutageBtn.disabled = !canRetry
      retryOutageBtn.textContent = canRetry && snap.outageRouteId
        ? `Retry quote (ZIP ${ROUTES_BY_ID.get(snap.outageRouteId)?.zip || sel.zip})`
        : 'Retry quote'
    }
    if (outageSummary) {
      if (snap.outageState === 'failed') {
        const failedRoute = ROUTES_BY_ID.get(snap.outageRouteId) || sel
        const clearedText = snap.outageClearedPrice
          ? `Stale price "${snap.outageClearedPrice}" cleared to "—". `
          : 'Displayed price cleared to "—". '
        outageSummary.textContent = `Outage active on ${failedRoute.name} (ZIP ${failedRoute.zip}): carrier threw during real shippingLabel(). ${clearedText}Click Retry quote to recover without confusing this transport failure with null ("Unavailable").`
        outageSummary.className = 'quoteStatus miss'
      } else if (snap.outageState === 'recovered') {
        const recRoute = ROUTES_BY_ID.get(snap.outageRouteId) || sel
        outageSummary.textContent = `Recovered for ${recRoute.name} (ZIP ${recRoute.zip}): Spy logged ${snap.outageFailedCallCount} failed call(s) and ${snap.outageRecoveredCallCount} successful retry call(s). Compare with Remote Island (99950, null → Unavailable) or click Back to normal service.`
        outageSummary.className = 'quoteStatus match'
      } else {
        outageSummary.textContent = 'Click Reproduce outage after quote to make the local carrier throw after a valid price, clear the stale price, and unlock Retry quote.'
        outageSummary.className = 'quoteStatus predictDetail'
      }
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
      xrayFalsyValue.className = (inspectEntry?.isFalsyZeroBug || inspectEntry?.carrierOutage) ? 'miss' : ''
    }
    if (xrayBranchNote) {
      xrayBranchNote.textContent = inspectEntry
        ? inspectEntry.branchNote
        : 'Request a quote to inspect the exact value and type returned by the active carrier.'
      xrayBranchNote.className = !inspectEntry
        ? 'predictDetail'
        : inspectEntry.matches ? 'match' : 'miss'
    }

    if (spyCountBadge) {
      const n = snap.spyCallCount
      spyCountBadge.textContent = `${n} carrier ${n === 1 ? 'call' : 'calls'} observed`
    }
    if (spySummary) {
      if (snap.spyCallCount === 0) {
        spySummary.textContent = `Every quote request runs through the live spy. Try Run wrong-destination case or Reproduce outage after quote to inspect actual carrier calls.`
        spySummary.className = 'quoteStatus predictDetail'
      } else if (snap.latest?.carrierOutage) {
        spySummary.textContent = `Spy recorded a failed carrier lookup (threw) for ZIP ${snap.latest.observedZip} and cleared the stale price. Click Retry quote to observe recovery.`
        spySummary.className = 'quoteStatus miss'
      } else if (snap.outageFailedCallCount > 0 && snap.outageRecoveredCallCount > 0 && snap.outageState === 'recovered') {
        spySummary.textContent = `Spy recorded ${snap.outageFailedCallCount} failed lookup(s) (threw) and ${snap.outageRecoveredCallCount} successful retry call(s) across ${snap.spyCallCount} total carrier call(s).`
        spySummary.className = 'quoteStatus match'
      } else if (snap.wrongZipMatchedPriceCount > 0) {
        spySummary.textContent = `Spy alert: ${snap.wrongZipMatchedPriceCount} call(s) sent the wrong ZIP while the displayed price still matched expected! Inspect the Actual ZIP arg column below.`
        spySummary.className = 'quoteStatus miss'
      } else if (snap.wrongZipCount > 0) {
        spySummary.textContent = `Spy alert: ${snap.wrongZipCount} call(s) sent the wrong ZIP argument to the carrier.`
        spySummary.className = 'quoteStatus miss'
      } else {
        spySummary.textContent = `Spy confirmed all ${snap.spyCallCount} carrier call(s) passed the requested destination ZIP.`
        spySummary.className = 'quoteStatus match'
      }
    }
    if (spyLogRows) {
      if (snap.spyLog.length === 0) {
        spyLogRows.innerHTML = '<tr><td colspan="6">No carrier calls observed yet. Request a quote above, run the wrong-destination case, or reproduce a carrier outage.</td></tr>'
      } else {
        spyLogRows.innerHTML = [...snap.spyLog].reverse().map(call => {
          const rowState = call.verdict === 'match' || call.verdict === 'retry-recovered' ? 'fixed' : 'mismatch'
          const actualZipText = call.called ? esc(call.actualZip) : 'not called'
          const providerCell = call.outcome === 'threw'
            ? `${esc(call.providerLabel)} → <strong class="miss">${esc(call.rawText)}</strong>`
            : `${esc(call.providerLabel)} → <code>${esc(call.rawText)}</code>`
          const customerCell = call.outcome === 'threw'
            ? `<strong>—</strong>${call.clearedStaleLabel ? ` (cleared ${esc(call.clearedStaleLabel)})` : ' (cleared)'}`
            : `<strong>${esc(call.customerLabel)}</strong> (exp ${esc(call.expectedLabel)})`
          const verdictText = call.verdict === 'outage'
            ? 'Transport failure (threw)'
            : call.verdict === 'retry-recovered'
              ? 'Retry succeeded'
              : call.verdict === 'wrong-zip-price-match'
                ? 'Wrong ZIP (price matched!)'
                : call.verdict === 'wrong-zip'
                  ? 'Wrong ZIP'
                  : call.verdict === 'not-called'
                    ? 'Not called'
                    : call.verdict === 'match'
                      ? (call.rawValue === null ? 'No route (null → Unavailable)' : 'ZIP & price match')
                      : 'ZIP ok · label mismatch'
          return `<tr data-state="${rowState}"><th>#${call.callSeq}</th><td><code>${esc(call.requestedZip)}</code> (${esc(call.routeName)})</td><td><code>${actualZipText}</code></td><td>${providerCell}</td><td>${customerCell}</td><td>${esc(verdictText)}</td></tr>`
        }).join('')
      }
    }

    if (summaryBadge) summaryBadge.textContent = `${snap.checkedCount} / ${QUOTE_ROUTES.length} routes checked`
    if (overallSummary) {
      overallSummary.textContent = snap.summary
      overallSummary.className = snap.status === 'defect' || snap.status === 'mismatch' || snap.status === 'error' || snap.status === 'outage' || snap.status === 'wrong-zip' || snap.status === 'wrong-zip-price-match'
        ? 'quoteStatus miss'
        : snap.status === 'verified' || snap.status === 'verified-all' || snap.status === 'retry-recovered'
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
    if (spyDiagnosisSubmitted) renderSpyDiagnosis()
    if (outageDiagnosisSubmitted) renderOutageDiagnosis()
  }

  async function loadLiveService() {
    reloadCount += 1
    setDisabled(true)
    const prev = session ? session.snapshot() : null
    const keepRoute = prev ? prev.selectedRouteId : 'paid'
    const keepProvider = prev ? prev.providerMode : 'fixture'
    const keepPreset = prev ? prev.stubPresetId : 'paid-500'
    const keepWorkflow = prev ? prev.workflowMode : 'normal'

    function hydrate(fn) {
      session = createQuoteSession(fn)
      session.selectRoute(keepRoute)
      if (keepProvider === 'stub') session.setStubPreset(keepPreset)
      session.setProviderMode(keepProvider)
      session.setWorkflowMode(keepWorkflow)
    }

    if (loc.protocol === 'file:') {
      hydrate(starterShippingLabel)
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
      hydrate(fn)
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

  if (providerFixtureBtn) providerFixtureBtn.onclick = () => { if (session) render(session.setProviderMode('fixture')) }
  if (providerStubBtn) providerStubBtn.onclick = () => { if (session) render(session.setProviderMode('stub')) }
  if (providerOutageBtn) providerOutageBtn.onclick = () => { if (session) render(session.setProviderMode('outage')) }
  stubPresetButtons.forEach((btn, idx) => {
    if (btn) {
      btn.onclick = () => {
        if (session) render(session.setStubPreset(STUB_PRESETS[idx].id))
      }
    }
  })
  if (workflowNormalBtn) workflowNormalBtn.onclick = () => { if (session) render(session.setWorkflowMode('normal')) }
  if (workflowWrongZipBtn) workflowWrongZipBtn.onclick = () => { if (session) render(session.setWorkflowMode('wrong-zip')) }
  if (runWrongDestCaseBtn) runWrongDestCaseBtn.onclick = () => { if (session) render(session.runWrongDestinationCase()) }
  if (runOutageCaseBtn) runOutageCaseBtn.onclick = () => { if (session) render(session.runOutageCase()) }
  if (retryOutageBtn) retryOutageBtn.onclick = () => { if (session) render(session.retryOutageQuote()) }
  if (customerRetryBtn) customerRetryBtn.onclick = () => { if (session) render(session.retryOutageQuote()) }
  if (restoreNormalBtn) restoreNormalBtn.onclick = () => { if (session) render(session.restoreNormalService()) }
  if (spyRestoreNormalBtn) spyRestoreNormalBtn.onclick = () => { if (session) render(session.restoreNormalService()) }
  if (outageRestoreNormalBtn) outageRestoreNormalBtn.onclick = () => { if (session) render(session.restoreNormalService()) }
  if (clearSpyLogBtn) clearSpyLogBtn.onclick = () => { if (session) render(session.clearSpyLog()) }

  if (checkSpyDiagnosisBtn) {
    checkSpyDiagnosisBtn.onclick = () => {
      spyDiagnosisSubmitted = true
      renderSpyDiagnosis()
    }
  }
  if (resetSpyDiagnosisBtn) {
    resetSpyDiagnosisBtn.onclick = () => {
      spyDiagnosisSubmitted = false
      if (spyDiagnosisSelect) spyDiagnosisSelect.value = ''
      renderSpyDiagnosis()
    }
  }

  if (checkOutageDiagnosisBtn) {
    checkOutageDiagnosisBtn.onclick = () => {
      outageDiagnosisSubmitted = true
      renderOutageDiagnosis()
    }
  }
  if (resetOutageDiagnosisBtn) {
    resetOutageDiagnosisBtn.onclick = () => {
      outageDiagnosisSubmitted = false
      if (outageDiagnosisSelect) outageDiagnosisSelect.value = ''
      renderOutageDiagnosis()
    }
  }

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
