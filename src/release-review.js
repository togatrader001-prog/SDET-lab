const money=n=>'$'+(n/100).toFixed(2)
const moneyCents=n=>money(n)+' ('+n+' cents)'

export const SHIPPING_REVIEW_CASES=Object.freeze([
 Object.freeze({subtotal:4999,promised:5499,label:'$49.99',role:'Below-threshold control'}),
 Object.freeze({subtotal:5000,promised:5000,label:'$50.00',role:'Free-shipping boundary'}),
 Object.freeze({subtotal:5001,promised:5001,label:'$50.01',role:'Above-threshold control'})
])

export const INVENTORY_CASES=Object.freeze([
 Object.freeze({
  stock:0,
  label:'0 in stock',
  role:'Out-of-stock control',
  expectedAccepted:false,
  expectedRemaining:0,
  expectedText:'Rejected, 0 left'
 }),
 Object.freeze({
  stock:1,
  label:'1 in stock',
  role:'Last-item boundary',
  expectedAccepted:true,
  expectedRemaining:0,
  expectedText:'Accepted, 0 left'
 }),
 Object.freeze({
  stock:2,
  label:'2 in stock',
  role:'In-stock control',
  expectedAccepted:true,
  expectedRemaining:1,
  expectedText:'Accepted, 1 left'
 })
])

export const CHALLENGE_OUTCOME_MAP=Object.freeze({
 'not-detected':Object.freeze({
  id:'not-detected',
  summary:'DEFECT NOT CAUGHT (exit 1)',
  category:'missed-defect',
  isValidDetection:false
 }),
 'detected':Object.freeze({
  id:'detected',
  summary:'DEFECT CAUGHT (exit 0)',
  category:'valid-detection',
  isValidDetection:true
 }),
 'control-failed':Object.freeze({
  id:'control-failed',
  summary:'CONTROL FAILED — NOT PROOF OF DETECTION (exit 1)',
  category:'invalid-control',
  isValidDetection:false
 }),
 'syntax-error':Object.freeze({
  id:'syntax-error',
  summary:'SYNTAX ERROR — NOT PROOF OF DETECTION (exit 1)',
  category:'misleading-failure',
  isValidDetection:false
 }),
 'zero-tests':Object.freeze({
  id:'zero-tests',
  summary:'ZERO TESTS EXECUTED — NOT PROOF OF DETECTION (exit 1)',
  category:'misleading-failure',
  isValidDetection:false
 }),
 'timeout':Object.freeze({
  id:'timeout',
  summary:'TIMED OUT — NOT PROOF OF DETECTION (exit 1)',
  category:'misleading-failure',
  isValidDetection:false
 }),
 'runtime-error':Object.freeze({
  id:'runtime-error',
  summary:'RUNTIME ERROR — NOT PROOF OF DETECTION (exit 1)',
  category:'misleading-failure',
  isValidDetection:false
 })
})

export const SELF_REPORTED_SHIPPING_TESTS=Object.freeze([
 Object.freeze({
  id:'passing-boundary',
  label:'Passing with 4999/5000/5001 boundary assertions',
  strength:'strong'
 }),
 Object.freeze({
  id:'passing-starter-only',
  label:'Passing starter only (weak — no $50.00 boundary check)',
  strength:'weak'
 }),
 Object.freeze({
  id:'failing',
  label:'Failing assertions or errors',
  strength:'failing'
 }),
 Object.freeze({
  id:'not-run',
  label:'Not run yet',
  strength:'not-run'
 })
])

export const SELF_REPORTED_INVENTORY_TESTS=Object.freeze([
 Object.freeze({
  id:'passing-regression',
  label:'Passing with last-item (1→0) & rejection-preservation checks',
  strength:'strong'
 }),
 Object.freeze({
  id:'passing-starter-only',
  label:'Passing starter only (weak — no last-item check)',
  strength:'weak'
 }),
 Object.freeze({
  id:'failing-reproduces-bug',
  label:'Failing on last-item case (defect still present)',
  strength:'failing'
 }),
 Object.freeze({
  id:'failing-other',
  label:'Failing on control or error',
  strength:'failing'
 }),
 Object.freeze({
  id:'not-run',
  label:'Not run yet',
  strength:'not-run'
 })
])

export const RELEASE_RECOMMENDATIONS=Object.freeze([
 Object.freeze({
  id:'ship',
  label:'Ship release (both tickets verified, residual risk acceptable)'
 }),
 Object.freeze({
  id:'ship-with-conditions',
  label:'Ship with conditions (document residual risk and follow-up)'
 }),
 Object.freeze({
  id:'hold',
  label:'Hold release (blockers, regressions, or unknown evidence)'
 })
])

const shippingTestById=new Map(SELF_REPORTED_SHIPPING_TESTS.map(o=>[o.id,o]))
const inventoryTestById=new Map(SELF_REPORTED_INVENTORY_TESTS.map(o=>[o.id,o]))
const recommendationById=new Map(RELEASE_RECOMMENDATIONS.map(o=>[o.id,o]))
const inventoryCaseByStock=new Map(INVENTORY_CASES.map(c=>[c.stock,c]))

function readMapOrObj(source,key){
 if(!source)return undefined
 if(source instanceof Map){
  if(source.has(key))return source.get(key)
  return source.get(String(key))
 }
 if(Object.prototype.hasOwnProperty.call(source,key))return source[key]
 if(Object.prototype.hasOwnProperty.call(source,String(key)))return source[String(key)]
 return undefined
}

function normalizeShippingTotal(source,subtotal){
 const value=readMapOrObj(source,subtotal)
 return Number.isInteger(value)?value:null
}

export function normalizeInventoryObservation(stock,raw){
 const spec=inventoryCaseByStock.get(stock)
 if(!spec||!raw||typeof raw!=='object')return null
 if(typeof raw.error==='string'&&raw.error.trim()){
  return {
   startingStock:stock,
   quantity:1,
   accepted:null,
   remainingStock:null,
   expectedAccepted:spec.expectedAccepted,
   expectedRemaining:spec.expectedRemaining,
   matchesRule:false,
   preservedOnReject:false,
   corruptedOnReject:false,
   error:raw.error.trim()
  }
 }
 if(typeof raw.accepted!=='boolean'||!Number.isInteger(raw.remainingStock)||raw.remainingStock<0){
  return null
 }
 const accepted=raw.accepted
 const remainingStock=raw.remainingStock
 const matchesRule=accepted===spec.expectedAccepted&&remainingStock===spec.expectedRemaining
 const preservedOnReject=!accepted&&remainingStock===stock
 const corruptedOnReject=!accepted&&remainingStock!==stock
 return {
  startingStock:stock,
  quantity:1,
  accepted,
  remainingStock,
  expectedAccepted:spec.expectedAccepted,
  expectedRemaining:spec.expectedRemaining,
  matchesRule,
  preservedOnReject,
  corruptedOnReject,
  error:''
 }
}

export function parseInventoryDataset(raw){
 const map=new Map()
 if(!raw)return map
 let parsed=raw
 if(typeof raw==='string'){
  try{parsed=JSON.parse(raw)}
  catch{return map}
 }
 if(!parsed||typeof parsed!=='object')return map
 const observed=parsed.observed&&typeof parsed.observed==='object'?parsed.observed:null
 if(!observed)return map
 for(const spec of INVENTORY_CASES){
  const norm=normalizeInventoryObservation(spec.stock,readMapOrObj(observed,spec.stock))
  if(norm)map.set(spec.stock,norm)
 }
 return map
}

