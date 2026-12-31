const $ = id => document.getElementById(id)
const cyan='#70f3fc', orange='#ff813e', paper='#dffaff'
const label=(x,y,text,color=paper,size=14)=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="'+size+'" text-anchor="middle">'+text+'</text>'
const dot=(x,y,color,r=5)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+color+'"/>'
const svg=body=>'<svg viewBox="0 0 432 174" aria-hidden="true" font-family="Consolas,monospace">'+body+'</svg>'
const cash=n=>'$'+(n/100).toFixed(2)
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
  const events=point===0?1:2
  let drawing=''
  const box=(x,y,w,h,caption,color=cyan)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#0c2d38" stroke="'+color+'"/>'+label(x+w/2,y+h/2+5,caption,color)
  drawing+=box(6,21,80,36,'E1 → A')
  drawing+='<path stroke="'+cyan+'" fill="none" stroke-width="2" d="M86 39H115V80H154M145 74L154 80 145 86"/>'
  if(events===2){
    drawing+=box(6,105,80,36,'E1 → A',orange)
    drawing+='<path stroke="'+orange+'" fill="none" stroke-width="2" d="M86 123H115V80H137"/>'
    drawing+=label(46,162,'RETRY',orange,12)
  }
  drawing+=box(155,54,112,52,point===2?'paid event':'handle()')
  drawing+='<path stroke="'+cyan+'" fill="none" stroke-width="2" d="M267 80H306M297 74L306 80 297 86"/>'
  const actual=sample?.[[0,1,3][point]]
  drawing+=label(367,31,'EXPECTED',cyan,12)+box(312,41,110,33,'Ship × 1')
  if(sample){
    const color=actual===1?cyan:orange
    drawing+=label(367,103,'ACTUAL',color,12)+box(312,113,110,33,'Ship × '+actual,color)
  }
  $('chart').innerHTML=svg(drawing)
  $('reading').textContent=(point===2?'Via subscription':'Direct call')+' · '+events+' event'+(events===1?'':'s')+' · Expect 1 shipment'+(sample?' · Got '+actual:'')
}
export function visual(lab,run){
  const sample=run?.observed
  $('axis').textContent=lab?'Payment → fulfillment':'Expected shipping fee'
  $('unit').textContent=lab?'E1 / A':'USD'
  $('mode').textContent=run?(sample?'Rule + last run':'Sample unavailable'):'Expected behavior'
  const options=lab?['One event','Retry','Subscription']:['$49.99','$50.00','$50.01']
  const paint=()=>{
    for(const [i,b] of [...$('points').children].entries()) b.setAttribute('aria-pressed',i===visual.choice[lab])
    ;(lab?worker:checkout)(sample,visual.choice[lab])
  }
  $('points').replaceChildren(...options.map((text,i)=>{
    const button=document.createElement('button')
    button.textContent=text
    button.onclick=()=>{visual.choice[lab]=i;paint()}
    return button
  }))
  paint()
}
visual.choice=[1,1]
