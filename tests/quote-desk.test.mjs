import test from 'node:test'
import assert from 'node:assert/strict'
import { shippingLabel } from '../docs/quotes/service.mjs'
import {
  QUOTE_ROUTES,
  WRONG_DESTINATION_ZIP,
  STUB_PRESETS,
  fixtureCarrier,
  createQuoteSession,
  evaluateFreeQuoteDiagnosis,
  evaluateSpyDiagnosis,
  renderQuoteSvg,
  quoteDesk,
  connectQuoteDesk
} from '../src/quote-desk.js'

test('starter service reproduces paid ($5.00), falsy-zero free bug (0 -> Unavailable), and no route (null -> Unavailable)', () => {
  assert.equal(QUOTE_ROUTES.length, 3)
  assert.equal(fixtureCarrier('33602'), 500)
  assert.equal(fixtureCarrier('33601'), 0)
  assert.equal(fixtureCarrier('99950'), null)

  const session = createQuoteSession(shippingLabel)
  const snap = session.checkAllRoutes()
  const byId = Object.fromEntries(snap.routeResults.map(r => [r.route.id, r.entry]))

  assert.equal(byId.paid.rawValue, 500)
  assert.equal(byId.paid.typeLabel, 'number')
  assert.equal(byId.paid.customerLabel, '$5.00')
  assert.equal(byId.paid.matches, true)

  assert.equal(byId.free.rawValue, 0)
  assert.equal(byId.free.typeLabel, 'number')
  assert.equal(byId.free.isFalsy, true)
  assert.equal(byId.free.customerLabel, 'Unavailable')
  assert.equal(byId.free.expectedLabel, 'Free')
  assert.equal(byId.free.isFalsyZeroBug, true)

  assert.equal(byId.none.rawValue, null)
  assert.equal(byId.none.typeLabel, 'object (null)')
  assert.equal(byId.none.customerLabel, 'Unavailable')
  assert.equal(byId.none.matches, true)

  assert.equal(snap.status, 'defect')
  assert.match(renderQuoteSvg(byId.free), /FALSY 0 TRAP/)
  assert.equal(evaluateFreeQuoteDiagnosis('falsy-zero', snap).state, 'correct')
  assert.equal(evaluateFreeQuoteDiagnosis('carrier-null', snap).state, 'incorrect')
})

test('narrowed service (cents === null) verifies all 3 routes including Free for 0 cents', () => {
  const fixed = (zip, quote) => {
    const cents = quote(zip)
    if (cents === null) return 'Unavailable'
    if (cents === 0) return 'Free'
    return '$' + (cents / 100).toFixed(2)
  }
  const snap = createQuoteSession(fixed).checkAllRoutes()
  assert.equal(snap.allMatched, true)
  assert.equal(snap.status, 'verified-all')
  assert.equal(snap.freeEntry.customerLabel, 'Free')
})

test('quoteDesk markup and connectQuoteDesk wire routes, X-ray, diagnosis, and VS Code instructions', async () => {
  const html = quoteDesk(s => '<pre>' + s + '</pre>')
  assert.match(html, /docs\/quotes\/service\.mjs/)
  assert.match(html, /docs\/quotes\/service\.test\.mjs/)
  assert.match(html, /node --test service\.test\.mjs/)

  const ids = [
    'quoteLoadStatus', 'reloadQuoteService', 'quoteRoute-paid', 'quoteRoute-free',
    'quoteRoute-none', 'requestQuoteBtn', 'checkAllQuotesBtn', 'resetQuotesBtn',
    'customerQuoteBox', 'customerDestText', 'customerBadge', 'customerLabelOut',
    'customerExpectText', 'quoteTraceSvg', 'quoteXrayPanel', 'xrayRawValue',
    'xrayTypeValue', 'xrayFalsyValue', 'xrayBranchNote', 'quoteSummaryBadge',
    'quoteOverallSummary', 'quoteCompareRows', 'freeQuoteDiagnosisSelect',
    'checkFreeQuoteDiagnosis', 'resetFreeQuoteDiagnosis',
    'freeQuoteDiagnosisFeedback', 'freeQuoteDiagnosisHeadline', 'freeQuoteDiagnosisDetail'
  ]
  const els = new Map()
  for (const id of ids) {
    els.set(id, {
      id, textContent: '', innerHTML: '', className: '', value: '', disabled: false,
      dataset: {}, attrs: {}, isConnected: true, onclick: null,
      setAttribute(k, v) { this.attrs[k] = v }
    })
  }

  await connectQuoteDesk({
    doc: { getElementById: id => els.get(id) ?? null },
    loc: { protocol: 'http:', href: 'http://localhost/index.html' },
    loadService: async () => shippingLabel
  })

  els.get('quoteRoute-free').onclick()
  els.get('requestQuoteBtn').onclick()
  assert.equal(els.get('customerLabelOut').textContent, 'Unavailable')
  assert.equal(els.get('xrayRawValue').textContent, '0')
  assert.equal(els.get('xrayTypeValue').textContent, 'number')
  assert.equal(els.get('xrayFalsyValue').textContent, 'true (falsy)')
  assert.equal(els.get('customerQuoteBox').dataset.state, 'defect')

  els.get('freeQuoteDiagnosisSelect').value = 'falsy-zero'
  els.get('checkFreeQuoteDiagnosis').onclick()
  assert.equal(els.get('freeQuoteDiagnosisFeedback').dataset.state, 'correct')
})

