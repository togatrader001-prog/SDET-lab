const money=n=>'$'+(n/100).toFixed(2)

export const BASKETS=[
 {subtotal:4999,promised:5499,label:'$49.99',rule:'below $50.00 adds $5.00 shipping'},
 {subtotal:5000,promised:5000,label:'$50.00',rule:'$50.00 or more qualifies for free shipping'},
 {subtotal:5001,promised:5001,label:'$50.01',rule:'$50.00 or more qualifies for free shipping'}
]

const basketBySubtotal=new Map(BASKETS.map(b=>[b.subtotal,b]))

export function parseDollarInput(raw){
 if(typeof raw!=='string'||!raw.trim()){
  return {ok:false,reason:'blank',message:'Enter a predicted total (for example 50 or 50.00).'}
 }
 const match=raw.trim().match(/^\$?\s*(\d+)(?:\.(\d{2}))?$/)
 if(!match){
  return {ok:false,reason:'malformed',message:'Enter a valid dollar amount like 50 or 50.00.'}
 }
 const cents=Number(match[1])*100+Number(match[2]||'0')
 if(!Number.isSafeInteger(cents)){
  return {ok:false,reason:'malformed',message:'Enter a valid dollar amount like 50 or 50.00.'}
 }
 return {ok:true,cents}
}

export function gradePrediction(subtotal,rawInput,observedTotal=null){
 const basket=basketBySubtotal.get(subtotal)
 if(!basket)throw new RangeError('Unknown storefront basket: '+subtotal)
 const parsed=parseDollarInput(rawInput)
 const storeObserved=Number.isInteger(observedTotal)
 const storeMismatch=storeObserved&&observedTotal!==basket.promised
 if(!parsed.ok){
  return {
   subtotal,
   promised:basket.promised,
   predicted:null,
   status:'invalid',
   reason:parsed.reason,
   predictionCorrect:false,
   storeObserved,
   observedTotal:storeObserved?observedTotal:null,
   storeMismatch,
   message:parsed.message,
   detail:''
  }
 }
 const predictionCorrect=parsed.cents===basket.promised
 if(predictionCorrect){
  if(!storeObserved){
   return {
    subtotal,
    promised:basket.promised,
    predicted:parsed.cents,
    status:'correct',
    reason:null,
    predictionCorrect:true,
    storeObserved:false,
    observedTotal:null,
    storeMismatch:false,
    message:'Prediction correct ('+money(basket.promised)+' by the shipping promise).',
    detail:'Try the '+basket.label+' basket below to compare with the store.'
   }
  }
  if(storeMismatch){
   return {
    subtotal,
    promised:basket.promised,
    predicted:parsed.cents,
    status:'correct-store-mismatch',
    reason:null,
    predictionCorrect:true,
    storeObserved:true,
    observedTotal,
    storeMismatch:true,
    message:'Prediction correct ('+money(basket.promised)+' matches the shipping promise).',
    detail:'Store mismatch: cart shows '+money(observedTotal)+' instead of '+money(basket.promised)+'.'
   }
  }
  return {
   subtotal,
   promised:basket.promised,
   predicted:parsed.cents,
   status:'correct',
   reason:null,
   predictionCorrect:true,
   storeObserved:true,
   observedTotal,
   storeMismatch:false,
   message:'Prediction correct ('+money(basket.promised)+').',
   detail:'Store receipt matches ('+money(observedTotal)+').'
  }
 }
 let detail=''
 if(storeObserved&&storeMismatch){
  detail=parsed.cents===observedTotal
   ?'The store also shows '+money(observedTotal)+', which is a store mismatch against the '+money(basket.promised)+' promise.'
   :'Store mismatch observed: cart shows '+money(observedTotal)+' instead of '+money(basket.promised)+'.'
 }else if(storeObserved){
  detail='Store receipt shows '+money(observedTotal)+', matching the shipping promise.'
 }
 return {
  subtotal,
  promised:basket.promised,
  predicted:parsed.cents,
  status:'incorrect',
  reason:null,
  predictionCorrect:false,
  storeObserved,
  observedTotal:storeObserved?observedTotal:null,
  storeMismatch,
  message:'Prediction '+money(parsed.cents)+' misses the shipping promise: '+basket.rule+' (expected '+money(basket.promised)+').',
  detail
 }
}

