import variant from '@jitl/quickjs-singlefile-browser-release-sync'
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core'
import {replay,reference,checkSuite} from './desk/store.js'

// These small teaching adapters run entirely inside the guest JavaScript runtime.
const modules={
 'vitest':`
 import {test} from 'node:test'
 import {equal,deepEqual} from 'node:assert/strict'
 export {test,test as it}
 export function expect(actual){
   return {
    toBe(expected){equal(actual,expected)},
    toEqual(expected){deepEqual(actual,expected)},
    toStrictEqual(expected){deepEqual(actual,expected)},
    toBeTruthy(){equal(Boolean(actual),true)},
    toBeFalsy(){equal(Boolean(actual),false)},
    toBeNull(){equal(actual,null)}
   }
 }`,
 'node:test':`
 export function test(name,fn){
   report.names.push(String(name))
   if(typeof fn!=='function')throw TypeError('Supply a test name and a function.')
   if(report.filter&&!String(name).includes(report.filter)){report.skipped++;return}
   const before=report.assertions
   try {
     const value=fn()
     if(value?.then)throw Error('This browser exercise supports synchronous tests only.')
     report.passed++
     if(before===report.assertions)report.weak.push(String(name))
     report.lines.push('✓ '+name)
   } catch (error) {
     report.failed++
     if(error?.name==='AssertionError')report.caught.push(String(name))
     report.lines.push('✗ '+name+'\\n  '+String(error)+'\\n'+(error?.stack||'').split('\\n').filter(s=>s.includes('.mjs')||s.includes('.js:')).slice(0,3).join('\\n'))
   }
 }
 export default test`,
 'node:assert/strict':`
 function same(a,b){
  if(Object.is(a,b))return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object')return false
  if(Array.isArray(a)!==Array.isArray(b))return false
  if(Array.isArray(a)&&a.length!==b.length)return false
  if(!Array.isArray(a)&&[a,b].some(x=>Object.getPrototypeOf(x)!==Object.prototype))throw TypeError('Use plain objects and arrays in this exercise.')
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]))
 }
 function fail(a,b,message){
  const e=Error((message?message+' — ':'')+'expected '+JSON.stringify(b)+', got '+JSON.stringify(a))
  e.name='AssertionError'
  throw e
 }
 export function equal(a,b,message){report.assertions++;if(arguments.length<2)throw TypeError('Expected two arguments');if(!Object.is(a,b))fail(a,b,message)}
 export function deepEqual(a,b,message){report.assertions++;if(arguments.length<2)throw TypeError('Expected two arguments');if(!same(a,b))fail(a,b,message)}
 export {equal as strictEqual, deepEqual as deepStrictEqual}
 export default {equal,deepEqual,strictEqual:equal,deepStrictEqual:deepEqual}`,
 'node:events':`
 export class EventEmitter {
   #listeners=new Map()
   on(name,fn){const list=this.#listeners.get(name)||[];list.push(fn);this.#listeners.set(name,list);return this}
   emit(name,...args){const list=this.#listeners.get(name)||[];for(const fn of [...list])fn.apply(this,args);return list.length>0}
 }
 export default EventEmitter`
}
const samples=[
 `import {total} from './checkout.mjs'
  report.values=[4999,5000,5001].map(price=>total(price)-price)`,
 `import {createWorker} from './worker.mjs'
  import {EventEmitter} from 'node:events'
  const event={id:'E1',orderId:'A'}
  report.values=[]
  for(const direct of [true,false]){
   const shipped=[],bus=new EventEmitter(),worker=createWorker(id=>shipped.push(id))
   if(!direct)worker.listen(bus)
   for(let j=0;j<2;j++){
    if(direct)worker.handle({...event})
    else bus.emit('paid',{...event})
    report.values.push(shipped.length)
   }
  }`
]
samples.push(samples[0],
 `import {isPriceInRange} from './core.js'
  report.values=[9,10,15,20,21].map(p=>isPriceInRange(p,10,20))`,
 `import {shippingLabel} from './service.js'
  report.values=[500,0,null].map(n=>shippingLabel('33602',()=>n))`)
function run(engine,i,files,sample,filter='',project=null){
 const runtime=engine.newRuntime()
 runtime.setMemoryLimit(16*1024*1024)
 runtime.setMaxStackSize(512*1024)
 const deadline=Date.now()+1700
 runtime.setInterruptHandler(()=>Date.now()>deadline)
 const source=['checkout.mjs','worker.mjs','checkout.mjs','core.js','service.js'][i]
 runtime.setModuleLoader(name=>{
  const path=name.replace(/^\.\//,'')
  if(project && Object.hasOwn(project,path))return project[path]
  if(name===source||name==='./'+source)return files[1]
  if(Object.hasOwn(modules,name))return modules[name]
  throw Error('Unsupported module: '+name)
 })
 const vm=runtime.newContext()
 function evaluate(src,name,type){
  const r=vm.evalCode(src,name,{type})
  if(r.error){
   const e=vm.dump(r.error)
   r.error.dispose()
   throw Error((e?.name||'Error')+': '+(e?.message||String(e))+'\n'+(e?.stack||''))
  }
  try{return type==='global'?vm.dump(r.value):undefined}finally{r.value.dispose()}
 }
 try {
  evaluate(`globalThis.report={lines:[],names:[],weak:[],caught:[],assertions:0,passed:0,failed:0,skipped:0,filter:${JSON.stringify(filter)}}
   globalThis.console={log:(...args)=>report.lines.push(args.join(' '))};void 0`,'setup','global')
  evaluate(sample?samples[i]:files[0],sample?'visual.mjs':project?'orders.test.js':i<2?'practice.test.mjs':'practice.test.js','module')
  return JSON.parse(evaluate('JSON.stringify(report)','result','global'))
 } finally {vm.dispose();runtime.dispose()}
}
function runDesk(engine,{project,actions,tests,filter,audit}){
 const execute=(code,app,pattern='')=>run(engine,5,[code],false,pattern,app)
 const result={}
 try{
  const script=replay(actions)
  result.expected=execute(script,reference).values
  result.actual=execute(script,project).values
 }catch(e){result.previewError=e.message}
 try{result.suite=execute(tests,project,filter)}
 catch(e){result.testError=e.message}
 if(audit)result.audit=checkSuite(execute,tests,project)
 return result
}
self.onmessage=async({data})=>{
 const {i,files,filter}=data
 let ok=false,output='',observed=null
 try{
  const engine=await newQuickJSWASMModuleFromVariant(variant)
  if(data.project)return self.postMessage(runDesk(engine,data))
  try{
   const {passed,failed,lines,skipped}=run(engine,i,files,false,filter)
   ok=passed>0 && failed===0
   output=lines.join('\n')+'\n'+(passed+failed?passed+' passed · '+failed+' failed':'No tests found.')+(skipped?' · '+skipped+' skipped':'')
  }catch(e){output=e.message}
  try{
   const {values}=run(engine,i,files,true)
   if(Array.isArray(values)&&values.length===[3,4,3,5,3][i]&&values.every(v=>i===3?typeof v==='boolean':i===4?typeof v==='string'&&v.length<80:Number.isFinite(v)))observed=values
  }catch{}
 }catch(e){output=e.message}
 self.postMessage({ok,output:output.slice(0,40000),observed})
}