function formatInventoryObs(obs){
 if(!obs)return 'Unknown (not observed)'
 if(obs.error)return 'Error ('+obs.error+')'
 const base=(obs.accepted?'Accepted':'Rejected')+', '+obs.remainingStock+' left'
 if(obs.corruptedOnReject)return base+' (stock changed on reject)'
 return base
}

export function compareShippingEvidence(beforeBySubtotal=null,afterBySubtotal=null){
 const hasBefore=beforeBySubtotal!==null&&beforeBySubtotal!==undefined
 const hasAfter=afterBySubtotal!==null&&afterBySubtotal!==undefined
 const rows=SHIPPING_REVIEW_CASES.map(c=>{
  const before=normalizeShippingTotal(beforeBySubtotal,c.subtotal)
  const after=normalizeShippingTotal(afterBySubtotal,c.subtotal)
  const beforeObserved=before!==null
  const afterObserved=after!==null
  const beforeMatches=beforeObserved&&before===c.promised
  const afterMatches=afterObserved&&after===c.promised
  let status='unknown'
  let passed=false
  let beforeText='Unknown (not observed)'
  let afterText='Not captured'
  let resultText='Unknown (not observed)'

  if(!hasBefore&&!hasAfter){
   // Keep unknown defaults
  }else if(hasBefore&&!hasAfter){
   if(!beforeObserved){
    status='missing-before'
    resultText='Unknown (baseline missing)'
   }else if(beforeMatches){
    status='baseline-pass'
    beforeText=money(before)+' (matches)'
    resultText='Baseline matches · retest not captured'
   }else{
    status='baseline-fail'
    beforeText=money(before)+' (mismatch)'
    resultText='Baseline defect ('+money(before)+' vs '+money(c.promised)+')'
   }
  }else if(!beforeObserved&&!afterObserved){
   status='missing'
   afterText='Unknown (not observed)'
   resultText='Unknown before & after · not passing'
  }else if(!beforeObserved&&afterObserved){
   status='missing-before'
   afterText=money(after)+(afterMatches?' (matches)':' (mismatch)')
   resultText='Unknown baseline · cannot confirm change'
  }else if(beforeObserved&&!afterObserved){
   status='missing-after'
   beforeText=money(before)+(beforeMatches?' (matches)':' (mismatch)')
   afterText='Unknown (retest missing)'
   resultText='Unknown after-fix · retest missing'
  }else{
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
    resultText='REGRESSED ('+money(before)+' → '+money(after)+'; expected '+money(c.promised)+')'
   }else if(before===after){
    status='still-failing'
    resultText='Still mismatched ('+money(after)+'; expected '+money(c.promised)+')'
   }else{
    status='changed-mismatch'
    resultText='Changed mismatch ('+money(before)+' → '+money(after)+'; expected '+money(c.promised)+')'
   }
  }

  return {
   subtotal:c.subtotal,
   label:c.label,
   role:c.role,
   promised:c.promised,
   expectedText:money(c.promised),
   before,
   after,
   beforeObserved,
   afterObserved,
   beforeMatches,
   afterMatches,
   status,
   passed,
   beforeText,
   afterText,
   resultText
  }
 })

 return summarizeTicketComparison(rows,hasBefore,hasAfter,'shipping')
}

export function compareInventoryRuns(beforeByStock=null,afterByStock=null){
 const hasBefore=beforeByStock!==null&&beforeByStock!==undefined
 const hasAfter=afterByStock!==null&&afterByStock!==undefined
 const rows=INVENTORY_CASES.map(c=>{
  const before=normalizeInventoryObservation(c.stock,readMapOrObj(beforeByStock,c.stock))
  const after=normalizeInventoryObservation(c.stock,readMapOrObj(afterByStock,c.stock))
  const beforeObserved=before!==null
  const afterObserved=after!==null
  const beforeMatches=beforeObserved&&before.matchesRule
  const afterMatches=afterObserved&&after.matchesRule
  let status='unknown'
  let passed=false
  let beforeText='Unknown (not observed)'
  let afterText='Not captured'
  let resultText='Unknown (not observed)'

  if(!hasBefore&&!hasAfter){
   // Keep unknown defaults
  }else if(hasBefore&&!hasAfter){
   if(!beforeObserved){
    status='missing-before'
    resultText='Unknown (baseline missing)'
   }else if(beforeMatches){
    status='baseline-pass'
    beforeText=formatInventoryObs(before)+' (matches)'
    resultText='Baseline matches · retest not captured'
   }else{
    status='baseline-fail'
    beforeText=formatInventoryObs(before)+' (mismatch)'
    resultText='Baseline defect ('+formatInventoryObs(before)+'; expected '+c.expectedText+')'
   }
  }else if(!beforeObserved&&!afterObserved){
   status='missing'
   afterText='Unknown (not observed)'
   resultText='Unknown before & after · not passing'
  }else if(!beforeObserved&&afterObserved){
   status='missing-before'
   afterText=formatInventoryObs(after)+(afterMatches?' (matches)':' (mismatch)')
   resultText='Unknown baseline · cannot confirm change'
  }else if(beforeObserved&&!afterObserved){
   status='missing-after'
   beforeText=formatInventoryObs(before)+(beforeMatches?' (matches)':' (mismatch)')
   afterText='Unknown (retest missing)'
   resultText='Unknown after-fix · retest missing'
  }else{
   beforeText=formatInventoryObs(before)
   afterText=formatInventoryObs(after)
   if(!beforeMatches&&afterMatches){
    status='fixed'
    passed=true
    resultText='Fixed ('+beforeText+' → '+afterText+')'
   }else if(beforeMatches&&afterMatches){
    status='unchanged-pass'
    passed=true
    resultText='Control unchanged ('+afterText+')'
   }else if(beforeMatches&&!afterMatches){
    status='regressed'
    resultText='REGRESSED ('+beforeText+' → '+afterText+'; expected '+c.expectedText+')'
   }else{
    status='still-failing'
    resultText='Still failing ('+afterText+'; expected '+c.expectedText+')'
   }
  }

  return {
   stock:c.stock,
   label:c.label,
   role:c.role,
   expectedAccepted:c.expectedAccepted,
   expectedRemaining:c.expectedRemaining,
   expectedText:c.expectedText,
   before,
   after,
   beforeObserved,
   afterObserved,
   beforeMatches,
   afterMatches,
   status,
   passed,
   beforeText,
   afterText,
   resultText
  }
 })

 return summarizeTicketComparison(rows,hasBefore,hasAfter,'inventory')
}

