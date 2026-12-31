import { basicSetup } from 'codemirror'
import { startCourse } from './course.js'
import { EditorState } from '@codemirror/state'
import { Decoration, EditorView, keymap, ViewPlugin } from '@codemirror/view'
import { javascript } from '@codemirror/lang-javascript'
import { indentWithTab } from '@codemirror/commands'
import { visual } from './visual.js'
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
const descriptions=[
  {name:'Free shipping at $50',source:'checkout.mjs',crumb:'01 / Checkout',
   question:'Does a cart at exactly 5,000 cents qualify for free shipping?',
   steps:['Run the starter','Check 4,999, 5,000 and 5,001 cents','Read the failure','Fix the condition and rerun','Explain why the starter passed'],
   task:'Standard shipping costs 500 cents. Carts of 5,000 cents or more ship free. Select each price in the diagram, predict the total and write one test with three assertions below the starter. Leave the source as it is until you see the failure.'},
  {name:'One order, two events',source:'worker.mjs',crumb:'02 / Event worker',
   question:'If the same payment arrives twice, how many times should order A ship?',
   steps:['Run the starter','Replay E1 directly','Replay via the paid event','Fix duplicate shipping and rerun','Explain what the subscription test adds'],
   task:'Payment E1 belongs to order A. A retry should never create a second shipment. Try the three views. Write the direct replay test, run it, then add the paid event test. Fix the worker only after reading both failures.'}
]
let records,lab=0,tab=0,reference='guide',busy=false
const dialog=document.querySelector('dialog')
const current=()=>records[lab]
const active=()=>descriptions[lab]
const view=new EditorView({parent:$('editor')})
function editorState(doc,name){
  return EditorState.create({doc,extensions:[
    basicSetup,EditorView.theme({}, {dark:true}),javascript(),syntax,bracketColors,EditorView.lineWrapping,keymap.of([indentWithTab]),
    EditorView.contentAttributes.of({'aria-label':'Edit '+name,'spellcheck':'false'}),
    EditorView.updateListener.of(update=>{
      if(!update.docChanged)return
      const record=current()
      record.contents[tab]=update.state.doc.toString()
      updateSave()
      showResult()
    })
  ]})
}
function dirty(record){return record.contents.some((v,i)=>v!==record.base[i])}
function updateSave(){
  $('saved').textContent=busy?'Working…':dirty(current())?'Unsaved edits':current().saved?'✓ Saved here':'Starter copy'
}
function openFile(i){
  const record=current()
  if(record.opened) record.editors[tab]=view.state
  tab=i
  record.opened=true
  view.setState(record.editors[i])
  $('test').setAttribute('aria-pressed',i===0)
  $('source').setAttribute('aria-pressed',i===1)
}
function showResult(){
  const record=current()
  const run=record.last
  const stale=run && run.inputs.some((v,i)=>v!==record.contents[i])
  const status=$('result')
  $('showVisual').textContent=run?.observed&&!stale&&run.observed.some((v,j)=>v!==(lab?1:[500,0,0][j]))?'Guide • mismatch':'Visual guide'
  status.textContent=busy?'Running…':stale?'Edited · rerun tests':run?(run.ok?'Passed':'Failed'):'Ready'
  status.dataset.pass=run && !stale ? String(run.ok) : ''
  $('out').textContent=run?.output||'Run the starter to see test output here.'
  visual(lab,stale?null:run)
}
function showReference(which){
  reference=which
  $('task').setAttribute('aria-pressed',which==='task')
  $('guide').setAttribute('aria-pressed',which==='guide')
  const reader=$('reader')
  reader.replaceChildren()
  function append(tag,text){
    const el=document.createElement(tag)
    el.textContent=text
    reader.append(el)
  }
  if(which==='task'){
    append('p',active().task)
    append('h3','What the diagram measures')
    append('p',lab?'A separate check counts calls to the shipping function after one event, a direct retry and a retry through the subscription. The diagram checks the count. Your tests should also check the order ID.':'A separate check calls total() at three prices and subtracts the subtotal to calculate the shipping fee. The solid dots mark the rule. Outlined rings show the last run. Values outside the chart are pinned to its edge. Read the exact amount below.')
    append('p','The output panel reports your tests only. A starter can pass while the diagram reveals a problem.')
    return
  }
  const chunks=current().answer.split('```')
  chunks.forEach((chunk,j)=>{
    if(j%2)return append('pre',chunk.slice(chunk.indexOf('\n')+1).trimEnd())
    for(const line of chunk.split('\n')){
      if(!line.trim()||line.startsWith('# '))continue
      append(line.startsWith('## ')?'h3':'p',line.replace(/^## /,'').replaceAll('`',''))
    }
  })
  reader.scrollTop=0
}
function checklist(){
  function count(){ $('count').textContent=current().contents[3].split('1').length-1+' / 5' }
  $('checks').replaceChildren(...active().steps.map((text,i)=>{
    const label=document.createElement('label')
    const checkbox=document.createElement('input')
    const span=document.createElement('span')
    span.textContent=text
    checkbox.type='checkbox'
    checkbox.checked=current().contents[3][i]==='1'
    checkbox.onchange=()=>{
      const steps=current().contents[3].split('')
      steps[i]=checkbox.checked?'1':'0'
      current().contents[3]=steps.join('')
      count()
      updateSave()
    }
    label.append(checkbox,span)
    return label
  }))
  count()
}
async function selectLab(i){
  if(busy)return
  if(records[lab].opened && i!==lab && dirty(current())){
    if(!confirm('Save this practice copy before switching labs? Cancel keeps you here.')) return
    await action(false)
    if(dirty(current()))return
  }
  if(records[lab].opened)records[lab].editors[tab]=view.state
  lab=i
  mobile('Code')
  current().opened=false
  $('lab0').setAttribute('aria-pressed',lab===0)
  $('lab1').setAttribute('aria-pressed',lab===1)
  $('title').textContent=active().name
  $('question').textContent=active().question
  $('source').textContent=active().source
  $('crumb').textContent='Labs / '+active().crumb+' / JavaScript'
  openFile(0)
  showReference(reference)
  $('reader').scrollTop=0
  checklist()
  showResult()
  updateSave()
}
async function action(run){
  if(!records||busy)return
  const record=current()
  const contents=[...record.contents]
  busy=true
  for(const id of ['save','saveSteps','run','lab0','lab1'])$(id).disabled=true
  updateSave()
  if(run)$('result').textContent='Running…'
  try{
    const result=await request(run?'run':'save',{i:lab,contents,base:record.base})
    record.base=contents
    record.saved=true
    if(run){
      record.last={...result,inputs:contents.slice(0,2)}
      if(result.observed){
        const wrong=lab?result.observed[3]!==1&&result.observed[1]===1?2:1:result.observed.findIndex((x,i)=>x!==[500,0,0][i])
        if(wrong>=0)visual.choice[lab]=wrong
      }
    }
  }catch(error){alert(error.message)}
  finally{
    busy=false
    for(const id of ['save','saveSteps','run','lab0','lab1'])$(id).disabled=false
    showResult()
    updateSave()
    if(run){
      if(matchMedia('(max-width: 915px)').matches) document.querySelector('.bottom').scrollIntoView({block:'nearest'})
      const out=$('out')
      const line=out.textContent.split('\n').findIndex(x=>x.includes('AssertionError')||x.includes('SyntaxError'))
      out.scrollTop=Math.max(0,line-1)*parseFloat(getComputedStyle(out).lineHeight)
    }
  }
}
function modal(title,paragraphs){
  $('heading').textContent=title
  $('detail').replaceChildren(...paragraphs.map(t=>{const p=document.createElement('p');p.textContent=t;return p}))
  dialog.showModal()
}
function mobile(which){
  document.body.dataset.panel=which
  for(const key of ['Code','Visual','Steps'])$('show'+key).setAttribute('aria-pressed',which===key)
  if(which==='Code') requestAnimationFrame(()=>view.requestMeasure())
}
function connect(){
  for(const key of ['Code','Visual','Steps']) $('show'+key).onclick=()=>mobile(key)
  mobile('Code')
  $('saveSteps').onclick=$('save').onclick=()=>action(false)
  $('run').onclick=()=>action(true)
  $('lab0').onclick=()=>selectLab(0)
  $('lab1').onclick=()=>selectLab(1)
  $('test').onclick=()=>openFile(0)
  $('source').onclick=()=>openFile(1)
  $('task').onclick=()=>showReference('task')
  $('guide').onclick=()=>showReference('guide')
  $('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(current().contents[tab]);$('copy').textContent='Copied ✓';setTimeout(()=>$('copy').textContent='Copy code',1800)}
    catch{modal('Select and copy',[current().contents[tab]])}
  }
  $('notes').onclick=()=>{
    modal('My notes',['Write down the failure you saw and what made the difference. Save on this device with the button below.'])
    const area=document.createElement('textarea')
    area.setAttribute('aria-label','Notes for this exercise')
    area.value=current().contents[2]
    area.oninput=()=>{current().contents[2]=area.value;updateSave()}
    const button=document.createElement('button')
    button.textContent='Save notes and code'
    button.onclick=async()=>{await action(false);if(!dirty(current()))dialog.close()}
    $('detail').append(area,button)
    area.focus()
  }
  $('help').onclick=()=>modal('How it works',[
    'Edit the test or the implementation and select Run tests. The visual guide independently checks the same code. A starter can pass even when the visual guide catches a defect.',
    'Your code runs in this browser using QuickJS. The two lessons support synchronous test(), strict equality, deep equality for plain objects and arrays, and EventEmitter on/emit. This is a teaching subset of Node, with no file or package access.',
    'Save copy or Run tests saves the current files, steps and notes in this browser profile. Nothing syncs to another device. Do not put secrets in notes or code. Clearing site data erases your work.',
    'Ctrl+S saves. Ctrl+Enter runs. Escape then Tab leaves the editor. Copy code copies the active file. On a phone, switch between the editor, guide and checklist using the three buttons above the editor.'])
  $('close').onclick=()=>dialog.close()
  window.addEventListener('keydown',event=>{
    if($('bench').hidden||!(event.ctrlKey||event.metaKey))return
    if(event.key.toLowerCase()==='s'){event.preventDefault();action(false)}
    if(event.key==='Enter'&&!dialog.open){event.preventDefault();action(true)}
  },true)
  window.onbeforeunload=event=>{if(records.some(dirty)||busy){event.preventDefault();event.returnValue=true}}
}
request('load').then(data=>{
  records=data.map((item,i)=>({...item,base:[...item.contents],editors:[editorState(item.contents[0],'practice.test.mjs'),editorState(item.contents[1],descriptions[i].source)]}))
  connect()
  selectLab(0)
}).catch(error=>{$('saved').textContent=error.message}).finally(()=>{
  startCourse({modal, open:async i=>{
    if(!records){modal('Browser editor unavailable',[$('saved').textContent]);return false}
    if(busy)return false
    await selectLab(i)
    return lab===i
  },measure:()=>view.requestMeasure(),activeIndex:()=>lab})
})
