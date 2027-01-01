import { basicSetup } from 'codemirror'
import { startCourse } from './course.js'
import { EditorState } from '@codemirror/state'
import { Decoration, EditorView, keymap, ViewPlugin } from '@codemirror/view'
import { javascript } from '@codemirror/lang-javascript'
import { indentWithTab } from '@codemirror/commands'
import { visual, expected } from './visual.js'
import { syntaxHighlighting, HighlightStyle, syntaxTree } from '@codemirror/language'
import { tags } from '@lezer/highlight'

const syntax = syntaxHighlighting(HighlightStyle.define([
  { tag: tags.keyword, color: '#ff9368', fontWeight:'bold' },
  { tag: tags.string, color: '#8de5c1' },
  { tag: tags.number, color: '#ffcd82' },
  { tag: tags.comment, color: '#9eb2b8', fontStyle:'italic' },
  { tag: [tags.variableName, tags.propertyName], color: '#e7eff1' },
  { tag: tags.function(tags.variableName), color: '#75d9ff' }
]))

// Only parser tokens count, so punctuation in strings and comments is ignored.
const levels = ['#ffda75','#ce9cff','#62dcea'].map(color =>
  Decoration.mark({attributes:{style:'color:'+color}}))
function brackets(state){
  const marks=[], stack=[]
  syntaxTree(state).iterate({enter({name,from,to}){
    if(name==='(' || name==='[' || name==='{' || name==='${'){
      stack.push(name==='('?')':name==='['?']':'}')
    }else if(!stack.length || name!==stack.at(-1)) return
    marks.push(levels[(stack.length-1)%levels.length].range(from,to))
    if(name===stack.at(-1)) stack.pop()
  }})
  return Decoration.set(marks)
}
const bracketColors = ViewPlugin.fromClass(class {
  constructor(view){ this.marks=brackets(view.state) }
  update({state,startState,docChanged}){
    if(docChanged || syntaxTree(state)!==syntaxTree(startState)) this.marks=brackets(state)
  }
},{decorations:plugin=>plugin.marks})

