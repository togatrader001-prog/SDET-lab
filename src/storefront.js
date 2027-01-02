import {releaseReviewMarkup,connectReleaseReview} from './release-review.js'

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

const moneyCents=n=>money(n)+' ('+n+' cents)'
const signedCents=n=>(n>0?'+':'')+n+' cents'

export function buildBugReport({
 baselineBySubtotal=null,
 retestBySubtotal=null,
 baselineSource='live',
 explanation=''
}={}){
 const hasRetest=retestBySubtotal!==null&&retestBySubtotal!==undefined
 const hasAnyBaseline=BASKETS.some(b=>readReceipt(baselineBySubtotal,b.subtotal)!==null)
 const comparison=compareReceiptRuns(
  hasAnyBaseline||hasRetest?(baselineBySubtotal??new Map()):null,
  hasRetest?retestBySubtotal:null
 )
 const learnerExplanation=typeof explanation==='string'?explanation.replace(/\r\n?/g,'\n').trim():''
 const hasExplanation=learnerExplanation.length>0
 const baselineObserved=comparison.rows.filter(r=>r.beforeObserved)
 const baselineMissing=comparison.rows.filter(r=>!r.beforeObserved)
 const baselineDefects=baselineObserved.filter(r=>r.before!==r.promised)
 const baselineMatches=baselineObserved.filter(r=>r.before===r.promised)
 const retestObserved=hasRetest?comparison.rows.filter(r=>r.afterObserved):[]
 const retestMissing=hasRetest?comparison.rows.filter(r=>!r.afterObserved):[]
 const retestRegressed=hasRetest?comparison.rows.filter(r=>r.status==='regressed'):[]
 const retestFailing=hasRetest?comparison.rows.filter(r=>r.status==='still-failing'||r.status==='changed-mismatch'):[]

 const missingItems=[]
 if(baselineMissing.length>0){
  missingItems.push('Baseline receipts missing for '+baselineMissing.map(r=>moneyCents(r.subtotal)).join(', '))
 }
 if(hasRetest&&retestMissing.length>0){
  missingItems.push('Retest receipts missing for '+retestMissing.map(r=>moneyCents(r.subtotal)).join(', '))
 }
 if(!hasExplanation){
  missingItems.push('Learner explanation not entered')
 }
 const isComplete=missingItems.length===0

 let statusLine=''
 if(hasRetest){
  const basePart=baselineDefects.length>0
   ?'Original defect reproduced in baseline ('+baselineObserved.length+'/'+BASKETS.length+' observed; mismatch at '+baselineDefects.map(r=>r.label).join(', ')+')'
   :baselineObserved.length>0
    ?'Baseline ('+baselineObserved.length+'/'+BASKETS.length+' observed; no baseline mismatch)'
    :'Baseline missing (0/'+BASKETS.length+' observed)'
  const retestPart=comparison.overallStatus==='verified'
   ?'Retest verified fix ('+comparison.passedCount+'/'+BASKETS.length+')'
   :comparison.overallStatus==='incomplete'
    ?'Retest incomplete ('+comparison.passedCount+'/'+BASKETS.length+' verified; missing evidence)'
    :comparison.overallStatus==='regressed'
     ?'Retest regressed ('+retestRegressed.map(r=>r.label).join(', ')+')'
     :comparison.overallStatus==='mismatch'
      ?'Retest still mismatched ('+retestFailing.map(r=>r.label).join(', ')+')'
      :'Retest recorded ('+retestObserved.length+'/'+BASKETS.length+' observed)'
  statusLine=basePart+' · '+retestPart+(hasExplanation?'':' · Explanation missing')
 }else if(baselineObserved.length===0){
  statusLine='Incomplete evidence (0/'+BASKETS.length+' baseline baskets observed)'+(hasExplanation?'':' · Explanation missing')
 }else if(baselineMissing.length>0){
  statusLine='Partial baseline ('+baselineObserved.length+'/'+BASKETS.length+' baskets observed'
   +(baselineDefects.length>0?'; mismatch at '+baselineDefects.map(r=>r.label).join(', '):'; no mismatch observed yet')
   +'; missing '+baselineMissing.map(r=>r.label).join(', ')+')'
   +(hasExplanation?'':' · Explanation missing')
 }else if(baselineDefects.length>0){
  statusLine='Defect reproduced in baseline ('+baselineObserved.length+'/'+BASKETS.length+' baskets observed; mismatch at '+baselineDefects.map(r=>r.label).join(', ')+')'
   +(hasExplanation?'':' · Explanation missing')
 }else{
  statusLine='Complete baseline ('+baselineObserved.length+'/'+BASKETS.length+' baskets observed; no shipping mismatch observed)'
   +(hasExplanation?'':' · Explanation missing')
 }

 const steps=['1. Serve the local site over HTTP and open docs/storefront/index.html (or Lesson 01 Storefront).']
 if(baselineObserved.length===0){
  steps.push('2. Try the quick baskets ($49.99 / 4999 cents, $50.00 / 5000 cents, $50.01 / 5001 cents) and inspect each cart receipt total (no receipts observed yet).')
  steps.push('3. Compare each observed receipt total in cents against the shipping promise above.')
 }else{
  const observedList=baselineObserved.map(r=>moneyCents(r.subtotal)).join(', ')
  steps.push('2. Select '+(baselineObserved.length===1?'the observed quick basket: ':'each observed quick basket: ')+observedList+', and inspect the cart receipt total.')
  if(baselineMissing.length>0){
   steps.push('3. Also test the untried quick '+(baselineMissing.length===1?'basket: ':'baskets: ')+baselineMissing.map(r=>moneyCents(r.subtotal)).join(', ')+' to complete baseline evidence.')
   steps.push('4. Compare each observed receipt total in cents against the shipping promise above.')
  }else{
   steps.push('3. Compare each observed receipt total in cents against the shipping promise above.')
  }
 }
 if(hasRetest){
  const retestList=retestObserved.length>0
   ?retestObserved.map(r=>moneyCents(r.subtotal)).join(', ')
   :'the quick baskets'
  steps.push((steps.length+1)+'. Retest after fix: update docs/storefront/pricing.mjs, reload the store, repeat '+retestList+', and capture after-fix receipts to compare against the preserved baseline.')
 }

 const baselineHeading=hasRetest&&baselineDefects.length>0
  ?'Baseline Evidence (Before Fix — original defect preserved):'
  :baselineSource==='before-capture'
   ?'Baseline Evidence (Before Fix — captured baseline):'
   :baselineObserved.length>0
    ?'Baseline Evidence (Before Fix — live store readings):'
    :'Baseline Evidence (Before Fix — no receipts observed yet):'

 const baselineLines=comparison.rows.map(row=>{
  if(!row.beforeObserved){
   return '- '+moneyCents(row.subtotal)+': expected '+moneyCents(row.promised)+' | actual MISSING (not observed) [MISSING EVIDENCE]'
  }
  const diff=row.before-row.promised
  return '- '+moneyCents(row.subtotal)+': expected '+moneyCents(row.promised)+' | actual '+moneyCents(row.before)+' | diff '+signedCents(diff)+' ['+(diff===0?'MATCH':'MISMATCH')+']'
 })

 const retestLines=hasRetest
  ?[
   'Retest Evidence (After Fix — separate from Baseline):',
   ...comparison.rows.map(row=>{
    if(!row.afterObserved){
     return '- '+moneyCents(row.subtotal)+': expected '+moneyCents(row.promised)+' | actual MISSING (not observed) [MISSING RETEST EVIDENCE]'
    }
    if(!row.beforeObserved){
     const diff=row.after-row.promised
     return '- '+moneyCents(row.subtotal)+': expected '+moneyCents(row.promised)+' | actual '+moneyCents(row.after)+' | diff '+signedCents(diff)+' ['+(diff===0?'MATCHES RULE / MISSING BASELINE':'MISMATCH / MISSING BASELINE')+']'
    }
    const tag=row.status==='fixed'
     ?'FIXED'
     :row.status==='unchanged-pass'
      ?'CONTROL UNCHANGED'
      :row.status==='regressed'
       ?'REGRESSED'
       :row.status==='still-failing'
        ?'STILL MISMATCHED'
        :'CHANGED MISMATCH'
    return '- '+moneyCents(row.subtotal)+': expected '+moneyCents(row.promised)+' | actual '+moneyCents(row.after)+' | vs baseline '+signedCents(row.delta)+' ['+tag+']'
   }),
   'Retest summary: '+comparison.summary
  ]
  :['Retest Evidence (After Fix):','- Not captured.']

 const impactLines=[]
 if(baselineDefects.length>0){
  const defectDesc=baselineDefects.map(r=>{
   const diff=r.before-r.promised
   const dir=diff>0?'overcharged':'undercharged'
   return moneyCents(r.subtotal)+' order is '+dir+' by '+moneyCents(Math.abs(diff))+' (actual '+r.before+' cents vs expected '+r.promised+' cents)'
  }).join('; ')
  const scopeNote=baselineMissing.length>0
   ?' Impact on untried basket'+(baselineMissing.length===1?'':'s')+' ('+baselineMissing.map(r=>r.label).join(', ')+') is unverified because baseline evidence is missing.'
   :baselineMatches.length>0
    ?' Observed control'+(baselineMatches.length===1?'':'s')+' ('+baselineMatches.map(r=>r.label).join(', ')+') match expected totals, isolating the defect to '+baselineDefects.map(r=>r.label).join(', ')+'.'
    :''
  impactLines.push('- Baseline defect: '+defectDesc+'.'+scopeNote)
 }else if(baselineObserved.length===0){
  impactLines.push('- Unverified: no baseline store receipts have been observed yet. Try the baskets in the store before reporting customer impact.')
 }else if(baselineMissing.length>0){
  impactLines.push('- No defect observed in tested baseline basket'+(baselineObserved.length===1?'':'s')+' ('+baselineObserved.map(r=>r.label).join(', ')+'); impact on missing basket'+(baselineMissing.length===1?'':'s')+' ('+baselineMissing.map(r=>r.label).join(', ')+') is unverified.')
 }else{
  impactLines.push('- No shipping discrepancy observed across all 3 baseline baskets (4999, 5000, 5001 cents).')
 }
 if(hasRetest){
  impactLines.push('- Retest outcome: '+comparison.summary+(baselineDefects.length>0?' Original baseline defect evidence is preserved above.':''))
 }

 const missingLines=missingItems.length>0
  ?missingItems.map(item=>'- '+item)
  :[hasRetest
   ?'- None (all 3 baseline baskets, all 3 retest baskets, and learner explanation recorded).'
   :'- None (all 3 baseline baskets and learner explanation recorded).']

 const text=[
  'BUG REPORT: Field Supply Storefront Shipping Boundary',
  'Status: '+statusLine,
  'Target: docs/storefront/index.html (pricing logic: docs/storefront/pricing.mjs)',
  'Rule: $5.00 (500 cents) shipping below $50.00 (5000 cents); $0.00 (0 cents) free shipping at $50.00 (5000 cents) or more.',
  '',
  'Steps to Reproduce:',
  ...steps,
  '',
  baselineHeading,
  ...baselineLines,
  '',
  ...retestLines,
  '',
  'Impact:',
  ...impactLines,
  '',
  'Learner Explanation:',
  hasExplanation?learnerExplanation:'MISSING (learner explanation not entered).',
  '',
  'Missing Evidence:',
  ...missingLines
 ].join('\n')

 const uiState=isComplete&&hasRetest&&comparison.verifiedFix
  ?'ready-verified'
  :isComplete&&!hasRetest&&baselineDefects.length>0
   ?'ready'
   :missingItems.length>0||(hasRetest&&(comparison.overallStatus==='regressed'||comparison.overallStatus==='mismatch'))
    ?'warning'
    :'neutral'

 const uiStatus=missingItems.length>0
  ?'Draft updated (local only) · Missing evidence: '+missingItems.join('; ')+'.'
  :hasRetest&&comparison.verifiedFix
   ?'Complete local report ready: original baseline defect preserved and retest fix verified ('+comparison.passedCount+' / '+BASKETS.length+').'
   :hasRetest
    ?'Local report updated: baseline preserved · '+comparison.summary
    :baselineDefects.length>0
     ?'Complete local bug report ready ('+baselineObserved.length+' / '+BASKETS.length+' baseline baskets + explanation).'
     :'Local report updated ('+baselineObserved.length+' / '+BASKETS.length+' baseline baskets + explanation; no mismatch observed).'

 return {
  text,
  comparison,
  baselineSource:baselineObserved.length>0?baselineSource:'none',
  baselineObservedCount:baselineObserved.length,
  baselineDefectCount:baselineDefects.length,
  hasRetest,
  retestObservedCount:retestObserved.length,
  hasExplanation,
  missingItems,
  isComplete,
  uiState,
  uiStatus
 }
}

