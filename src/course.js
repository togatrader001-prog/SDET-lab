import {lessons} from './lessons.js'
import {storefront,connectStore} from './storefront.js'
import {dispatchDesk,connectDispatchDesk} from './dispatch-desk.js'
import {quoteDesk,connectQuoteDesk} from './quote-desk.js'
import {addProgressExport} from './progress.js'
import {simulator} from './simulator.js'
import {javascriptLanguage} from '@codemirror/lang-javascript'
import {highlightTree,tagHighlighter,tags} from '@lezer/highlight'
const $=id=>document.getElementById(id)
const phases=['Learn','Practice','Review']
const num=i=>String(i+1).padStart(2,'0')
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const palette=tagHighlighter([
 {tag:tags.keyword,class:'keyword'},{tag:tags.string,class:'string'},
 {tag:[tags.number,tags.paren],class:'gold'},{tag:tags.brace,class:'brace'},
 {tag:tags.squareBracket,class:'square'}
])
function colored(text){
 let out='',cursor=0
 highlightTree(javascriptLanguage.parser.parse(text),palette,(from,to,cls)=>{
  out+=escape(text.slice(cursor,from))+'<span class="'+cls+'">'+escape(text.slice(from,to))+'</span>'
  cursor=to
 })
 return out+escape(text.slice(cursor))
}
const code=(s,cmd=false)=>`<div class="snippet">${cmd?'<button class="copyCmd">Copy</button>':''}<pre tabindex="0"><code>${cmd?escape(s):colored(s)}</code></pre></div>`
const steps=items=>'<ol>'+items.map(x=>'<li>'+escape(x)+'</li>').join('')+'</ol>'
const key='sdet-course-v1:'
function read(k){try{return localStorage.getItem(key+k)||''}catch{return ''}}
function save(k,v){try{localStorage.setItem(key+k,v)}catch{$('persist').textContent='Storage unavailable'}}
function lessonBody(l,step,i){
 if(step===0)return `<h2>${l.topic}</h2><p>${l.rule}</p>
 <h3>Try the diagram</h3><p>${l.explore}</p>
 <h3>${l.source}</h3>${l.link?`<a href="${l.link}" target="_blank" rel="noopener">Read Mosh Hamedani’s original function ↗</a><p>Local file · GitHub Practice/javascript-testing-starter/src/core.js, lines 45–47. The breakdown below shows the two conditions separately.</p>`:''}
 ${code(l.code)}${steps(l.trace)}
 <h3>Why the starter passes</h3><p>${l.starter}</p>`
 if(step===1)return `<h2>Work in VS Code</h2>
 <p>Open the <b>Testing Playground → SDET Labs</b> folder. Start a new PowerShell terminal at that root. This changes folders and runs only this exercise using the installed tools.</p>
 ${code("Set-Location '"+l.folder+"'\n"+l.run,true)}
 <p>Expect one passing starter in a fresh copy. If you’ve already edited it, keep your work and compare the results.</p>
 <h3>Type in ${l.file}</h3><p>${l.assignment}</p>
 <details open><summary>Worked answer</summary>${code(l.answer)}${steps(l.lines)}</details>
 <h3>Save and rerun</h3>${code(l.run,true)}
 ${l.focus?'<p>Use -t to run just the matching test name.</p>'+code(l.focus,true):''}
 <h3>Read the failure</h3><p class="failure">${l.failure}</p><p>${l.why}</p>
 <details><summary>${i===3?'Correct the prediction':'Make one edit'} and verify</summary><p>${l.edit}</p>${l.watch?code(l.watch,true):''}${code(l.fix)}<p class="match">${l.green}</p></details>`
 return `<h2>Check your understanding</h2><p>${l.quiz}</p>
 <div id="quiz">${l.choices.map((x,j)=>`<button data-answer="${j}">${escape(x)}</button>`).join('')}</div>
 <p id="feedback" role="status"></p>
 <h3>Explain it in an interview</h3><p>${l.interview}</p>
 <textarea id="response" aria-label="Your explanation" placeholder="What did your test prove? What did it miss?"></textarea>
 <details><summary>Compare your explanation</summary><p>${l.model}</p></details>
 <h3>Independent challenge</h3><p>${l.challenge}</p>
 <details><summary>Check your prediction</summary><p>${l.check}</p></details>`
}
export function startCourse({modal,open}){
 const course=$('course'),bench=$('bench')
 let i=0,step=0
 const complete=j=>phases.every((_,s)=>read(j+'-'+s)==='1')
 function restoreHeader(){
  $('help').onclick=()=>{
   modal('Using the course',[
   'Learn with the diagram, then open Practice beside VS Code. Run the commands in your local SDET Labs kit. Review includes a question and a new challenge.',
   'The diagram simulates the lesson. It cannot see your terminal. Tick each stage yourself. Progress, notes and explanations stay in this browser. Avoid private data.',
   'Code runs the current lesson in an isolated browser. Type help in its terminal for commands. The browser supports synchronous JavaScript and a subset of Node and Vitest assertions. Use VS Code for installed packages, TypeScript and full shell access.'
   ])
   addProgressExport($('detail'),STARTERS.map(item=>item.id))
  }
  $('notes').onclick=()=>{
   modal('Lesson '+num(i)+' notes',['Saved automatically on this device while storage is available.'])
   const area=document.createElement('textarea')
   area.setAttribute('aria-label','Course notes')
   area.value=read('notes'+i)
   area.oninput=()=>save('notes'+i,area.value)
   $('detail').append(area);area.focus()
  }
 }
 function route(){
  const shop=location.hash==='#lesson-1-store'
  const dispatch=location.hash==='#lesson-2-dispatch'
  const quotes=location.hash==='#lesson-5-quotes'
  const match=shop?['','1']:dispatch?['','2']:quotes?['','5']:location.hash.match(/^#lesson-([1-5])(?:-([1-3]|code))?$/)
  const last=read('last').match(/^([0-4])-([0-2])$/)
  i=match?Number(match[1])-1:last?Number(last[1]):0
  step=shop||dispatch||quotes?4:match?.[2]==='code'?3:match?Number(match[2]||1)-1:last?Number(last[2]):0
  if(bench.parentNode!==document.body)document.body.append(bench)
  bench.hidden=true;course.hidden=false
  restoreHeader()
  const l=lessons[i]
  course.innerHTML=`<aside>
  <div class="cap between">Testing path <span id="total"></span></div>
  <div class="big">${num(i)}</div><h2>${i<4?'Foundations':'Test doubles'}</h2>
  <div class="routeList">${lessons.map((x,j)=>`<a href="#lesson-${j+1}${step===3?'-code':''}" ${i===j?'aria-current="page"':''}><b>${num(j)}</b> ${x.title}<span></span></a>`).join('')}</div>
  <label class="mobileRoute">Lesson <select id="lessonSelect" aria-label="Choose lesson">${lessons.map((x,j)=>`<option value="${j+1}" ${i===j?'selected':''}>${num(j)} / ${x.title}</option>`).join('')}</select></label>
  <div class="barcode"></div><div class="cap between">SDET / JS + TS <span>VS Code</span></div></aside>
  <main><div class="cap between"><span>Lesson ${num(i)} / 05 · ${i<2?'Node': 'Vitest'}</span><span id="persist">This device</span></div>
  <h1>${shop?'The $55 receipt':dispatch?'Dispatch desk':quotes?'Quote desk':l.title}</h1><p class="lead">${shop?'Two $25 notebooks. Free delivery from $50. Can you reproduce the extra charge?':dispatch?'Replay duplicate payments, compare direct handle() calls against real \'paid\' subscriptions, and trace reordered delayed retries on the live worker.':quotes?'Request live delivery quotes, inspect raw carrier values, swap in a controllable stub, spy on ZIP arguments, and recover from a carrier outage without stale prices.':l.question}</p>
  <div class="phase">${[0,1,3,2].map(s=>(i===0&&s===2?`<a class="storeLink" href="#lesson-1-store" ${shop?'aria-current="step"':''}>Storefront</a>`:i===1&&s===2?`<a class="storeLink" href="#lesson-2-dispatch" ${dispatch?'aria-current="step"':''}>Dispatch desk</a>`:i===4&&s===2?`<a class="storeLink" href="#lesson-5-quotes" ${quotes?'aria-current="step"':''}>Quote desk</a>`:'')+`<a href="#lesson-${i+1}-${s===3?'code':s+1}" ${step===s?'aria-current="step"':''}>${phases[s]||'Code'}<span></span></a>`).join('')}</div>
  ${shop?storefront(code):dispatch?dispatchDesk(code):quotes?quoteDesk(code):step===3?'<div id="workspace"></div>':`<div class="spread"><article>${lessonBody(l,step,i)}
  ${i===0&&step===1?'<p><a href="#lesson-1-store">Try the same rule in a working store →</a></p>':''}
  ${i===1&&(step===0||step===1)?'<p><a href="#lesson-2-dispatch">Try live duplicate payment replays in the Dispatch desk →</a></p>':''}
  ${i===4&&(step===0||step===1)?'<p><a href="#lesson-5-quotes">Try live carrier quotes in the Quote desk →</a></p>':''}
  <footer><label><input type="checkbox" id="done"> ${['I can trace the rule','I ran and explained the test','I tried the challenge'][step]}</label>
  ${step<2?`<a href="#lesson-${i+1}-${step+2}">${phases[step+1]} →</a>`:i<4?`<a href="#lesson-${i+2}">Lesson ${num(i+1)} →</a>`:'<button id="summary">My progress →</button>'}</footer>
  </article>
  <details class="simulation" ${step===0||innerWidth>915?'open':''}><summary>Visual guide <small>Simulation</small></summary><div id="sim"></div></details>
  </div>`}</main>`
  if(!shop&&!dispatch&&!quotes)save('last',i+'-'+(step===3?1:step))
  $('lessonSelect').onchange=e=>{location.hash='lesson-'+e.target.value+(step===3?'-code':'')}
  function progress(){
   if($('done')) $('done').checked=read(i+'-'+step)==='1'
   const count=lessons.filter((_,j)=>complete(j)).length
   $('total').textContent=count+' / 5 done'
   if($('persist').textContent!=='Storage unavailable')$('persist').textContent=count+' / 5 done here'
   Array.from($('lessonSelect').options).forEach((opt,j)=>opt.textContent=num(j)+' / '+lessons[j].title+(complete(j)?' ✓':''))
   course.querySelectorAll('.routeList span').forEach((el,j)=>el.textContent=complete(j)?'✓':j===i?'→':'')
   course.querySelectorAll('.phase span').forEach((el,s)=>el.textContent=read(i+'-'+[0,1,3,2][s])==='1'?' ✓':'')
  }
  progress()
  if(step===3){
   $('workspace').append(bench)
   bench.hidden=false
   const hint=[
    'Use Run tests or enter node --test. The guide checks your latest checkout code separately.',
    'Try each replay test separately. The guide counts calls to your shipping function.',
    'Enter vitest run -t "free shipping boundary" to filter. Enter vitest watch, then use Save & run after editing. Enter q to stop.',
    'This is a JavaScript adaptation of the range exercise. Edit the test here. Your GitHub clone stays unchanged.',
    'This browser copy uses service.js. Narrow the first condition there after you see the failure.'
   ][i]
   $('reader').innerHTML='<p>'+escape(hint)+'</p><h3>Worked answer</h3><p>'+escape(l.assignment)+'</p>'+code(l.answer)+steps(l.lines)+'<details><summary>Failure and fix</summary><p>'+escape(l.why)+'</p>'+code(l.fix)+'</details>'
   open(i)
   scrollTo(0,0)
   return
  }
  if(!shop&&!dispatch&&!quotes)$('done').onchange=e=>{save(i+'-'+step,e.target.checked?'1':'0');progress()}
  if($('summary'))$('summary').onclick=()=>modal('My progress',lessons.map((x,j)=>x.title+' · '+phases.filter((_,s)=>read(j+'-'+s)==='1').length+' / 3 stages'))
  if(step===2){
   $('response').value=read('response'+i)
   $('response').oninput=e=>save('response'+i,e.target.value)
   $('quiz').onclick=e=>{
    if(!e.target.matches('button'))return
    const ok=Number(e.target.dataset.answer)===l.correct
    $('feedback').textContent=(ok?'Correct. ':'Try again. ')+l.explain
    $('feedback').className=ok?'match':'miss'
   }
  }
  course.querySelectorAll('.copyCmd').forEach(button=>button.onclick=async()=>{
   try{await navigator.clipboard.writeText(button.nextElementSibling.textContent);button.textContent='Copied'}
   catch{button.textContent='Select text'}
  })
  if(shop)connectStore()
  else if(dispatch)connectDispatchDesk()
  else if(quotes)connectQuoteDesk()
  else simulator($('sim'),i)
  scrollTo(0,0)
 }
 window.addEventListener('hashchange',route)
 route()
}
