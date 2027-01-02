import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {BASKETS,CHALLENGE_OUTCOMES,CHALLENGE_ACTIONS,parseDollarInput,gradePrediction,gradeAllPredictions,compareReceiptRuns,buildBugReport,evaluateChallengeSelfReport,storefront,connectStore} from '../src/storefront.js'
import {savedProgress} from '../src/progress.js'
import {quote} from '../docs/storefront/pricing.mjs'
import {runChallenge,DEFAULT_TEST_PATH} from '../docs/storefront/challenge.mjs'

function createElement(tag,doc){
 const attrs=new Map()
 const el={
  tagName:tag.toUpperCase(),
  id:'',
  className:'',
  value:'',
  hidden:false,
  isConnected:true,
  dataset:{},
  children:[],
  _text:'',
  focused:false,
  get textContent(){
   if(this.children.length)return this.children.map(c=>c.textContent).join(' ')
   return this._text
  },
  set textContent(v){
   this.children=[]
   this._text=String(v)
  },
  setAttribute(k,v){attrs.set(k,String(v))},
  getAttribute(k){return attrs.has(k)?attrs.get(k):null},
  removeAttribute(k){attrs.delete(k)},
  hasAttribute(k){return attrs.has(k)},
  append(...nodes){
   for(const n of nodes){
    if(typeof n==='string')this.children.push({textContent:n})
    else{
     this.children.push(n)
     if(n.id)doc._byId.set(n.id,n)
    }
   }
  },
  replaceChildren(...nodes){
   this.children=[]
   this._text=''
   this.append(...nodes)
  },
  focus(){
   doc.activeElement=this
   this.focused=true
  },
  selected:false,
  selectionRange:null,
  select(){
   this.selected=true
   this.selectionRange=[0,this.value.length]
  },
  setSelectionRange(start,end){
   this.selected=true
   this.selectionRange=[start,end]
  }
 }
 return el
}

function createHarness({protocol='http:',clip}={}){
 const doc={
  _byId:new Map(),
  activeElement:null,
  createElement(tag){return createElement(tag,doc)},
  getElementById(id){return doc._byId.get(id)||null}
 }
 const register=(id,tag='div')=>{
  const el=createElement(tag,doc)
  el.id=id
  doc._byId.set(id,el)
  return el
 }
 const frame=register('shopFrame','iframe')
 const status=register('shopStatus','p')
 const evidence=register('basketEvidence','div')
 const reloadShop=register('reloadShop','button')
 const form=register('predictionForm','form')
 const resetBtn=register('resetPredictions','button')
 const summaryEl=register('predictionSummary','p')
 const captureBeforeBtn=register('captureBefore','button')
 const captureAfterBtn=register('captureAfter','button')
 const clearCompareBtn=register('clearComparison','button')
 const compareStageEl=register('compareStage','span')
 const compareSummaryEl=register('compareSummary','p')
 const reportExplanationEl=register('reportExplanation','textarea')
 const reportOutputEl=register('bugReportOutput','textarea')
 const reportStatusEl=register('reportStatus','p')
 const selectReportBtn=register('selectReport','button')
 const copyReportBtn=register('copyReport','button')
 const clearExplanationBtn=register('clearExplanation','button')
 const challengeOutcomeEl=register('challengeOutcome','select')
 const challengeNextCaseEl=register('challengeNextCase','select')
 const checkChallengeBtn=register('checkChallenge','button')
 const resetChallengeBtn=register('resetChallenge','button')
 const challengeFeedbackEl=register('challengeFeedback','div')
 challengeFeedbackEl.dataset.state='idle'
 const challengeVerdictEl=register('challengeVerdict','p')
 const challengeWhyEl=register('challengeWhy','p')
 const challengeNextEl=register('challengeNext','p')
 const cards=new Map(),inputs=new Map(),notes=new Map()
 const compareRows=new Map(),compareBefore=new Map(),compareAfter=new Map(),compareStatus=new Map()
 for(const b of BASKETS){
  const card=register('predictCard'+b.subtotal,'div')
  card.dataset.state='idle'
  cards.set(b.subtotal,card)
  inputs.set(b.subtotal,register('predict'+b.subtotal,'input'))
  notes.set(b.subtotal,register('predictNote'+b.subtotal,'p'))
  const row=register('compareRow'+b.subtotal,'tr')
  row.dataset.state='idle'
  compareRows.set(b.subtotal,row)
  compareBefore.set(b.subtotal,register('compareBefore'+b.subtotal,'td'))
  compareAfter.set(b.subtotal,register('compareAfter'+b.subtotal,'td'))
  compareStatus.set(b.subtotal,register('compareStatus'+b.subtotal,'td'))
 }
 const cart={dataset:{}}
 frame.contentDocument={getElementById:id=>id==='bag-panel'?cart:null}
 const observers=[]
 class FakeObserver{
  constructor(cb){this.cb=cb;this.observed=null;observers.push(this)}
  observe(target,opts){this.observed={target,opts}}
  trigger(){this.cb()}
 }
 connectStore({doc,loc:{protocol},Observer:FakeObserver,clip})
 return {
  doc,frame,status,evidence,reloadShop,form,resetBtn,summaryEl,cards,inputs,notes,
  captureBeforeBtn,captureAfterBtn,clearCompareBtn,compareStageEl,compareSummaryEl,
  compareRows,compareBefore,compareAfter,compareStatus,
  reportExplanationEl,reportOutputEl,reportStatusEl,selectReportBtn,copyReportBtn,clearExplanationBtn,
  challengeOutcomeEl,challengeNextCaseEl,checkChallengeBtn,resetChallengeBtn,
  challengeFeedbackEl,challengeVerdictEl,challengeWhyEl,challengeNextEl,
  cart,observers
 }
}