export function gradeAllPredictions(inputsBySubtotal,observedBySubtotal=new Map()){
 const readValue=sub=>inputsBySubtotal instanceof Map?inputsBySubtotal.get(sub):inputsBySubtotal?.[sub]
 const readObserved=sub=>observedBySubtotal instanceof Map?observedBySubtotal.get(sub):observedBySubtotal?.[sub]
 const results=BASKETS.map(b=>gradePrediction(b.subtotal,readValue(b.subtotal)??'',readObserved(b.subtotal)??null))
 const invalidCount=results.filter(r=>r.status==='invalid').length
 const correctCount=results.filter(r=>r.predictionCorrect).length
 const validCount=results.length-invalidCount
 const mismatched=results.filter(r=>r.storeMismatch)
 const mismatchedLabels=mismatched.map(r=>basketBySubtotal.get(r.subtotal).label).join(', ')
 const allObserved=results.every(r=>r.storeObserved)
 let summary=''
 if(invalidCount>0){
  summary='Fix '+invalidCount+(invalidCount===1?' invalid prediction':' invalid predictions')+' (use dollar amounts like 50 or 50.00). '+correctCount+' / '+results.length+' currently match the shipping promise.'
 }else if(correctCount===results.length){
  if(mismatched.length>0){
   summary=correctCount+' / '+results.length+' predictions match the shipping promise. Store mismatch observed at '+mismatchedLabels+': your prediction is right and the store total disagrees.'
  }else if(allObserved){
   summary=correctCount+' / '+results.length+' predictions match the shipping promise and all observed store totals agree.'
  }else{
   summary=correctCount+' / '+results.length+' predictions match the shipping promise. Try all three baskets in the store below to check for a store mismatch.'
  }
 }else{
  summary=correctCount+' / '+results.length+' predictions match the shipping promise. Recheck the $50.00 free-shipping cutoff'+(mismatched.length>0?' (store mismatch observed at '+mismatchedLabels+')':'')+'.'
 }
 return {results,validCount,correctCount,invalidCount,mismatchCount:mismatched.length,summary}
}

function readReceipt(source,subtotal){
 if(!source)return null
 const value=source instanceof Map?source.get(subtotal):source[subtotal]
 return Number.isInteger(value)?value:null
}

