export const tickets=[
 {
  role:'Support',title:'Why was shipping added?',
  report:'A receipt for two field books shows $55. The launch banner promises free shipping from $50.',
  task:'Onboard by running the starter. Reproduce the receipt, add a test for two books and see it fail before editing pricing.js. Keep the original test.',
  risk:'What would a purchase of three books fail to prove?',
  hint:'Look at the exact cutoff. The starter checks a one-book order, where shipping is always due.',
  example:`test('two books ship free', () => {
  const shop = openShop()
  shop.buy('A', 2)
  expect(shop.snapshot().balance).toBe(5000)
})`
 },
 {
  role:'Warehouse',title:'Sell the last book',
  report:'Three books sold. The warehouse counts one more, but checkout rejects the last customer.',
  task:'Use two order IDs. Check the final sale status and stock after it. Compare an exact sellout with an oversell.',
  risk:'How would you prove a refused order left the balance unchanged?',
  hint:'An order equal to available stock is valid. Count what remains after both calls.',
  example:`test('sell down to zero', () => {
  const shop = openShop()
  shop.buy('A', 3)
  expect(shop.buy('B', 1)).toBe('paid')
  expect(shop.snapshot().stock).toBe(0)
  expect(shop.buy('C', 1)).toBe('sold out')
})`
 },
 {
  role:'Payments',title:'One order, two callbacks',
  report:'A payment provider retried A. Finance sees two charges for one order. A new sale B must still work.',
  task:'Reproduce the retry. Check the amount, order IDs and inventory. Add a distinct purchase as a control.',
  risk:'What happens if the same payment arrives after a server restart?',
  hint:'A Map can overwrite a duplicate record while the balance still increases twice.',
  example:`test('replay once, then accept B', () => {
  const shop = openShop()
  shop.buy('A', 1)
  expect(shop.buy('A', 1)).toBe('duplicate')
  shop.buy('B', 1)
  const state = shop.snapshot()
  expect(state.balance).toBe(6000)
  expect(state.stock).toBe(2)
  expect(state.orders.map(o => o.id)).toEqual(['A','B'])
})`
 },
 {
  role:'Release review',title:'Refund once, then decide',
  report:'Two refund requests arrived for A. Support needs a release decision covering the entire order lifecycle.',
  task:'Assert that the second refund changes nothing. Challenge all four rules and write a release recommendation with remaining risk.',
  risk:'Which payment or database behavior still needs an integration test?',
  hint:'Snapshot after the first refund. Compare the entire state after the second.',
  example:`test('a refund is final', () => {
  const shop = openShop()
  shop.buy('A', 1)
  shop.refund('A')
  const once = shop.snapshot()
  expect(once.balance).toBe(0)
  expect(once.stock).toBe(4)
  shop.refund('A')
  expect(shop.snapshot()).toEqual(once)
})`
 }
]
export function ticketReady(audit,suite,i){
 return !!(suite?.passed && !suite.failed && audit?.cases?.[i] && audit.cases.slice(0,i+1).every(c=>c.fixed&&c.status==='detected'))
}
