import test from 'node:test'
import assert from 'node:assert/strict'
import { shippingLabel } from '../docs/quotes/service.mjs'
import {
  QUOTE_ROUTES,
  fixtureCarrier,
  createQuoteSession,
  evaluateFreeQuoteDiagnosis,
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
