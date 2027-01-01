import test from 'node:test'
import assert from 'node:assert/strict'
import {reference,inject,journeys,checkSuite} from '../src/desk/store.js'
import {ticketReady} from '../src/desk/month.js'

// Only the trusted, bundled fixtures run in Node. User edits stay inside QuickJS.
const url=code=>'data:text/javascript,'+encodeURIComponent(code)
async function simulate(files,actions){
 const {openShop}=await import(url(files['shop.js'].replace('./pricing.js',url(files['pricing.js']))))
 const shop=openShop()
 return actions.map(([method,...args])=>[shop[method](...args),shop.snapshot().balance,shop.snapshot().stock])
}
test('each ticket demonstrates a distinct defect against known receipts',async()=>{
 const receipts=[['paid',5000,2],['paid',10500,0],['paid',6000,2],['ignored',0,4]]
 for(const [i,actions] of journeys.entries()){
  assert.deepEqual((await simulate(reference,actions)).at(-1),receipts[i])
  assert.notDeepEqual((await simulate(inject(reference,i),actions)).at(-1),receipts[i])
 }
})
test('an invalid control or a runtime crash cannot earn detection credit',()=>{
 assert.ok(checkSuite(()=>({passed:0,failed:1,lines:['bad test']}),'',reference).blocked)
 const fake=(code,files)=>({passed:1,failed:files===reference?0:1,caught:[],lines:[]})
 const audit=checkSuite(fake,'',reference)
 assert.ok(audit.cases.every(c=>c.status==='error'))
})
test('release check requires earlier rules, working store and passing suite',()=>{
 const audit={cases:journeys.map(()=>({fixed:true,status:'detected'}))}
 assert.ok(ticketReady(audit,{passed:5,failed:0},3))
 assert.ok(!ticketReady(audit,{passed:4,failed:1},3))
 audit.cases[0].status='survived'
 assert.ok(!ticketReady(audit,{passed:5,failed:0},3))
 audit.cases[0]={fixed:false,status:'detected'}
 assert.ok(!ticketReady(audit,{passed:5,failed:0},3))
})
