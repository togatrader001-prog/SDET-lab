const $ = id => document.getElementById(id)
const cyan='#70f3fc', orange='#ff813e', paper='#dffaff'
const label=(x,y,text,color=paper,size=14)=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" text-anchor="middle">'+text+'</text>'
const dot=(x,y,color,r=5)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'"/>'
const svg=body=>'<svg viewBox="0 0 432 174" aria-hidden="true" font-family="Consolas,monospace">'+body+'</svg>'
const cash=n=>'$'+(n/100).toFixed(2)
export const expected=[[500,0,0],[1,1,1,1],[500,0,0],[false,true,true,true,false],['$5.00','Free','Unavailable']]
const prompts=[
 'What total should a cart at the exact cutoff return?',
 'Which route ships twice when the same payment arrives again?',
 'Would a test above the cutoff catch a mistake at equality?',
 'Which endpoint or outside price breaks the range rule?',
 'How should a free quote differ from a missing quote?'
]
function comparison(lab,run,options,paint){
 const values=run?.observed
 const wanted=expected[lab]
 const format=v=>lab===0||lab===2?cash(v):String(v)
 const inspect=$('inspectRule')
 inspect.hidden=$('comparison').hidden=!values
 $('points').classList.toggle('cases',!!values)
 if(values){
  const misses=values.filter((v,i)=>v!==wanted[i]).length
  inspect.dataset.match=String(!misses)
  inspect.textContent=misses
   ? 'Inspect '+misses+' rule mismatch'+(misses===1?'':'es')+' →'
   : 'Compare all '+values.length+' matching samples →'
  $('caseLabel').textContent=['Cart','Shipments','Cart','Price','Quote'][lab]
  $('diagnosis').textContent=misses
   ? (run.ok?'Your tests passed, but the guide found a mismatch. ':'')+prompts[lab]
   : 'These samples match the rule. What other input would you test?'
  $('mode').textContent=(values.length-misses)+' / '+values.length+' samples match'
 }
 $('points').replaceChildren(...options.map((x,j)=>{
  const b=document.createElement('button')
  if(values){
   const match=values[j]===wanted[j]
   b.className='caseRow'
   b.dataset.match=String(match)
   const target=format(wanted[j]),actual=format(values[j])
   b.setAttribute('aria-label',x+', expected '+target+', actual '+actual+', '+(match?'match':'mismatch'))
   for(const text of [x,target,actual,match?'✓':'≠']){
    const cell=document.createElement('span')
    cell.textContent=text
    b.append(cell)
   }
  }else b.textContent=x
  b.onclick=()=>{visual.choice[lab]=j;paint()}
  return b
 }))
}
export function visual(lab,run){
 const sample=run?.observed
 const options=[['$49.99','$50.00','$50.01'],['Direct','Direct retry','Via paid','Paid retry'],['$49.99','$50.00','$50.01'],['9','10','15','20','21'],['500 cents','0 cents','null']][lab]
 $('axis').textContent=['Shipping fee','Payment → fulfillment','Shipping fee','Price in range','Carrier quote'][lab]
 $('unit').textContent=['USD','E1 / A','USD','10 – 20','33602'][lab]
 $('mode').textContent=run?(sample?'Rule + last run':'Sample unavailable'):'Expected behavior'
 function paint(){
  const p=visual.choice[lab]
  Array.from($('points').children).forEach((b,j)=>b.setAttribute('aria-pressed',j===p))
  if(lab<3)return (lab===1?worker:checkout)(sample,p)
  const wanted=expected[lab]
  $('chart').innerHTML=svg(options.map((v,j)=>{
   const x=(j+.5)*432/options.length
   const tint=sample&&sample[j]!==wanted[j]?orange:cyan
   return label(x,38,v,j===p?orange:paper)+dot(x,80,tint,j===p?12:6)+label(x,130,String(wanted[j]),tint)
  }).join(''))
  $('reading').textContent='Expected '+wanted[p]+(sample?' · Got '+sample[p]+(sample[p]===wanted[p]?' ✓':' ≠ expected'):'')
 }
 comparison(lab,run,options,paint)
 paint()
}
visual.choice=[1,1,1,3,1]
function checkout(sample,point) {
  const prices=[4999,5000,5001], fees=[500,0,0], xs=[59,216,373]
  const y=fee=>127-fee*85/500
  let shapes='<path d="M3 42H216V127H428" fill="none" stroke="'+cyan+'" stroke-width="3"/>'+
    '<path d="M216 0V145M228 10H339" stroke="'+orange+'" stroke-dasharray="5 4"/>'+
    label(281,28,'THRESHOLD',orange,12)+label(59,24,'$5 fee')+label(373,106,'Free')
  prices.forEach((price,j)=>{
    const x=xs[j],expected=fees[j], color=j===point?orange:cyan
    if(j===point) shapes+=dot(x,y(expected),color+'40',14)
    shapes+=dot(x,y(expected),color)+label(x,167,cash(price),color)
    if (!sample) return
    const actual=sample[j], height=Math.min(143,Math.max(10,y(actual)))
    if(actual!==expected){
      shapes+='<path stroke="#ff9558" stroke-dasharray="2 3" d="M'+x+' '+height+'V'+y(expected)+'"/>'
    }
    shapes+='<circle cx="'+x+'" cy="'+height+'" r="9" stroke="'+(actual===expected?cyan:orange)+'" stroke-width="2" fill="none"/>'
  })
  $('chart').innerHTML=svg(shapes)
  const price=prices[point], fee=fees[point]
  let copy='Expected '+cash(price)+' + '+cash(fee)+' = '+cash(price+fee)
  if(sample){
    const match=sample[point]===fee
    copy+='<br>'+ (match?'<strong>':'<b>')+'○ Actual fee '+cash(sample[point])+' · Total '+cash(price+sample[point])+(match?' ✓</strong>':' ≠ expected</b>')
  }
  $('reading').innerHTML=copy
}
function worker(sample,point) {
  const events=point%2+1
  let drawing=''
  const box=(x,y,w,h,caption,color=cyan)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#0c2d38" stroke="'+color+'"/>'+label(x+w/2,y+h/2+5,caption,color)
  drawing+=box(6,21,80,36,'E1 → A')
  drawing+='<path stroke="'+cyan+'" fill="none" stroke-width="2" d="M86 39H115V80H154M145 74L154 80 145 86"/>'
  if(events===2){
    drawing+=box(6,105,80,36,'E1 → A',orange)
    drawing+='<path stroke="'+orange+'" fill="none" stroke-width="2" d="M86 123H115V80H137"/>'
    drawing+=label(46,162,'RETRY',orange,12)
  }
  drawing+=box(155,54,112,52,point>=2?'paid event':'handle()')
  drawing+='<path stroke="'+cyan+'" fill="none" stroke-width="2" d="M267 80H306M297 74L306 80 297 86"/>'
  const actual=sample?.[point]
  drawing+=label(367,31,'EXPECTED',cyan,12)+box(312,41,110,33,'Ship × 1')
  if(sample){
    const color=actual===1?cyan:orange
    drawing+=label(367,103,'ACTUAL',color,12)+box(312,113,110,33,'Ship × '+actual,color)
  }
  $('chart').innerHTML=svg(drawing)
  $('reading').textContent=(point>=2?'Via subscription':'Direct call')+' · '+events+' event'+(events===1?'':'s')+' · Expect 1 shipment'+(sample?' · Got '+actual:'')
}
