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
const results=await build({entryPoints:{app:'src/client.js',runner:'src/runner.js'},outdir:'docs',bundle:true,minify:true,target:'es2022',metafile:true,define:{STARTERS:JSON.stringify(labs)}})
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
  const version=createHash('sha256').update(readFileSync('docs/'+file)).digest('hex').slice(0,12)
  return `./${file}?v=${version}"`
})
writeFileSync('docs/index.html',html)
writeFileSync('docs/.nojekyll','')