function summarizeTicketComparison(rows,hasBefore,hasAfter,kind){
 const total=rows.length
 const beforeCount=rows.filter(r=>r.beforeObserved).length
 const afterCount=rows.filter(r=>r.afterObserved).length
 const completeCount=rows.filter(r=>r.beforeObserved&&r.afterObserved).length
 const passedCount=rows.filter(r=>r.passed).length
 const fixedRows=rows.filter(r=>r.status==='fixed')
 const unchangedRows=rows.filter(r=>r.status==='unchanged-pass')
 const regressedRows=rows.filter(r=>r.status==='regressed')
 const failingRows=rows.filter(r=>r.status==='still-failing'||r.status==='changed-mismatch')
 const baselineFailRows=rows.filter(r=>r.status==='baseline-fail')
 const missingBeforeRows=rows.filter(r=>!r.beforeObserved)
 const missingAfterRows=hasAfter?rows.filter(r=>!r.afterObserved):[]
 const verifiedFix=hasBefore&&hasAfter&&completeCount===total&&passedCount===total&&fixedRows.length>0&&regressedRows.length===0
 const allRetestPassing=hasBefore&&hasAfter&&completeCount===total&&passedCount===total&&regressedRows.length===0
 const noun=kind==='shipping'?'baskets':'stock scenarios'

 let overallStatus='unknown'
 let summary='No '+noun+' observed yet (status unknown).'

 if(regressedRows.length>0){
  overallStatus='regressed'
  summary='REGRESSION detected in previously passing case'+(regressedRows.length===1?'':'s')+': '+regressedRows.map(r=>r.label).join(', ')+'.'
 }else if(hasAfter){
  if(verifiedFix){
   overallStatus='verified'
   summary='Retest verified fix ('+passedCount+' / '+total+'): '+fixedRows.map(r=>r.label).join(', ')+' fixed with '+unchangedRows.map(r=>r.label).join(', ')+' unchanged.'
  }else if(failingRows.length>0){
   overallStatus='failing'
   summary='Retest still failing ('+passedCount+' / '+total+' passed): '+failingRows.map(r=>r.label).join(', ')+(missingAfterRows.length||missingBeforeRows.length?'; missing cases remain unknown.':'.')
  }else if(completeCount<total){
   overallStatus='incomplete'
   const parts=[]
   if(missingBeforeRows.length)parts.push('missing baseline for '+missingBeforeRows.map(r=>r.label).join(', '))
   if(missingAfterRows.length)parts.push('missing retest for '+missingAfterRows.map(r=>r.label).join(', '))
   summary='Incomplete retest ('+passedCount+' / '+total+' verified; '+parts.join('; ')+'). Untried cases remain unknown.'
  }else{
   overallStatus='no-baseline-defect'
   summary='Retest passing ('+passedCount+' / '+total+'), but no baseline defect was captured before reload.'
  }
 }else if(hasBefore&&beforeCount>0){
  if(baselineFailRows.length>0){
   overallStatus='baseline-defect'
   summary='Baseline observed ('+beforeCount+' / '+total+' '+noun+'; defect at '+baselineFailRows.map(r=>r.label).join(', ')+(missingBeforeRows.length?'; unknown: '+missingBeforeRows.map(r=>r.label).join(', '):'')+'). Retest not captured.'
  }else if(beforeCount<total){
   overallStatus='incomplete'
   summary='Partial baseline ('+beforeCount+' / '+total+' '+noun+'; unknown: '+missingBeforeRows.map(r=>r.label).join(', ')+'). Retest not captured.'
  }else{
   overallStatus='baseline-only'
   summary='Baseline observed ('+beforeCount+' / '+total+' '+noun+', no mismatch observed). Retest not captured.'
  }
 }

 return {
  rows,
  hasBefore,
  hasAfter,
  beforeCount,
  afterCount,
  completeCount,
  passedCount,
  fixedCount:fixedRows.length,
  unchangedPassCount:unchangedRows.length,
  regressedCount:regressedRows.length,
  stillFailingCount:failingRows.length,
  baselineFailCount:baselineFailRows.length,
  missingBeforeCount:missingBeforeRows.length,
  missingAfterCount:missingAfterRows.length,
  verifiedFix,
  allRetestPassing,
  overallStatus,
  summary
 }
}

function summarizeSelfReported({challengeOutcomeId='',shippingTestStatus='',inventoryTestStatus=''}){
 const challengeInfo=CHALLENGE_OUTCOME_MAP[challengeOutcomeId]||null
 const shippingInfo=shippingTestById.get(shippingTestStatus)||null
 const inventoryInfo=inventoryTestById.get(inventoryTestStatus)||null

 const challenge=challengeInfo
  ?{
   id:challengeInfo.id,
   known:true,
   label:challengeInfo.summary,
   category:challengeInfo.category,
   isValidDetection:challengeInfo.isValidDetection,
   selfReported:true
  }
  :{
   id:'',
   known:false,
   label:'Unknown (not self-reported)',
   category:'unknown',
   isValidDetection:false,
   selfReported:true
  }

 const shippingSuite=shippingInfo
  ?{
   id:shippingInfo.id,
   known:shippingInfo.strength!=='not-run',
   label:shippingInfo.label,
   strength:shippingInfo.strength,
   selfReported:true
  }
  :{
   id:'',
   known:false,
   label:'Unknown (not self-reported)',
   strength:'unknown',
   selfReported:true
  }

 const inventorySuite=inventoryInfo
  ?{
   id:inventoryInfo.id,
   known:inventoryInfo.strength!=='not-run',
   label:inventoryInfo.label,
   strength:inventoryInfo.strength,
   selfReported:true
  }
  :{
   id:'',
   known:false,
   label:'Unknown (not self-reported)',
   strength:'unknown',
   selfReported:true
  }

 const gaps=[]
 if(!challenge.known)gaps.push('Shipping challenge (node challenge.mjs) is unknown (not self-reported)')
 else if(challenge.id==='not-detected')gaps.push('Shipping challenge self-reported DEFECT NOT CAUGHT (weak test)')
 else if(!challenge.isValidDetection)gaps.push('Shipping challenge self-reported '+challenge.label)

 if(!shippingSuite.known)gaps.push('Shipping suite (node --test pricing.test.mjs) is unknown ('+shippingSuite.label+')')
 else if(shippingSuite.strength==='weak')gaps.push('Shipping suite self-reported weak starter only (missing $50.00 boundary check)')
 else if(shippingSuite.strength==='failing')gaps.push('Shipping suite self-reported failing assertions or errors')

 if(!inventorySuite.known)gaps.push('Inventory suite (node --test inventory.test.mjs) is unknown ('+inventorySuite.label+')')
 else if(inventorySuite.strength==='weak')gaps.push('Inventory suite self-reported weak starter only (missing last-item check)')
 else if(inventorySuite.strength==='failing')gaps.push('Inventory suite self-reported '+inventorySuite.label)

 const hasFailing=
  challenge.category==='invalid-control'||
  challenge.category==='misleading-failure'||
  shippingSuite.strength==='failing'||
  inventorySuite.strength==='failing'
 const hasWeakOnly=
  challenge.id==='not-detected'||
  shippingSuite.strength==='weak'||
  inventorySuite.strength==='weak'
 const allStrong=
  challenge.isValidDetection&&
  shippingSuite.strength==='strong'&&
  inventorySuite.strength==='strong'

 return {
  challenge,
  shippingSuite,
  inventorySuite,
  hasFailing,
  hasWeakOnly,
  allStrong,
  gaps,
  selfReportedOnly:true
 }
}