export function compareReceiptRuns(beforeBySubtotal=null,afterBySubtotal=null){
 const hasBefore=beforeBySubtotal!==null&&beforeBySubtotal!==undefined
 const hasAfter=afterBySubtotal!==null&&afterBySubtotal!==undefined
 const rows=BASKETS.map(basket=>{
  const before=readReceipt(beforeBySubtotal,basket.subtotal)
  const after=readReceipt(afterBySubtotal,basket.subtotal)
  const beforeObserved=before!==null
  const afterObserved=after!==null
  const beforeMatches=beforeObserved&&before===basket.promised
  const afterMatches=afterObserved&&after===basket.promised
  let status='idle'
  let passed=false
  let delta=null
  let beforeText='Not captured'
  let afterText='Not captured'
  let resultText='Waiting for baseline'
  if(!hasBefore&&!hasAfter){
   // Keep default idle labels
  }else if(hasBefore&&!hasAfter){
   if(!beforeObserved){
    status='missing-before'
    beforeText='Missing (not observed)'
    resultText='Missing before-fix observation'
   }else if(beforeMatches){
    status='baseline-match'
    beforeText=money(before)+' (matches)'
    resultText='Baseline saved · reload to retest'
   }else{
    status='baseline-mismatch'
    beforeText=money(before)+' (mismatch)'
    resultText='Mismatch recorded · reload to retest'
   }
  }else if(!beforeObserved&&!afterObserved){
   status='missing'
   beforeText='Missing (not observed)'
   afterText='Missing (not observed)'
   resultText='Missing before and after · not passing'
  }else if(!beforeObserved&&afterObserved){
   status='missing-before'
   beforeText='Missing (not observed)'
   afterText=money(after)
   resultText='Missing before-fix observation · not passing'
  }else if(beforeObserved&&!afterObserved){
   status='missing-after'
   beforeText=money(before)
   afterText='Missing (not observed)'
   resultText='Missing after-fix observation · not passing'
  }else{
   delta=after-before
   beforeText=money(before)
   afterText=money(after)
   if(!beforeMatches&&afterMatches){
    status='fixed'
    passed=true
    resultText='Fixed ('+money(before)+' → '+money(after)+')'
   }else if(beforeMatches&&afterMatches){
    status='unchanged-pass'
    passed=true
    resultText='Control unchanged ('+money(after)+')'
   }else if(beforeMatches&&!afterMatches){
    status='regressed'
    resultText='Regressed ('+money(before)+' → '+money(after)+', expected '+money(basket.promised)+')'
   }else if(before===after){
    status='still-failing'
    resultText='Still mismatched ('+money(after)+', expected '+money(basket.promised)+')'
   }else{
    status='changed-mismatch'
    resultText='Changed mismatch ('+money(before)+' → '+money(after)+', expected '+money(basket.promised)+')'
   }
  }
  return {
   subtotal:basket.subtotal,
   label:basket.label,
   promised:basket.promised,
   before,
   after,
   beforeObserved,
   afterObserved,
   delta,
   status,
   passed,
   beforeText,
   afterText,
   resultText
  }
 })
 const beforeCount=rows.filter(r=>r.beforeObserved).length
 const afterCount=rows.filter(r=>r.afterObserved).length
 const completeCount=rows.filter(r=>r.beforeObserved&&r.afterObserved).length
 const missingBefore=rows.filter(r=>!r.beforeObserved)
 const missingAfter=rows.filter(r=>!r.afterObserved)
 const missingCount=hasBefore||hasAfter?rows.filter(r=>!r.beforeObserved||(hasAfter&&!r.afterObserved)).length:0
 const fixedRows=rows.filter(r=>r.status==='fixed')
 const unchangedRows=rows.filter(r=>r.status==='unchanged-pass')
 const passedCount=rows.filter(r=>r.passed).length
 const regressedRows=rows.filter(r=>r.status==='regressed')
 const failingRows=rows.filter(r=>r.status==='still-failing'||r.status==='changed-mismatch')
 const verifiedFix=hasBefore&&hasAfter&&completeCount===rows.length&&passedCount===rows.length&&fixedRows.length>0
 let overallStatus='idle'
 let summary='Try the baskets in the store, then capture your before-fix receipts before editing pricing.mjs.'
 if(hasBefore&&!hasAfter){
  const baselineMismatch=rows.filter(r=>r.status==='baseline-mismatch')
  if(beforeCount===rows.length){
   overallStatus='baseline-ready'
   summary='Before-fix baseline captured ('+beforeCount+' / '+rows.length+' baskets'+(baselineMismatch.length?'; mismatch at '+baselineMismatch.map(r=>r.label).join(', '):'')+'). Edit pricing.mjs, click Reload store, try all three baskets again, then capture after-fix receipts.'
  }else{
   overallStatus='baseline-partial'
   summary='Partial before-fix baseline captured ('+beforeCount+' / '+rows.length+' baskets; missing '+missingBefore.map(r=>r.label).join(', ')+'). Untried baskets are marked missing and will not count as passing.'
  }
 }else if(hasAfter){
  if(verifiedFix){
   overallStatus='verified'
   const fixedText=fixedRows.map(r=>r.label+' changed from '+money(r.before)+' to '+money(r.after)).join(', ')
   const controlText=unchangedRows.length===2
    ?'both controls ('+unchangedRows.map(r=>r.label).join(', ')+') unchanged'
    :unchangedRows.length>0
     ?'control'+(unchangedRows.length===1?' ':'s ')+'('+unchangedRows.map(r=>r.label).join(', ')+') unchanged'
     :''
   summary='Fix verified ('+passedCount+' / '+rows.length+'): '+fixedText+(controlText?' with '+controlText:'')+'.'
  }else if(completeCount<rows.length){
   overallStatus='incomplete'
   const gaps=[]
   if(missingBefore.length)gaps.push('missing before-fix for '+missingBefore.map(r=>r.label).join(', '))
   if(missingAfter.length)gaps.push('missing after-fix for '+missingAfter.map(r=>r.label).join(', '))
   if(regressedRows.length)gaps.push('regression at '+regressedRows.map(r=>r.label).join(', '))
   if(failingRows.length)gaps.push('mismatch remains at '+failingRows.map(r=>r.label).join(', '))
   const fixedDetail=fixedRows.length
    ?' '+fixedRows.map(r=>r.label+' changed from '+money(r.before)+' to '+money(r.after)).join(', ')+', but untried baskets are marked missing and do not count as passing.'
    :' Untried baskets are marked missing and do not count as passing.'
   summary='Incomplete comparison ('+passedCount+' / '+rows.length+' verified; '+gaps.join('; ')+').'+fixedDetail
  }else if(regressedRows.length>0){
   overallStatus='regressed'
   summary='Regression detected ('+passedCount+' / '+rows.length+' match promise after reload): '+regressedRows.map(r=>r.label).join(', ')+' regressed. Recheck the shipping boundary in pricing.mjs.'
  }else if(failingRows.length>0){
   overallStatus='mismatch'
   summary='Fix not verified ('+passedCount+' / '+rows.length+' match promise after reload): mismatch remains at '+failingRows.map(r=>r.label).join(', ')+'. Save your fix in pricing.mjs, reload the store and recapture.'
  }else{
   overallStatus='no-baseline-defect'
   summary='No change to verify ('+passedCount+' / '+rows.length+' matched the shipping promise before and after; no before-fix mismatch was captured).'
  }
 }
 return {
  rows,
  hasBefore,
  hasAfter,
  beforeCount,
  afterCount,
  completeCount,
  missingBeforeCount:hasBefore?missingBefore.length:0,
  missingAfterCount:hasAfter?missingAfter.length:0,
  missingCount,
  fixedCount:fixedRows.length,
  unchangedPassCount:unchangedRows.length,
  passedCount,
  regressedCount:regressedRows.length,
  stillFailingCount:failingRows.length,
  verifiedFix,
  overallStatus,
  summary
 }
}

