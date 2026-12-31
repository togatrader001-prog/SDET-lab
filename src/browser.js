const lessons=STARTERS
const key=id=>'sdet-lab:1:'+id
function load(item){
 const contents=JSON.parse(localStorage.getItem(key(item.id))||'null')
 if(contents && (!Array.isArray(contents)||contents.length!==4||!contents.every(s=>typeof s==='string')||!/^[01]{5}$/.test(contents[3])))throw Error('Invalid saved draft.')
 return {...item,contents:contents||item.contents,saved:!!contents}
}
function execute(payload){
 return new Promise(resolve=>{
  let worker,timer
  function stop(result){clearTimeout(timer);worker?.terminate();resolve(result)}
  try{
   worker=new Worker('./runner.js')
   timer=setTimeout(()=>stop({ok:false,output:'Time limit reached. Check your loops or reload on a faster connection.'}),12000)
   worker.onmessage=e=>stop(e.data)
   worker.onerror=()=>stop({ok:false,output:'Runner unavailable. Check your connection and WebAssembly support.'})
   worker.postMessage({i:payload.i,filter:payload.filter,files:payload.contents.slice(0,2)})
  }catch(e){stop({ok:false,output:e.message})}
 })
}
export async function request(route,payload){
 if(route==='load')return lessons.map(load)
 const item=lessons[payload.i]
 if(JSON.stringify(load(item).contents)!==JSON.stringify(payload.base))throw Error('Another tab changed this lab. Copy your edits and reload.')
 localStorage.setItem(key(item.id),JSON.stringify(payload.contents))
 return route==='run'?execute(payload):{}
}