const $ = id=>document.getElementById(id)
import {request} from './browser.js'
const recordsReady=request('load')
let records,lab=0,tab=0,watching=false
const view=new EditorView({parent:$('editor')})
const current=()=>records[lab]
const filename=i=>i<2?'practice.test.mjs':'practice.test.js'
const source=i=>STARTERS[i].source||['checkout.mjs','worker.mjs'][i]
const command=i=>i<2?'node --test '+filename(i):'vitest run '+filename(i)
const dirty=r=>r.contents.some((s,j)=>s!==r.base[j])
function editorState(doc,name){
 return EditorState.create({doc,extensions:[
  basicSetup,EditorView.theme({}, {dark:true}),javascript(),syntax,bracketColors,EditorView.lineWrapping,keymap.of([indentWithTab]),
  EditorView.contentAttributes.of({'aria-label':'Edit '+name,'spellcheck':'false'}),
  EditorView.updateListener.of(update=>{
   if(!update.docChanged)return
   current().contents[tab]=update.state.doc.toString()
   render()
  })
 ]})
}
function file(index){
 tab=index
 view.setState(current().editors[tab])
 $('test').setAttribute('aria-pressed',tab===0)
 $('source').setAttribute('aria-pressed',tab===1)
}
function render(){
 const r=current(),run=r.last
 const stale=run&&run.inputs.some((v,j)=>r.contents[j]!==v)
 $('saved').textContent=dirty(r)?'Unsaved edits':r.saved?'✓ Saved here':'Starter copy'
 $('save').disabled=$('run').disabled=!!r.busy
 $('result').textContent=r.busy?'Running…':stale?'Edited · rerun':run?(run.ok?'Passed':'Failed'):'Ready'
 $('result').dataset.pass=run&&!stale?String(run.ok):''
 $('out').textContent=r.message??run?.output??'Run tests or enter help for commands.'
 visual(lab,stale||r.busy?null:run)
}
async function action(run,filter=''){
 const i=lab,r=current()
 if(r.busy)return
 const contents=[...r.contents]
 r.busy=true
 r.message=null
 render()
 try{
  const result=await request(run?'run':'save',{i,contents,base:r.base,filter})
  r.base=contents
  r.saved=true
  if(run){
   r.last={...result,inputs:contents.slice(0,2)}
   const wrong=result.observed?.findIndex((v,j)=>v!==expected[i][j])
   if(wrong>=0)visual.choice[i]=wrong
  }
 }catch(error){r.message=error.message}
 finally{
  r.busy=false
  if(lab===i){
   render()
   $('out').scrollTop=0
   if(run&&!$('bench').hidden&&innerWidth<=915)document.querySelector('.bottom').scrollIntoView({block:'nearest'})
  }
 }
}
function stopWatch(){
 watching=false
 $('save').textContent='Save copy'
}
function execute(input){
 const r=current()
 const line=input.trim().replace(/^\.\.\\node_modules\\\.bin\\vitest\.cmd/i,'vitest')
 if(r.busy)return
 if(line==='q'){stopWatch();r.message='Watch stopped.'}
 else if(line==='clear'){r.message=''}
 else if(line==='help'){
  r.message='Browser commands · this lesson only\n'+command(lab)+(lab<2?'':'\nvitest run -t "name" · exact text within the name\nvitest watch · Save & run to rerun, q to stop')+'\nclear · help'
 }else{
  const m=line.match(/^vitest (run|watch)(?: (practice\.test\.js|06-price-range|01-stubs))?(?: -t "([^"]+)")?$/)
  if(!line||line===command(lab)||line==='run'||lab<2&&line==='node --test'){
   stopWatch()
   return action(true)
  }
  if(lab>=2&&m&&(!m[2]||m[2]===filename(lab)||m[2]===['','','','06-price-range','01-stubs'][lab])){
   stopWatch()
   if(m[1]==='watch'){
    watching={filter:m[3]}
    $('save').textContent='Save & run'
   }
   return action(true,m[3])
  }
  r.message='Unknown command for this lesson. Enter help to list browser commands.'
 }
 render()
}
function modal(title,paragraphs){
 $('heading').textContent=title
 $('detail').replaceChildren(...paragraphs.map(t=>{const p=document.createElement('p');p.textContent=t;return p}))
 document.querySelector('dialog').showModal()
}
function open(i){
 if(!records){
  $('workspace').textContent='Browser storage unavailable. Check your site storage permissions.'
  return
 }
 stopWatch()
 if(current().opened)current().editors[tab]=view.state
 lab=i
 const r=current()
 r.opened=true
 $('test').textContent=filename(i)
 $('source').textContent=source(i)
 $('command').placeholder=command(i)
 $('command').value=''
 $('legacy').hidden=i>=2
 $('scratch').value=r.contents[2]
 const checks=i===0?['Run the starter','Test the three prices','Read the failure','Fix and rerun','Explain the original pass']:['Run the starter','Replay directly','Replay via paid','Fix and rerun','Explain the subscription']
 $('checks').replaceChildren(...checks.map((s,j)=>{
  const label=document.createElement('label'),input=document.createElement('input')
  input.type='checkbox'
  input.checked=r.contents[3][j]==='1'
  input.onchange=()=>{
   const bits=r.contents[3].split('')
   bits[j]=input.checked?'1':'0'
   r.contents[3]=bits.join('')
   render()
  }
  label.append(input,s)
  return label
 }))
 file(0)
 render()
 requestAnimationFrame(()=>view.requestMeasure())
}
$('close').onclick=()=>document.querySelector('dialog').close()
$('test').onclick=()=>{current().editors[tab]=view.state;file(0)}
$('source').onclick=()=>{current().editors[tab]=view.state;file(1)}
$('scratch').oninput=e=>{current().contents[2]=e.target.value;render()}
$('save').onclick=()=>action(!!watching,watching?.filter)
$('run').onclick=()=>execute('run')
$('inspectRule').onclick=()=>{
 document.querySelector('.visual').open=true
 const row=$('points')
 const selected=row.querySelector('[data-match="false"]')||row.querySelector('[aria-pressed="true"]')
 selected.focus({preventScroll:true})
 selected.click()
 selected.scrollIntoView({block:'center'})
}
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(current().contents[tab]);$('copy').textContent='Copied ✓';setTimeout(()=>$('copy').textContent='Copy code',1800)}
 catch{modal('Select and copy',[current().contents[tab]])}
}
$('terminal').onsubmit=e=>{
 e.preventDefault()
 execute($('command').value)
 $('command').value=''
}
window.addEventListener('keydown',event=>{
 if($('bench').hidden||document.querySelector('dialog').open||!(event.ctrlKey||event.metaKey))return
 if(event.key.toLowerCase()==='s'){event.preventDefault();$('save').click()}
 if(event.key==='Enter'){event.preventDefault();$('run').click()}
},true)
window.onbeforeunload=event=>{if(records?.some(r=>dirty(r)||r.busy)){event.preventDefault();event.returnValue=true}}
recordsReady.then(data=>{
 records=data.map((r,i)=>({...r,base:[...r.contents],editors:[editorState(r.contents[0],filename(i)),editorState(r.contents[1],source(i))]}))
}).catch(()=>{}).finally(()=>startCourse({modal,open}))