test('storefront markup exposes accessible prediction inputs alongside existing live evidence and navigation',()=>{
 const html=storefront(s=>`<pre>${s}</pre>`)
 assert.match(html,/id="predictionForm"[^>]*novalidate/)
 for(const sub of [4999,5000,5001]){
  assert.match(html,new RegExp(`<label for="predict${sub}">`))
  assert.match(html,new RegExp(`id="predict${sub}"[^>]*aria-describedby="predictNote${sub}"`))
  assert.match(html,new RegExp(`id="predictNote${sub}"`))
 }
 assert.match(html,/id="checkPredictions"[^>]*type="submit"|type="submit"[^>]*id="checkPredictions"/)
 assert.match(html,/id="predictionSummary"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(html,/id="basketEvidence"/)
 assert.match(html,/id="shopStatus"/)
 assert.match(html,/id="reloadShop"/)
 assert.match(html,/id="shopFrame"/)
 assert.match(html,/href="\.\/storefront\/index\.html"/)
 assert.match(html,/href="#lesson-1-2"/)
 assert.match(html,/href="#lesson-1-3"/)
})

test('parseDollarInput accepts valid dollar amounts and rejects blank or malformed values',()=>{
 assert.deepEqual(parseDollarInput('54.99'),{ok:true,cents:5499})
 assert.deepEqual(parseDollarInput('$54.99'),{ok:true,cents:5499})
 assert.deepEqual(parseDollarInput('50'),{ok:true,cents:5000})
 assert.deepEqual(parseDollarInput(' $50.00 '),{ok:true,cents:5000})
 assert.deepEqual(parseDollarInput('$50.01'),{ok:true,cents:5001})
 assert.deepEqual(parseDollarInput('0'),{ok:true,cents:0})

 for(const blank of ['', '   ', '\t\n', null, undefined]){
  const res=parseDollarInput(blank)
  assert.equal(res.ok,false)
  assert.equal(res.reason,'blank')
 }
 for(const bad of ['abc','free','-50','-$50.00','50.5','50.0','50.005','50.','.50','$$50','50$','50,00','1e2','50+5','99999999999999999999']){
  const res=parseDollarInput(bad)
  assert.equal(res.ok,false,`expected "${bad}" to be rejected`)
  assert.equal(res.reason,'malformed')
 }
})

test('grades $50 prediction as correct against shipping promise even when buggy store quotes $55',()=>{
 // Confirm intentional storefront pricing defect remains intact
 assert.equal(quote(4999).total,5499)
 assert.equal(quote(5000).total,5500)
 assert.equal(quote(5001).total,5001)

 // Correct $50 prediction before trying any basket
 const beforeStore=gradePrediction(5000,'$50')
 assert.equal(beforeStore.predictionCorrect,true)
 assert.equal(beforeStore.status,'correct')
 assert.equal(beforeStore.storeObserved,false)
 assert.equal(beforeStore.storeMismatch,false)

 // Correct $50 prediction with observed $55 store mismatch
 const withMismatch=gradePrediction(5000,'50.00',quote(5000).total)
 assert.equal(withMismatch.predictionCorrect,true)
 assert.equal(withMismatch.status,'correct-store-mismatch')
 assert.equal(withMismatch.promised,5000)
 assert.equal(withMismatch.observedTotal,5500)
 assert.equal(withMismatch.storeMismatch,true)
 assert.match(withMismatch.message,/Prediction correct/i)
 assert.match(withMismatch.detail,/Store mismatch/i)
 assert.match(withMismatch.detail,/\$55\.00/)
 assert.match(withMismatch.detail,/\$50\.00/)

 // Predicting the buggy $55 total must NOT be graded as correct against the shipping promise
 const copiedBug=gradePrediction(5000,'$55.00',quote(5000).total)
 assert.equal(copiedBug.predictionCorrect,false)
 assert.equal(copiedBug.status,'incorrect')
 assert.equal(copiedBug.storeMismatch,true)
 assert.match(copiedBug.message,/misses the shipping promise/i)
 assert.match(copiedBug.detail,/store mismatch/i)

 // Matching baskets ($49.99 -> $54.99 and $50.01 -> $50.01)
 const report=gradeAllPredictions(
  new Map([[4999,'$54.99'],[5000,'50'],[5001,'50.01']]),
  new Map([[4999,quote(4999).total],[5000,quote(5000).total],[5001,quote(5001).total]])
 )
 assert.equal(report.correctCount,3)
 assert.equal(report.invalidCount,0)
 assert.equal(report.mismatchCount,1)
 assert.equal(report.results[0].status,'correct')
 assert.equal(report.results[1].status,'correct-store-mismatch')
 assert.equal(report.results[2].status,'correct')
 assert.match(report.summary,/3 \/ 3 predictions match the shipping promise/i)
 assert.match(report.summary,/Store mismatch observed at \$50\.00/i)
})

test('interactive storefront grades predictions before baskets, distinguishes $50/$55 mismatch, and preserves reload and live evidence',()=>{
 const h=createHarness()
 // 1. Learner enters predictions BEFORE the iframe finishes loading
 h.inputs.get(4999).value='54.99'
 h.inputs.get(5000).value='$50'
 h.inputs.get(5001).value='50.01'
 let prevented=false
 h.form.onsubmit({preventDefault(){prevented=true}})
 assert.equal(prevented,true)
 assert.equal(h.cards.get(4999).dataset.state,'correct')
 assert.equal(h.cards.get(5000).dataset.state,'correct')
 assert.equal(h.cards.get(5001).dataset.state,'correct')
 assert.equal(h.inputs.get(5000).hasAttribute('aria-invalid'),false)
 assert.match(h.summaryEl.textContent,/3 \/ 3 predictions match the shipping promise/i)

 // 2. Store iframe loads default $50.00 basket with intentional $55.00 defect
 h.cart.dataset.quote=JSON.stringify(quote(5000))
 h.frame.onload()

 // Existing live evidence and status stay intact
 const basket5000=h.doc.getElementById('basket5000')
 assert.equal(basket5000.className,'miss')
 assert.equal(basket5000.textContent,'$50.00 → $55.00 ≠ $50.00')
 assert.equal(h.status.textContent,'Basket $50.00 · Store total $55.00 · Expected $50.00')

 // Prediction card distinguishes correct $50 prediction from $55 store mismatch
 assert.equal(h.cards.get(5000).dataset.state,'mismatch')
 assert.equal(h.notes.get(5000).children[0].className,'match')
 assert.match(h.notes.get(5000).children[0].textContent,/Prediction correct/i)
 assert.equal(h.notes.get(5000).children[1].className,'predictMismatch')
 assert.match(h.notes.get(5000).children[1].textContent,/Store mismatch.*\$55\.00.*\$50\.00/i)
 assert.match(h.summaryEl.textContent,/Store mismatch observed at \$50\.00/i)

 // 3. Learner tries $49.99 and $50.01 baskets in the shop
 h.cart.dataset.quote=JSON.stringify(quote(4999))
 h.observers.at(-1).trigger()
 assert.equal(h.doc.getElementById('basket4999').className,'match')
 assert.equal(h.cards.get(4999).dataset.state,'correct')
 assert.match(h.notes.get(4999).textContent,/Store receipt matches \(\$54\.99\)/)

 h.cart.dataset.quote=JSON.stringify(quote(5001))
 h.observers.at(-1).trigger()
 assert.equal(h.doc.getElementById('basket5001').className,'match')
 assert.equal(h.cards.get(5001).dataset.state,'correct')

 // 4. Reloading the store resets live evidence and stale observed state while keeping learner inputs
 h.reloadShop.onclick()
 assert.equal(h.doc.getElementById('basket5000').textContent,'$50.00 · Try basket')
 assert.equal(h.inputs.get(5000).value,'$50')
 assert.equal(h.cards.get(5000).dataset.state,'correct')
 assert.equal(h.frame.src,'./storefront/index.html')
})

test('rejects blank and malformed inputs with aria-invalid, focus, and visible feedback, and supports reset and file protocol',()=>{
 const h=createHarness({protocol:'file:'})
 assert.equal(h.frame.hidden,true)
 assert.match(h.status.textContent,/HTTP/)

 // Blank + malformed + valid mix
 h.inputs.get(4999).value='   '
 h.inputs.get(5000).value='fifty'
 h.inputs.get(5001).value='50.01'
 h.form.onsubmit({preventDefault(){}})

 assert.equal(h.cards.get(4999).dataset.state,'invalid')
 assert.equal(h.inputs.get(4999).getAttribute('aria-invalid'),'true')
 assert.equal(h.doc.activeElement,h.inputs.get(4999))
 assert.match(h.notes.get(4999).textContent,/Enter a predicted total/i)

 assert.equal(h.cards.get(5000).dataset.state,'invalid')
 assert.equal(h.inputs.get(5000).getAttribute('aria-invalid'),'true')
 assert.match(h.notes.get(5000).textContent,/Enter a valid dollar amount/i)

 assert.equal(h.cards.get(5001).dataset.state,'correct')
 assert.equal(h.inputs.get(5001).hasAttribute('aria-invalid'),false)
 assert.match(h.summaryEl.textContent,/Fix 2 invalid predictions/i)

 // Editing clears aria-invalid on that input
 h.inputs.get(4999).value='54.99'
 h.inputs.get(4999).oninput()
 assert.equal(h.inputs.get(4999).hasAttribute('aria-invalid'),false)
 assert.equal(h.cards.get(4999).dataset.state,'idle')

 // Reset clears inputs, states, and aria-invalid
 h.resetBtn.onclick()
 for(const b of BASKETS){
  assert.equal(h.inputs.get(b.subtotal).value,'')
  assert.equal(h.inputs.get(b.subtotal).hasAttribute('aria-invalid'),false)
  assert.equal(h.cards.get(b.subtotal).dataset.state,'idle')
  assert.equal(h.notes.get(b.subtotal).textContent,'')
 }
 assert.equal(h.summaryEl.textContent,'Predictions cleared.')
})

test('storefront markup exposes accessible before/after comparison controls and semantic table',()=>{
 const html=storefront(s=>`<pre>${s}</pre>`)
 assert.match(html,/class="comparePanel"[^>]*aria-labelledby="compareHeading"/)
 assert.match(html,/id="compareHeading"/)
 assert.match(html,/id="compareStage"/)
 assert.match(html,/id="captureBefore"/)
 assert.match(html,/id="captureAfter"/)
 assert.match(html,/id="clearComparison"/)
 assert.match(html,/id="compareSummary"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(html,/<table class="compareTable"[^>]*aria-describedby="compareSummary"/)
 assert.match(html,/<th scope="col">Before fix<\/th>/)
 assert.match(html,/<th scope="col">After fix<\/th>/)
 for(const sub of [4999,5000,5001]){
  assert.match(html,new RegExp(`id="compareRow${sub}"`))
  assert.match(html,new RegExp(`id="compareBefore${sub}"`))
  assert.match(html,new RegExp(`id="compareAfter${sub}"`))
  assert.match(html,new RegExp(`id="compareStatus${sub}"`))
 }
})

test('compareReceiptRuns verifies $55 to $50 fix with controls unchanged and never counts untried baskets as passing',()=>{
 // Full before/after: $55 -> $50 fixed, both controls unchanged
 const verified=compareReceiptRuns(
  new Map([[4999,5499],[5000,5500],[5001,5001]]),
  new Map([[4999,5499],[5000,5000],[5001,5001]])
 )
 assert.equal(verified.verifiedFix,true)
 assert.equal(verified.overallStatus,'verified')
 assert.equal(verified.passedCount,3)
 assert.equal(verified.fixedCount,1)
 assert.equal(verified.unchangedPassCount,2)
 assert.equal(verified.rows[0].status,'unchanged-pass')
 assert.equal(verified.rows[1].status,'fixed')
 assert.equal(verified.rows[1].delta,-500)
 assert.equal(verified.rows[2].status,'unchanged-pass')
 assert.match(verified.rows[1].resultText,/Fixed \(\$55\.00 → \$50\.00\)/)
 assert.match(verified.summary,/\$50\.00 changed from \$55\.00 to \$50\.00/)
 assert.match(verified.summary,/both controls \(\$49\.99, \$50\.01\) unchanged/)

 // Partial after-fix observation: only $50 tried after reload -> untried controls MUST NOT pass
 const partialAfter=compareReceiptRuns(
  new Map([[4999,5499],[5000,5500],[5001,5001]]),
  new Map([[5000,5000]])
 )
 assert.equal(partialAfter.verifiedFix,false)
 assert.equal(partialAfter.overallStatus,'incomplete')
 assert.equal(partialAfter.passedCount,1)
 assert.equal(partialAfter.missingAfterCount,2)
 assert.equal(partialAfter.rows[0].status,'missing-after')
 assert.equal(partialAfter.rows[0].passed,false)
 assert.match(partialAfter.rows[0].afterText,/Missing/i)
 assert.equal(partialAfter.rows[1].status,'fixed')
 assert.equal(partialAfter.rows[1].passed,true)
 assert.equal(partialAfter.rows[2].status,'missing-after')
 assert.equal(partialAfter.rows[2].passed,false)
 assert.match(partialAfter.summary,/Incomplete comparison/i)
 assert.match(partialAfter.summary,/\$49\.99, \$50\.01/)
 assert.match(partialAfter.summary,/do not count as passing/i)

 // Partial before-fix observation: only $50 tried before reload -> untried controls MUST NOT pass
 const partialBefore=compareReceiptRuns(
  new Map([[5000,5500]]),
  new Map([[4999,5499],[5000,5000],[5001,5001]])
 )
 assert.equal(partialBefore.verifiedFix,false)
 assert.equal(partialBefore.overallStatus,'incomplete')
 assert.equal(partialBefore.passedCount,1)
 assert.equal(partialBefore.missingBeforeCount,2)
 assert.equal(partialBefore.rows[0].status,'missing-before')
 assert.equal(partialBefore.rows[0].passed,false)
 assert.equal(partialBefore.rows[2].status,'missing-before')
 assert.equal(partialBefore.rows[2].passed,false)

 // Unfixed reload: $50 still $55
 const stillBuggy=compareReceiptRuns(
  new Map([[4999,5499],[5000,5500],[5001,5001]]),
  new Map([[4999,5499],[5000,5500],[5001,5001]])
 )
 assert.equal(stillBuggy.verifiedFix,false)
 assert.equal(stillBuggy.overallStatus,'mismatch')
 assert.equal(stillBuggy.rows[1].status,'still-failing')
 assert.equal(stillBuggy.rows[1].passed,false)

 // Regression in a control basket ($49.99 drops shipping)
 const regressed=compareReceiptRuns(
  new Map([[4999,5499],[5000,5500],[5001,5001]]),
  new Map([[4999,4999],[5000,5000],[5001,5001]])
 )
 assert.equal(regressed.verifiedFix,false)
 assert.equal(regressed.overallStatus,'regressed')
 assert.equal(regressed.regressedCount,1)
 assert.equal(regressed.rows[0].status,'regressed')
 assert.equal(regressed.rows[0].passed,false)
 assert.match(regressed.summary,/Regression detected.*\$49\.99/)
})

test('interactive storefront keeps baseline across reload, requires fresh evidence, handles partial runs, and verifies isolated corrected fixture',async()=>{
 // Build an isolated corrected copy of docs/storefront/pricing.mjs without modifying the starter
 const tempDir=mkdtempSync(join(tmpdir(),'sdet-s02-fixture-'))
 let fixedQuote
 try{
  const starterSource=readFileSync(new URL('../docs/storefront/pricing.mjs',import.meta.url),'utf8')
  const fixedSource=starterSource.replace('subtotalCents > FREE_SHIPPING_THRESHOLD_CENTS','subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS')
  assert.notEqual(fixedSource,starterSource,'fixture must apply the single boundary comparison fix')
  const fixedFile=join(tempDir,'pricing.fixed.mjs')
  writeFileSync(fixedFile,fixedSource,'utf8')
  ;({quote:fixedQuote}=await import(pathToFileURL(fixedFile).href))
 }finally{
  rmSync(tempDir,{recursive:true,force:true})
 }

 // Verify starter still has intentional defect while isolated fixture fixes only the $50.00 boundary
 assert.equal(quote(4999).total,5499)
 assert.equal(quote(5000).total,5500)
 assert.equal(quote(5001).total,5001)
 assert.equal(fixedQuote(4999).total,5499)
 assert.equal(fixedQuote(5000).total,5000)
 assert.equal(fixedQuote(5001).total,5001)

 const h=createHarness()
 // Keep S01 predictions active alongside S02 workflow
 h.inputs.get(4999).value='$54.99'
 h.inputs.get(5000).value='$50.00'
 h.inputs.get(5001).value='$50.01'
 h.form.onsubmit({preventDefault(){}})

 // 1. Cannot capture before-fix or after-fix with zero observed readings
 h.captureBeforeBtn.onclick()
 assert.equal(h.compareSummaryEl.className,'predictError')
 assert.match(h.compareSummaryEl.textContent,/No basket receipts observed yet/i)
 assert.equal(h.compareBefore.get(5000).textContent,'Not captured')

 h.captureAfterBtn.onclick()
 assert.equal(h.compareSummaryEl.className,'predictError')
 assert.match(h.compareSummaryEl.textContent,/Capture before-fix receipts first/i)

 // 2. Observe all three baskets in the defective starter store
 h.cart.dataset.quote=JSON.stringify(quote(5000))
 h.frame.onload()
 h.cart.dataset.quote=JSON.stringify(quote(4999))
 h.observers.at(-1).trigger()
 h.cart.dataset.quote=JSON.stringify(quote(5001))
 h.observers.at(-1).trigger()

 // Readings are live only until the learner explicitly captures the baseline
 assert.equal(h.compareBefore.get(5000).textContent,'Not captured')
 assert.match(h.compareStageEl.textContent,/3 \/ 3 ready for before-fix capture/i)

 // 3. Explicitly capture before-fix baseline
 h.captureBeforeBtn.onclick()
 assert.equal(h.compareBefore.get(4999).textContent,'$54.99 (matches)')
 assert.equal(h.compareBefore.get(5000).textContent,'$55.00 (mismatch)')
 assert.equal(h.compareBefore.get(5001).textContent,'$50.01 (matches)')
 assert.equal(h.compareRows.get(5000).dataset.state,'baseline-mismatch')
 assert.match(h.compareSummaryEl.textContent,/Before-fix baseline captured/i)

 // 4. Require fresh evidence: capturing after-fix before reload is rejected
 h.captureAfterBtn.onclick()
 assert.equal(h.compareSummaryEl.className,'predictError')
 assert.match(h.compareSummaryEl.textContent,/Reload the store/i)
 assert.equal(h.compareAfter.get(5000).textContent,'Not captured')

 // 5. Reload store -> baseline survives, live evidence resets, stale observer ignored
 const preReloadObserver=h.observers.at(-1)
 h.reloadShop.onclick()
 assert.equal(h.doc.getElementById('basket5000').textContent,'$50.00 · Try basket')
 assert.equal(h.compareBefore.get(4999).textContent,'$54.99 (matches)')
 assert.equal(h.compareBefore.get(5000).textContent,'$55.00 (mismatch)')
 assert.equal(h.compareBefore.get(5001).textContent,'$50.01 (matches)')
 assert.match(h.compareSummaryEl.textContent,/Before-fix baseline kept/i)

 // Stale mutation from pre-reload iframe must NOT count as fresh evidence
 h.cart.dataset.quote=JSON.stringify(fixedQuote(5000))
 preReloadObserver.trigger()
 h.captureAfterBtn.onclick()
 assert.equal(h.compareSummaryEl.className,'predictError')
 assert.match(h.compareSummaryEl.textContent,/No fresh basket receipts observed/i)
 assert.equal(h.compareAfter.get(5000).textContent,'Not captured')

 // 6. Reloaded store loads corrected fixture with default $50.00 basket only -> partial capture
 h.cart.dataset.quote=JSON.stringify(fixedQuote(5000))
 h.frame.onload()
 h.captureAfterBtn.onclick()
 assert.equal(h.compareRows.get(5000).dataset.state,'fixed')
 assert.equal(h.compareStatus.get(5000).textContent,'Fixed ($55.00 → $50.00)')
 assert.equal(h.compareRows.get(4999).dataset.state,'missing')
 assert.equal(h.compareAfter.get(4999).textContent,'Missing (not observed)')
 assert.equal(h.compareRows.get(5001).dataset.state,'missing')
 assert.equal(h.compareAfter.get(5001).textContent,'Missing (not observed)')
 assert.equal(h.compareSummaryEl.className,'predictMismatch')
 assert.match(h.compareSummaryEl.textContent,/Incomplete comparison.*1 \/ 3 verified/i)
 assert.match(h.compareSummaryEl.textContent,/do not count as passing/i)

 // 7. Observe both control baskets in the reloaded corrected store and recapture after-fix
 h.cart.dataset.quote=JSON.stringify(fixedQuote(4999))
 h.observers.at(-1).trigger()
 h.cart.dataset.quote=JSON.stringify(fixedQuote(5001))
 h.observers.at(-1).trigger()
 h.captureAfterBtn.onclick()

 assert.equal(h.compareRows.get(4999).dataset.state,'unchanged')
 assert.equal(h.compareRows.get(5000).dataset.state,'fixed')
 assert.equal(h.compareRows.get(5001).dataset.state,'unchanged')
 assert.equal(h.compareBefore.get(5000).textContent,'$55.00')
 assert.equal(h.compareAfter.get(5000).textContent,'$50.00')
 assert.equal(h.compareStatus.get(4999).textContent,'Control unchanged ($54.99)')
 assert.equal(h.compareStatus.get(5000).textContent,'Fixed ($55.00 → $50.00)')
 assert.equal(h.compareStatus.get(5001).textContent,'Control unchanged ($50.01)')
 assert.equal(h.compareSummaryEl.className,'match')
 assert.match(h.compareSummaryEl.textContent,/Fix verified \(3 \/ 3\): \$50\.00 changed from \$55\.00 to \$50\.00 with both controls \(\$49\.99, \$50\.01\) unchanged\./)

 // S01 predictions also reflect the fixed store totals
 assert.equal(h.cards.get(5000).dataset.state,'correct')
 assert.match(h.summaryEl.textContent,/all observed store totals agree/i)

 // 8. Clearing comparison resets comparison only and keeps S01 inputs intact
 h.clearCompareBtn.onclick()
 assert.equal(h.compareBefore.get(5000).textContent,'Not captured')
 assert.equal(h.compareAfter.get(5000).textContent,'Not captured')
 assert.equal(h.compareRows.get(5000).dataset.state,'idle')
 assert.equal(h.compareSummaryEl.textContent,'Comparison cleared.')
 assert.equal(h.inputs.get(5000).value,'$50.00')
})

test('integrated course preserves lesson navigation and synthetic saved progress across Storefront before/after usage',async()=>{
 const lessonIds=['01-checkout','02-worker','03-vitest','04-price-range','05-stubs']
 const initialEntries={
  'sdet-course-v1:last':'0-1',
  'sdet-course-v1:0-0':'1',
  'sdet-course-v1:0-1':'1',
  'sdet-course-v1:1-0':'1',
  'sdet-course-v1:1-1':'1',
  'sdet-course-v1:1-2':'1',
  'sdet-course-v1:notes0':'Synthetic learner note for Lesson 01',
  'sdet-course-v1:response0':'Boundary check catches the $50 defect.',
  'sdet-lab:1:01-checkout':'["synthetic test","synthetic source","notes","11000"]'
 }
 const store=new Map(Object.entries(initialEntries))
 const fakeStorage={
  getItem:k=>store.has(k)?store.get(k):null,
  setItem:(k,v)=>{store.set(k,String(v))}
 }

 const listeners=new Map()
 const fakeLocation={hash:'#lesson-1-store',protocol:'http:'}
 const byId=new Map()
 const makeNode=(tag,id='')=>{
  const node=createElement(tag,{_byId:byId,activeElement:null})
  node.id=id
  node.parentNode=null
  node.options=[]
  node.checked=false
  node._html=''
  node.querySelectorAll=selector=>{
   if(selector==='.routeList span')return node._routeSpans||[]
   if(selector==='.phase span')return node._phaseSpans||[]
   if(selector==='.copyCmd')return []
   return []
  }
  node.querySelector=()=>null
  node.closest=()=>null
  if(id)byId.set(id,node)
  return node
 }

 const cart={dataset:{}}
 const doc={
  _byId:byId,
  activeElement:null,
  body:{append(n){n.parentNode=doc.body}},
  createElement(tag){return makeNode(tag)},
  getElementById(id){return byId.get(id)||null}
 }

 const course=makeNode('div','course')
 const bench=makeNode('div','bench')
 bench.parentNode=doc.body
 makeNode('button','help')
 makeNode('button','notes')
 makeNode('div','detail')
 makeNode('div','reader')
 makeNode('div','workspace')

 Object.defineProperty(course,'innerHTML',{
  get(){return course._html},
  set(html){
   course._html=String(html)
   // Rebuild dynamic elements referenced by startCourse + storefront from the rendered HTML
   for(const key of [...byId.keys()]){
    if(!['course','bench','help','notes','detail','reader','workspace'].includes(key))byId.delete(key)
   }
   for(const match of course._html.matchAll(/<([a-z0-9]+)\b[^>]*\bid="([^"]+)"/gi)){
    const [,tag,id]=match
    const el=makeNode(tag,id)
    if(id==='shopFrame')el.contentDocument={getElementById:cid=>cid==='bag-panel'?cart:null}
    if(id==='lessonSelect'){
     const selectHtml=course._html.match(/<select[^>]*\bid="lessonSelect"[^>]*>([\s\S]*?)<\/select>/i)?.[1]||''
     el.options=Array.from(selectHtml.matchAll(/<option[^>]*>([^<]*)<\/option>/g),m=>({textContent:m[1]}))
    }
   }
   course._routeSpans=Array.from({length:5},()=>makeNode('span'))
   course._phaseSpans=Array.from({length:4},()=>makeNode('span'))
  }
 })

 const observers=[]
 class FakeObserver{
  constructor(cb){this.cb=cb;observers.push(this)}
  observe(){}
  trigger(){this.cb()}
 }

 const prevGlobals={
  document:globalThis.document,
  window:globalThis.window,
  location:globalThis.location,
  localStorage:globalThis.localStorage,
  innerWidth:globalThis.innerWidth,
  scrollTo:globalThis.scrollTo,
  MutationObserver:globalThis.MutationObserver,
  STARTERS:globalThis.STARTERS
 }
 const hooks=registerHooks({
  resolve(specifier,context,nextResolve){
   if(specifier==='@codemirror/lang-javascript'||specifier==='@lezer/highlight'){
    return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(
     specifier==='@codemirror/lang-javascript'
      ?'export const javascriptLanguage={parser:{parse:()=>({})}};'
      :'export const tags={keyword:1,string:2,number:3,paren:4,brace:5,squareBracket:6};export const tagHighlighter=()=>({});export const highlightTree=()=>{};'
    )}
   }
   return nextResolve(specifier,context)
  }
 })
 try{
  globalThis.document=doc
  globalThis.location=fakeLocation
  globalThis.localStorage=fakeStorage
  globalThis.innerWidth=1200
  globalThis.scrollTo=()=>{}
  globalThis.MutationObserver=FakeObserver
  globalThis.STARTERS=lessonIds.map(id=>({id,answer:'```js\n// sample\n```'}))
  globalThis.window={
   addEventListener(type,fn){listeners.set(type,fn)}
  }

  const {startCourse}=await import('../src/course.js')
  startCourse({modal:()=>{},open:()=>{}})

  // Storefront renders with preserved course progress (Lesson 02 completed = 1 / 5 done)
  assert.equal(doc.getElementById('total').textContent,'1 / 5 done')
  assert.equal(doc.getElementById('persist').textContent,'1 / 5 done here')
  assert.match(course.innerHTML,/href="#lesson-1-2"/)
  assert.match(course.innerHTML,/href="#lesson-1-3"/)
  assert.match(course.innerHTML,/id="captureBefore"/)
  assert.match(course.innerHTML,/id="captureAfter"/)
  assert.match(course.innerHTML,/id="reportExplanation"/)
  assert.match(course.innerHTML,/id="bugReportOutput"/)
  assert.match(course.innerHTML,/node challenge\.mjs/)
  assert.match(course.innerHTML,/id="challengeOutcome"/)
  assert.match(course.innerHTML,/id="challengeNextCase"/)

  // Run S02 capture + S03 bug report + S06 self-report check + reload inside the integrated course
  cart.dataset.quote=JSON.stringify(quote(5000))
  doc.getElementById('shopFrame').onload()
  doc.getElementById('captureBefore').onclick()
  assert.equal(doc.getElementById('compareBefore5000').textContent,'$55.00 (mismatch)')
  const expEl=doc.getElementById('reportExplanation')
  expEl.value='Synthetic explanation: $50.00 charged $5.00 shipping.'
  expEl.oninput()
  const reportEl=doc.getElementById('bugReportOutput')
  assert.match(reportEl.value,/actual \$55\.00 \(5500 cents\)/)
  assert.match(reportEl.value,/MISSING \(not observed\)/)
  assert.match(reportEl.value,/Synthetic explanation: \$50\.00 charged \$5\.00 shipping\./)
  const challengeOutcome=doc.getElementById('challengeOutcome')
  const challengeNextCase=doc.getElementById('challengeNextCase')
  challengeOutcome.value='not-detected'
  challengeNextCase.value='add-5000-boundary'
  doc.getElementById('checkChallenge').onclick()
  assert.equal(doc.getElementById('challengeFeedback').dataset.state,'aligned')
  assert.match(doc.getElementById('challengeVerdict').textContent,/self-reported DEFECT NOT CAUGHT/i)
  assert.match(doc.getElementById('challengeWhy').textContent,/\$10\.00 \(1000 cents\)/)
  doc.getElementById('reloadShop').onclick()
  assert.equal(doc.getElementById('compareBefore5000').textContent,'$55.00 (mismatch)')
  // Original baseline defect and S06 self-report feedback stay preserved after reload
  assert.match(reportEl.value,/actual \$55\.00 \(5500 cents\)/)
  assert.equal(doc.getElementById('challengeFeedback').dataset.state,'aligned')

  // Visiting Storefront and using S02/S03/S06 MUST NOT alter saved progress or last lesson
  const duringStore=savedProgress(fakeStorage,lessonIds)
  assert.deepEqual(duringStore.entries,initialEntries)

  // Navigate to Lesson 01 Review (#lesson-1-3) -> response and progress preserved
  fakeLocation.hash='#lesson-1-3'
  listeners.get('hashchange')()
  assert.equal(doc.getElementById('response').value,initialEntries['sdet-course-v1:response0'])
  assert.equal(doc.getElementById('done').checked,false)
  assert.equal(doc.getElementById('total').textContent,'1 / 5 done')
  assert.equal(store.get('sdet-course-v1:last'),'0-2')

  // Navigate to Lesson 02 Learn (#lesson-2-1) -> completed stage stays checked
  fakeLocation.hash='#lesson-2-1'
  listeners.get('hashchange')()
  assert.equal(doc.getElementById('done').checked,true)
  assert.equal(doc.getElementById('total').textContent,'1 / 5 done')
  assert.equal(store.get('sdet-course-v1:last'),'1-0')
  assert.equal(store.get('sdet-course-v1:notes0'),initialEntries['sdet-course-v1:notes0'])
  assert.equal(store.get('sdet-lab:1:01-checkout'),initialEntries['sdet-lab:1:01-checkout'])

  // Navigate back to Storefront -> still works cleanly and keeps last='1-0'
  fakeLocation.hash='#lesson-1-store'
  listeners.get('hashchange')()
  assert.equal(store.get('sdet-course-v1:last'),'1-0')
  assert.equal(doc.getElementById('total').textContent,'1 / 5 done')
  assert.ok(doc.getElementById('captureBefore'))
  assert.ok(doc.getElementById('bugReportOutput'))
  assert.ok(doc.getElementById('challengeOutcome'))
  assert.ok(doc.getElementById('checkChallenge'))
 }finally{
  hooks.deregister()
  for(const [k,v] of Object.entries(prevGlobals)){
   if(v===undefined)delete globalThis[k]
   else globalThis[k]=v
  }
 }
})