export function storefront(code){
 return `<article class="storeLesson">
 <div class="between"><h2>1. Reproduce the complaint</h2><a href="./storefront/index.html" target="_blank" rel="noopener">Full store ↗</a></div>
 <p>First predict the receipt total for each quick basket from the shipping promise ($5.00 below $50.00; free at $50.00 or more). Then try all three in the shop, place a practice order and inspect the receipt. No payment is taken.</p>
 <section class="predictPanel" aria-labelledby="predictHeading">
  <div class="between"><h3 id="predictHeading">Predict each receipt total</h3><span class="predictRule">Shipping promise: $5.00 below $50.00 · Free from $50.00</span></div>
  <form id="predictionForm" novalidate>
   <div class="predictGrid">${BASKETS.map(b=>`
    <div class="predictCard" id="predictCard${b.subtotal}" data-state="idle">
     <label for="predict${b.subtotal}">${b.label} basket</label>
     <input id="predict${b.subtotal}" name="predict${b.subtotal}" type="text" inputmode="decimal" autocomplete="off" placeholder="$0.00" aria-describedby="predictNote${b.subtotal}">
     <p id="predictNote${b.subtotal}" class="predictNote"></p>
    </div>`).join('')}
   </div>
   <div class="predictActions">
    <button type="submit" id="checkPredictions">Check predictions</button>
    <button type="button" id="resetPredictions">Clear predictions</button>
    <p id="predictionSummary" role="status" aria-live="polite"></p>
   </div>
  </form>
 </section>
 <div id="basketEvidence" aria-label="Live basket readings"></div>
 <section class="comparePanel" aria-labelledby="compareHeading">
  <div class="between">
   <h3 id="compareHeading">Compare before and after a fix</h3>
   <span id="compareStage" class="predictRule">Step 1: Try baskets, then capture before-fix receipts</span>
  </div>
  <div class="compareActions">
   <button type="button" id="captureBefore">Capture before-fix receipts</button>
   <button type="button" id="captureAfter">Capture after-fix receipts</button>
   <button type="button" id="clearComparison">Clear comparison</button>
  </div>
  <p id="compareSummary" role="status" aria-live="polite">Try the baskets in the store, then capture your before-fix receipts before editing pricing.mjs.</p>
  <div class="compareTableWrap">
   <table class="compareTable" aria-describedby="compareSummary">
    <thead>
     <tr>
      <th scope="col">Basket</th>
      <th scope="col">Expected</th>
      <th scope="col">Before fix</th>
      <th scope="col">After fix</th>
      <th scope="col">Result</th>
     </tr>
    </thead>
    <tbody>${BASKETS.map(b=>`
     <tr id="compareRow${b.subtotal}" data-state="idle">
      <th scope="row">${b.label}</th>
      <td>${money(b.promised)}</td>
      <td id="compareBefore${b.subtotal}">Not captured</td>
      <td id="compareAfter${b.subtotal}">Not captured</td>
      <td id="compareStatus${b.subtotal}">Waiting for baseline</td>
     </tr>`).join('')}
    </tbody>
   </table>
  </div>
 </section>
 <div class="between"><p id="shopStatus" role="status">Opening the store…</p><button id="reloadShop" type="button">Reload store ↻</button></div>
 <iframe id="shopFrame" title="Field Supply shopping cart"></iframe>
 <div class="storeSteps">
 <div><h2>2. Test the same code</h2>
 <p>Open <b>docs/storefront</b> in VS Code. The cart in <a href="./storefront/ui.mjs" target="_blank" rel="noopener">ui.mjs</a> and the <a href="./storefront/pricing.test.mjs" target="_blank" rel="noopener">Node test</a> both import <a href="./storefront/pricing.mjs" target="_blank" rel="noopener">pricing.mjs</a>.</p>
 <p>Run this in that folder’s terminal. The site cannot see the terminal output.</p>
 ${code('node --test pricing.test.mjs',true)}
 <p>Why can the $10 starter pass? Add checks for 4999, 5000 and 5001 cents. Rerun before changing the pricing rule.</p></div>
 <div><h2>3. Verify the receipt</h2>
 <p>Use the failing assertion to find the extra fee. Edit the comparison in <b>pricing.mjs</b>, save and run the same command again. Reload the store above, repeat the three baskets and capture after-fix receipts to confirm $55.00 becomes $50.00 while both controls stay unchanged.</p>
 <details><summary>Need a hint?</summary><p>Compare the fee with the total. Which input distinguishes a strict cutoff from an inclusive one? Open <b>solution.md</b> in the same folder for the worked test.</p></details>
 <p>What does the real receipt show that a unit test of the pricing function cannot?</p></div>
 </div>
 <footer><a href="#lesson-1-2">← Practice</a><a href="#lesson-1-3">Review →</a></footer>
 </article>`
}