function buildAlignmentCheck(evidence,judgment){
 const {recommendation,hasRecommendation,hasResidualRisk}=judgment
 const {hasRegression,regressions,openDefects,unknownGaps,bothObservedVerified,selfReported}=evidence

 if(!hasRecommendation){
  return {
   state:'idle',
   message:'Evidence stays separate from judgment. Choose a release recommendation and note residual risk to complete your local handoff.'
  }
 }

 if(recommendation==='ship'){
  if(hasRegression){
   return {
    state:'warning',
    message:'Caution: you recommended Ship, but observed evidence shows a REGRESSION of a previously passing case ('+regressions.map(r=>r.ticket+' '+r.caseLabel).join(', ')+'). Keep your decision explicit or reconsider holding until the regression is resolved.'
   }
  }
  if(openDefects.length>0){
   return {
    state:'warning',
    message:'Caution: you recommended Ship while open observed defects remain ('+openDefects.join('; ')+'). Document why or switch to Hold.'
   }
  }
  if(!bothObservedVerified){
   return {
    state:'caution',
    message:'Caution: you recommended Ship with incomplete observed evidence (missing baselines or retests remain unknown). Record the unverified scope in residual risk or choose Hold / Ship with conditions.'
   }
  }
  if(selfReported.hasFailing||selfReported.hasWeakOnly||selfReported.gaps.length>0){
   return {
    state:'caution',
    message:'Observed storefront retests passed for both tickets, but terminal test outcomes are self-reported with gaps ('+selfReported.gaps[0]+'). Note this in residual risk.'
   }
  }
  if(!hasResidualRisk){
   return {
    state:'caution',
    message:'Both tickets passed retest and self-reported regression suites are recorded, but residual risk is blank. Note remaining unknowns (for example, terminal tests are self-reported and full browser/checkout permutations were not exhausted).'
   }
  }
  return {
   state:'aligned',
   message:'Judgment aligns with evidence: both tickets passed retest with controls unchanged, self-reported regression suites are recorded, and residual risk is documented.'
  }
 }

 if(recommendation==='ship-with-conditions'){
  if(hasRegression){
   return {
    state:'warning',
    message:'Caution: you recommended Ship with conditions, but observed evidence shows a REGRESSION ('+regressions.map(r=>r.ticket+' '+r.caseLabel).join(', ')+'). Verify whether shipping with a known regression is acceptable or Hold.'
   }
  }
  if(!hasResidualRisk){
   return {
    state:'caution',
    message:'Ship with conditions requires recording the residual risk, missing evidence, or follow-up conditions above.'
   }
  }
  if(openDefects.length>0){
   return {
    state:'caution',
    message:'Conditions recorded while open defect(s) remain observed ('+openDefects[0]+'). Make sure the handoff clearly states the known defect and follow-up owner.'
   }
  }
  return {
   state:'aligned',
   message:'Judgment aligns with evidence: conditional recommendation recorded separately from observed evidence with residual risk documented.'
  }
 }

 // recommendation === 'hold'
 if(hasRegression){
  return {
   state:'aligned',
   message:'Judgment aligns with evidence: holding release while a regression of a previously passing case ('+regressions.map(r=>r.ticket+' '+r.caseLabel).join(', ')+') is open.'
  }
 }
 if(openDefects.length>0||!bothObservedVerified||selfReported.hasFailing||selfReported.hasWeakOnly){
  return {
   state:'aligned',
   message:'Judgment aligns with evidence: holding release while defects, weak/failing tests, or unknown evidence gaps remain ('+(openDefects[0]||unknownGaps[0]||'retest pending')+').'
  }
 }
 return {
  state:'aligned',
  message:'Hold recorded separately from evidence. Both storefront retests passed; use residual risk to explain the remaining blocker or concern.'
 }
}

function formatShippingHandoffRow(row,hasRetest){
 if(!hasRetest){
  if(!row.beforeObserved){
   return '- '+moneyCents(row.subtotal)+' ('+row.role+'): expected '+moneyCents(row.promised)+' | baseline UNKNOWN (not observed) | retest NOT CAPTURED'
  }
  const tag=row.beforeMatches?'MATCH':'MISMATCH'
  return '- '+moneyCents(row.subtotal)+' ('+row.role+'): expected '+moneyCents(row.promised)+' | baseline '+moneyCents(row.before)+' ['+tag+'] | retest NOT CAPTURED'
 }
 const basePart=row.beforeObserved?moneyCents(row.before):'UNKNOWN (not observed)'
 const afterPart=row.afterObserved?moneyCents(row.after):'UNKNOWN (not observed)'
 const tag=row.status==='fixed'
  ?'FIXED'
  :row.status==='unchanged-pass'
   ?'CONTROL UNCHANGED'
   :row.status==='regressed'
    ?'REGRESSED'
    :row.status==='still-failing'
     ?'STILL MISMATCHED'
     :row.status==='changed-mismatch'
      ?'CHANGED MISMATCH'
      :'UNKNOWN / MISSING'
 return '- '+moneyCents(row.subtotal)+' ('+row.role+'): expected '+moneyCents(row.promised)+' | baseline '+basePart+' | retest '+afterPart+' ['+tag+']'
}

function formatInventoryHandoffRow(row,hasRetest){
 if(!hasRetest){
  if(!row.beforeObserved){
   return '- '+row.label+' ('+row.role+'): expected '+row.expectedText+' | baseline UNKNOWN (not observed) | retest NOT CAPTURED'
  }
  const tag=row.beforeMatches?'MATCH':'MISMATCH'
  return '- '+row.label+' ('+row.role+'): expected '+row.expectedText+' | baseline '+formatInventoryObs(row.before)+' ['+tag+'] | retest NOT CAPTURED'
 }
 const basePart=row.beforeObserved?formatInventoryObs(row.before):'UNKNOWN (not observed)'
 const afterPart=row.afterObserved?formatInventoryObs(row.after):'UNKNOWN (not observed)'
 const tag=row.status==='fixed'
  ?'FIXED'
  :row.status==='unchanged-pass'
   ?'CONTROL UNCHANGED'
   :row.status==='regressed'
    ?'REGRESSED'
    :row.status==='still-failing'
     ?'STILL FAILING'
     :'UNKNOWN / MISSING'
 return '- '+row.label+' ('+row.role+'): expected '+row.expectedText+' | baseline '+basePart+' | retest '+afterPart+' ['+tag+']'
}