export const CHALLENGE_OUTCOMES=Object.freeze([
 Object.freeze({
  id:'not-detected',
  summary:'DEFECT NOT CAUGHT',
  exitCode:1,
  category:'missed-defect',
  label:'DEFECT NOT CAUGHT (exit 1) — both copies passed',
  recommendedAction:'add-5000-boundary',
  explanation:'Both disposable copies passed ([1/2] correct and [2/2] defective). A green starter such as $10.00 (1000 cents) misses the defect because > and >= agree on every subtotal except exactly $50.00 (5000 cents).',
  alignedVerdict:'Good next case for self-reported DEFECT NOT CAUGHT (exit 1): test the $50.00 (5000 cents) boundary.',
  alignedNext:'Add a boundary assertion at 5000 cents expecting shipping 0 and total 5000 (with 4999 and 5001 controls), then rerun node challenge.mjs in your terminal to confirm DEFECT CAUGHT (exit 0).',
  recommendedSummary:'add a $50.00 (5000 cents) boundary assertion expecting shipping 0 and total 5000 (with 4999 and 5001 controls), then rerun node challenge.mjs.'
 }),
 Object.freeze({
  id:'detected',
  summary:'DEFECT CAUGHT',
  exitCode:0,
  category:'valid-detection',
  label:'DEFECT CAUGHT (exit 0) — control passed, defective copy failed an assertion',
  recommendedAction:'keep-regression-verify-fix',
  explanation:'Valid detection: [1/2] the correct pricing copy (control) passed and only [2/2] the defective copy failed a clean assertion. That proves your test detects the $50.00 boundary defect instead of passing trivially or crashing.',
  alignedVerdict:'Valid detection confirmed (self-reported DEFECT CAUGHT, exit 0) — ready to fix and verify.',
  alignedNext:'Keep these boundary checks (4999, 5000, and 5001 cents) as your regression suite, change > to >= in docs/storefront/pricing.mjs, rerun node --test pricing.test.mjs, then reload the store above to confirm $55.00 becomes $50.00.',
  recommendedSummary:'keep these boundary checks as your regression suite, fix pricing.mjs (> to >=), rerun node --test pricing.test.mjs, and reload the store to confirm $55.00 becomes $50.00.'
 }),
 Object.freeze({
  id:'control-failed',
  summary:'CONTROL FAILED — NOT PROOF OF DETECTION',
  exitCode:1,
  category:'invalid-control',
  label:'CONTROL FAILED (exit 1) — correct control failed an assertion',
  recommendedAction:'fix-control-expectation',
  explanation:'Invalid control — not proof of detection. [1/2] the correct pricing copy failed an assertion, which happens when a test expects the buggy $55.00 total or uses the wrong expected fee for the $50.00 rule.',
  alignedVerdict:'Good next action for self-reported CONTROL FAILED (exit 1): fix the control assertion first.',
  alignedNext:'Check the failed assertion(s) under [1/2] against the $50.00 rule (>= 5000 cents pays 0 shipping; smaller non-empty orders pay 500 cents), make the correct control pass first, then rerun node challenge.mjs.',
  recommendedSummary:'fix the failing assertion under [1/2] against the $50.00 rule so the correct control passes first, then rerun node challenge.mjs.'
 }),
 Object.freeze({
  id:'syntax-error',
  summary:'SYNTAX ERROR — NOT PROOF OF DETECTION',
  exitCode:1,
  category:'misleading-failure',
  label:'SYNTAX ERROR (exit 1) — Node could not parse or link test file',
  recommendedAction:'fix-syntax-or-import',
  explanation:'Not proof of detection: Node could not parse or link pricing.test.mjs (syntax error or missing named export) before any pricing assertion ran.',
  alignedVerdict:'Good next action for self-reported SYNTAX ERROR (exit 1): fix the parse or export error first.',
  alignedNext:'Fix the syntax or import error shown in Details, verify node --test pricing.test.mjs loads cleanly in your terminal, then rerun node challenge.mjs.',
  recommendedSummary:'fix the syntax or export error shown in Details, verify node --test pricing.test.mjs loads cleanly, then rerun node challenge.mjs.'
 }),
 Object.freeze({
  id:'zero-tests',
  summary:'ZERO TESTS EXECUTED — NOT PROOF OF DETECTION',
  exitCode:1,
  category:'misleading-failure',
  label:'ZERO TESTS EXECUTED (exit 1) — 0 active tests ran',
  recommendedAction:'activate-test-case',
  explanation:'Not proof of detection: zero active node:test tests executed (empty file, missing test(), or every test skipped/todo), so nothing verified the pricing rule.',
  alignedVerdict:'Good next action for self-reported ZERO TESTS EXECUTED (exit 1): run an active boundary test.',
  alignedNext:'Remove .skip or .todo (or add an active test() asserting shipping 0 and total 5000 at 5000 cents), then rerun node challenge.mjs.',
  recommendedSummary:'add an active test() (remove .skip or .todo) asserting free shipping at $50.00 (5000 cents), then rerun node challenge.mjs.'
 }),
 Object.freeze({
  id:'timeout',
  summary:'TIMED OUT — NOT PROOF OF DETECTION',
  exitCode:1,
  category:'misleading-failure',
  label:'TIMED OUT (exit 1) — run exceeded timeout or hung',
  recommendedAction:'fix-timeout-hang',
  explanation:'Not proof of detection: a run exceeded --timeout (default 5000 ms) or hit a per-test timeout (including mixed assertion + timeout runs), so it cannot count as clean detection.',
  alignedVerdict:'Good next action for self-reported TIMED OUT (exit 1): resolve the hang before re-challenging.',
  alignedNext:'Fix the infinite loop, unclosed handle, or unresolved promise shown in Details (or raise --timeout if needed), confirm node --test pricing.test.mjs finishes quickly, then rerun node challenge.mjs.',
  recommendedSummary:'remove the hang or unresolved promise (or raise --timeout if needed), verify node --test finishes quickly, then rerun node challenge.mjs.'
 }),
 Object.freeze({
  id:'runtime-error',
  summary:'RUNTIME ERROR — NOT PROOF OF DETECTION',
  exitCode:1,
  category:'misleading-failure',
  label:'RUNTIME ERROR (exit 1) — non-assertion crash, bad import, or mixed error',
  recommendedAction:'fix-runtime-error',
  explanation:'Not proof of detection: a non-assertion crash, bad import, hook failure, or mixed error alongside an assertion interrupted the run. Crashes and mixed errors never earn detection.',
  alignedVerdict:'Good next action for self-reported RUNTIME ERROR (exit 1): fix the crash before re-challenging.',
  alignedNext:'Fix the non-assertion error shown in Details (undefined name, wrong import path, or hook failure), confirm node --test pricing.test.mjs runs without crashes, then rerun node challenge.mjs.',
  recommendedSummary:'fix the runtime error, bad import, or hook failure shown in Details so only real assertions fail, then rerun node challenge.mjs.'
 })
])

