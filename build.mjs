import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs'
import {dirname,join} from 'node:path'
const read = file => readFileSync(file,'utf8').replaceAll('\r','')
mkdirSync('docs',{recursive:true})
const labs=['01-checkout','02-worker'].map((id,i)=>{
  const dir='exercises/'+id+'/'
  const answer=read(dir+'ANSWER.md').replace(/^Run .*?\. (?:The starter|Type)/m, i?'Click Run tests. Type':'Click Run tests. The starter')
  return {id,answer,contents:[read(dir+'practice.test.mjs'),read(dir+(i?'worker':'checkout')+'.mjs'),'','00000']}
})
const vitest=(id,source,body,example)=>labs.push({id,source,contents:[
  "import { "+(id==='03-vitest'?'test':'it')+", expect } from 'vitest'\n"+example+"\n\n// Type your test below.\n",body+'\n','','00000']})
vitest('03-vitest','checkout.mjs',labs[0].contents[1].trimEnd(),
  "import { total } from './checkout.mjs'\n\ntest('small cart pays shipping', () => {\n  expect(total(1000)).toBe(1500)\n})")
vitest('04-price-range','core.js',
  "export function isPriceInRange(price, min, max) {\n  const aboveMinimum = min <= price\n  const belowMaximum = price <= max\n  return aboveMinimum && belowMaximum\n}",
  "import { isPriceInRange } from './core.js'\n\nit('accepts a middle price', () => {\n  expect(isPriceInRange(15, 10, 20)).toBe(true)\n})")
vitest('05-stubs','service.js',
  "export function shippingLabel(zip, quote) {\n  const cents = quote(zip)\n  if (!cents) return 'Unavailable'\n  if (cents === 0) return 'Free'\n  return '$' + (cents / 100).toFixed(2)\n}",
  "import { shippingLabel } from './service.js'\n\nit('shows a five-dollar quote', () => {\n  expect(shippingLabel('33602', () => 500)).toBe('$5.00')\n})")
const results=await build({entryPoints:{app:'src/client.js',runner:'src/runner.js',desk:'src/desk/index.js'},outdir:'docs',bundle:true,minify:true,target:'es2022',metafile:true,define:{STARTERS:JSON.stringify(labs)}})
const version=file=>createHash('sha256').update(readFileSync('docs/'+file)).digest('hex').slice(0,12)
writeFileSync('docs/app.js',read('docs/app.js').replace('./runner.js','./runner.js?v='+version('runner.js')))
writeFileSync('docs/desk.js',read('docs/desk.js').replace('./runner.js','./runner.js?v='+version('runner.js')))
writeFileSync('docs/desk.css',read('src/desk/desk.css'))
writeFileSync('docs/desk.html',read('src/desk/desk.html').replace(/\.\/(desk\.(?:css|js))"/g,(_,file)=>'./'+file+'?v='+version(file)+'"'))
const licenses=new Map()
for(const file of Object.keys(results.metafile.inputs)){
 if(!file.startsWith('node_modules/'))continue
 let dir=dirname(file)
 while(dir!=='.' && !existsSync(join(dir,'package.json')))dir=dirname(dir)
 const name=JSON.parse(read(join(dir,'package.json'))).name
 if(licenses.has(name))continue
 for(const f of ['LICENSE','LICENSE.txt','LICENSE.md','LICENSE-MIT']){
  if(existsSync(join(dir,f))){licenses.set(name,read(join(dir,f)));break}
 }
 if(!licenses.has(name))throw Error('Missing license for '+dir)
}
writeFileSync('docs/licenses.txt',[...licenses].map(([name,text])=>name+'\n'+text).join('\n\n'))
writeFileSync('docs/style.css',read('src/style.css')+'\n'+read('src/course.css').trimEnd()+'\n')
const html=read('src/index.html').replace(/\.\/(style\.css|app\.js)"/g,(_,file)=>{
  const hash=version(file)
  return `./${file}?v=${hash}"`
})
writeFileSync('docs/index.html',html)
writeFileSync('docs/.nojekyll','')