test('storefront markup exposes accessible local-only bug report controls without form submission',()=>{
 const html=storefront(s=>`<pre>${s}</pre>`)
 const sectionMatch=html.match(/<section class="reportPanel"[\s\S]*?<\/section>/)
 assert.ok(sectionMatch,'expected reportPanel section in storefront markup')
 const panel=sectionMatch[0]
 assert.match(panel,/aria-labelledby="reportHeading"/)
 assert.match(panel,/id="reportHeading"/)
 assert.match(panel,/<label for="reportExplanation">/)
 assert.match(panel,/<textarea id="reportExplanation"/)
 assert.match(panel,/<label for="bugReportOutput">/)
 assert.match(panel,/<textarea id="bugReportOutput"[^>]*readonly[^>]*aria-describedby="reportStatus"/)
 assert.match(panel,/id="selectReport"[^>]*type="button"|type="button"[^>]*id="selectReport"/)
 assert.match(panel,/id="copyReport"[^>]*type="button"|type="button"[^>]*id="copyReport"/)
 assert.match(panel,/id="clearExplanation"[^>]*type="button"|type="button"[^>]*id="clearExplanation"/)
 assert.match(panel,/id="reportStatus"[^>]*role="status"[^>]*aria-live="polite"/)
 // No form or external submission mechanism in the bug report panel
 assert.doesNotMatch(panel,/<form\b/i)
 assert.doesNotMatch(panel,/\baction=/i)
 assert.doesNotMatch(panel,/\bmethod=/i)
 assert.doesNotMatch(panel,/type="submit"/i)
})