export function evaluateReleaseReview({
 shippingBefore=null,
 shippingAfter=null,
 shippingBaselineSource='none',
 inventoryBefore=null,
 inventoryAfter=null,
 inventoryBaselineSource='none',
 challengeOutcomeId='',
 shippingTestStatus='',
 inventoryTestStatus='',
 recommendation='',
 residualRisk=''
}={}){
 const hasAnyShippingBefore=SHIPPING_REVIEW_CASES.some(c=>normalizeShippingTotal(shippingBefore,c.subtotal)!==null)
 const hasShippingAfter=shippingAfter!==null&&shippingAfter!==undefined
 const shipping=compareShippingEvidence(
  hasAnyShippingBefore||hasShippingAfter?(shippingBefore??new Map()):null,
  hasShippingAfter?shippingAfter:null
 )

 const hasAnyInvBefore=INVENTORY_CASES.some(c=>normalizeInventoryObservation(c.stock,readMapOrObj(inventoryBefore,c.stock))!==null)
 const hasInvAfter=inventoryAfter!==null&&inventoryAfter!==undefined
 const inventory=compareInventoryRuns(
  hasAnyInvBefore||hasInvAfter?(inventoryBefore??new Map()):null,
  hasInvAfter?inventoryAfter:null
 )

 const selfReported=summarizeSelfReported({challengeOutcomeId,shippingTestStatus,inventoryTestStatus})

 const regressions=[]
 for(const row of shipping.rows){
  if(row.status==='regressed'){
   regressions.push({
    ticket:'Ticket #1 (Shipping)',
    caseLabel:row.label,
    beforeText:row.beforeText,
    afterText:row.afterText,
    expectedText:row.expectedText,
    detail:'Ticket #1 (Shipping) '+row.label+' regressed from '+row.beforeText+' to '+row.afterText+' (expected '+row.expectedText+').'
   })
  }
 }
 for(const row of inventory.rows){
  if(row.status==='regressed'){
   regressions.push({
    ticket:'Ticket #2 (Inventory)',
    caseLabel:row.label,
    beforeText:row.beforeText,
    afterText:row.afterText,
    expectedText:row.expectedText,
    detail:'Ticket #2 (Inventory) '+row.label+' regressed from '+row.beforeText+' to '+row.afterText+' (expected '+row.expectedText+').'
   })
  }
 }

 const openDefects=[]
 for(const row of shipping.rows){
  if(row.status==='still-failing'||row.status==='changed-mismatch'){
   openDefects.push('Ticket #1 (Shipping) '+row.label+' still fails retest ('+row.afterText+' vs expected '+row.expectedText+')')
  }else if(row.status==='baseline-fail'){
   openDefects.push('Ticket #1 (Shipping) '+row.label+' failed baseline ('+row.beforeText+' vs expected '+row.expectedText+') — no retest captured')
  }
 }
 for(const row of inventory.rows){
  if(row.status==='still-failing'){
   openDefects.push('Ticket #2 (Inventory) '+row.label+' still fails retest ('+row.afterText+' vs expected '+row.expectedText+')')
  }else if(row.status==='baseline-fail'){
   openDefects.push('Ticket #2 (Inventory) '+row.label+' failed baseline ('+row.beforeText+' vs expected '+row.expectedText+') — no retest captured')
  }
 }

 const unknownGaps=[]
 const shipMissingBefore=shipping.rows.filter(r=>!r.beforeObserved)
 const shipMissingAfter=shipping.hasAfter?shipping.rows.filter(r=>!r.afterObserved):[]
 if(shipping.beforeCount===0&&!shipping.hasAfter){
  unknownGaps.push('Ticket #1 (Shipping): no storefront receipts observed (all 3 baskets unknown)')
 }else{
  if(shipMissingBefore.length>0){
   unknownGaps.push('Ticket #1 (Shipping): baseline unknown for '+shipMissingBefore.map(r=>r.label).join(', '))
  }
  if(!shipping.hasAfter){
   unknownGaps.push('Ticket #1 (Shipping): after-fix retest not captured (post-fix state unknown)')
  }else if(shipMissingAfter.length>0){
   unknownGaps.push('Ticket #1 (Shipping): retest unknown for '+shipMissingAfter.map(r=>r.label).join(', '))
  }
 }

 const invMissingBefore=inventory.rows.filter(r=>!r.beforeObserved)
 const invMissingAfter=inventory.hasAfter?inventory.rows.filter(r=>!r.afterObserved):[]
 if(inventory.beforeCount===0&&!inventory.hasAfter){
  unknownGaps.push('Ticket #2 (Inventory): no stock scenarios observed (0, 1, 2 in stock unknown)')
 }else{
  if(invMissingBefore.length>0){
   unknownGaps.push('Ticket #2 (Inventory): baseline unknown for '+invMissingBefore.map(r=>r.label).join(', '))
  }
  if(!inventory.hasAfter){
   unknownGaps.push('Ticket #2 (Inventory): after-fix retest not captured (post-fix state unknown)')
  }else if(invMissingAfter.length>0){
   unknownGaps.push('Ticket #2 (Inventory): retest unknown for '+invMissingAfter.map(r=>r.label).join(', '))
  }
 }

 for(const g of selfReported.gaps){
  unknownGaps.push('Self-reported test: '+g)
 }

 const hasRegression=regressions.length>0
 const bothObservedVerified=shipping.verifiedFix&&inventory.verifiedFix&&!hasRegression
 let evidenceStatus='incomplete'
 let evidenceSummary=''

 if(hasRegression){
  evidenceStatus='regression'
  evidenceSummary='REGRESSION detected in previously passing case'+(regressions.length===1?'':'s')+': '+regressions.map(r=>r.ticket+' '+r.caseLabel).join('; ')+'.'
 }else if(openDefects.length>0){
  evidenceStatus='open-defect'
  evidenceSummary='Open observed defect'+(openDefects.length===1?'':'s')+' ('+openDefects.length+'): '+openDefects[0]+(unknownGaps.length?' · '+unknownGaps.length+' unknown/self-reported gap'+(unknownGaps.length===1?'':'s')+' remain.':'')
 }else if(!bothObservedVerified){
  evidenceStatus='incomplete'
  evidenceSummary='Incomplete evidence: '+unknownGaps.length+' unknown gap'+(unknownGaps.length===1?'':'s')+' remain across tickets or retests. Untried cases are treated as unknown.'
 }else if(selfReported.hasFailing||selfReported.hasWeakOnly||selfReported.gaps.length>0){
  evidenceStatus='verified-with-test-gaps'
  evidenceSummary='Both storefront tickets passed retest (6/6 observed cases verified), but self-reported terminal test evidence has gaps ('+selfReported.gaps.length+').'
 }else{
  evidenceStatus='verified'
  evidenceSummary='Both storefront tickets passed retest (6/6 observed cases verified) and self-reported regression suites are recorded.'
 }

 const evidence={
  status:evidenceStatus,
  summary:evidenceSummary,
  shipping,
  shippingBaselineSource:shipping.beforeCount>0?shippingBaselineSource:'none',
  inventory,
  inventoryBaselineSource:inventory.beforeCount>0?inventoryBaselineSource:'none',
  selfReported,
  hasRegression,
  regressions,
  openDefects,
  unknownGaps,
  bothObservedVerified
 }

 const recObj=recommendationById.get(recommendation)||null
 const cleanRisk=typeof residualRisk==='string'?residualRisk.replace(/\r\n?/g,'\n').trim():''
 const judgmentBase={
  recommendation:recObj?recObj.id:'',
  recommendationLabel:recObj?recObj.label:'NOT RECORDED',
  residualRisk:cleanRisk,
  hasRecommendation:Boolean(recObj),
  hasResidualRisk:cleanRisk.length>0
 }
 const alignment=buildAlignmentCheck(evidence,judgmentBase)
 const judgment={
  ...judgmentBase,
  alignmentState:alignment.state,
  alignmentMessage:alignment.message
 }

 const shipSourceLabel=evidence.shippingBaselineSource==='before-capture'
  ?'captured baseline'
  :evidence.shippingBaselineSource==='live'
   ?'live readings (not yet captured as baseline)'
   :'no receipts observed'
 const invSourceLabel=evidence.inventoryBaselineSource==='before-capture'
  ?'captured baseline'
  :evidence.inventoryBaselineSource==='live'
   ?'live readings (not yet captured as baseline)'
   :'no stock attempts observed'

 const findingsLines=[]
 if(hasRegression){
  for(const r of regressions)findingsLines.push('- [REGRESSION] '+r.detail)
 }
 for(const d of openDefects)findingsLines.push('- [OPEN DEFECT] '+d)
 for(const u of unknownGaps)findingsLines.push('- [UNKNOWN / GAP] '+u)
 if(findingsLines.length===0){
  findingsLines.push('- None observed in storefront retests; terminal tests remain self-reported (not inspected by browser).')
 }

 const handoffText=[
  'RELEASE REVIEW HANDOFF: Field Supply Storefront (Lesson 01)',
  'Scope: Local-only handoff (never submitted externally). Missing observations are labeled UNKNOWN.',
  'Evidence Status: '+evidence.summary,
  ...(hasRegression?['REGRESSION ALERT: '+regressions.map(r=>r.detail).join(' ')]:[]),
  '',
  'Observed Storefront Evidence — Ticket #1 (Shipping · docs/storefront/pricing.mjs):',
  'Baseline source: '+shipSourceLabel,
  ...shipping.rows.map(r=>formatShippingHandoffRow(r,shipping.hasAfter)),
  'Ticket #1 summary: '+shipping.summary,
  '',
  'Observed Storefront Evidence — Ticket #2 (Inventory · docs/storefront/inventory.mjs):',
  'Baseline source: '+invSourceLabel,
  ...inventory.rows.map(r=>formatInventoryHandoffRow(r,inventory.hasAfter)),
  'Ticket #2 summary: '+inventory.summary,
  '',
  'Self-Reported Terminal Test Outcomes (Unverified by Browser):',
  'Note: Terminal commands are self-reported by the learner; this page cannot inspect terminal output.',
  '- node challenge.mjs: '+selfReported.challenge.label,
  '- node --test pricing.test.mjs: '+selfReported.shippingSuite.label,
  '- node --test inventory.test.mjs: '+selfReported.inventorySuite.label,
  '',
  'Regressions, Open Defects & Unknown Gaps:',
  ...findingsLines,
  '',
  'Learner Release Judgment (Separate from Evidence):',
  '- Recommendation: '+judgment.recommendationLabel,
  '- Residual Risk: '+(judgment.hasResidualRisk?judgment.residualRisk:'NOT RECORDED (residual risk not entered).'),
  '- Evidence Alignment Note: '+judgment.alignmentMessage
 ].join('\n')

 return {evidence,judgment,handoffText}
}

