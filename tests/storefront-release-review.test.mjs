import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {
 INVENTORY_CASES,
 CHALLENGE_OUTCOME_MAP,
 SELF_REPORTED_SHIPPING_TESTS,
 SELF_REPORTED_INVENTORY_TESTS,
 RELEASE_RECOMMENDATIONS,
 parseInventoryDataset,
 compareInventoryRuns,
 evaluateReleaseReview,
 releaseReviewMarkup
} from '../src/release-review.js'
import {BASKETS,CHALLENGE_OUTCOMES,storefront,connectStore} from '../src/storefront.js'
import {savedProgress} from '../src/progress.js'
import {quote} from '../docs/storefront/pricing.mjs'
import {purchaseItem} from '../docs/storefront/inventory.mjs'
import {initStorefront} from '../docs/storefront/ui.mjs'

const PRICING_PATH=new URL('../docs/storefront/pricing.mjs',import.meta.url)
const INVENTORY_PATH=new URL('../docs/storefront/inventory.mjs',import.meta.url)
const STOREFRONT_HTML_PATH=new URL('../docs/storefront/index.html',import.meta.url)

async function withDisposableFixedModules(fn){
 const origPricing=readFileSync(PRICING_PATH,'utf8')
 const origInventory=readFileSync(INVENTORY_PATH,'utf8')
 const fixedPricingSrc=origPricing.replace(
  'subtotalCents > FREE_SHIPPING_THRESHOLD_CENTS',
  'subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS'
 )
 const fixedInventorySrc=origInventory.replace(
  'const accepted = availableStock > quantity;',
  'const accepted = availableStock >= quantity;'
 )
 assert.notEqual(fixedPricingSrc,origPricing)
 assert.notEqual(fixedInventorySrc,origInventory)

 const tempDir=mkdtempSync(join(tmpdir(),'sdet-s09-fixed-'))
 try{
  const pFile=join(tempDir,'pricing.fixed.mjs')
  const iFile=join(tempDir,'inventory.fixed.mjs')
  writeFileSync(pFile,fixedPricingSrc,'utf8')
  writeFileSync(iFile,fixedInventorySrc,'utf8')
  const fixedPricing=await import(pathToFileURL(pFile).href)
  const fixedInventory=await import(pathToFileURL(iFile).href)
  return await fn({fixedPricing,fixedInventory})
 }finally{
  rmSync(tempDir,{recursive:true,force:true})
  assert.equal(readFileSync(PRICING_PATH,'utf8'),origPricing)
  assert.equal(readFileSync(INVENTORY_PATH,'utf8'),origInventory)
 }
}

function createOfflineStorefrontDom({search=''}={}){
 const html=readFileSync(STOREFRONT_HTML_PATH,'utf8')
 const byId=new Map()
 const allElements=[]
 const datasetListeners=new Map()

 function makeElement(tag,id=''){
  const attrs=new Map()
  const listeners=new Map()
  const rawDataset={}
  const dataset=new Proxy(rawDataset,{
   set(target,prop,value){
    target[prop]=String(value)
    const cbs=datasetListeners.get(el)
    if(cbs){
     for(const cb of cbs)cb(prop,target[prop])
    }
    return true
   }
  })
  const el={
   tagName:tag.toUpperCase(),
   id,
   className:'',
   hidden:false,
   disabled:false,
   type:'button',
   style:{},
   dataset,
   children:[],
   parentNode:null,
   _text:'',
   get textContent(){
    if(this.children.length)return this.children.map(c=>c.textContent).join(' ')
    return this._text
   },
   set textContent(v){
    this.children=[]
    this._text=String(v)
   },
   setAttribute(k,v){
    attrs.set(k,String(v))
    if(k==='hidden')this.hidden=true
    if(k==='disabled')this.disabled=true
   },
   getAttribute(k){return attrs.has(k)?attrs.get(k):null},
   removeAttribute(k){
    attrs.delete(k)
    if(k==='hidden')this.hidden=false
    if(k==='disabled')this.disabled=false
   },
   hasAttribute(k){return attrs.has(k)},
   append(...nodes){
    for(const n of nodes){
     if(typeof n==='string'){
      this.children.push({textContent:n,parentNode:this})
     }else if(n&&n._isFragment){
      for(const child of n.children){
       child.parentNode=this
       this.children.push(child)
      }
     }else if(n){
      n.parentNode=this
      this.children.push(n)
      if(n.id)byId.set(n.id,n)
     }
    }
   },
   appendChild(node){
    this.append(node)
    return node
   },
   replaceChildren(...nodes){
    this.children=[]
    this._text=''
    this.append(...nodes)
   },
   addEventListener(type,fn){
    if(!listeners.has(type))listeners.set(type,[])
    listeners.get(type).push(fn)
   },
   click(){
    if(this.disabled)return
    const event={target:this,currentTarget:this,preventDefault(){}}
    let cur=this
    while(cur){
     const handlers=listeners.get('click')
     if(cur===this&&handlers){
      for(const fn of handlers)fn(event)
     }
     cur=cur.parentNode
    }
   },
   closest(sel){
    if(sel==='button[data-action]'&&this.tagName==='BUTTON'&&this.dataset.action)return this
    return null
   },
   focus(){doc.activeElement=this},
   scrollIntoView(){},
   _onDatasetChange(cb){
    if(!datasetListeners.has(el))datasetListeners.set(el,[])
    datasetListeners.get(el).push(cb)
   }
  }
  if(id)byId.set(id,el)
  allElements.push(el)
  return el
 }

 const doc={
  activeElement:null,
  createElement(tag){return makeElement(tag)},
  createDocumentFragment(){
   return {
    _isFragment:true,
    children:[],
    append(...nodes){for(const n of nodes)this.children.push(n)},
    appendChild(n){this.children.push(n);return n}
   }
  },
  getElementById(id){return byId.get(id)||null},
  querySelectorAll(sel){
   if(sel==='[data-preset]')return allElements.filter(el=>el.dataset.preset!==undefined)
   if(sel==='[data-stock-preset]')return allElements.filter(el=>el.dataset.stockPreset!==undefined)
   return []
  }
 }

 const tagRe=/<([a-z0-9]+)\b([^>]*)>/gi
 for(const match of html.matchAll(tagRe)){
  const [,tag,rawAttrs]=match
  const idMatch=rawAttrs.match(/\bid="([^"]+)"/)
  if(!idMatch)continue
  const el=makeElement(tag,idMatch[1])
  if(/\bhidden\b/.test(rawAttrs))el.hidden=true
  if(/\bdisabled\b/.test(rawAttrs))el.disabled=true
  for(const attrMatch of rawAttrs.matchAll(/\b([a-z0-9-]+)="([^"]*)"/gi)){
   const [,attrName,attrValue]=attrMatch
   el.setAttribute(attrName,attrValue)
   if(attrName.startsWith('data-')){
    const camel=attrName.slice(5).replace(/-([a-z])/g,(_,ch)=>ch.toUpperCase())
    el.dataset[camel]=attrValue
   }
  }
 }

 const win={
  location:{search},
  setTimeout(){return 1},
  clearTimeout(){}
 }

 return {doc,win}
}