test('buildBugReport labels missing evidence, never invents observations, and distinguishes baseline from corrected retest',()=>{
 // 1. Zero observations: all baskets missing, no $55.00/5500 invented
 const empty=buildBugReport({baselineBySubtotal:new Map(),explanation:''})
 assert.equal(empty.isComplete,false)
 assert.equal(empty.baselineObservedCount,0)
 assert.equal(empty.hasRetest,false)
 assert.equal(empty.hasExplanation,false)
 assert.equal(empty.missingItems.length,2)
 assert.match(empty.text,/Steps to Reproduce:/)
 assert.match(empty.text,/\$49\.99 \(4999 cents\): expected \$54\.99 \(5499 cents\) \| actual MISSING \(not observed\) \[MISSING EVIDENCE\]/)
 assert.match(empty.text,/\$50\.00 \(5000 cents\): expected \$50\.00 \(5000 cents\) \| actual MISSING \(not observed\) \[MISSING EVIDENCE\]/)
 assert.match(empty.text,/\$50\.01 \(5001 cents\): expected \$50\.01 \(5001 cents\) \| actual MISSING \(not observed\) \[MISSING EVIDENCE\]/)
 assert.match(empty.text,/Learner Explanation:\nMISSING \(learner explanation not entered\)\./)
 assert.match(empty.text,/Missing Evidence:\n- Baseline receipts missing for \$49\.99 \(4999 cents\), \$50\.00 \(5000 cents\), \$50\.01 \(5001 cents\)\n- Learner explanation not entered/)
 assert.doesNotMatch(empty.text,/5500|\$55\.00/)

 // 2. Partial baseline ($50.00 only, no explanation): shows observed cents and labels missing controls
 const partial=buildBugReport({
  baselineBySubtotal:new Map([[5000,5500]]),
  baselineSource:'live',
  explanation:'   '
 })
 assert.equal(partial.isComplete,false)
 assert.equal(partial.baselineObservedCount,1)
 assert.equal(partial.baselineDefectCount,1)
 assert.match(partial.text,/\$50\.00 \(5000 cents\): expected \$50\.00 \(5000 cents\) \| actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
 assert.match(partial.text,/\$49\.99 \(4999 cents\): expected \$54\.99 \(5499 cents\) \| actual MISSING \(not observed\) \[MISSING EVIDENCE\]/)
 assert.match(partial.text,/\$50\.01 \(5001 cents\): expected \$50\.01 \(5001 cents\) \| actual MISSING \(not observed\) \[MISSING EVIDENCE\]/)
 assert.match(partial.text,/Impact:\n- Baseline defect: \$50\.00 \(5000 cents\) order is overcharged by \$5\.00 \(500 cents\) \(actual 5500 cents vs expected 5000 cents\)\..*unverified/)
 assert.match(partial.text,/Missing Evidence:\n- Baseline receipts missing for \$49\.99 \(4999 cents\), \$50\.01 \(5001 cents\)\n- Learner explanation not entered/)

 // 3. Complete baseline (3/3 baskets + learner explanation)
 const complete=buildBugReport({
  baselineBySubtotal:new Map([[4999,5499],[5000,5500],[5001,5001]]),
  baselineSource:'before-capture',
  explanation:'Strict > 5000 charges 500 cents shipping at exactly 5000 cents.'
 })
 assert.equal(complete.isComplete,true)
 assert.equal(complete.missingItems.length,0)
 assert.equal(complete.uiState,'ready')
 assert.match(complete.text,/\$49\.99 \(4999 cents\): expected \$54\.99 \(5499 cents\) \| actual \$54\.99 \(5499 cents\) \| diff 0 cents \[MATCH\]/)
 assert.match(complete.text,/\$50\.00 \(5000 cents\): expected \$50\.00 \(5000 cents\) \| actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
 assert.match(complete.text,/\$50\.01 \(5001 cents\): expected \$50\.01 \(5001 cents\) \| actual \$50\.01 \(5001 cents\) \| diff 0 cents \[MATCH\]/)
 assert.match(complete.text,/Retest Evidence \(After Fix\):\n- Not captured\./)
 assert.match(complete.text,/isolating the defect to \$50\.00/)
 assert.match(complete.text,/Learner Explanation:\nStrict > 5000 charges 500 cents shipping at exactly 5000 cents\./)
 assert.match(complete.text,/Missing Evidence:\n- None \(all 3 baseline baskets and learner explanation recorded\)\./)

 // 4. Partial corrected retest: preserves original baseline defect AND labels missing retest controls
 const partialRetest=buildBugReport({
  baselineBySubtotal:new Map([[4999,5499],[5000,5500],[5001,5001]]),
  retestBySubtotal:new Map([[5000,5000]]),
  baselineSource:'before-capture',
  explanation:'Fixed >= 5000 in pricing.mjs and retested $50.00.'
 })
 assert.equal(partialRetest.isComplete,false)
 assert.equal(partialRetest.hasRetest,true)
 assert.match(partialRetest.text,/Baseline Evidence \(Before Fix — original defect preserved\):/)
 assert.match(partialRetest.text,/\$50\.00 \(5000 cents\): expected \$50\.00 \(5000 cents\) \| actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
 assert.match(partialRetest.text,/Retest Evidence \(After Fix — separate from Baseline\):/)
 assert.match(partialRetest.text,/\$50\.00 \(5000 cents\): expected \$50\.00 \(5000 cents\) \| actual \$50\.00 \(5000 cents\) \| vs baseline -500 cents \[FIXED\]/)
 assert.match(partialRetest.text,/\$49\.99 \(4999 cents\): expected \$54\.99 \(5499 cents\) \| actual MISSING \(not observed\) \[MISSING RETEST EVIDENCE\]/)
 assert.match(partialRetest.text,/Missing Evidence:\n- Retest receipts missing for \$49\.99 \(4999 cents\), \$50\.01 \(5001 cents\)/)

 // 5. Complete corrected retest: preserves original baseline defect and verifies fix separately
 const verifiedRetest=buildBugReport({
  baselineBySubtotal:new Map([[4999,5499],[5000,5500],[5001,5001]]),
  retestBySubtotal:new Map([[4999,5499],[5000,5000],[5001,5001]]),
  baselineSource:'before-capture',
  explanation:'Changed > to >= in pricing.mjs; $50.00 dropped from 5500 to 5000 cents.'
 })
 assert.equal(verifiedRetest.isComplete,true)
 assert.equal(verifiedRetest.uiState,'ready-verified')
 assert.match(verifiedRetest.text,/Baseline Evidence \(Before Fix — original defect preserved\):/)
 assert.match(verifiedRetest.text,/actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
 assert.match(verifiedRetest.text,/Retest Evidence \(After Fix — separate from Baseline\):/)
 assert.match(verifiedRetest.text,/\$49\.99 \(4999 cents\): expected \$54\.99 \(5499 cents\) \| actual \$54\.99 \(5499 cents\) \| vs baseline 0 cents \[CONTROL UNCHANGED\]/)
 assert.match(verifiedRetest.text,/\$50\.00 \(5000 cents\): expected \$50\.00 \(5000 cents\) \| actual \$50\.00 \(5000 cents\) \| vs baseline -500 cents \[FIXED\]/)
 assert.match(verifiedRetest.text,/\$50\.01 \(5001 cents\): expected \$50\.01 \(5001 cents\) \| actual \$50\.01 \(5001 cents\) \| vs baseline 0 cents \[CONTROL UNCHANGED\]/)
 assert.match(verifiedRetest.text,/Original baseline defect evidence is preserved above\./)
 assert.match(verifiedRetest.text,/Missing Evidence:\n- None \(all 3 baseline baskets, all 3 retest baskets, and learner explanation recorded\)\./)
})

test('interactive storefront builds selectable plain-text report from real receipts, safely renders learner input, preserves baseline across corrected retest, and never submits externally',async()=>{
 // Isolated corrected pricing fixture; starter pricing.mjs stays defective
 const tempDir=mkdtempSync(join(tmpdir(),'sdet-s03-fixture-'))
 let fixedQuote
 try{
  const starterSource=readFileSync(new URL('../docs/storefront/pricing.mjs',import.meta.url),'utf8')
  const fixedSource=starterSource.replace('subtotalCents > FREE_SHIPPING_THRESHOLD_CENTS','subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS')
  assert.notEqual(fixedSource,starterSource)
  const fixedFile=join(tempDir,'pricing.fixed.mjs')
  writeFileSync(fixedFile,fixedSource,'utf8')
  ;({quote:fixedQuote}=await import(pathToFileURL(fixedFile).href))
 }finally{
  rmSync(tempDir,{recursive:true,force:true})
 }

 let networkCalls=0
 const prevFetch=globalThis.fetch
 const prevXHR=globalThis.XMLHttpRequest
 const prevNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
 const copied=[]
 const fakeClip={async writeText(text){copied.push(text)}}
 try{
  globalThis.fetch=()=>{networkCalls+=1;throw new Error('Unexpected fetch')}
  globalThis.XMLHttpRequest=class{constructor(){networkCalls+=1;throw new Error('Unexpected XHR')}}
  Object.defineProperty(globalThis,'navigator',{
   configurable:true,
   value:{sendBeacon:()=>{networkCalls+=1;return false}}
  })

  const h=createHarness({clip:fakeClip})

  // Initial state: zero receipts observed -> no invented $55.00, missing evidence clearly labeled
  assert.doesNotMatch(h.reportOutputEl.value,/5500|\$55\.00/)
  assert.match(h.reportOutputEl.value,/MISSING \(not observed\)/)
  assert.match(h.reportStatusEl.textContent,/Missing evidence:/i)

  // Partial live observation ($50.00 only from starter pricing.mjs)
  h.cart.dataset.quote=JSON.stringify(quote(5000))
  h.frame.onload()
  assert.match(h.reportOutputEl.value,/actual \$55\.00 \(5500 cents\)/)
  assert.match(h.reportOutputEl.value,/\$49\.99 \(4999 cents\): expected \$54\.99 \(5499 cents\) \| actual MISSING \(not observed\)/)
  assert.match(h.reportOutputEl.value,/\$50\.01 \(5001 cents\): expected \$50\.01 \(5001 cents\) \| actual MISSING \(not observed\)/)

  // Complete live observation + unsafe HTML/script learner input rendered strictly as plain text
  h.cart.dataset.quote=JSON.stringify(quote(4999))
  h.observers.at(-1).trigger()
  h.cart.dataset.quote=JSON.stringify(quote(5001))
  h.observers.at(-1).trigger()
  const unsafeInput='<script>alert("xss")</script> & <img src=x onerror=1> boundary > 5000'
  h.reportExplanationEl.value=unsafeInput
  h.reportExplanationEl.oninput()
  assert.equal(h.reportOutputEl.children.length,0)
  assert.ok(h.reportOutputEl.value.includes(unsafeInput))
  assert.match(h.reportOutputEl.value,/Missing Evidence:\n- None \(all 3 baseline baskets and learner explanation recorded\)\./)
  assert.equal(h.reportStatusEl.className,'match')

  // Select text & copy report locally
  h.selectReportBtn.onclick()
  assert.equal(h.doc.activeElement,h.reportOutputEl)
  assert.equal(h.reportOutputEl.selected,true)
  assert.deepEqual(h.reportOutputEl.selectionRange,[0,h.reportOutputEl.value.length])
  await h.copyReportBtn.onclick()
  assert.equal(copied.length,1)
  assert.equal(copied[0],h.reportOutputEl.value)
  assert.match(h.reportStatusEl.textContent,/copied to clipboard/i)

  // Capture before-fix baseline, reload, and run partial + complete corrected retest
  h.captureBeforeBtn.onclick()
  h.reloadShop.onclick()
  // Baseline defect remains in report across reload
  assert.match(h.reportOutputEl.value,/actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
  assert.match(h.reportOutputEl.value,/Retest Evidence \(After Fix\):\n- Not captured\./)

  // Partial retest ($50.00 only)
  h.cart.dataset.quote=JSON.stringify(fixedQuote(5000))
  h.frame.onload()
  h.captureAfterBtn.onclick()
  assert.match(h.reportOutputEl.value,/Baseline Evidence \(Before Fix — original defect preserved\):/)
  assert.match(h.reportOutputEl.value,/actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
  assert.match(h.reportOutputEl.value,/Retest Evidence \(After Fix — separate from Baseline\):/)
  assert.match(h.reportOutputEl.value,/actual \$50\.00 \(5000 cents\) \| vs baseline -500 cents \[FIXED\]/)
  assert.match(h.reportOutputEl.value,/\[MISSING RETEST EVIDENCE\]/)

  // Complete retest (add both controls)
  h.cart.dataset.quote=JSON.stringify(fixedQuote(4999))
  h.observers.at(-1).trigger()
  h.cart.dataset.quote=JSON.stringify(fixedQuote(5001))
  h.observers.at(-1).trigger()
  h.captureAfterBtn.onclick()
  assert.match(h.reportOutputEl.value,/actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)
  assert.match(h.reportOutputEl.value,/\$49\.99 \(4999 cents\):.*\[CONTROL UNCHANGED\]/)
  assert.match(h.reportOutputEl.value,/\$50\.00 \(5000 cents\):.*\[FIXED\]/)
  assert.match(h.reportOutputEl.value,/\$50\.01 \(5001 cents\):.*\[CONTROL UNCHANGED\]/)
  assert.match(h.reportStatusEl.textContent,/original baseline defect preserved and retest fix verified/i)

  // Clear explanation clears only explanation and labels it missing while preserving receipts
  h.clearExplanationBtn.onclick()
  assert.equal(h.reportExplanationEl.value,'')
  assert.match(h.reportOutputEl.value,/Learner Explanation:\nMISSING \(learner explanation not entered\)\./)
  assert.match(h.reportOutputEl.value,/actual \$55\.00 \(5500 cents\) \| diff \+500 cents \[MISMATCH\]/)

  // Clipboard unavailable fallback selects text cleanly
  const hNoClip=createHarness({clip:null})
  await hNoClip.copyReportBtn.onclick()
  assert.equal(hNoClip.reportOutputEl.selected,true)
  assert.match(hNoClip.reportStatusEl.textContent,/Clipboard unavailable — report text selected/i)

  assert.equal(networkCalls,0,'bug report workflow must never make external network submissions')
 }finally{
  globalThis.fetch=prevFetch
  globalThis.XMLHttpRequest=prevXHR
  if(prevNavigator)Object.defineProperty(globalThis,'navigator',prevNavigator)
  else delete globalThis.navigator
 }
})

test('storefront markup connects node challenge.mjs with accessible self-reported outcome controls and never implies terminal inspection',()=>{
 const html=storefront(s=>`<pre>${s}</pre>`)
 assert.match(html,/node --test pricing\.test\.mjs/)
 assert.match(html,/node challenge\.mjs/)
 assert.match(html,/href="\.\/storefront\/challenge\.mjs"/)
 assert.match(html,/href="\.\/storefront\/README\.md"/)
 assert.match(html,/href="\.\/storefront\/index\.html"/)
 assert.match(html,/href="#lesson-1-2"/)
 assert.match(html,/href="#lesson-1-3"/)

 const sectionMatch=html.match(/<section class="challengePanel"[\s\S]*?<\/section>/)
 assert.ok(sectionMatch,'expected challengePanel section in storefront markup')
 const panel=sectionMatch[0]
 assert.match(panel,/aria-labelledby="challengeHeading"/)
 assert.match(panel,/id="challengeHeading"/)
 assert.match(panel,/Self-reported from your terminal · site cannot inspect terminal/i)
 assert.match(panel,/id="challengeHint"/)
 assert.match(panel,/<label for="challengeOutcome">/)
 assert.match(panel,/<select id="challengeOutcome"[^>]*aria-describedby="challengeHint"/)
 assert.match(panel,/<label for="challengeNextCase">/)
 assert.match(panel,/<select id="challengeNextCase"[^>]*aria-describedby="challengeHint"/)
 assert.match(panel,/id="checkChallenge"[^>]*type="button"|type="button"[^>]*id="checkChallenge"/)
 assert.match(panel,/id="resetChallenge"[^>]*type="button"|type="button"[^>]*id="resetChallenge"/)
 assert.match(panel,/id="challengeFeedback"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(panel,/id="challengeVerdict"/)
 assert.match(panel,/id="challengeWhy"/)
 assert.match(panel,/id="challengeNext"/)

 for(const outcome of CHALLENGE_OUTCOMES){
  assert.match(panel,new RegExp(`<option value="${outcome.id}">`))
 }
 for(const action of CHALLENGE_ACTIONS){
  assert.match(panel,new RegExp(`<option value="${action.id}">`))
 }

 // Local self-reported panel only: no form submission and no simulated terminal
 assert.doesNotMatch(panel,/<form\b/i)
 assert.doesNotMatch(panel,/\baction=/i)
 assert.doesNotMatch(panel,/type="submit"/i)
})

test('evaluateChallengeSelfReport matches real node challenge.mjs outcomes for missed defect, valid detection, invalid control, and S05 diagnostics',()=>{
 // Verify intentional starter defect remains untouched
 assert.equal(quote(5000).total,5500)

 // 1. Real starter test -> missed defect (DEFECT NOT CAUGHT)
 const starterCli=runChallenge({testFilePath:DEFAULT_TEST_PATH})
 assert.equal(starterCli.outcome,'not-detected')
 assert.equal(starterCli.summary,'DEFECT NOT CAUGHT')

 const missedDistractor=evaluateChallengeSelfReport(starterCli.outcome,'add-another-below')
 assert.equal(missedDistractor.status,'misaligned')
 assert.equal(missedDistractor.isAligned,false)
 assert.equal(missedDistractor.isValidDetection,false)
 assert.equal(missedDistractor.selfReported,true)
 assert.match(missedDistractor.verdict,/self-reported DEFECT NOT CAUGHT/i)
 assert.match(missedDistractor.explanation,/green starter.*\$10\.00 \(1000 cents\)/i)
 assert.match(missedDistractor.nextStep,/\$25\.00.*both stay green.*5000 cents/i)

 const missedPremature=evaluateChallengeSelfReport(starterCli.outcome,'keep-regression-verify-fix')
 assert.equal(missedPremature.status,'misaligned')
 assert.equal(missedPremature.isValidDetection,false)
 assert.match(missedPremature.nextStep,/Do not treat a suite that passed on the defective copy/i)

 const missedAligned=evaluateChallengeSelfReport(starterCli.outcome,'add-5000-boundary')
 assert.equal(missedAligned.status,'aligned')
 assert.equal(missedAligned.isAligned,true)
 assert.equal(missedAligned.isValidDetection,false)
 assert.equal(missedAligned.summary,starterCli.summary)
 assert.match(missedAligned.nextStep,/5000 cents.*shipping 0.*total 5000/i)

 // 2. Real disposable fixtures for valid detection, invalid control, and S05 diagnostics
 const tempDir=mkdtempSync(join(tmpdir(),'sdet-s06-fixtures-'))
 try{
  const fixtures=[
   {
    name:'valid-detection.test.mjs',
    source:`import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';
test('boundary 4999/5000/5001', () => {
  assert.equal(quote(4999).total, 5499);
  assert.equal(quote(5000).total, 5000);
  assert.equal(quote(5001).total, 5001);
});\n`,
    expectedOutcome:'detected',
    expectedAction:'keep-regression-verify-fix',
    wrongAction:'add-5000-boundary',
    validDetection:true
   },
   {
    name:'invalid-control.test.mjs',
    source:`import test from 'node:test';
import assert from 'node:assert/strict';
import { quote } from './pricing.mjs';
test('expects buggy $55 total', () => {
  assert.equal(quote(5000).total, 5500);
});\n`,
    expectedOutcome:'control-failed',
    expectedAction:'fix-control-expectation',
    wrongAction:'keep-regression-verify-fix',
    validDetection:false
   },
   {
    name:'syntax-error.test.mjs',
    source:`import { quote } from './pricing.mjs';\ntest('broken', () => { const x = ; });\n`,
    expectedOutcome:'syntax-error',
    expectedAction:'fix-syntax-or-import',
    wrongAction:'keep-regression-verify-fix',
    validDetection:false
   },
   {
    name:'zero-tests.test.mjs',
    source:`import test from 'node:test';\ntest.skip('skipped boundary', () => {});\n`,
    expectedOutcome:'zero-tests',
    expectedAction:'activate-test-case',
    wrongAction:'keep-regression-verify-fix',
    validDetection:false
   },
   {
    name:'timeout.test.mjs',
    source:`import test from 'node:test';\ntest('hangs', { timeout: 60 }, () => new Promise(() => {}));\n`,
    expectedOutcome:'timeout',
    expectedAction:'fix-timeout-hang',
    wrongAction:'keep-regression-verify-fix',
    validDetection:false
   },
   {
    name:'runtime-error.test.mjs',
    source:`import test from 'node:test';\ntest('crashes', () => { throw new ReferenceError('missingVar is not defined'); });\n`,
    expectedOutcome:'runtime-error',
    expectedAction:'fix-runtime-error',
    wrongAction:'keep-regression-verify-fix',
    validDetection:false
   }
  ]

  for(const fx of fixtures){
   const filePath=join(tempDir,fx.name)
   writeFileSync(filePath,fx.source,'utf8')
   const cli=runChallenge({testFilePath:filePath,timeoutMs:1500})
   assert.equal(cli.outcome,fx.expectedOutcome,`expected CLI outcome ${fx.expectedOutcome} for ${fx.name}`)

   const aligned=evaluateChallengeSelfReport(cli.outcome,fx.expectedAction)
   assert.equal(aligned.status,'aligned')
   assert.equal(aligned.isAligned,true)
   assert.equal(aligned.isValidDetection,fx.validDetection)
   assert.equal(aligned.summary,cli.summary)
   assert.equal(aligned.selfReported,true)

   const misaligned=evaluateChallengeSelfReport(cli.outcome,fx.wrongAction)
   assert.equal(misaligned.status,'misaligned')
   assert.equal(misaligned.isAligned,false)
   assert.equal(misaligned.isValidDetection,fx.validDetection)
  }

  // Specific assertions for invalid control and valid detection feedback text
  const invalidCtrlWrong=evaluateChallengeSelfReport('control-failed','keep-regression-verify-fix')
  assert.match(invalidCtrlWrong.explanation,/Invalid control — not proof of detection/i)
  assert.match(invalidCtrlWrong.nextStep,/correct control.*fix the failing assertion/i)

  const validDetRight=evaluateChallengeSelfReport('detected','keep-regression-verify-fix')
  assert.equal(validDetRight.uiState,'aligned-detected')
  assert.match(validDetRight.verdict,/Valid detection confirmed.*self-reported DEFECT CAUGHT/i)
  assert.match(validDetRight.explanation,/correct pricing copy \(control\) passed.*defective copy failed/i)
  assert.match(validDetRight.nextStep,/change > to >= in docs\/storefront\/pricing\.mjs/i)
 }finally{
  rmSync(tempDir,{recursive:true,force:true})
 }

 // 3. Missing inputs never pretend to inspect the terminal
 const noOutcome=evaluateChallengeSelfReport('','')
 assert.equal(noOutcome.status,'missing-outcome')
 assert.equal(noOutcome.uiState,'invalid')
 assert.match(noOutcome.explanation,/cannot inspect your terminal/i)

 const noAction=evaluateChallengeSelfReport('control-failed','')
 assert.equal(noAction.status,'missing-action')
 assert.equal(noAction.uiState,'invalid')
 assert.match(noAction.explanation,/Invalid control/i)
})

test('interactive storefront challenge panel validates selections, explains missed defect, invalid control, and valid detection, survives reload, and resets cleanly',()=>{
 const h=createHarness()

 // 1. Blank submission flags outcome select and focuses it
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeOutcomeEl.getAttribute('aria-invalid'),'true')
 assert.equal(h.doc.activeElement,h.challengeOutcomeEl)
 assert.equal(h.challengeFeedbackEl.dataset.state,'invalid')
 assert.match(h.challengeWhyEl.textContent,/cannot inspect your terminal/i)

 // 2. Outcome chosen without next action explains outcome and flags next-case select
 h.challengeOutcomeEl.value='not-detected'
 h.challengeOutcomeEl.onchange()
 assert.equal(h.challengeOutcomeEl.hasAttribute('aria-invalid'),false)
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeNextCaseEl.getAttribute('aria-invalid'),'true')
 assert.equal(h.doc.activeElement,h.challengeNextCaseEl)
 assert.match(h.challengeWhyEl.textContent,/green starter/i)

 // 3. Missed defect + weak $25.00 distractor -> misaligned feedback
 h.challengeNextCaseEl.value='add-another-below'
 h.challengeNextCaseEl.onchange()
 assert.equal(h.challengeNextCaseEl.hasAttribute('aria-invalid'),false)
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeFeedbackEl.dataset.state,'misaligned')
 assert.equal(h.challengeVerdictEl.className,'predictMismatch')
 assert.match(h.challengeNextEl.textContent,/\$25\.00.*both stay green/i)

 // 4. Switching to $50.00 boundary assertion -> aligned feedback
 h.challengeNextCaseEl.value='add-5000-boundary'
 h.challengeNextCaseEl.onchange()
 assert.match(h.challengeVerdictEl.textContent,/Selection changed/i)
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeFeedbackEl.dataset.state,'aligned')
 assert.equal(h.challengeVerdictEl.className,'match')
 assert.match(h.challengeNextEl.textContent,/5000 cents/i)

 // 5. Reloading the store keeps the self-reported challenge state while preserving S01-S03
 h.reloadShop.onclick()
 assert.equal(h.challengeOutcomeEl.value,'not-detected')
 assert.equal(h.challengeNextCaseEl.value,'add-5000-boundary')
 assert.equal(h.challengeFeedbackEl.dataset.state,'aligned')

 // 6. Invalid control -> misaligned on premature fix, aligned on fixing control expectation
 h.challengeOutcomeEl.value='control-failed'
 h.challengeNextCaseEl.value='keep-regression-verify-fix'
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeFeedbackEl.dataset.state,'misaligned')
 assert.match(h.challengeWhyEl.textContent,/Invalid control/i)
 h.challengeNextCaseEl.value='fix-control-expectation'
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeFeedbackEl.dataset.state,'aligned')
 assert.match(h.challengeNextEl.textContent,/make the correct control pass first/i)

 // 7. Valid detection -> aligned-detected state
 h.challengeOutcomeEl.value='detected'
 h.challengeNextCaseEl.value='keep-regression-verify-fix'
 h.checkChallengeBtn.onclick()
 assert.equal(h.challengeFeedbackEl.dataset.state,'aligned-detected')
 assert.equal(h.challengeVerdictEl.className,'match')
 assert.match(h.challengeVerdictEl.textContent,/Valid detection confirmed/i)

 // 8. Reset clears selects, aria-invalid, and feedback
 h.resetChallengeBtn.onclick()
 assert.equal(h.challengeOutcomeEl.value,'')
 assert.equal(h.challengeNextCaseEl.value,'')
 assert.equal(h.challengeOutcomeEl.hasAttribute('aria-invalid'),false)
 assert.equal(h.challengeNextCaseEl.hasAttribute('aria-invalid'),false)
 assert.equal(h.challengeFeedbackEl.dataset.state,'idle')
 assert.match(h.challengeVerdictEl.textContent,/Challenge interpretation cleared/i)
 assert.equal(h.challengeWhyEl.textContent,'')
 assert.equal(h.challengeNextEl.textContent,'')
})