export function releaseReviewMarkup(){
 return `<section class="releasePanel" id="releaseReviewPanel" aria-labelledby="releaseHeading">
  <div class="between">
   <h3 id="releaseHeading">Release review &amp; local handoff</h3>
   <span id="releaseBadge" class="predictRule">Optional · Tickets #1 &amp; #2 · Local only</span>
  </div>
  <details class="releaseDetails" id="releaseReviewDetails">
   <summary>Open release review (combine shipping &amp; stock evidence, record decision)</summary>
   <div class="releaseBody">
    <div id="releaseRegressionAlert" class="releaseAlert" role="alert" hidden></div>
    <div class="releaseSection" aria-labelledby="releaseEvidenceHeading">
     <div class="between">
      <h4 id="releaseEvidenceHeading">Observed storefront evidence</h4>
      <span class="predictRule">Live &amp; retest readings · missing data stays unknown</span>
     </div>
     <p id="releaseEvidenceSummary" class="predictDetail" role="status" aria-live="polite">No shipping or stock evidence observed yet. Missing cases are treated as unknown.</p>
     <div class="releaseTicketBlock">
      <div class="between">
       <strong>Ticket #1 · Shipping (pricing.mjs)</strong>
       <span id="releaseShipSummary" class="predictRule">Synced from comparison above</span>
      </div>
      <div class="compareTableWrap">
       <table class="compareTable releaseTable" aria-label="Ticket 1 shipping evidence summary">
        <thead><tr><th scope="col">Basket</th><th scope="col">Expected</th><th scope="col">Before fix</th><th scope="col">After fix</th><th scope="col">Status</th></tr></thead>
        <tbody>${SHIPPING_REVIEW_CASES.map(c=>`
         <tr id="relShipRow${c.subtotal}" data-state="unknown">
          <th scope="row">${c.label}</th>
          <td>${money(c.promised)}</td>
          <td id="relShipBefore${c.subtotal}">Unknown (not observed)</td>
          <td id="relShipAfter${c.subtotal}">Not captured</td>
          <td id="relShipStatus${c.subtotal}">Unknown (not observed)</td>
         </tr>`).join('')}
        </tbody>
       </table>
      </div>
     </div>
     <div class="releaseTicketBlock">
      <div class="between">
       <strong>Ticket #2 · Stock (inventory.mjs)</strong>
       <span id="stockCompareStage" class="predictRule">Open Stock ticket in the store above to test 0, 1, 2 in stock</span>
      </div>
      <div class="compareActions">
       <button type="button" id="captureStockBefore">Capture stock baseline</button>
       <button type="button" id="captureStockAfter">Capture stock retest</button>
       <button type="button" id="clearStockComparison">Clear stock comparison</button>
      </div>
      <p id="stockCompareSummary" class="predictDetail" role="status" aria-live="polite">No stock scenarios observed yet (status unknown).</p>
      <div class="compareTableWrap">
       <table class="compareTable releaseTable" aria-label="Ticket 2 inventory evidence summary" aria-describedby="stockCompareSummary">
        <thead><tr><th scope="col">Scenario</th><th scope="col">Expected</th><th scope="col">Before fix</th><th scope="col">After fix</th><th scope="col">Status</th></tr></thead>
        <tbody>${INVENTORY_CASES.map(c=>`
         <tr id="relStockRow${c.stock}" data-state="unknown">
          <th scope="row">${c.label}</th>
          <td>${c.expectedText}</td>
          <td id="relStockBefore${c.stock}">Unknown (not observed)</td>
          <td id="relStockAfter${c.stock}">Not captured</td>
          <td id="relStockStatus${c.stock}">Unknown (not observed)</td>
         </tr>`).join('')}
        </tbody>
       </table>
      </div>
     </div>
    </div>
    <div class="releaseSection" aria-labelledby="releaseTestsHeading">
     <div class="between">
      <h4 id="releaseTestsHeading">Self-reported terminal test outcomes</h4>
      <span class="predictRule">Self-reported only · site cannot inspect terminal</span>
     </div>
     <p id="releaseChallengeMirror" class="predictDetail">Shipping challenge (node challenge.mjs): Unknown (not self-reported)</p>
     <div class="challengeGrid">
      <div class="challengeField">
       <label for="releaseShippingTest">Self-reported <code>node --test pricing.test.mjs</code></label>
       <select id="releaseShippingTest" name="releaseShippingTest">
        <option value="">Unknown (not self-reported)</option>${SELF_REPORTED_SHIPPING_TESTS.map(o=>`
        <option value="${o.id}">${o.label}</option>`).join('')}
       </select>
      </div>
      <div class="challengeField">
       <label for="releaseInventoryTest">Self-reported <code>node --test inventory.test.mjs</code></label>
       <select id="releaseInventoryTest" name="releaseInventoryTest">
        <option value="">Unknown (not self-reported)</option>${SELF_REPORTED_INVENTORY_TESTS.map(o=>`
        <option value="${o.id}">${o.label}</option>`).join('')}
       </select>
      </div>
     </div>
    </div>
    <div class="releaseSection" aria-labelledby="releaseJudgmentHeading">
     <div class="between">
      <h4 id="releaseJudgmentHeading">Your release judgment</h4>
      <span class="predictRule">Recorded separately from evidence</span>
     </div>
     <div class="challengeField">
      <label for="releaseRecommendation">Release recommendation</label>
      <select id="releaseRecommendation" name="releaseRecommendation">
       <option value="">Choose recommendation (not recorded)</option>${RELEASE_RECOMMENDATIONS.map(o=>`
       <option value="${o.id}">${o.label}</option>`).join('')}
      </select>
     </div>
     <div class="challengeField">
      <label for="releaseResidualRisk">Residual risk &amp; open questions</label>
      <textarea id="releaseResidualRisk" rows="2" placeholder="What remains unverified, self-reported only, or risky if released?"></textarea>
     </div>
     <p id="releaseJudgmentCheck" class="predictDetail" role="status" aria-live="polite">Evidence stays separate from judgment. Choose a release recommendation and note residual risk to complete your local handoff.</p>
    </div>
    <div class="releaseSection" aria-labelledby="releaseHandoffHeading">
     <div class="between">
      <h4 id="releaseHandoffHeading">Local release handoff</h4>
      <span class="predictRule">Plain text · never submitted</span>
     </div>
     <div class="reportActions">
      <button type="button" id="selectReleaseHandoff">Select handoff</button>
      <button type="button" id="copyReleaseHandoff">Copy handoff</button>
      <button type="button" id="clearReleaseReview">Clear review</button>
      <p id="releaseHandoffStatus" role="status" aria-live="polite"></p>
     </div>
     <label for="releaseHandoffOutput">Selectable plain-text release handoff</label>
     <textarea id="releaseHandoffOutput" readonly rows="14" aria-describedby="releaseHandoffStatus"></textarea>
    </div>
   </div>
  </details>
 </section>`
}

function rowStateClass(status){
 if(status==='fixed'||status==='unchanged-pass')return 'match'
 if(status==='regressed'||status==='still-failing'||status==='changed-mismatch'||status==='baseline-fail')return 'miss'
 if(status==='missing'||status==='missing-before'||status==='missing-after')return 'predictMismatch'
 return 'predictDetail'
}