function createLessonDomFromMarkup(html){
 const byId=new Map()
 function makeEl(tag,id=''){
  const attrs=new Map()
  const el={
   tagName:tag.toUpperCase(),
   id,
   className:'',
   value:'',
   hidden:false,
   open:false,
   checked:false,
   isConnected:true,
   dataset:{},
   children:[],
   _text:'',
   selected:false,
   selectionRange:null,
   get textContent(){
    return this.children.length?this.children.map(c=>c.textContent).join(' '):this._text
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
      if(n.id)byId.set(n.id,n)
     }
    }
   },
   replaceChildren(...nodes){
    this.children=[]
    this._text=''
    this.append(...nodes)
   },
   focus(){doc.activeElement=this},
   select(){
    this.selected=true
    this.selectionRange=[0,this.value.length]
   },
   setSelectionRange(start,end){
    this.selected=true
    this.selectionRange=[start,end]
   }
  }
  if(id)byId.set(id,el)
  return el
 }

 const doc={
  activeElement:null,
  createElement(tag){return makeEl(tag)},
  getElementById(id){return byId.get(id)||null}
 }

 const tagRe=/<([a-z0-9]+)\b([^>]*)>/gi
 for(const match of html.matchAll(tagRe)){
  const [,tag,rawAttrs]=match
  const idMatch=rawAttrs.match(/\bid="([^"]+)"/)
  if(!idMatch)continue
  const el=makeEl(tag,idMatch[1])
  if(/\bhidden\b/.test(rawAttrs))el.hidden=true
  if(/\bopen\b/.test(rawAttrs))el.open=true
  for(const attrMatch of rawAttrs.matchAll(/\b([a-z0-9-]+)="([^"]*)"/gi)){
   const [,k,v]=attrMatch
   el.setAttribute(k,v)
   if(k.startsWith('data-')){
    const camel=k.slice(5).replace(/-([a-z])/g,(_,ch)=>ch.toUpperCase())
    el.dataset[camel]=v
   }
  }
 }

 return {doc,byId}
}