export const CHALLENGE_ACTIONS=Object.freeze([
 Object.freeze({
  id:'add-5000-boundary',
  label:'Add a $50.00 (5000 cents) assertion expecting shipping 0, total 5000 (with 4999 and 5001 controls)'
 }),
 Object.freeze({
  id:'add-another-below',
  label:'Add another below-threshold test like $25.00 (2500 cents)'
 }),
 Object.freeze({
  id:'fix-control-expectation',
  label:'Fix the failing assertion against the $50.00 rule so [1/2] correct control passes first'
 }),
 Object.freeze({
  id:'fix-syntax-or-import',
  label:'Fix the syntax or export error in Details and verify node --test pricing.test.mjs loads'
 }),
 Object.freeze({
  id:'activate-test-case',
  label:'Add an active test() (remove .skip or .todo) asserting free shipping at $50.00 (5000 cents)'
 }),
 Object.freeze({
  id:'fix-timeout-hang',
  label:'Remove the hang or unresolved promise (or raise --timeout) so node --test finishes quickly'
 }),
 Object.freeze({
  id:'fix-runtime-error',
  label:'Fix the runtime error, bad import, or hook failure in Details so only real assertions fail'
 }),
 Object.freeze({
  id:'keep-regression-verify-fix',
  label:'Keep these boundary checks as your regression suite, fix pricing.mjs (> to >=), and verify the store receipt'
 })
])

