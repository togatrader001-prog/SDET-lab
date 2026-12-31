const cash=n=>'$'+(n/100).toFixed(2)
const svg=body=>`<svg viewBox="0 0 360 137" aria-hidden="true">${body}</svg>`
const label=(x,y,text,color='currentColor')=>`<text x="${x}" y="${y}" fill="${color}" text-anchor="middle">${text}</text>`
function flow(items){
 return svg(items.map((v,i)=>{
  const x=58+i*122
  return `<rect x="${x-51}" y="42" width="102" height="54" fill="#172731" stroke="${i===2?'#ff986a':'#62dcea'}"/>`+
  label(x,63,v[0],'#a7c8d3')+label(x,82,v[1])+ (i<2?label(x+61,74,'→'):'')
 }).join(''))
}
const cyan='#62dcea', orange='#ff986a'
export function simulator(el,i){
 let choice=[0,1,0,2,1][i],mode=0
 const select=(key,items,value)=>`<div class="options">${items.map((s,j)=>`<button data-${key}="${j}" aria-pressed="${value===j}">${s}</button>`).join('')}</div>`
 function draw(){
 let graph,options,toggles,left,right,caption
 if(i===0){
  options=['$49.99','$50.00','$50.01']
  toggles=['Starter >','Fixed ≥']
  const n=4999+choice, fee=n>=5000?0:500,got=n>5000||mode&&n===5000?0:500
  const x=58+122*choice
  graph=svg(`<path d="M18 34 H180 V96 H342" fill="none" stroke="${cyan}" stroke-width="3"/>
    <path d="M${x} 12V110" stroke="${orange}" stroke-dasharray="4 4"/>
    <circle cx="${x}" cy="${fee?34:96}" r="5" fill="${cyan}"/>
    <circle cx="${x}" cy="${got?34:96}" r="10" stroke="${orange}" fill="none" stroke-width="2"/>`+label(93,23,'$5 fee',cyan)+label(256,84,'Free',cyan)+options.map((t,j)=>label(58+j*122,129,t)).join(''))
  left=cash(n+fee);right=cash(n+got)
  caption='The cyan step shows the required fee. The orange ring shows the selected calculation. Totals below include the cart.'
 }else if(i===1){
  options=['E1 once','E1 twice','Via paid ×2']
  toggles=['Starter','Guard ID','No listener']
  const count=choice===2&&mode===2?0:choice===0||mode===1?1:2
  left='[A]';right=['[]','[A]','[A, A]'][count]
  graph=flow([['Payment',choice?'E1 × 2':'E1'],['Route',choice===2?(mode===2?'Detached':'paid'):'Direct'],['Shipments',right]])
  caption=mode===2?'The listener is disconnected. Direct calls still reach the original handler.':'Each A is a fulfillment call. The ID guard remembers E1 within one worker.'
 }else if(i===2){
  options=['Run file','Filter by name','Watch']
  toggles=['Before fix','Save fix']
  graph=flow([['CLI',['run','run -t','watch'][choice]],['Small cart',choice===1?'Skipped':'Pass'],['Boundary',mode?'Pass':'Fail']])
  left=choice===1?'1 pass':'2 pass';right=mode?left:choice===1?'1 fail':'1 pass · 1 fail'
  caption=choice===2?'Watch reruns after a source save and stays open. Press q in the terminal to quit.':'One-shot mode exits. Run the command again after saving. The name filter selects only the boundary case.'
 }else if(i===3){
  options=['9','10','15','20','21']
  toggles=['Inclusive','Strict min','Strict max']
  const n=Number(options[choice])
  graph=svg(`<path d="M16 68H344" stroke="#6b8995"/><path d="M101 68H259" stroke="${cyan}" stroke-width="5"/>`+
   options.map((v,j)=>`<circle cx="${22+j*79}" cy="68" r="7" fill="${(j===1&&mode===1||j===3&&mode===2)?'#14181b':j===0||j===4?'#65818e':cyan}" stroke="${cyan}"/>`+label(22+j*79,103,v)).join('')+label(22+choice*79,40,'▼',orange))
  left=String(n>=10&&n<=20);right=String(n>=(mode===1?11:10)&&n<=(mode===2?19:20))
  caption='A hollow endpoint excludes equality. Strict modes are hypothetical changes to the comparison. The original includes both ends.'
 }else{
  options=['500 cents','0 cents','null']
  toggles=['!cents','cents === null']
  left=['$5.00','Free','Unavailable'][choice]
  right=mode===0&&choice===1?'Unavailable':left
  graph=flow([['ZIP','33602'],['Stub',options[choice]],['Label',right]])
  caption=choice===1&&!mode?'Zero triggers the first return. The Free branch is never reached.':'Only the stub response changes. No carrier request is sent.'
 }
 el.innerHTML=graph+select('pick',options,choice)+select('mode',toggles,mode)+
 `<div class="compare" aria-live="polite"><div>Expected<strong>${left}</strong></div><div class="${left===right?'match':'miss'}">${left===right?'Matches':'Mismatch'}<strong>${right}</strong></div></div><p>${caption}</p>`
 }
 el.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  const key=b.hasAttribute('data-pick')?'pick':'mode'
  if(key==='pick')choice=Number(b.dataset.pick)
  else mode=Number(b.dataset.mode)
  draw()
  el.querySelector('[data-'+key+'][aria-pressed=true]').focus({preventScroll:true})
 }
 draw()
}