test('release review markup is optional, accessible, concise, local-only, and preserves Lesson 01 navigation',()=>{
 const fullHtml=storefront(s=>`<pre>${s}</pre>`)
 const sectionMatch=fullHtml.match(/<section class="releasePanel"[\s\S]*?<\/section>/)
 assert.ok(sectionMatch,'expected releasePanel section in storefront markup')
 const panel=sectionMatch[0]

 // Optional collapsed disclosure by default
 assert.match(panel,/aria-labelledby="releaseHeading"/)
 assert.match(panel,/id="releaseHeading"/)
 assert.match(panel,/<details class="releaseDetails" id="releaseReviewDetails">/)
 assert.doesNotMatch(panel,/<details class="releaseDetails" id="releaseReviewDetails" open/)

 // Accessible live regions, alert banner, tables, labels, and local-only controls
 assert.match(panel,/id="releaseRegressionAlert"[^>]*role="alert"[^>]*hidden/)
 assert.match(panel,/id="releaseEvidenceSummary"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(panel,/id="stockCompareSummary"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(panel,/id="releaseJudgmentCheck"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(panel,/id="releaseHandoffStatus"[^>]*role="status"[^>]*aria-live="polite"/)
 assert.match(panel,/<label for="releaseShippingTest">/)
 assert.match(panel,/<label for="releaseInventoryTest">/)
 assert.match(panel,/<label for="releaseRecommendation">/)
 assert.match(panel,/<label for="releaseResidualRisk">/)
 assert.match(panel,/<label for="releaseHandoffOutput">/)
 assert.match(panel,/<textarea id="releaseHandoffOutput"[^>]*readonly[^>]*aria-describedby="releaseHandoffStatus"/)
 assert.match(panel,/Self-reported only · site cannot inspect terminal/i)
 assert.match(panel,/Recorded separately from evidence/i)

 // All declared options present
 for(const opt of SELF_REPORTED_SHIPPING_TESTS){
  assert.match(panel,new RegExp(`<option value="${opt.id}">`))
 }
 for(const opt of SELF_REPORTED_INVENTORY_TESTS){
  assert.match(panel,new RegExp(`<option value="${opt.id}">`))
 }
 for(const opt of RELEASE_RECOMMENDATIONS){
  assert.match(panel,new RegExp(`<option value="${opt.id}">`))
 }

 // Every S06 challenge outcome ID is mapped cleanly in release-review.js
 for(const outcome of CHALLENGE_OUTCOMES){
  assert.ok(CHALLENGE_OUTCOME_MAP[outcome.id],`expected release-review mapping for ${outcome.id}`)
 }

 // Strictly local-only: no form or external submission
 assert.doesNotMatch(panel,/<form\b/i)
 assert.doesNotMatch(panel,/\baction=/i)
 assert.doesNotMatch(panel,/\bmethod=/i)
 assert.doesNotMatch(panel,/type="submit"/i)

 // Existing Lesson 01 navigation preserved
 assert.match(fullHtml,/href="\.\/storefront\/index\.html"/)
 assert.match(fullHtml,/href="#lesson-1-2"/)
 assert.match(fullHtml,/href="#lesson-1-3"/)
 assert.equal(releaseReviewMarkup(),panel)
})

test('incomplete evidence treats missing observations and unreported tests as unknown and never claims unseen results',()=>{
 // 1. Completely empty state: nothing observed, nothing self-reported, no decision
 const empty=evaluateReleaseReview()
 assert.equal(empty.evidence.status,'incomplete')
 assert.equal(empty.evidence.hasRegression,false)
 assert.equal(empty.evidence.bothObservedVerified,false)
 assert.equal(empty.evidence.shipping.beforeCount,0)
 assert.equal(empty.evidence.inventory.beforeCount,0)
 assert.equal(empty.evidence.selfReported.challenge.known,false)
 assert.equal(empty.evidence.selfReported.shippingSuite.known,false)
 assert.equal(empty.evidence.selfReported.inventorySuite.known,false)
 assert.equal(empty.judgment.hasRecommendation,false)
 assert.equal(empty.judgment.hasResidualRisk,false)
 assert.match(empty.handoffText,/baseline UNKNOWN \(not observed\)/)
 assert.match(empty.handoffText,/node challenge\.mjs: Unknown \(not self-reported\)/)
 assert.match(empty.handoffText,/node --test pricing\.test\.mjs: Unknown \(not self-reported\)/)
 assert.match(empty.handoffText,/node --test inventory\.test\.mjs: Unknown \(not self-reported\)/)
 assert.match(empty.handoffText,/Recommendation: NOT RECORDED/)
 assert.match(empty.handoffText,/Residual Risk: NOT RECORDED/)
 // Must never fabricate starter defect numbers when nothing was observed
 assert.doesNotMatch(empty.handoffText,/\$55\.00|5500 cents|Rejected, 1 left/)

 // 2. Partial baseline + partial retest: untried controls stay unknown, never pass
 const partial=evaluateReleaseReview({
  shippingBefore:new Map([[5000,5500]]),
  shippingAfter:new Map([[5000,5000]]),
  shippingBaselineSource:'before-capture',
  inventoryBefore:new Map([[1,{accepted:false,remainingStock:1}]]),
  inventoryAfter:new Map([[1,{accepted:true,remainingStock:0}]]),
  inventoryBaselineSource:'before-capture',
  challengeOutcomeId:'not-detected',
  shippingTestStatus:'passing-starter-only',
  inventoryTestStatus:'passing-starter-only',
  recommendation:'ship',
  residualRisk:''
 })
 assert.equal(partial.evidence.status,'incomplete')
 assert.equal(partial.evidence.bothObservedVerified,false)
 assert.equal(partial.evidence.shipping.verifiedFix,false)
 assert.equal(partial.evidence.inventory.verifiedFix,false)
 assert.equal(partial.evidence.shipping.rows[0].status,'missing')
 assert.equal(partial.evidence.shipping.rows[0].passed,false)
 assert.equal(partial.evidence.shipping.rows[1].status,'fixed')
 assert.equal(partial.evidence.inventory.rows[0].status,'missing')
 assert.equal(partial.evidence.inventory.rows[0].passed,false)
 assert.equal(partial.evidence.inventory.rows[1].status,'fixed')
 assert.equal(partial.evidence.selfReported.hasWeakOnly,true)
 // Recommending Ship on incomplete evidence warns without overriding the learner's choice
 assert.equal(partial.judgment.recommendation,'ship')
 assert.equal(partial.judgment.alignmentState,'caution')
 assert.match(partial.judgment.alignmentMessage,/incomplete observed evidence/i)
 assert.match(partial.handoffText,/\[UNKNOWN \/ MISSING\]/)
 assert.match(partial.handoffText,/weak starter only/i)
 assert.match(partial.handoffText,/DEFECT NOT CAUGHT/)
})

test('passing retests across both tickets verify real starter-to-fixed transitions and separate self-reported tests from judgment',async()=>{
 // Confirm both intentional defects remain intact in starter modules
 assert.equal(quote(4999).total,5499)
 assert.equal(quote(5000).total,5500)
 assert.equal(quote(5001).total,5001)
 assert.deepEqual(purchaseItem(0,1),{accepted:false,startingStock:0,quantity:1,remainingStock:0,reason:'out-of-stock'})
 assert.deepEqual(purchaseItem(1,1),{accepted:false,startingStock:1,quantity:1,remainingStock:1,reason:'insufficient-stock'})
 assert.deepEqual(purchaseItem(2,1),{accepted:true,startingStock:2,quantity:1,remainingStock:1,reason:'ok'})

 await withDisposableFixedModules(({fixedPricing,fixedInventory})=>{
  const shippingBefore=new Map([4999,5000,5001].map(s=>[s,quote(s).total]))
  const shippingAfter=new Map([4999,5000,5001].map(s=>[s,fixedPricing.quote(s).total]))
  const inventoryBefore=new Map([0,1,2].map(s=>[s,purchaseItem(s,1)]))
  const inventoryAfter=new Map([0,1,2].map(s=>[s,fixedInventory.purchaseItem(s,1)]))

  // Passing retests BEFORE self-reported tests are entered -> explicitly notes self-reported gaps
  const withoutTests=evaluateReleaseReview({
   shippingBefore,
   shippingAfter,
   shippingBaselineSource:'before-capture',
   inventoryBefore,
   inventoryAfter,
   inventoryBaselineSource:'before-capture',
   recommendation:'ship',
   residualRisk:'Terminal suites not yet self-reported.'
  })
  assert.equal(withoutTests.evidence.status,'verified-with-test-gaps')
  assert.equal(withoutTests.evidence.bothObservedVerified,true)
  assert.equal(withoutTests.evidence.hasRegression,false)
  assert.equal(withoutTests.judgment.alignmentState,'caution')
  assert.match(withoutTests.judgment.alignmentMessage,/self-reported with gaps/i)

  // Passing retests WITH strong self-reported tests and documented residual risk
  const verified=evaluateReleaseReview({
   shippingBefore,
   shippingAfter,
   shippingBaselineSource:'before-capture',
   inventoryBefore,
   inventoryAfter,
   inventoryBaselineSource:'before-capture',
   challengeOutcomeId:'detected',
   shippingTestStatus:'passing-boundary',
   inventoryTestStatus:'passing-regression',
   recommendation:'ship',
   residualRisk:'Terminal test outcomes are self-reported; multi-unit quantities > 1 were only checked in Node tests.'
  })
  assert.equal(verified.evidence.status,'verified')
  assert.equal(verified.evidence.bothObservedVerified,true)
  assert.equal(verified.evidence.hasRegression,false)
  assert.equal(verified.evidence.shipping.verifiedFix,true)
  assert.equal(verified.evidence.shipping.fixedCount,1)
  assert.equal(verified.evidence.shipping.unchangedPassCount,2)
  assert.equal(verified.evidence.inventory.verifiedFix,true)
  assert.equal(verified.evidence.inventory.fixedCount,1)
  assert.equal(verified.evidence.inventory.unchangedPassCount,2)
  assert.equal(verified.judgment.alignmentState,'aligned')
  assert.match(verified.judgment.alignmentMessage,/both tickets passed retest/i)
  assert.match(verified.handoffText,/\$50\.00 \(5000 cents\).*baseline \$55\.00 \(5500 cents\).*retest \$50\.00 \(5000 cents\) \[FIXED\]/)
  assert.match(verified.handoffText,/\$49\.99 \(4999 cents\).*\[CONTROL UNCHANGED\]/)
  assert.match(verified.handoffText,/1 in stock \(Last-item boundary\).*baseline Rejected, 1 left.*retest Accepted, 0 left \[FIXED\]/)
  assert.match(verified.handoffText,/0 in stock \(Out-of-stock control\).*\[CONTROL UNCHANGED\]/)
  assert.match(verified.handoffText,/2 in stock \(In-stock control\).*\[CONTROL UNCHANGED\]/)
  assert.match(verified.handoffText,/Self-Reported Terminal Test Outcomes \(Unverified by Browser\):/)
  assert.match(verified.handoffText,/node challenge\.mjs: DEFECT CAUGHT \(exit 0\)/)
  assert.match(verified.handoffText,/Learner Release Judgment \(Separate from Evidence\):/)
  assert.match(verified.handoffText,/multi-unit quantities > 1/)
 })
})

test('highlights regression of a previously passing case in shipping or inventory and keeps learner judgment separate',()=>{
 // 1. Shipping regression: $49.99 previously passed ($54.99), bad fix drops shipping to $0 everywhere -> $49.99 becomes $49.99
 const shipReg=evaluateReleaseReview({
  shippingBefore:new Map([[4999,5499],[5000,5500],[5001,5001]]),
  shippingAfter:new Map([[4999,4999],[5000,5000],[5001,5001]]),
  shippingBaselineSource:'before-capture',
  inventoryBefore:new Map([[0,{accepted:false,remainingStock:0}],[1,{accepted:false,remainingStock:1}],[2,{accepted:true,remainingStock:1}]]),
  inventoryAfter:new Map([[0,{accepted:false,remainingStock:0}],[1,{accepted:true,remainingStock:0}],[2,{accepted:true,remainingStock:1}]]),
  inventoryBaselineSource:'before-capture',
  challengeOutcomeId:'detected',
  shippingTestStatus:'passing-boundary',
  inventoryTestStatus:'passing-regression',
  recommendation:'ship',
  residualRisk:'Trying to ship anyway.'
 })
 assert.equal(shipReg.evidence.status,'regression')
 assert.equal(shipReg.evidence.hasRegression,true)
 assert.equal(shipReg.evidence.bothObservedVerified,false)
 assert.equal(shipReg.evidence.shipping.rows[0].status,'regressed')
 assert.equal(shipReg.evidence.shipping.rows[1].status,'fixed')
 assert.equal(shipReg.evidence.regressions.length,1)
 assert.equal(shipReg.evidence.regressions[0].ticket,'Ticket #1 (Shipping)')
 assert.equal(shipReg.evidence.regressions[0].caseLabel,'$49.99')
 assert.equal(shipReg.judgment.recommendation,'ship')
 assert.equal(shipReg.judgment.alignmentState,'warning')
 assert.match(shipReg.judgment.alignmentMessage,/REGRESSION of a previously passing case.*Ticket #1 \(Shipping\) \$49\.99/i)
 assert.match(shipReg.handoffText,/REGRESSION ALERT:.*\$49\.99 regressed from \$54\.99 to \$49\.99/)
 assert.match(shipReg.handoffText,/\[REGRESSED\]/)
 assert.match(shipReg.handoffText,/\[REGRESSION\]/)

 // 2. Inventory regression: 0 in stock previously rejected cleanly (0 left), bad fix accepts 0 in stock OR corrupts stock on reject
 const invReg=evaluateReleaseReview({
  shippingBefore:new Map([[4999,5499],[5000,5500],[5001,5001]]),
  shippingAfter:new Map([[4999,5499],[5000,5000],[5001,5001]]),
  shippingBaselineSource:'before-capture',
  inventoryBefore:new Map([[0,{accepted:false,remainingStock:0}],[1,{accepted:false,remainingStock:1}],[2,{accepted:true,remainingStock:1}]]),
  inventoryAfter:new Map([[0,{accepted:false,remainingStock:1}],[1,{accepted:true,remainingStock:0}],[2,{accepted:true,remainingStock:1}]]),
  inventoryBaselineSource:'before-capture',
  recommendation:'hold',
  residualRisk:'Holding because 0 in stock corrupted remaining stock to 1.'
 })
 assert.equal(invReg.evidence.status,'regression')
 assert.equal(invReg.evidence.hasRegression,true)
 assert.equal(invReg.evidence.inventory.rows[0].status,'regressed')
 assert.equal(invReg.evidence.inventory.rows[0].after.corruptedOnReject,true)
 assert.match(invReg.evidence.inventory.rows[0].afterText,/stock changed on reject/)
 assert.equal(invReg.evidence.regressions[0].ticket,'Ticket #2 (Inventory)')
 assert.equal(invReg.evidence.regressions[0].caseLabel,'0 in stock')
 assert.equal(invReg.judgment.recommendation,'hold')
 assert.equal(invReg.judgment.alignmentState,'aligned')
 assert.match(invReg.judgment.alignmentMessage,/holding release while a regression/i)

 // 3. Changing learner judgment NEVER alters evidence
 const sameEvidenceShip=evaluateReleaseReview({
  shippingBefore:new Map([[4999,5499],[5000,5500],[5001,5001]]),
  shippingAfter:new Map([[4999,5499],[5000,5000],[5001,5001]]),
  shippingBaselineSource:'before-capture',
  inventoryBefore:new Map([[0,{accepted:false,remainingStock:0}],[1,{accepted:false,remainingStock:1}],[2,{accepted:true,remainingStock:1}]]),
  inventoryAfter:new Map([[0,{accepted:false,remainingStock:1}],[1,{accepted:true,remainingStock:0}],[2,{accepted:true,remainingStock:1}]]),
  inventoryBaselineSource:'before-capture',
  recommendation:'ship',
  residualRisk:'Different judgment text'
 })
 assert.deepEqual(sameEvidenceShip.evidence,invReg.evidence)
 assert.notEqual(sameEvidenceShip.judgment.recommendation,invReg.judgment.recommendation)
})

test('parseInventoryDataset safely rejects malformed JSON and invalid payloads and compareInventoryRuns handles errors',()=>{
 assert.equal(parseInventoryDataset('').size,0)
 assert.equal(parseInventoryDataset('{not-valid-json').size,0)
 assert.equal(parseInventoryDataset(JSON.stringify({observed:{0:{accepted:'yes',remainingStock:-1},99:{accepted:true,remainingStock:0}}})).size,0)

 const withErr=parseInventoryDataset(JSON.stringify({
  observed:{
   0:{accepted:false,remainingStock:0},
   1:{error:'ReferenceError: bad edit'}
  }
 }))
 assert.equal(withErr.size,2)
 assert.equal(withErr.get(0).matchesRule,true)
 assert.equal(withErr.get(1).matchesRule,false)
 assert.equal(withErr.get(1).error,'ReferenceError: bad edit')

 const comp=compareInventoryRuns(
  new Map([[0,{accepted:false,remainingStock:0}],[1,{accepted:false,remainingStock:1}],[2,{accepted:true,remainingStock:1}]]),
  new Map([[0,{error:'module syntax error'}],[1,{accepted:true,remainingStock:0}],[2,{accepted:true,remainingStock:1}]])
 )
 assert.equal(comp.overallStatus,'regressed')
 assert.equal(comp.rows[0].status,'regressed')
 assert.match(comp.rows[0].afterText,/Error \(module syntax error\)/)
})

test('offline end-to-end integration connects real storefront UI, both tickets, retests, regression, safe rendering, local handoff, lesson navigation, and synthetic saved progress',async()=>{
 await withDisposableFixedModules(async({fixedPricing,fixedInventory})=>{
  // 1. Direct real-storefront + connectStore integration with target-aware Observer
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

   const {doc:lessonDoc}=createLessonDomFromMarkup(storefront(s=>`<pre>${s}</pre>`))
   const frame=lessonDoc.getElementById('shopFrame')
   const observerBindings=[]

   class TargetAwareObserver{
    constructor(cb){this.cb=cb}
    observe(target,opts){
     observerBindings.push({target,opts,cb:this.cb})
     if(typeof target._onDatasetChange==='function'){
      target._onDatasetChange((prop)=>{
       const attr='data-'+prop.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())
       if(!opts?.attributeFilter||opts.attributeFilter.includes(attr)){
        this.cb()
       }
      })
     }
    }
   }

   // Load real starter storefront (both intentional defects active)
   let shop=createOfflineStorefrontDom()
   initStorefront({doc:shop.doc,win:shop.win})
   frame.contentDocument=shop.doc

   connectStore({doc:lessonDoc,loc:{protocol:'http:'},Observer:TargetAwareObserver,clip:fakeClip})
   frame.onload()

   // Before touching Stock ticket: Ticket #2 must remain Unknown (0/3 observed)
   assert.equal(lessonDoc.getElementById('relStockBefore1').textContent,'Unknown (not observed)')
   assert.equal(lessonDoc.getElementById('releaseRegressionAlert').hidden,true)
   assert.match(lessonDoc.getElementById('releaseHandoffOutput').value,/0 in stock.*baseline UNKNOWN \(not observed\)/)

   // Exercise Ticket #1 baseline (all 3 baskets) in real storefront UI
   shop.doc.getElementById('preset-4999').click()
   shop.doc.getElementById('preset-5000').click()
   shop.doc.getElementById('preset-5001').click()
   lessonDoc.getElementById('captureBefore').click?.()
   lessonDoc.getElementById('captureBefore').onclick()

   // Exercise Ticket #2 baseline (opt-in stock ticket: 0, 1, 2) in real storefront UI
   shop.doc.getElementById('inventory-ticket-toggle').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 1 in stock -> Rejected (reproduces defect)
   shop.doc.getElementById('stock-preset-0').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 0 in stock -> Rejected (matches)
   shop.doc.getElementById('stock-preset-2').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 2 in stock -> Accepted (matches)
   lessonDoc.getElementById('captureStockBefore').onclick()

   assert.match(lessonDoc.getElementById('relStockBefore0').textContent,/Rejected, 0 left \(matches\)/)
   assert.match(lessonDoc.getElementById('relStockBefore1').textContent,/Rejected, 1 left \(mismatch\)/)
   assert.match(lessonDoc.getElementById('relStockBefore2').textContent,/Accepted, 1 left \(matches\)/)

   // Reload store with disposable FIXED pricing + inventory modules
   shop=createOfflineStorefrontDom()
   initStorefront({doc:shop.doc,win:shop.win,quoteFn:fixedPricing.quote,inventory:fixedInventory})
   frame.contentDocument=shop.doc
   lessonDoc.getElementById('reloadShop').onclick()
   frame.onload()

   // Capture Ticket #1 fixed retest (all 3 baskets)
   shop.doc.getElementById('preset-4999').click()
   shop.doc.getElementById('preset-5000').click()
   shop.doc.getElementById('preset-5001').click()
   lessonDoc.getElementById('captureAfter').onclick()

   // Capture Ticket #2 fixed retest (0, 1, 2 in stock)
   shop.doc.getElementById('inventory-ticket-toggle').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 1 in stock -> Accepted, 0 left
   shop.doc.getElementById('stock-preset-0').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 0 in stock -> Rejected, 0 left
   shop.doc.getElementById('stock-preset-2').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 2 in stock -> Accepted, 1 left
   lessonDoc.getElementById('captureStockAfter').onclick()

   assert.equal(lessonDoc.getElementById('relShipRow5000').dataset.state,'fixed')
   assert.equal(lessonDoc.getElementById('relStockRow1').dataset.state,'fixed')
   assert.equal(lessonDoc.getElementById('relStockRow0').dataset.state,'unchanged')
   assert.equal(lessonDoc.getElementById('relStockRow2').dataset.state,'unchanged')
   assert.equal(lessonDoc.getElementById('releaseRegressionAlert').hidden,true)

   // Enter self-reported terminal tests (synced from S06 + Ticket #1/#2 suites)
   const challengeOutcomeEl=lessonDoc.getElementById('challengeOutcome')
   challengeOutcomeEl.value='detected'
   challengeOutcomeEl.onchange()
   assert.match(lessonDoc.getElementById('releaseChallengeMirror').textContent,/DEFECT CAUGHT \(exit 0\)/)

   const shipTestEl=lessonDoc.getElementById('releaseShippingTest')
   shipTestEl.value='passing-boundary'
   shipTestEl.onchange()
   const invTestEl=lessonDoc.getElementById('releaseInventoryTest')
   invTestEl.value='passing-regression'
   invTestEl.onchange()

   assert.equal(lessonDoc.getElementById('releaseReviewPanel').dataset.state,'verified')

   // Record learner judgment with unsafe XSS characters -> strictly plain text, zero DOM injection
   const unsafeRisk='<script>alert("xss")</script> & <img src=x onerror=1> manual terminal check only'
   const recEl=lessonDoc.getElementById('releaseRecommendation')
   const riskEl=lessonDoc.getElementById('releaseResidualRisk')
   recEl.value='ship'
   recEl.onchange()
   riskEl.value=unsafeRisk
   riskEl.oninput()

   const handoffEl=lessonDoc.getElementById('releaseHandoffOutput')
   assert.equal(handoffEl.children.length,0)
   assert.ok(handoffEl.value.includes(unsafeRisk))
   assert.match(lessonDoc.getElementById('releaseJudgmentCheck').textContent,/Judgment aligns with evidence/i)

   // Select & Copy local handoff
   lessonDoc.getElementById('selectReleaseHandoff').onclick()
   assert.equal(handoffEl.selected,true)
   assert.deepEqual(handoffEl.selectionRange,[0,handoffEl.value.length])
   await lessonDoc.getElementById('copyReleaseHandoff').onclick()
   assert.equal(copied.length,1)
   assert.equal(copied[0],handoffEl.value)

   // Now simulate a REGRESSION on reload (bad inventory fix that accepts 0 in stock!)
   const brokenInventory={
    purchaseItem(stock,qty=1){
     return {accepted:true,startingStock:stock,quantity:qty,remainingStock:Math.max(0,stock-qty),reason:'ok'}
    }
   }
   shop=createOfflineStorefrontDom()
   initStorefront({doc:shop.doc,win:shop.win,quoteFn:fixedPricing.quote,inventory:brokenInventory})
   frame.contentDocument=shop.doc
   lessonDoc.getElementById('reloadShop').onclick()
   frame.onload()

   shop.doc.getElementById('inventory-ticket-toggle').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 1 -> Accepted
   shop.doc.getElementById('stock-preset-0').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 0 -> wrongly Accepted! (REGRESSION)
   shop.doc.getElementById('stock-preset-2').click()
   shop.doc.getElementById('inventory-buy-btn').click() // 2 -> Accepted
   lessonDoc.getElementById('captureStockAfter').onclick()

   assert.equal(lessonDoc.getElementById('releaseReviewPanel').dataset.state,'regression')
   assert.equal(lessonDoc.getElementById('releaseRegressionAlert').hidden,false)
   assert.match(lessonDoc.getElementById('releaseRegressionAlert').textContent,/0 in stock regressed/i)
   assert.equal(lessonDoc.getElementById('relStockRow0').dataset.state,'regressed')
   // Learner's choice stays 'ship' while alignment warns loudly
   assert.equal(recEl.value,'ship')
   assert.match(lessonDoc.getElementById('releaseJudgmentCheck').textContent,/Caution:.*REGRESSION/i)

   // Clear review clears only release review state and leaves S01-S06 state intact
   lessonDoc.getElementById('clearReleaseReview').onclick()
   assert.equal(recEl.value,'')
   assert.equal(riskEl.value,'')
   assert.equal(lessonDoc.getElementById('releaseRegressionAlert').hidden,true)
   assert.equal(challengeOutcomeEl.value,'detected')
   assert.equal(lessonDoc.getElementById('compareBefore5000').textContent,'$55.00')

   // Clipboard unavailable fallback selects release handoff text cleanly
   const {doc:noClipDoc}=createLessonDomFromMarkup(storefront(s=>`<pre>${s}</pre>`))
   connectStore({doc:noClipDoc,loc:{protocol:'file:'},Observer:TargetAwareObserver,clip:null})
   await noClipDoc.getElementById('copyReleaseHandoff').onclick()
   assert.equal(noClipDoc.getElementById('releaseHandoffOutput').selected,true)
   assert.match(noClipDoc.getElementById('releaseHandoffStatus').textContent,/Clipboard unavailable — handoff text selected/i)

   assert.equal(networkCalls,0,'release review must never perform external network requests')
  }finally{
   globalThis.fetch=prevFetch
   globalThis.XMLHttpRequest=prevXHR
   if(prevNavigator)Object.defineProperty(globalThis,'navigator',prevNavigator)
   else delete globalThis.navigator
  }

  // 2. Integrated course navigation & synthetic saved progress preservation
  const hooks=registerHooks({
   resolve(specifier,context,nextResolve){
    if(specifier==='@codemirror/lang-javascript'||specifier==='@lezer/highlight'){
     return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(
      'export const javascriptLanguage={parser:{parse:()=>({})}};export const highlightTree=()=>{};export const tagHighlighter=()=>({});export const tags={keyword:1,string:2,number:3,paren:4,brace:5,squareBracket:6};'
     )}
    }
    return nextResolve(specifier,context)
   }
  })

  const store=new Map([
   ['sdet-course-v1:last','0-1'],
   ['sdet-course-v1:0-0','1'],
   ['sdet-course-v1:0-1','1'],
   ['sdet-course-v1:notes0','synthetic s09 note'],
   ['sdet-course-v1:response0','synthetic s09 explanation'],
   ['sdet-lab:1:01-checkout','// synthetic draft']
  ])
  const lessonIds=['01-checkout','02-worker','03-vitest','04-price-range','05-stubs']
  const fakeStorage={
   getItem(k){return store.has(k)?store.get(k):null},
   setItem(k,v){store.set(k,String(v))}
  }
  const initialEntries=savedProgress(fakeStorage,lessonIds).entries

  const prevGlobals={
   document:globalThis.document,
   window:globalThis.window,
   location:globalThis.location,
   localStorage:globalThis.localStorage,
   MutationObserver:globalThis.MutationObserver,
   innerWidth:globalThis.innerWidth,
   scrollTo:globalThis.scrollTo,
   STARTERS:globalThis.STARTERS
  }

  try{
   const byId=new Map()
   const listeners=new Map()
   function makeNode(tag,id=''){
    const attrs=new Map()
    const node={
     tagName:tag.toUpperCase(),
     id,
     className:'',
     value:'',
     checked:false,
     hidden:false,
     isConnected:true,
     dataset:{},
     children:[],
     options:[],
     _html:'',
     _text:'',
     get textContent(){return this.children.length?this.children.map(c=>c.textContent).join(' '):this._text},
     set textContent(v){this.children=[];this._text=String(v)},
     get innerHTML(){return this._html},
     set innerHTML(html){
      this._html=String(html)
      this.children=[]
      for(const [,tid] of byId){if(tid._owner===this)byId.delete(tid.id)}
      const tagRe=/<([a-z0-9]+)\b([^>]*)>/gi
      for(const m of this._html.matchAll(tagRe)){
       const [,t,rawAttrs]=m
       const idm=rawAttrs.match(/\bid="([^"]+)"/)
       if(!idm)continue
       const child=makeNode(t,idm[1])
       child._owner=this
       if(/\bhidden\b/.test(rawAttrs))child.hidden=true
       byId.set(child.id,child)
      }
     },
     setAttribute(k,v){attrs.set(k,String(v))},
     getAttribute(k){return attrs.has(k)?attrs.get(k):null},
     removeAttribute(k){attrs.delete(k)},
     hasAttribute(k){return attrs.has(k)},
     append(...nodes){for(const n of nodes){if(n&&typeof n==='object')this.children.push(n)}},
     replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes)},
     querySelectorAll(){return []},
     focus(){}
    }
    if(id)byId.set(id,node)
    return node
   }
   const course=makeNode('div','course')
   const bench=makeNode('div','bench')
   makeNode('button','help')
   makeNode('button','notes')
   makeNode('div','detail')
   makeNode('div','reader')
   const body={append(n){n.parentNode=body}}
   bench.parentNode=body
   const doc={
    body,
    createElement(tag){return makeNode(tag)},
    getElementById(id){return byId.get(id)||null}
   }
   const fakeLoc={hash:'#lesson-1-store',protocol:'http:'}
   globalThis.document=doc
   globalThis.location=fakeLoc
   globalThis.localStorage=fakeStorage
   globalThis.innerWidth=1280
   globalThis.scrollTo=()=>{}
   globalThis.STARTERS=lessonIds.map(id=>({id,answer:'```js\n// sample\n```'}))
   globalThis.MutationObserver=class{constructor(cb){this.cb=cb}observe(){}}
   globalThis.window={addEventListener(type,fn){listeners.set(type,fn)}}

   const {startCourse}=await import('../src/course.js?s09-integration='+Date.now())
   startCourse({modal(){},open(){}})

   // Release review panel mounted inside Lesson 01 Storefront without changing saved progress
   assert.ok(doc.getElementById('releaseReviewPanel'))
   assert.ok(doc.getElementById('releaseHandoffOutput'))
   assert.ok(doc.getElementById('captureStockBefore'))
   assert.deepEqual(savedProgress(fakeStorage,lessonIds).entries,initialEntries)

   // Interact with release review and navigate across lessons
   doc.getElementById('releaseRecommendation').value='hold'
   doc.getElementById('releaseRecommendation').onchange()
   doc.getElementById('releaseResidualRisk').value='Synthetic risk note'
   doc.getElementById('releaseResidualRisk').oninput()
   assert.deepEqual(savedProgress(fakeStorage,lessonIds).entries,initialEntries)

   fakeLoc.hash='#lesson-1-3'
   listeners.get('hashchange')()
   assert.equal(doc.getElementById('response').value,'synthetic s09 explanation')
   assert.equal(store.get('sdet-course-v1:last'),'0-2')

   fakeLoc.hash='#lesson-1-store'
   listeners.get('hashchange')()
   assert.ok(doc.getElementById('releaseReviewPanel'))
   assert.equal(store.get('sdet-course-v1:notes0'),'synthetic s09 note')
   assert.equal(store.get('sdet-lab:1:01-checkout'),'// synthetic draft')
  }finally{
   hooks.deregister()
   for(const [k,v] of Object.entries(prevGlobals)){
    if(v===undefined)delete globalThis[k]
    else globalThis[k]=v
   }
  }
 })
})
