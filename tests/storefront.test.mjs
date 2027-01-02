import test from 'node:test'
import assert from 'node:assert/strict'
import {BASKETS,parseDollarInput,gradePrediction,gradeAllPredictions,storefront,connectStore} from '../src/storefront.js'
import {quote} from '../docs/storefront/pricing.mjs'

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
  }
 }
 return el
}

function createHarness({protocol='http:'}={}){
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
 const cards=new Map(),inputs=new Map(),notes=new Map()
 for(const b of BASKETS){
  const card=register('predictCard'+b.subtotal,'div')
  card.dataset.state='idle'
  cards.set(b.subtotal,card)
  inputs.set(b.subtotal,register('predict'+b.subtotal,'input'))
  notes.set(b.subtotal,register('predictNote'+b.subtotal,'p'))
 }
 const cart={dataset:{}}
 frame.contentDocument={getElementById:id=>id==='bag-panel'?cart:null}
 const observers=[]
 class FakeObserver{
  constructor(cb){this.cb=cb;this.observed=null;observers.push(this)}
  observe(target,opts){this.observed={target,opts}}
  trigger(){this.cb()}
 }
 connectStore({doc,loc:{protocol},Observer:FakeObserver})
 return {doc,frame,status,evidence,reloadShop,form,resetBtn,summaryEl,cards,inputs,notes,cart,observers}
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