function rowDataState(status){
 if(status==='fixed')return 'fixed'
 if(status==='unchanged-pass')return 'unchanged'
 if(status==='regressed')return 'regressed'
 if(status==='still-failing'||status==='changed-mismatch'||status==='baseline-fail')return 'mismatch'
 if(status==='missing'||status==='missing-before'||status==='missing-after')return 'missing'
 if(status==='baseline-pass')return 'baseline'
 return 'unknown'
}

export function connectReleaseReview({
 doc=document,
 clip=globalThis.navigator?.clipboard,
 getShippingState=()=>({before:null,after:null,baselineSource:'none'}),
 getChallengeOutcome=()=>''
}={}){
 const panel=doc.getElementById('releaseReviewPanel')
 if(!panel){
  return {
   sync(){return null},
   handleStoreReload(){},
   handleInventoryDataset(){}
  }
 }

 const badgeEl=doc.getElementById('releaseBadge')
 const regressionAlertEl=doc.getElementById('releaseRegressionAlert')
 const evidenceSummaryEl=doc.getElementById('releaseEvidenceSummary')
 const shipSummaryEl=doc.getElementById('releaseShipSummary')
 const stockStageEl=doc.getElementById('stockCompareStage')
 const stockSummaryEl=doc.getElementById('stockCompareSummary')
 const captureStockBeforeBtn=doc.getElementById('captureStockBefore')
 const captureStockAfterBtn=doc.getElementById('captureStockAfter')
 const clearStockCompareBtn=doc.getElementById('clearStockComparison')
 const challengeMirrorEl=doc.getElementById('releaseChallengeMirror')
 const shippingTestEl=doc.getElementById('releaseShippingTest')
 const inventoryTestEl=doc.getElementById('releaseInventoryTest')
 const recommendationEl=doc.getElementById('releaseRecommendation')
 const residualRiskEl=doc.getElementById('releaseResidualRisk')
 const judgmentCheckEl=doc.getElementById('releaseJudgmentCheck')
 const selectHandoffBtn=doc.getElementById('selectReleaseHandoff')
 const copyHandoffBtn=doc.getElementById('copyReleaseHandoff')
 const clearReviewBtn=doc.getElementById('clearReleaseReview')
 const handoffStatusEl=doc.getElementById('releaseHandoffStatus')
 const handoffOutputEl=doc.getElementById('releaseHandoffOutput')

 let loadGeneration=0
 let liveInventory=new Map()
 let stockBeforeCapture=null
 let stockAfterCapture=null

 function updateStockStage(){
  if(!stockStageEl)return
  if(!stockBeforeCapture){
   stockStageEl.textContent=liveInventory.size>0
    ?'Live stock readings: '+liveInventory.size+' / '+INVENTORY_CASES.length+' ready for baseline capture'
    :'Open Stock ticket in the store above to test 0, 1, 2 in stock'
   return
  }
  if(loadGeneration<=stockBeforeCapture.generation){
   stockStageEl.textContent='Stock baseline saved ('+stockBeforeCapture.cases.size+' / '+INVENTORY_CASES.length+') · Reload store after editing inventory.mjs'
   return
  }
  if(!stockAfterCapture){
   stockStageEl.textContent=liveInventory.size>0
    ?'Store reloaded · '+liveInventory.size+' / '+INVENTORY_CASES.length+' fresh stock reading'+(liveInventory.size===1?'':'s')+' ready for retest capture'
    :'Store reloaded · Open Stock ticket to collect fresh retest readings'
   return
  }
  if(stockAfterCapture.generation<loadGeneration){
   stockStageEl.textContent=liveInventory.size>0
    ?'Store reloaded · '+liveInventory.size+' / '+INVENTORY_CASES.length+' fresh stock reading'+(liveInventory.size===1?'':'s')+' ready to recapture retest'
    :'Store reloaded · Collect fresh stock readings before recapturing retest'
   return
  }
  stockStageEl.textContent='Stock baseline ('+stockBeforeCapture.cases.size+' / '+INVENTORY_CASES.length+') vs retest ('+stockAfterCapture.cases.size+' / '+INVENTORY_CASES.length+') captured'
 }

 function selectHandoffText(){
  if(!handoffOutputEl)return
  if(typeof handoffOutputEl.focus==='function')handoffOutputEl.focus()
  if(typeof handoffOutputEl.select==='function')handoffOutputEl.select()
  else if(typeof handoffOutputEl.setSelectionRange==='function'){
   handoffOutputEl.setSelectionRange(0,handoffOutputEl.value.length)
  }
 }

 function render({stockNotice='',stockNoticeClass='',handoffNotice='',handoffNoticeClass=''}={}){
  const shipState=getShippingState()||{before:null,after:null,baselineSource:'none'}
  const invBefore=stockBeforeCapture?stockBeforeCapture.cases:liveInventory
  const invAfter=stockAfterCapture?stockAfterCapture.cases:null
  const invSource=stockBeforeCapture?'before-capture':liveInventory.size>0?'live':'none'

  const review=evaluateReleaseReview({
   shippingBefore:shipState.before,
   shippingAfter:shipState.after,
   shippingBaselineSource:shipState.baselineSource,
   inventoryBefore:invBefore,
   inventoryAfter:invAfter,
   inventoryBaselineSource:invSource,
   challengeOutcomeId:getChallengeOutcome()||'',
   shippingTestStatus:shippingTestEl?shippingTestEl.value:'',
   inventoryTestStatus:inventoryTestEl?inventoryTestEl.value:'',
   recommendation:recommendationEl?recommendationEl.value:'',
   residualRisk:residualRiskEl?residualRiskEl.value:''
  })

  panel.dataset.state=review.evidence.status

  if(badgeEl){
   badgeEl.textContent=review.evidence.hasRegression
    ?'REGRESSION DETECTED · Local only'
    :review.evidence.status==='verified'
     ?'Both tickets verified · Local only'
     :'Optional · Tickets #1 & #2 · Local only'
   badgeEl.className=review.evidence.hasRegression
    ?'miss'
    :review.evidence.status==='verified'
     ?'match'
     :'predictRule'
  }

  if(regressionAlertEl){
   if(review.evidence.hasRegression){
    regressionAlertEl.hidden=false
    regressionAlertEl.textContent='Regression of previously passing case: '+review.evidence.regressions.map(r=>r.detail).join(' ')
   }else{
    regressionAlertEl.hidden=true
    regressionAlertEl.textContent=''
   }
  }

  if(evidenceSummaryEl){
   evidenceSummaryEl.textContent=review.evidence.summary
   evidenceSummaryEl.className=review.evidence.status==='regression'||review.evidence.status==='open-defect'
    ?'miss'
    :review.evidence.status==='verified'
     ?'match'
     :review.evidence.status==='verified-with-test-gaps'
      ?'predictMismatch'
      :'predictDetail'
  }

  if(shipSummaryEl){
   shipSummaryEl.textContent=review.evidence.shipping.summary
  }
  for(const row of review.evidence.shipping.rows){
   const tr=doc.getElementById('relShipRow'+row.subtotal)
   const bCell=doc.getElementById('relShipBefore'+row.subtotal)
   const aCell=doc.getElementById('relShipAfter'+row.subtotal)
   const sCell=doc.getElementById('relShipStatus'+row.subtotal)
   if(tr)tr.dataset.state=rowDataState(row.status)
   if(bCell){
    bCell.textContent=row.beforeText
    bCell.className=row.status==='baseline-fail'?'miss':!row.beforeObserved?'predictMismatch':''
   }
   if(aCell){
    aCell.textContent=row.afterText
    aCell.className=row.status==='regressed'||row.status==='still-failing'||row.status==='changed-mismatch'?'miss':row.status==='fixed'||row.status==='unchanged-pass'?'match':row.status==='missing-after'?'predictMismatch':''
   }
   if(sCell){
    sCell.textContent=row.resultText
    sCell.className=rowStateClass(row.status)
   }
  }

  if(stockSummaryEl){
   if(stockNotice){
    stockSummaryEl.textContent=stockNotice
    stockSummaryEl.className=stockNoticeClass||'predictError'
   }else{
    stockSummaryEl.textContent=review.evidence.inventory.summary
    stockSummaryEl.className=review.evidence.inventory.overallStatus==='verified'
     ?'match'
     :review.evidence.inventory.overallStatus==='regressed'||review.evidence.inventory.overallStatus==='failing'||review.evidence.inventory.overallStatus==='baseline-defect'
      ?'miss'
      :review.evidence.inventory.overallStatus==='incomplete'||review.evidence.inventory.overallStatus==='no-baseline-defect'
       ?'predictMismatch'
       :'predictDetail'
   }
  }
  for(const row of review.evidence.inventory.rows){
   const tr=doc.getElementById('relStockRow'+row.stock)
   const bCell=doc.getElementById('relStockBefore'+row.stock)
   const aCell=doc.getElementById('relStockAfter'+row.stock)
   const sCell=doc.getElementById('relStockStatus'+row.stock)
   if(tr)tr.dataset.state=rowDataState(row.status)
   if(bCell){
    bCell.textContent=row.beforeText
    bCell.className=row.status==='baseline-fail'?'miss':!row.beforeObserved?'predictMismatch':''
   }
   if(aCell){
    aCell.textContent=row.afterText
    aCell.className=row.status==='regressed'||row.status==='still-failing'?'miss':row.status==='fixed'||row.status==='unchanged-pass'?'match':row.status==='missing-after'?'predictMismatch':''
   }
   if(sCell){
    sCell.textContent=row.resultText
    sCell.className=rowStateClass(row.status)
   }
  }

  if(challengeMirrorEl){
   challengeMirrorEl.textContent='Shipping challenge (node challenge.mjs, self-reported above): '+review.evidence.selfReported.challenge.label
  }

  if(judgmentCheckEl){
   judgmentCheckEl.textContent=review.judgment.alignmentMessage
   judgmentCheckEl.className=review.judgment.alignmentState==='aligned'
    ?'match'
    :review.judgment.alignmentState==='warning'
     ?'miss'
     :review.judgment.alignmentState==='caution'
      ?'predictMismatch'
      :'predictDetail'
  }

  if(handoffOutputEl){
   handoffOutputEl.value=review.handoffText
  }

  if(handoffStatusEl){
   if(handoffNotice){
    handoffStatusEl.textContent=handoffNotice
    handoffStatusEl.className=handoffNoticeClass||'predictDetail'
   }else{
    const ready=review.judgment.hasRecommendation&&review.judgment.hasResidualRisk
    handoffStatusEl.textContent=review.evidence.hasRegression
     ?'Local handoff updated · REGRESSION flagged in observed evidence.'
     :ready
      ?'Local release handoff ready (recommendation & residual risk recorded separately from evidence).'
      :'Local draft updated · Record recommendation and residual risk to finalize handoff.'
    handoffStatusEl.className=review.evidence.hasRegression
     ?'miss'
     :ready&&review.judgment.alignmentState==='aligned'
      ?'match'
      :'predictDetail'
   }
  }

  updateStockStage()
  return review
 }

 if(captureStockBeforeBtn){
  captureStockBeforeBtn.onclick=()=>{
   if(liveInventory.size===0){
    render({
     stockNotice:'No stock scenarios observed yet. Open Stock ticket in the store above and run Buy 1 unit first.',
     stockNoticeClass:'predictError'
    })
    return
   }
   stockBeforeCapture={cases:new Map(liveInventory),generation:loadGeneration}
   stockAfterCapture=null
   render()
  }
 }

 if(captureStockAfterBtn){
  captureStockAfterBtn.onclick=()=>{
   if(!stockBeforeCapture){
    render({
     stockNotice:'Capture stock baseline first, then edit inventory.mjs, reload the store, and test the stock scenarios again.',
     stockNoticeClass:'predictError'
    })
    return
   }
   if(loadGeneration<=stockBeforeCapture.generation){
    render({
     stockNotice:'Reload the store after editing inventory.mjs and observe fresh stock attempts before capturing a stock retest.',
     stockNoticeClass:'predictError'
    })
    return
   }
   if(liveInventory.size===0){
    render({
     stockNotice:'No fresh stock attempts observed since reloading the store. Open Stock ticket and try 0, 1, and 2 in stock first.',
     stockNoticeClass:'predictError'
    })
    return
   }
   stockAfterCapture={cases:new Map(liveInventory),generation:loadGeneration}
   render()
  }
 }

 if(clearStockCompareBtn){
  clearStockCompareBtn.onclick=()=>{
   stockBeforeCapture=null
   stockAfterCapture=null
   render({stockNotice:'Stock comparison cleared.',stockNoticeClass:'predictDetail'})
  }
 }

 for(const el of [shippingTestEl,inventoryTestEl,recommendationEl]){
  if(el)el.onchange=()=>render()
 }
 if(residualRiskEl){
  residualRiskEl.oninput=()=>render()
 }

 if(selectHandoffBtn){
  selectHandoffBtn.onclick=()=>{
   render({
    handoffNotice:'Handoff text selected — press Ctrl+C (or Cmd+C) to copy locally.',
    handoffNoticeClass:'match'
   })
   selectHandoffText()
  }
 }

 if(copyHandoffBtn){
  copyHandoffBtn.onclick=async()=>{
   const review=render()
   if(clip&&typeof clip.writeText==='function'){
    try{
     await clip.writeText(review.handoffText)
     if(handoffStatusEl){
      handoffStatusEl.textContent='Release handoff copied to clipboard (local only, never submitted).'
      handoffStatusEl.className='match'
     }
     return
    }catch{}
   }
   selectHandoffText()
   if(handoffStatusEl){
    handoffStatusEl.textContent='Clipboard unavailable — handoff text selected; press Ctrl+C (or Cmd+C) to copy.'
    handoffStatusEl.className='predictDetail'
   }
  }
 }

 if(clearReviewBtn){
  clearReviewBtn.onclick=()=>{
   stockBeforeCapture=null
   stockAfterCapture=null
   if(shippingTestEl)shippingTestEl.value=''
   if(inventoryTestEl)inventoryTestEl.value=''
   if(recommendationEl)recommendationEl.value=''
   if(residualRiskEl)residualRiskEl.value=''
   render({
    stockNotice:'Stock comparison cleared.',
    stockNoticeClass:'predictDetail',
    handoffNotice:'Release review judgment and stock comparison cleared locally.',
    handoffNoticeClass:'predictDetail'
   })
  }
 }

 render()

 return {
  sync(){
   return render()
  },
  handleStoreReload(generation){
   loadGeneration=generation
   liveInventory=new Map()
   if(stockBeforeCapture&&!stockAfterCapture){
    return render({
     stockNotice:'Store reloaded. Stock baseline kept ('+stockBeforeCapture.cases.size+' / '+INVENTORY_CASES.length+' scenarios) — test stock scenarios again, then capture stock retest.',
     stockNoticeClass:'predictDetail'
    })
   }
   return render()
  },
  handleInventoryDataset(raw){
   liveInventory=parseInventoryDataset(raw)
   return render()
  }
 }
}
