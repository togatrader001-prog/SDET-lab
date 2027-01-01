import {initial,starter,journeys,faults} from './store.js'
import {EditorView,basicSetup} from 'codemirror'
import {javascript} from '@codemirror/lang-javascript'
import {EditorState} from '@codemirror/state'
import {tickets,ticketReady} from './month.js'
const $=id=>document.getElementById(id)
const money=n=>'$'+(n/100).toFixed(2)
const files={'orders.test.js':starter,...initial}
let actions=[...journeys[0]],current='orders.test.js',worker
const stateKey='sdet-order-desk-v1'
let base,locked=false
const notes={memo:'',week:0,answers:[],completed:[],previous:null,detected:null}
try{
 base=localStorage.getItem(stateKey)
 if(base!==null){
  const data=JSON.parse(base)
  if(!Object.keys(files).every(k=>typeof data.files[k]==='string')||!Array.isArray(data.actions)||typeof data.notes.memo!=='string')throw Error()
  for(const key of Object.keys(files))files[key]=data.files[key]
  actions=data.actions
  Object.assign(notes,data.notes)
 }
 $('save').textContent='Autosave on this device'
}catch{locked=true;$('save').textContent='Session only · saved data unavailable'}
function save(){
 if(locked)return
 try{
  if(localStorage.getItem(stateKey)!==base){
   locked=true
   $('save').textContent='Another tab changed this lab. Copy edits before reloading.'
   return
  }
  const next=JSON.stringify({files,actions,notes})
  localStorage.setItem(stateKey,next)
  base=next
  $('save').textContent='Saved locally'
 }catch{$('save').textContent='Save failed · copy your edits'}
}
let timer
function stop(){
 clearTimeout(timer)
 worker?.terminate()
 worker=null
}
function stale(){
 stop()
 clearScore()
 save()
 $('tests').replaceChildren()
 $('status').textContent='Edited · run again'
 $('log').textContent=''
 $('history').replaceChildren()
 $('totals').textContent='Run to refresh the store.'
}
function editor(doc,name){
 return EditorState.create({doc,extensions:[
 basicSetup,javascript(),EditorView.lineWrapping,EditorView.theme({},{dark:true}),
 EditorView.contentAttributes.of({'aria-label':name}),
 EditorView.updateListener.of(u=>{
  if(u.docChanged){files[current]=u.state.doc.toString();stale()}
 })
 ]})
}
const editors=new Map()
const view=new EditorView({parent:$('editor'),state:editor(files[current],current)})
for(const name of Object.keys(files)){
 const button=document.createElement('button')
 button.textContent=name
 button.setAttribute('aria-pressed',name===current)
 button.onclick=()=>{
  editors.set(current,view.state)
  current=name
  view.setState(editors.get(name)||editor(files[name],name))
  for(const b of $('files').children)b.setAttribute('aria-pressed',b===button)
  view.focus()
 }
 $('files').append(button)
}
function renderStore(result){
 $('history').replaceChildren()
 if(!result.actual){$('totals').textContent=result.previewError||'Store unavailable';return}
 const last=result.actual.at(-1)
 $('totals').textContent=last?last.stock+' left · '+money(last.balance)+' collected':'4 left · $0 collected'
 actions.forEach(([method,id,q],i)=>{
  const a=result.actual[i],e=result.expected[i]
  const row=document.createElement('article')
  const previous=result.actual[i-1]?.balance??0
  const describe=s=>[s.status,money(s.balance),s.stock+' left'].join(' / ')
  row.textContent=(i+1)+'   '+method+' '+id+(q?' × '+q:'')+'\n'+describe(a)
  if(describe(a)!==describe(e)){
   row.className='bad'
   row.textContent+='\nExpected '+describe(e)
  }
  const trace=document.createElement('details')
  trace.innerHTML='<summary>Trace balance</summary>'
  trace.append(money(previous)+' → '+money(a.balance)+' · '+JSON.stringify(a.orders))
  row.append(trace)
  $('history').prepend(row)
 })
}
function clearScore(){
 lastAudit=null
 ticketStatus()
 $('results').replaceChildren()
 $('score').textContent=''
}
function showScore(audit){
 clearScore()
 if(audit.blocked){
  $('score').textContent='Correct store failed. Repair the suite first.\n'+audit.blocked
  return
 }
 const detected=audit.cases.map(c=>c.status==='detected')
 const count=detected.filter(Boolean).length
 $('score').textContent=count+' / '+audit.cases.length+' faults detected · '+audit.assertions+' assertions on the correct store'
 if(audit.weak.length)$('score').textContent+='\nNo assertion recorded in '+audit.weak.join(', ')
 if(notes.detected){
  const lost=faults.filter((_,i)=>notes.detected[i]&&!detected[i])
  const gained=faults.filter((_,i)=>!notes.detected[i]&&detected[i])
  if(gained.length)$('score').textContent+='\nNewly detected · '+gained.map(f=>f[3]).join(', ')
  if(lost.length)$('score').textContent+='\nLost detection · '+lost.map(f=>f[3]).join(', ')
 }
 notes.detected=detected
 save()
 audit.cases.forEach((item,i)=>{
  const row=document.createElement('article')
  row.className=item.status==='detected'?'good':'bad'
  const jump=document.createElement('button')
  jump.textContent='Replay '+faults[i][3].toLowerCase()
  jump.onclick=()=>replayTicket(i)
  row.append(jump,document.createTextNode('\nTests · '+item.status+'   /   Store · '+(item.fixed?'matches':'check required')))
  if(item.details){
   const d=document.createElement('details')
   d.innerHTML='<summary>Failing tests on this change</summary>'
   d.append(item.details)
   row.append(d)
  }
  $('results').append(row)
 })
}
$('audit').onclick=()=>run('',true)
function run(filter='',audit=false){
 stop()
 save()
 if(audit)clearScore()
 $('log').textContent=''
 $('status').textContent='Running…'
 const active=worker=new Worker('./runner.js')
 timer=setTimeout(()=>fail('Time limit reached. Check for a loop.'),12000)
 function fail(message){
  if(active!==worker)return
  stop()
  $('status').textContent='Run stopped'
  $('log').textContent=message
 }
 active.onerror=()=>fail('Runner unavailable. Check WebAssembly support.')
 active.onmessage=({data})=>{
  if(active!==worker)return
  if(data.output!==undefined){fail(data.output);return}
  stop()
  try{renderStore(data)}catch{
   $('history').replaceChildren()
   $('totals').textContent='Check snapshot(). Return stock, balance and orders for every action.'
  }
  if(data.audit){
   showScore(data.audit)
   lastAudit=data
   ticketStatus()
  }
  const suite=data.suite
  $('status').textContent=suite?suite.passed+' passed · '+suite.failed+' failed · '+suite.skipped+' skipped':'Test error'
  $('log').textContent=data.testError||suite?.lines.join('\n')||'No matching tests.'
  if(!filter){
   $('tests').replaceChildren()
   for(const name of suite?.names||[]){
    const b=document.createElement('button')
    b.textContent='▷ '+name
    b.onclick=()=>run(name)
    $('tests').append(b)
   }
  }
 }
 const {'orders.test.js':tests,...project}=files
 active.postMessage({tests,project,actions,filter,audit})
}
function transact(method){
 const qty=$('qty')
 if(method==='buy'&&!qty.reportValidity())return
 if(actions.length>=30){$('status').textContent='Undo a step first (30 action limit).';return}
 actions.push(method==='buy'?[method,$('order').value,qty.valueAsNumber]:[method,$('order').value])
 run()
}
$('buy').onclick=()=>transact('buy')
$('refund').onclick=()=>transact('refund')
$('undo').onclick=()=>{actions.pop();run()}
$('run').onclick=()=>run()
$('memo').value=notes.memo
$('memo').oninput=e=>{notes.memo=e.target.value;save()}
for(const id of ['guide','notes'])$(id).onclick=()=>{
 $('api').hidden=id!=='guide'
 $('journal').hidden=id!=='notes'
 $('drawer').showModal()
}
$('focus').onclick=()=>{
 const expanded=document.body.classList.toggle('expanded')
 $('focus').textContent=expanded?'Show store':'Expand editor'
}
$('swap').onclick=()=>document.body.classList.toggle('reverse')
$('width').oninput=e=>document.body.style.setProperty('--editor',e.target.value+'%')
$('terminal').onsubmit=e=>{
 e.preventDefault()
 const cmd=$('command').value.trim()
 $('command').value=''
 if(/^run( |$)/.test(cmd))run(cmd.slice(4).trim())
 else $('log').textContent=cmd==='clear'?'':'run · run <part of test name> · clear · help'
}
window.addEventListener('keydown',e=>{
 if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!$('drawer').open){e.preventDefault();run()}
})
let lastAudit=null
function ticketStatus(){
 const i=notes.week
 const ready=ticketReady(lastAudit?.audit,lastAudit?.suite,i)
 const prior=notes.completed.slice(0,i).filter(Boolean).length===i
 const written=!!$('answer').value.trim()
 $('finish').disabled=!(ready&&prior&&written)
 $('gate').textContent=!prior?'Submit the earlier weeks first.':
  !lastAudit?'Check ticket to run your suite and challenge it against the reference store.':
  !ready?'Keep the suite green, detect each fault through week '+(i+1)+' and match those store scenarios. See Test effectiveness below.':
  !written?'Technical checks passed. Add your handoff before submitting.':
  'Technical checks passed. Review your explanation before submitting. Text is self-assessed.'
}
function replayTicket(i){
 if(!notes.previous)notes.previous=actions
 $('previous').hidden=false
 actions=[...journeys[i]]
 document.body.classList.remove('expanded')
 $('focus').textContent='Expand editor'
 run()
 $('totals').scrollIntoView({block:'center'})
}
$('previous').hidden=!notes.previous
$('previous').onclick=()=>{
 actions=notes.previous
 notes.previous=null
 $('previous').hidden=true
 run()
}
function week(i){
 notes.week=i
 const ticket=tickets[i]
 $('weeks').replaceChildren(...tickets.map((t,j)=>{
  const button=document.createElement('button')
  button.textContent='Week '+(j+1)+(notes.completed[j]?' ✓':'')
  button.setAttribute('aria-pressed',i===j)
  button.onclick=()=>{week(j);save()}
  return button
 }))
 $('progress').textContent=notes.completed.filter(Boolean).length+' / 4 submitted'
 $('role').textContent='FS-10'+(i+1)+' / '+ticket.role
 $('ticket').textContent=ticket.title
 $('report').textContent=ticket.report
 $('assignment').textContent=ticket.task
 $('hint').textContent=ticket.hint
 $('exampleCode').textContent=ticket.example
 $('example').open=false
 $('risk').textContent=ticket.risk
 $('answer').value=notes.answers[i]||''
 $('finish').textContent=i===3?'Submit release review':'Submit and continue'
 ticketStatus()
}
$('answer').oninput=()=>{notes.answers[notes.week]=$('answer').value;ticketStatus();save()}
$('replay').onclick=()=>replayTicket(notes.week)
$('verify').onclick=()=>run('',true)
$('finish').onclick=()=>{
 const i=notes.week
 notes.completed[i]={answer:$('answer').value,tests:lastAudit.audit.cases[i].tests,assertions:lastAudit.audit.assertions}
 if(i<3){week(i+1);replayTicket(i+1)}
 else{week(i);save();$('summary').click()}
}
$('summary').onclick=()=>{
 const report=tickets.map((t,i)=>{
  const result=notes.completed[i]
  return 'Week '+(i+1)+' / '+t.title+'\n'+(result?'Detected by '+result.tests.join(', ')+'\n'+result.assertions+' suite assertions at submission\n'+result.answer:'Pending')
 })
 $('api').hidden=$('journal').hidden=true
 const pre=document.createElement('pre')
 pre.textContent='Submission history · run Check ticket for current results.\n\n'+report.join('\n\n')
 $('drawer').append(pre)
 $('drawer').addEventListener('close',()=>pre.remove(),{once:true})
 $('drawer').showModal()
}
week(notes.week)
run()
