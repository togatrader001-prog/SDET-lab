import variant from '@jitl/quickjs-singlefile-browser-release-sync'
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core'

// These small teaching adapters run entirely inside the guest JavaScript runtime.
const modules={
 'node:test':`
 export function test(name,fn){
   if(typeof fn!=='function')throw TypeError('Supply a test name and a function.')
   try {
     const value=fn()
     if(value?.then)throw Error('This browser exercise supports synchronous tests only.')
     report.passed++
     report.lines.push('✓ '+name)
   } catch (error) {
     report.failed++
     report.lines.push('✗ '+name+'\\n  '+String(error)+'\\n'+(error?.stack||'').split('\\n').filter(s=>s.includes('.mjs')).slice(0,3).join('\\n'))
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
 export function equal(a,b,message){if(arguments.length<2)throw TypeError('Expected two arguments');if(!Object.is(a,b))fail(a,b,message)}
 export function deepEqual(a,b,message){if(arguments.length<2)throw TypeError('Expected two arguments');if(!same(a,b))fail(a,b,message)}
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
function run(engine,i,files,sample){
 const runtime=engine.newRuntime()
 runtime.setMemoryLimit(16*1024*1024)
 runtime.setMaxStackSize(512*1024)
 const deadline=Date.now()+1700
 runtime.setInterruptHandler(()=>Date.now()>deadline)
 const source=i?'worker.mjs':'checkout.mjs'
 runtime.setModuleLoader(name=>{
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
  evaluate(`globalThis.report={lines:[],passed:0,failed:0}
   globalThis.console={log:(...args)=>report.lines.push(args.join(' '))};void 0`,'setup','global')
  evaluate(sample?samples[i]:files[0],sample?'visual.mjs':'practice.test.mjs','module')
  return JSON.parse(evaluate('JSON.stringify(report)','result','global'))
 } finally {vm.dispose();runtime.dispose()}
}
self.onmessage=async({data:{i,files}})=>{
 let ok=false,output='',observed=null
 try{
  const engine=await newQuickJSWASMModuleFromVariant(variant)
  try{
   const {passed,failed,lines}=run(engine,i,files,false)
   ok=passed>0 && failed===0
   output=lines.join('\n')+'\n'+(passed+failed?passed+' passed · '+failed+' failed':'No tests found.')
  }catch(e){output=e.message}
  try{
   const {values}=run(engine,i,files,true)
   if(Array.isArray(values)&&values.length===(i?4:3)&&values.every(Number.isFinite))observed=values
  }catch{}
 }catch(e){output=e.message}
 self.postMessage({ok,output:output.slice(0,40000),observed})
}