test('controllable stub, call spy, wrong-destination price-match trap, and restore normal service', () => {
  const session = createQuoteSession(shippingLabel)

  // Stub controls output while spy records exact ZIP argument and returned value
  session.selectRoute('free')
  session.setStubPreset('custom-1250')
  let snap = session.requestQuote()
  assert.equal(snap.providerMode, 'stub')
  assert.equal(snap.latest.customerLabel, '$12.50')
  assert.equal(snap.latest.observedZip, '33601')
  assert.equal(snap.latest.rawValue, 1250)
  assert.equal(snap.latest.matches, true)
  assert.equal(snap.spyCallCount, 1)

  // Stub returning 0 still exposes the starter falsy-zero defect
  session.setStubPreset('free-0')
  snap = session.requestQuote()
  assert.equal(snap.latest.customerLabel, 'Unavailable')
  assert.equal(snap.latest.isFalsyZeroBug, true)

  // Wrong-destination investigation: displayed price ($5.00) matches stub, spy catches 90210 !== 33601
  snap = session.runWrongDestinationCase('free')
  assert.equal(snap.latest.requestedZip, '33601')
  assert.equal(snap.latest.observedZip, WRONG_DESTINATION_ZIP)
  assert.equal(snap.latest.rawValue, 500)
  assert.equal(snap.latest.customerLabel, '$5.00')
  assert.equal(snap.latest.expectedLabel, '$5.00')
  assert.equal(snap.latest.priceMatches, true)
  assert.equal(snap.latest.zipMatches, false)
  assert.equal(snap.latest.wrongZipWithMatchingPrice, true)
  assert.equal(snap.status, 'wrong-zip-price-match')
  assert.match(renderQuoteSvg(snap.latest), /PRICE OK · WRONG ZIP!/)
  assert.equal(evaluateSpyDiagnosis('stub-ignores-zip', snap).state, 'correct')
  assert.equal(evaluateSpyDiagnosis('stub-checks-zip', snap).state, 'incorrect')

  // Easy restore back to normal fixture service
  snap = session.restoreNormalService()
  assert.equal(snap.isNormalService, true)
  assert.equal(snap.providerMode, 'fixture')
  assert.equal(snap.workflowMode, 'normal')
  snap = session.requestQuote('paid')
  assert.equal(snap.latest.observedZip, '33602')
  assert.equal(snap.latest.rawValue, 500)
  assert.equal(snap.latest.customerLabel, '$5.00')
  assert.equal(snap.latest.matches, true)
})

test('connectQuoteDesk wires stub controls, spy table, wrong-destination diagnosis, and normal restore', async () => {
  const html = quoteDesk(s => '<pre>' + s + '</pre>')
  assert.match(html, /Stub controls what returns/)
  assert.match(html, /Spy observes what was called/)
  assert.match(html, /Back to normal service/)

  const ids = [
    'quoteLoadStatus', 'reloadQuoteService', 'quoteModeBanner', 'quoteModeText',
    'restoreNormalServiceBtn', 'quoteServiceTag', 'quoteXrayRule',
    'quoteRoute-paid', 'quoteRoute-free', 'quoteRoute-none',
    'requestQuoteBtn', 'checkAllQuotesBtn', 'resetQuotesBtn',
    'customerQuoteBox', 'customerDestText', 'customerBadge', 'customerLabelOut',
    'customerExpectText', 'quoteTraceSvg', 'quoteXrayPanel', 'xrayRawValue',
    'xrayTypeValue', 'xrayFalsyValue', 'xrayBranchNote',
    'providerFixtureBtn', 'providerStubBtn',
    ...STUB_PRESETS.map(p => 'stubPreset-' + p.id),
    'workflowNormalBtn', 'workflowWrongZipBtn', 'runWrongDestCaseBtn',
    'spyRestoreNormalBtn', 'clearSpyLogBtn', 'spyCountBadge', 'spySummary',
    'spyLogRows', 'spyDiagnosisSelect', 'checkSpyDiagnosis', 'resetSpyDiagnosis',
    'spyDiagnosisFeedback', 'spyDiagnosisHeadline', 'spyDiagnosisDetail'
  ]
  const els = new Map()
  for (const id of ids) {
    els.set(id, {
      id, textContent: '', innerHTML: '', className: '', value: '', disabled: false,
      dataset: {}, attrs: {}, isConnected: true, onclick: null,
      setAttribute(k, v) { this.attrs[k] = v }
    })
  }

  await connectQuoteDesk({
    doc: { getElementById: id => els.get(id) ?? null },
    loc: { protocol: 'http:', href: 'http://localhost/index.html' },
    loadService: async () => shippingLabel
  })

  assert.equal(els.get('quoteModeBanner').dataset.mode, 'normal')
  assert.equal(els.get('restoreNormalServiceBtn').disabled, true)

  els.get('runWrongDestCaseBtn').onclick()
  assert.equal(els.get('customerLabelOut').textContent, '$5.00')
  assert.equal(els.get('customerBadge').textContent, 'Price matches · Wrong ZIP')
  assert.match(els.get('spyLogRows').innerHTML, /90210/)
  assert.match(els.get('spyLogRows').innerHTML, /Wrong ZIP \(price matched!\)/)
  assert.equal(els.get('quoteModeBanner').dataset.mode, 'active')
  assert.equal(els.get('restoreNormalServiceBtn').disabled, false)

  els.get('spyDiagnosisSelect').value = 'stub-ignores-zip'
  els.get('checkSpyDiagnosis').onclick()
  assert.equal(els.get('spyDiagnosisFeedback').dataset.state, 'correct')

  els.get('restoreNormalServiceBtn').onclick()
  assert.equal(els.get('quoteModeBanner').dataset.mode, 'normal')
  assert.equal(els.get('restoreNormalServiceBtn').disabled, true)
  assert.equal(els.get('providerFixtureBtn').attrs['aria-pressed'], 'true')
  assert.equal(els.get('workflowNormalBtn').attrs['aria-pressed'], 'true')
})
