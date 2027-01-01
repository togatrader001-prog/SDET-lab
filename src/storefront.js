export function storefront(code){
 return `<article class="storeLesson">
 <div class="between"><h2>1. Reproduce the complaint</h2><a href="./storefront/index.html" target="_blank" rel="noopener">Full store ↗</a></div>
 <p>Predict the total for each quick basket. Try all three in the shop, then place a practice order and inspect the receipt. No payment is taken.</p>
 <div id="basketEvidence" aria-label="Live basket readings"></div>
 <div class="between"><p id="shopStatus" role="status">Opening the store…</p><button id="reloadShop">Reload store ↻</button></div>
 <iframe id="shopFrame" title="Field Supply shopping cart"></iframe>
 <div class="storeSteps">
 <div><h2>2. Test the same code</h2>
 <p>Open <b>docs/storefront</b> in VS Code. The cart in <a href="./storefront/ui.mjs" target="_blank" rel="noopener">ui.mjs</a> and the <a href="./storefront/pricing.test.mjs" target="_blank" rel="noopener">Node test</a> both import <a href="./storefront/pricing.mjs" target="_blank" rel="noopener">pricing.mjs</a>.</p>
 <p>Run this in that folder’s terminal. The site cannot see the terminal output.</p>
 ${code('node --test pricing.test.mjs',true)}
 <p>Why can the $10 starter pass? Add checks for 4999, 5000 and 5001 cents. Rerun before changing the pricing rule.</p></div>
 <div><h2>3. Verify the receipt</h2>
 <p>Use the failing assertion to find the extra fee. Edit the comparison in <b>pricing.mjs</b>, save and run the same command again. Reload the store above and repeat the three baskets.</p>
 <details><summary>Need a hint?</summary><p>Compare the fee with the total. Which input distinguishes a strict cutoff from an inclusive one? Open <b>solution.md</b> in the same folder for the worked test.</p></details>
 <p>What does the real receipt show that a unit test of the pricing function cannot?</p></div>
 </div>
 <footer><a href="#lesson-1-2">← Practice</a><a href="#lesson-1-3">Review →</a></footer>
 </article>`
}

export function connectStore(){
 const frame=document.getElementById('shopFrame')
 const status=document.getElementById('shopStatus')
 const evidence=document.getElementById('basketEvidence')
 const money=n=>'$'+(n/100).toFixed(2)
 const promises=new Map([[4999,5499],[5000,5000],[5001,5001]])
 function load(){
  evidence.replaceChildren()
  for(const [price] of promises){
   const item=document.createElement('div')
   item.id='basket'+price
   item.textContent=money(price)+' · Try basket'
   evidence.append(item)
  }
  if(location.protocol==='file:'){
   frame.hidden=true
   status.textContent='Store modules need the local website served over HTTP. Opening the HTML file directly cannot run the shop.'
   return
  }
  status.textContent='Opening the store…'
  frame.onload=()=>{
   if(!frame.isConnected)return
   const shop=frame.contentDocument
   const cart=shop?.getElementById('bag-panel')
   if(!cart?.dataset.quote){
    status.textContent='Store unavailable. Check that docs/storefront is served and pricing.mjs loads, then reload the store.'
    return
   }
   function update(){
    const {subtotal,total}=JSON.parse(cart.dataset.quote)
    if(!Number.isInteger(total)){status.textContent='Check the pricing error in the store.';return}
    const expected=promises.get(subtotal)
    status.textContent='Basket '+money(subtotal)+' · Store total '+money(total)
    if(expected===undefined)return
    const item=document.getElementById('basket'+subtotal)
    item.className=expected===total?'match':'miss'
    item.textContent=money(subtotal)+' → '+money(total)+(expected===total?' ✓':' ≠ '+money(expected))
    status.textContent+=expected===total?' · Matches the rule':' · Expected '+money(expected)
   }
   new MutationObserver(update).observe(cart,{attributes:true,attributeFilter:['data-quote']})
   update()
  }
  frame.src='./storefront/index.html'
 }
 document.getElementById('reloadShop').onclick=load
 load()
}
