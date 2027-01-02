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
 <div class="between"><p id="shopStatus" role="status">Opening the store…</p><button id="reloadShop" type="button">Reload store ↻</button></div>
 <iframe id="shopFrame" title="Field Supply shopping cart"></iframe>
 <div class="storeSteps">
 <div><h2>2. Test the same code</h2>
 <p>Open <b>docs/storefront</b> in VS Code. The cart in <a href="./storefront/ui.mjs" target="_blank" rel="noopener">ui.mjs</a> and the <a href="./storefront/pricing.test.mjs" target="_blank" rel="noopener">Node test</a> both import <a href="./storefront/pricing.mjs" target="_blank" rel="noopener">pricing.mjs</a>.</p>
 <p>Run this in that folder’s terminal. The site cannot see the terminal output.</p>
 ${code('node --test pricing.test.mjs',true)}
 <p>Why can the $10 starter pass? Add checks for 4999, 5000 and 5001 cents. Rerun before changing the pricing rule.</p></div>
 <div><h2>3. Verify the receipt</h2>
 <p>Use the failing assertion to find the extra fee. Edit the comparison in <b>pricing.mjs</b>, save and run the same command again. Reload the store above and repeat the three baskets.</p>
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
 const promises=new Map(BASKETS.map(b=>[b.subtotal,b.promised]))
 const observed=new Map()
 let checked=false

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

 function load(){
  observed.clear()
  evidence.replaceChildren()
  for(const [price] of promises){
   const item=doc.createElement('div')
   item.id='basket'+price
   item.textContent=money(price)+' · Try basket'
   evidence.append(item)
  }
  if(checked)renderPredictions()
  if(loc.protocol==='file:'){
   frame.hidden=true
   status.textContent='Store modules need the local website served over HTTP. Opening the HTML file directly cannot run the shop.'
   return
  }
  status.textContent='Opening the store…'
  frame.onload=()=>{
   if(!frame.isConnected)return
   const shop=frame.contentDocument
   const cart=shop?.getElementById('bag-panel')
   if(!cart?.dataset.quote){
    status.textContent='Store unavailable. Check that docs/storefront is served and pricing.mjs loads, then reload the store.'
    return
   }
   function update(){
    const {subtotal,total}=JSON.parse(cart.dataset.quote)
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
   }
   new Observer(update).observe(cart,{attributes:true,attributeFilter:['data-quote']})
   update()
  }
  frame.src='./storefront/index.html'
 }
 doc.getElementById('reloadShop').onclick=load
 load()
}