export function connectStore({doc=document,loc=location,Observer=MutationObserver}={}){
 const frame=doc.getElementById('shopFrame')
 const status=doc.getElementById('shopStatus')
 const evidence=doc.getElementById('basketEvidence')
 const form=doc.getElementById('predictionForm')
 const resetBtn=doc.getElementById('resetPredictions')
 const summaryEl=doc.getElementById('predictionSummary')
 const captureBeforeBtn=doc.getElementById('captureBefore')
 const captureAfterBtn=doc.getElementById('captureAfter')
 const clearCompareBtn=doc.getElementById('clearComparison')
 const compareStageEl=doc.getElementById('compareStage')
 const compareSummaryEl=doc.getElementById('compareSummary')
 const promises=new Map(BASKETS.map(b=>[b.subtotal,b.promised]))
 const observed=new Map()
 let checked=false
 let loadGeneration=0
 let beforeCapture=null
 let afterCapture=null

 function rowStateName(rowStatus){
  if(rowStatus==='fixed')return 'fixed'
  if(rowStatus==='unchanged-pass')return 'unchanged'
  if(rowStatus==='missing'||rowStatus==='missing-before'||rowStatus==='missing-after')return 'missing'
  if(rowStatus==='regressed'||rowStatus==='still-failing'||rowStatus==='changed-mismatch')return 'mismatch'
  if(rowStatus==='baseline-mismatch')return 'baseline-mismatch'
  if(rowStatus==='baseline-match')return 'baseline'
  return 'idle'
 }

 function rowResultClass(rowStatus){
  if(rowStatus==='fixed'||rowStatus==='unchanged-pass')return 'match'
  if(rowStatus==='missing'||rowStatus==='missing-before'||rowStatus==='missing-after'||rowStatus==='baseline-mismatch')return 'predictMismatch'
  if(rowStatus==='regressed'||rowStatus==='still-failing'||rowStatus==='changed-mismatch')return 'miss'
  return 'predictDetail'
 }

 function updateCompareStage(){
  if(!compareStageEl)return
  if(!beforeCapture){
   compareStageEl.textContent=observed.size>0
    ?'Live readings: '+observed.size+' / '+BASKETS.length+' ready for before-fix capture'
    :'Step 1: Try baskets, then capture before-fix receipts'
   return
  }
  if(loadGeneration<=beforeCapture.generation){
   compareStageEl.textContent='Baseline saved ('+beforeCapture.receipts.size+' / '+BASKETS.length+') · Reload store after fixing pricing.mjs'
   return
  }
  if(!afterCapture){
   compareStageEl.textContent=observed.size>0
    ?'Store reloaded · '+observed.size+' / '+BASKETS.length+' fresh reading'+(observed.size===1?'':'s')+' ready for after-fix capture'
    :'Store reloaded · Try baskets to collect fresh after-fix receipts'
   return
  }
  if(afterCapture.generation<loadGeneration){
   compareStageEl.textContent=observed.size>0
    ?'Store reloaded · '+observed.size+' / '+BASKETS.length+' fresh reading'+(observed.size===1?'':'s')+' ready to recapture after-fix'
    :'Store reloaded · Try baskets before recapturing after-fix receipts'
   return
  }
  compareStageEl.textContent='Before ('+beforeCapture.receipts.size+' / '+BASKETS.length+') vs After ('+afterCapture.receipts.size+' / '+BASKETS.length+') captured'
 }

 function renderComparison({notice='',noticeClass=''}={}){
  const report=compareReceiptRuns(beforeCapture?.receipts??null,afterCapture?.receipts??null)
  for(const row of report.rows){
   const tr=doc.getElementById('compareRow'+row.subtotal)
   const beforeCell=doc.getElementById('compareBefore'+row.subtotal)
   const afterCell=doc.getElementById('compareAfter'+row.subtotal)
   const statusCell=doc.getElementById('compareStatus'+row.subtotal)
   if(tr)tr.dataset.state=rowStateName(row.status)
   if(beforeCell){
    beforeCell.textContent=row.beforeText
    beforeCell.className=row.status==='missing'||row.status==='missing-before'?'predictMismatch':row.status==='baseline-mismatch'?'miss':''
   }
   if(afterCell){
    afterCell.textContent=row.afterText
    afterCell.className=row.status==='missing'||row.status==='missing-after'?'predictMismatch':row.status==='fixed'||row.status==='unchanged-pass'?'match':row.status==='regressed'||row.status==='still-failing'||row.status==='changed-mismatch'?'miss':''
   }
   if(statusCell){
    statusCell.textContent=row.resultText
    statusCell.className=rowResultClass(row.status)
   }
  }
  if(compareSummaryEl){
   if(notice){
    compareSummaryEl.textContent=notice
    compareSummaryEl.className=noticeClass||'predictError'
   }else{
    compareSummaryEl.textContent=report.summary
    compareSummaryEl.className=report.overallStatus==='verified'
     ?'match'
     :report.overallStatus==='regressed'||report.overallStatus==='mismatch'
      ?'miss'
      :report.overallStatus==='incomplete'||report.overallStatus==='baseline-partial'||report.overallStatus==='no-baseline-defect'
       ?'predictMismatch'
       :'predictDetail'
   }
  }
  updateCompareStage()
  return report
 }

 function renderPredictions({focusInvalid=false}={}){
  if(!form||!summaryEl)return null
  const inputs=new Map()
  for(const b of BASKETS){
   const input=doc.getElementById('predict'+b.subtotal)
   inputs.set(b.subtotal,input?input.value:'')
  }
  const report=gradeAllPredictions(inputs,observed)
  let firstInvalid=null
  for(const item of report.results){
   const card=doc.getElementById('predictCard'+item.subtotal)
   const input=doc.getElementById('predict'+item.subtotal)
   const note=doc.getElementById('predictNote'+item.subtotal)
   const state=item.status==='correct-store-mismatch'?'mismatch':item.status
   if(card)card.dataset.state=state
   if(input){
    if(item.status==='invalid'){
     input.setAttribute('aria-invalid','true')
     if(!firstInvalid)firstInvalid=input
    }else{
     input.removeAttribute('aria-invalid')
    }
   }
   if(note){
    const main=doc.createElement('span')
    main.className=item.status==='invalid'?'predictError':item.predictionCorrect?'match':'miss'
    main.textContent=item.message
    note.replaceChildren(main)
    if(item.detail){
     const extra=doc.createElement('span')
     extra.className=item.storeMismatch?'predictMismatch':'predictDetail'
     extra.textContent=item.detail
     note.append(extra)
    }
   }
  }
  summaryEl.textContent=report.summary
  summaryEl.className=report.invalidCount>0?'predictError':report.mismatchCount>0&&report.correctCount===report.results.length?'predictMismatch':report.correctCount===report.results.length?'match':'miss'
  if(focusInvalid&&firstInvalid&&typeof firstInvalid.focus==='function'){
   firstInvalid.focus()
  }
  return report
 }

 if(form){
  form.onsubmit=event=>{
   event?.preventDefault?.()
   checked=true
   renderPredictions({focusInvalid:true})
  }
  for(const b of BASKETS){
   const input=doc.getElementById('predict'+b.subtotal)
   if(!input)continue
   input.oninput=()=>{
    input.removeAttribute('aria-invalid')
    if(!checked)return
    checked=false
    const card=doc.getElementById('predictCard'+b.subtotal)
    const note=doc.getElementById('predictNote'+b.subtotal)
    if(card)card.dataset.state='idle'
    if(note){
     const edited=doc.createElement('span')
     edited.className='predictDetail'
     edited.textContent='Edited — check predictions to regrade.'
     note.replaceChildren(edited)
    }
   }
  }
 }

 if(resetBtn){
  resetBtn.onclick=()=>{
   checked=false
   for(const b of BASKETS){
    const card=doc.getElementById('predictCard'+b.subtotal)
    const input=doc.getElementById('predict'+b.subtotal)
    const note=doc.getElementById('predictNote'+b.subtotal)
    if(card)card.dataset.state='idle'
    if(input){
     input.value=''
     input.removeAttribute('aria-invalid')
    }
    if(note)note.replaceChildren()
   }
   if(summaryEl){
    summaryEl.textContent='Predictions cleared.'
    summaryEl.className='predictDetail'
   }
  }
 }

 if(captureBeforeBtn){
  captureBeforeBtn.onclick=()=>{
   if(observed.size===0){
    renderComparison({
     notice:'No basket receipts observed yet. Try at least one basket in the store before capturing before-fix receipts.',
     noticeClass:'predictError'
    })
    return
   }
   beforeCapture={receipts:new Map(observed),generation:loadGeneration}
   afterCapture=null
   renderComparison()
  }
 }

 if(captureAfterBtn){
  captureAfterBtn.onclick=()=>{
   if(!beforeCapture){
    renderComparison({
     notice:'Capture before-fix receipts first, then reload the store and try the baskets again.',
     noticeClass:'predictError'
    })
    return
   }
   if(loadGeneration<=beforeCapture.generation){
    renderComparison({
     notice:'Reload the store after your fix and observe fresh basket totals before capturing after-fix receipts.',
     noticeClass:'predictError'
    })
    return
   }
   if(observed.size===0){
    renderComparison({
     notice:'No fresh basket receipts observed since reloading the store. Try the baskets in the store first.',
     noticeClass:'predictError'
    })
    return
   }
   afterCapture={receipts:new Map(observed),generation:loadGeneration}
   renderComparison()
  }
 }

 if(clearCompareBtn){
  clearCompareBtn.onclick=()=>{
   beforeCapture=null
   afterCapture=null
   renderComparison({notice:'Comparison cleared.',noticeClass:'predictDetail'})
  }
 }

 function load(){
  loadGeneration+=1
  const currentGeneration=loadGeneration
  observed.clear()
  evidence.replaceChildren()
  for(const [price] of promises){
   const item=doc.createElement('div')
   item.id='basket'+price
   item.textContent=money(price)+' · Try basket'
   evidence.append(item)
  }
  if(checked)renderPredictions()
  if(beforeCapture&&!afterCapture){
   renderComparison({
    notice:'Store reloaded. Before-fix baseline kept ('+beforeCapture.receipts.size+' / '+BASKETS.length+' baskets) — try the baskets again, then capture after-fix receipts.',
    noticeClass:'predictDetail'
   })
  }else{
   renderComparison()
  }
  if(loc.protocol==='file:'){
   frame.hidden=true
   status.textContent='Store modules need the local website served over HTTP. Opening the HTML file directly cannot run the shop.'
   return
  }
  status.textContent='Opening the store…'
  frame.onload=()=>{
   if(!frame.isConnected||currentGeneration!==loadGeneration)return
   const shop=frame.contentDocument
   const cart=shop?.getElementById('bag-panel')
   if(!cart?.dataset.quote){
    status.textContent='Store unavailable. Check that docs/storefront is served and pricing.mjs loads, then reload the store.'
    return
   }
   function update(){
    if(!frame.isConnected||currentGeneration!==loadGeneration)return
    let parsed
    try{parsed=JSON.parse(cart.dataset.quote)}
    catch{status.textContent='Check the pricing error in the store.';return}
    const {subtotal,total}=parsed
    if(!Number.isInteger(total)){status.textContent='Check the pricing error in the store.';return}
    const expected=promises.get(subtotal)
    status.textContent='Basket '+money(subtotal)+' · Store total '+money(total)
    if(expected===undefined)return
    observed.set(subtotal,total)
    const item=doc.getElementById('basket'+subtotal)
    item.className=expected===total?'match':'miss'
    item.textContent=money(subtotal)+' → '+money(total)+(expected===total?' ✓':' ≠ '+money(expected))
    status.textContent+=expected===total?' · Matches the rule':' · Expected '+money(expected)
    if(checked)renderPredictions()
    updateCompareStage()
   }
   new Observer(update).observe(cart,{attributes:true,attributeFilter:['data-quote']})
   update()
  }
  frame.src='./storefront/index.html'
 }
 doc.getElementById('reloadShop').onclick=load
 load()
}