const challengeOutcomeById=new Map(CHALLENGE_OUTCOMES.map(o=>[o.id,o]))
const challengeActionById=new Map(CHALLENGE_ACTIONS.map(a=>[a.id,a]))

function explainMisalignedAction(outcome,action){
 if(outcome.id==='not-detected'){
  if(action.id==='add-another-below'){
   return 'Another below-threshold check like $25.00 (2500 cents) charges $5.00 shipping in both copies, so both stay green and the $50.00 defect still survives. Next useful case: '+outcome.recommendedSummary
  }
  if(action.id==='keep-regression-verify-fix'){
   return 'Do not treat a suite that passed on the defective copy as regression coverage — it cannot catch the $50.00 bug if it returns. Next useful case: '+outcome.recommendedSummary
  }
  return 'Your suite already ran cleanly without a control or runner crash, but it missed the $50.00 boundary. Next useful case: '+outcome.recommendedSummary
 }
 if(outcome.id==='detected'){
  if(action.id==='add-5000-boundary'){
   return 'Keeping 4999, 5000, and 5001 covered is right, and since you already self-reported DEFECT CAUGHT (exit 0), you do not need to stop here. Next useful action: '+outcome.recommendedSummary
  }
  return 'Your terminal run already achieved valid detection (exit 0), so no control or runner repair is needed. Next useful action: '+outcome.recommendedSummary
 }
 if(outcome.id==='control-failed'){
  if(action.id==='keep-regression-verify-fix'){
   return 'A test that fails on [1/2] the correct control cannot count as a valid regression suite — it rejects valid behavior or locks in the buggy $55.00 total. Next useful action: '+outcome.recommendedSummary
  }
  if(action.id==='add-5000-boundary'||action.id==='add-another-below'){
   return 'Adding more cases will not make the run valid while an existing assertion still fails on [1/2] the correct control. Next useful action: '+outcome.recommendedSummary
  }
  return 'This failure came from an assertion mismatch on [1/2] the correct control rather than a syntax, zero-test, timeout, or runtime error. Next useful action: '+outcome.recommendedSummary
 }
 if(action.id==='keep-regression-verify-fix'){
  return 'A misleading failure ('+outcome.summary+') never counts as defect detection, so do not move on to the fix yet. Next useful action: '+outcome.recommendedSummary
 }
 return 'That action targets a different challenge outcome than self-reported '+outcome.summary+'. Next useful action: '+outcome.recommendedSummary
}

