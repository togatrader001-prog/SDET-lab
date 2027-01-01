// The editor and the isolated runner use the same source files.
export const reference = {
 'pricing.js': `export function total(quantity) {
  const subtotal = quantity * 2500
  const shipping = subtotal >= 5000 ? 0 : 500
  return subtotal + shipping
}`,
 'shop.js': `import { total } from './pricing.js'

export function openShop() {
  let stock = 4
  let balance = 0
  const orders = new Map()

  function buy(id, quantity) {
    if (orders.has(id)) return 'duplicate'
    if (!Number.isInteger(quantity) || quantity < 1) return 'invalid'
    if (quantity > stock) return 'sold out'
    const charge = total(quantity)
    stock -= quantity
    balance += charge
    orders.set(id, { id, quantity, charge, refunded: false })
    return 'paid'
  }

  function refund(id) {
    const order = orders.get(id)
    if (!order || order.refunded) return 'ignored'
    order.refunded = true
    balance -= order.charge
    stock += order.quantity
    return 'refunded'
  }

  function snapshot() {
    return { stock, balance, orders: [...orders.values()].map(o => ({ ...o })) }
  }
  return { buy, refund, snapshot }
}`
}
export const starter = `import { test, expect } from 'vitest'
import { openShop } from './shop.js'

test('one field book costs $30 delivered', () => {
  const shop = openShop()
  shop.buy('A', 1)
  expect(shop.snapshot().balance).toBe(3000)
})

// Add a regression test here.
`
export const faults = [
 ['pricing.js','subtotal >= 5000','subtotal > 5000','Shipping at equality'],
 ['shop.js','quantity > stock','quantity >= stock','Last item refused'],
 ['shop.js','if (orders.has(id))','if (false)','Payment replayed'],
 ['shop.js','!order || order.refunded','!order','Double refund']
]
export function inject(files,index){
 const [name,from,to]=faults[index]
 if(!files[name].includes(from))throw Error('Missing fault target: '+from)
 return {...files,[name]:files[name].replace(from,to)}
}
export const initial=faults.reduce((files,_,i)=>inject(files,i),reference)

// Replay transactions inside the same guest environment as the learner's suite.
export function replay(actions){
 return `import {openShop} from './shop.js'
const shop = openShop()
report.values = ${JSON.stringify(actions)}.map(([method,...args]) => {
 const status = shop[method](...args)
 return {status, ...shop.snapshot()}
})`
}
export const journeys=[
 [['buy','A',2]],
 [['buy','A',3],['buy','B',1]],
 [['buy','A',1],['buy','A',1],['buy','B',1]],
 [['buy','A',1],['refund','A'],['refund','A']]
]

// A passing control is essential. A test that fails everywhere proves nothing.
export function checkSuite(execute,tests,project){
 const control=execute(tests,reference)
 if(!control.passed||control.failed)return {blocked:control.lines.join('\n')||'No tests registered.'}
 const cases=faults.map((fault,i)=>{
  const changed=execute(tests,inject(reference,i))
  const status=changed.failed>changed.caught.length?'error':changed.caught.length?'detected':'survived'
  const script=replay(journeys[i])
  let fixed=false
  try{
   fixed=JSON.stringify(execute(script,project).values)===JSON.stringify(execute(script,reference).values)
  }catch{}
  return {status,fixed,tests:changed.caught,details:changed.lines.filter(l=>l.startsWith('✗')).join('\n')}
 })
 return {cases,weak:control.weak,assertions:control.assertions}
}
