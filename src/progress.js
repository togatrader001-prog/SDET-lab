export function savedProgress(storage,ids){
 const entries={}
 function include(key){
  const value=storage.getItem(key)
  if(value!==null)entries[key]=value
 }
 include('sdet-course-v1:last')
 ids.forEach((id,i)=>{
  for(const field of ['notes'+i,'response'+i,i+'-0',i+'-1',i+'-2']){
   include('sdet-course-v1:'+field)
  }
  // Keep the original draft string intact, even if the editor cannot parse it.
  include('sdet-lab:1:'+id)
 })
 return {format:'sdet-lab',version:1,lessonIds:ids,entries}
}

export function addProgressExport(container,ids){
 const info=document.createElement('p')
 info.textContent='Download saved checks, notes, responses and code drafts for all lessons as JSON. Save edits first. This site cannot import the file yet.'
 const button=document.createElement('button')
 button.textContent='Export saved progress ↓'
 const status=document.createElement('p')
 status.setAttribute('role','status')
 button.onclick=()=>{
  try{
   const data=savedProgress(localStorage,ids)
   if(!Object.keys(data.entries).length){
    status.textContent='No saved progress found in this browser.'
    return
   }
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
   link.download='SDET-labs-'+new Date().toISOString().slice(0,10)+'.json'
   setTimeout(()=>URL.revokeObjectURL(link.href),60000)
   link.click()
   status.textContent='Check your browser downloads for '+link.download+'.'
  }catch{
   status.textContent='Could not export progress. Check browser storage and download settings.'
  }
 }
 container.append(info,button,status)
}