export function evaluateChallengeSelfReport(outcomeId='',actionId=''){
 const outcome=challengeOutcomeById.get(outcomeId)||null
 const action=challengeActionById.get(actionId)||null
 if(!outcome){
  return {
   status:'missing-outcome',
   uiState:'invalid',
   outcomeId:null,
   actionId:action?action.id:null,
   summary:null,
   exitCode:null,
   category:null,
   isValidDetection:false,
   isAligned:false,
   recommendedActionId:null,
   selfReported:true,
   verdict:'Select the self-reported Summary line from running node challenge.mjs in your terminal.',
   explanation:'This page cannot inspect your terminal. Run node challenge.mjs in docs/storefront first, then report the Summary line it printed.',
   nextStep:'With the untouched $10.00 starter test, expect DEFECT NOT CAUGHT (exit 1) because both copies pass.'
  }
 }
 if(!action){
  return {
   status:'missing-action',
   uiState:'invalid',
   outcomeId:outcome.id,
   actionId:null,
   summary:outcome.summary,
   exitCode:outcome.exitCode,
   category:outcome.category,
   isValidDetection:outcome.id==='detected',
   isAligned:false,
   recommendedActionId:outcome.recommendedAction,
   selfReported:true,
   verdict:'Self-reported outcome: '+outcome.summary+' (exit '+outcome.exitCode+') — choose your next test case or action.',
   explanation:outcome.explanation,
   nextStep:'Pick the next useful test case or action above, then click Check interpretation.'
  }
 }
 const isAligned=action.id===outcome.recommendedAction
 if(isAligned){
  return {
   status:'aligned',
   uiState:outcome.id==='detected'?'aligned-detected':'aligned',
   outcomeId:outcome.id,
   actionId:action.id,
   summary:outcome.summary,
   exitCode:outcome.exitCode,
   category:outcome.category,
   isValidDetection:outcome.id==='detected',
   isAligned:true,
   recommendedActionId:outcome.recommendedAction,
   selfReported:true,
   verdict:outcome.alignedVerdict,
   explanation:outcome.explanation,
   nextStep:outcome.alignedNext
  }
 }
 const shortReason=outcome.id==='not-detected'&&action.id==='add-another-below'
  ?'$25.00 still lets the boundary defect survive.'
  :outcome.id==='not-detected'
   ?'a green starter still misses the $50.00 defect.'
   :outcome.id==='control-failed'
    ?'an invalid control cannot prove detection.'
    :outcome.id==='detected'
     ?'valid detection is already proven.'
     :'fix the misleading failure before trusting detection.'
 return {
  status:'misaligned',
  uiState:'misaligned',
  outcomeId:outcome.id,
  actionId:action.id,
  summary:outcome.summary,
  exitCode:outcome.exitCode,
  category:outcome.category,
  isValidDetection:outcome.id==='detected',
  isAligned:false,
  recommendedActionId:outcome.recommendedAction,
  selfReported:true,
  verdict:'Recheck your next step for self-reported '+outcome.summary+' (exit '+outcome.exitCode+'): '+shortReason,
  explanation:outcome.explanation,
  nextStep:explainMisalignedAction(outcome,action)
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
 <section class="reportPanel" aria-labelledby="reportHeading">
  <div class="between">
   <h3 id="reportHeading">Prepare a reproducible bug report</h3>
   <span class="predictRule">Local plain-text draft · never submitted</span>
  </div>
  <label for="reportExplanation">Your explanation (what failed and why)</label>
  <textarea id="reportExplanation" rows="2" placeholder="Explain what the $50.00 receipt showed and why the rule failed."></textarea>
  <div class="reportActions">
   <button type="button" id="selectReport">Select text</button>
   <button type="button" id="copyReport">Copy report</button>
   <button type="button" id="clearExplanation">Clear explanation</button>
   <p id="reportStatus" role="status" aria-live="polite"></p>
  </div>
  <label for="bugReportOutput">Selectable plain-text bug report</label>
  <textarea id="bugReportOutput" readonly rows="12" aria-describedby="reportStatus"></textarea>
 </section>
 <div class="storeSteps">
 <div><h2>2. Test the same code</h2>
 <p>Open <b>docs/storefront</b> in VS Code. The cart in <a href="./storefront/ui.mjs" target="_blank" rel="noopener">ui.mjs</a> and the <a href="./storefront/pricing.test.mjs" target="_blank" rel="noopener">Node test</a> both import <a href="./storefront/pricing.mjs" target="_blank" rel="noopener">pricing.mjs</a>.</p>
 <p>Run these in that folder’s terminal. The site cannot inspect your terminal output.</p>
 ${code('node --test pricing.test.mjs',true)}
 <p>Then challenge your test against disposable correct and defective copies using <a href="./storefront/challenge.mjs" target="_blank" rel="noopener">challenge.mjs</a> (your original files stay untouched; see <a href="./storefront/README.md" target="_blank" rel="noopener">README.md</a> for every outcome):</p>
 ${code('node challenge.mjs',true)}
 <p>Why can the $10 starter pass both copies? Add checks for 4999, 5000 and 5001 cents, then rerun <b>node challenge.mjs</b> before changing the pricing rule.</p></div>
 <div><h2>3. Verify the receipt</h2>
 <p>Use the failing assertion to find the extra fee. Edit the comparison in <b>pricing.mjs</b>, save and run the same command again. Reload the store above, repeat the three baskets and capture after-fix receipts to confirm $55.00 becomes $50.00 while both controls stay unchanged.</p>
 <details><summary>Need a hint?</summary><p>Compare the fee with the total. Which input distinguishes a strict cutoff from an inclusive one? Open <b>solution.md</b> in the same folder for the worked test.</p></details>
 <p>What does the real receipt show that a unit test of the pricing function cannot?</p></div>
 </div>
 <section class="challengePanel" aria-labelledby="challengeHeading">
  <div class="between">
   <h3 id="challengeHeading">Interpret your challenge output</h3>
   <span class="predictRule">Self-reported from your terminal · site cannot inspect terminal</span>
  </div>
  <p id="challengeHint" class="predictDetail">After running <code>node challenge.mjs</code> in your local <code>docs/storefront</code> terminal, select the Summary line it printed and choose your next useful case or action.</p>
  <div class="challengeGrid">
   <div class="challengeField">
    <label for="challengeOutcome">Self-reported Summary from <code>node challenge.mjs</code></label>
    <select id="challengeOutcome" name="challengeOutcome" aria-describedby="challengeHint">
     <option value="">Select the Summary line from your terminal</option>${CHALLENGE_OUTCOMES.map(o=>`
     <option value="${o.id}">${o.label}</option>`).join('')}
    </select>
   </div>
   <div class="challengeField">
    <label for="challengeNextCase">Next useful test case or action</label>
    <select id="challengeNextCase" name="challengeNextCase" aria-describedby="challengeHint">
     <option value="">Choose your next test case or action</option>${CHALLENGE_ACTIONS.map(a=>`
     <option value="${a.id}">${a.label}</option>`).join('')}
    </select>
   </div>
  </div>
  <div class="challengeActions">
   <button type="button" id="checkChallenge">Check interpretation</button>
   <button type="button" id="resetChallenge">Clear check</button>
  </div>
  <div id="challengeFeedback" class="challengeFeedback" data-state="idle" role="status" aria-live="polite">
   <p id="challengeVerdict" class="predictDetail">Select the self-reported Summary line from your terminal and choose your next case or action to check your interpretation.</p>
   <p id="challengeWhy" class="predictDetail"></p>
   <p id="challengeNext" class="predictDetail"></p>
  </div>
 </section>
 ${releaseReviewMarkup()}
 <footer><a href="#lesson-1-2">← Practice</a><a href="#lesson-1-3">Review →</a></footer>
 </article>`
}

export function connectStore({doc=document,loc=location,Observer=MutationObserver,clip=globalThis.navigator?.clipboard}={}){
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
 const reportExplanationEl=doc.getElementById('reportExplanation')
 const reportOutputEl=doc.getElementById('bugReportOutput')
 const reportStatusEl=doc.getElementById('reportStatus')
 const selectReportBtn=doc.getElementById('selectReport')
 const copyReportBtn=doc.getElementById('copyReport')
 const clearExplanationBtn=doc.getElementById('clearExplanation')
 const challengeOutcomeEl=doc.getElementById('challengeOutcome')
 const challengeNextCaseEl=doc.getElementById('challengeNextCase')
 const checkChallengeBtn=doc.getElementById('checkChallenge')
 const resetChallengeBtn=doc.getElementById('resetChallenge')
 const challengeFeedbackEl=doc.getElementById('challengeFeedback')
 const challengeVerdictEl=doc.getElementById('challengeVerdict')
 const challengeWhyEl=doc.getElementById('challengeWhy')
 const challengeNextEl=doc.getElementById('challengeNext')
 const promises=new Map(BASKETS.map(b=>[b.subtotal,b.promised]))
 const observed=new Map()
 let checked=false
 let challengeChecked=false
 let loadGeneration=0
 let beforeCapture=null
 let afterCapture=null
 const releaseReview=connectReleaseReview({
  doc,
  clip,
  getShippingState:()=>({
   before:beforeCapture?beforeCapture.receipts:observed,
   after:afterCapture?afterCapture.receipts:null,
   baselineSource:beforeCapture?'before-capture':observed.size>0?'live':'none'
  }),
  getChallengeOutcome:()=>challengeOutcomeEl?challengeOutcomeEl.value:''
 })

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
  renderBugReport()
  releaseReview.sync()
  return report
 }

 function renderBugReport({notice='',noticeClass=''}={}){
  const baselineSource=beforeCapture?'before-capture':'live'
  const baselineMap=beforeCapture?beforeCapture.receipts:observed
  const retestMap=afterCapture?afterCapture.receipts:null
  const explanation=reportExplanationEl?reportExplanationEl.value:''
  const report=buildBugReport({
   baselineBySubtotal:baselineMap,
   retestBySubtotal:retestMap,
   baselineSource,
   explanation
  })
  if(reportOutputEl)reportOutputEl.value=report.text
  if(reportStatusEl){
   if(notice){
    reportStatusEl.textContent=notice
    reportStatusEl.className=noticeClass||'predictDetail'
   }else{
    reportStatusEl.textContent=report.uiStatus
    reportStatusEl.className=report.uiState==='ready'||report.uiState==='ready-verified'
     ?'match'
     :report.uiState==='warning'
      ?'predictMismatch'
      :'predictDetail'
   }
  }
  return report
 }

 function selectReportText(){
  if(!reportOutputEl)return
  if(typeof reportOutputEl.focus==='function')reportOutputEl.focus()
  if(typeof reportOutputEl.select==='function')reportOutputEl.select()
  else if(typeof reportOutputEl.setSelectionRange==='function'){
   reportOutputEl.setSelectionRange(0,reportOutputEl.value.length)
  }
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

 if(reportExplanationEl){
  reportExplanationEl.oninput=()=>{
   renderBugReport()
  }
 }

 if(selectReportBtn){
  selectReportBtn.onclick=()=>{
   renderBugReport({
    notice:'Report text selected — press Ctrl+C (or Cmd+C) to copy locally.',
    noticeClass:'match'
   })
   selectReportText()
  }
 }

 if(copyReportBtn){
  copyReportBtn.onclick=async()=>{
   const report=renderBugReport()
   if(clip&&typeof clip.writeText==='function'){
    try{
     await clip.writeText(report.text)
     if(reportStatusEl){
      reportStatusEl.textContent='Report copied to clipboard (local only, never submitted).'
      reportStatusEl.className='match'
     }
     return
    }catch{}
   }
   selectReportText()
   if(reportStatusEl){
    reportStatusEl.textContent='Clipboard unavailable — report text selected; press Ctrl+C (or Cmd+C) to copy.'
    reportStatusEl.className='predictDetail'
   }
  }
 }

 if(clearExplanationBtn){
  clearExplanationBtn.onclick=()=>{
   if(reportExplanationEl)reportExplanationEl.value=''
   renderBugReport({notice:'Explanation cleared. Draft updated locally.',noticeClass:'predictDetail'})
  }
 }

 function renderChallenge({focusInvalid=false}={}){
  const evaluation=evaluateChallengeSelfReport(
   challengeOutcomeEl?challengeOutcomeEl.value:'',
   challengeNextCaseEl?challengeNextCaseEl.value:''
  )
  if(challengeOutcomeEl){
   if(evaluation.status==='missing-outcome')challengeOutcomeEl.setAttribute('aria-invalid','true')
   else challengeOutcomeEl.removeAttribute('aria-invalid')
  }
  if(challengeNextCaseEl){
   if(evaluation.status==='missing-action')challengeNextCaseEl.setAttribute('aria-invalid','true')
   else challengeNextCaseEl.removeAttribute('aria-invalid')
  }
  if(challengeFeedbackEl)challengeFeedbackEl.dataset.state=evaluation.uiState
  if(challengeVerdictEl){
   challengeVerdictEl.textContent=evaluation.verdict
   challengeVerdictEl.className=evaluation.uiState==='aligned-detected'
    ?'match'
    :evaluation.uiState==='aligned'
     ?'match'
     :evaluation.uiState==='misaligned'
      ?'predictMismatch'
      :'predictError'
  }
  if(challengeWhyEl){
   challengeWhyEl.textContent=evaluation.explanation
   challengeWhyEl.className='predictDetail'
  }
  if(challengeNextEl){
   challengeNextEl.textContent=evaluation.nextStep
   challengeNextEl.className=evaluation.uiState==='misaligned'?'predictMismatch':'predictDetail'
  }
  if(focusInvalid){
   const invalidTarget=evaluation.status==='missing-outcome'
    ?challengeOutcomeEl
    :evaluation.status==='missing-action'
     ?challengeNextCaseEl
     :null
   if(invalidTarget&&typeof invalidTarget.focus==='function')invalidTarget.focus()
  }
  releaseReview.sync()
  return evaluation
 }

 if(checkChallengeBtn){
  checkChallengeBtn.onclick=()=>{
   challengeChecked=true
   renderChallenge({focusInvalid:true})
  }
 }

 for(const selectEl of [challengeOutcomeEl,challengeNextCaseEl]){
  if(!selectEl)continue
  selectEl.onchange=()=>{
   selectEl.removeAttribute('aria-invalid')
   releaseReview.sync()
   if(!challengeChecked)return
   challengeChecked=false
   if(challengeFeedbackEl)challengeFeedbackEl.dataset.state='idle'
   if(challengeVerdictEl){
    challengeVerdictEl.textContent='Selection changed — click Check interpretation to update feedback.'
    challengeVerdictEl.className='predictDetail'
   }
   if(challengeWhyEl)challengeWhyEl.textContent=''
   if(challengeNextEl)challengeNextEl.textContent=''
  }
 }

 if(resetChallengeBtn){
  resetChallengeBtn.onclick=()=>{
   challengeChecked=false
   if(challengeOutcomeEl){
    challengeOutcomeEl.value=''
    challengeOutcomeEl.removeAttribute('aria-invalid')
   }
   if(challengeNextCaseEl){
    challengeNextCaseEl.value=''
    challengeNextCaseEl.removeAttribute('aria-invalid')
   }
   if(challengeFeedbackEl)challengeFeedbackEl.dataset.state='idle'
   if(challengeVerdictEl){
    challengeVerdictEl.textContent='Challenge interpretation cleared. Select your self-reported Summary line and next case to check again.'
    challengeVerdictEl.className='predictDetail'
   }
   if(challengeWhyEl)challengeWhyEl.textContent=''
   if(challengeNextEl)challengeNextEl.textContent=''
   releaseReview.sync()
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
  releaseReview.handleStoreReload(loadGeneration)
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
    renderBugReport()
    releaseReview.sync()
   }
   const invPanel=shop?.getElementById('inventory-ticket-panel')
   if(invPanel){
    function updateInventory(){
     if(!frame.isConnected||currentGeneration!==loadGeneration)return
     releaseReview.handleInventoryDataset(invPanel.dataset?.inventory||'')
    }
    new Observer(updateInventory).observe(invPanel,{attributes:true,attributeFilter:['data-inventory']})
    updateInventory()
   }
   new Observer(update).observe(cart,{attributes:true,attributeFilter:['data-quote']})
   update()
  }
  frame.src='./storefront/index.html'
 }
 doc.getElementById('reloadShop').onclick=load
 load()
}
