'use strict'
;(()=>{
 const dialog=$('pdfDialog'),mode=$('pdfMode'),single=$('pdfSingle'),list=$('pdfList')
 const status=$('pdfCount'),save=$('pdfSave')
 let groups,job
 function selection(){
  if(mode.value==='single')return single.value?[single.value]:[]
  if(mode.value==='all')return [...groups.keys()]
  return [...list.querySelectorAll(':checked')].map(el=>el.value)
 }
 function update(){
  single.hidden=mode.value!=='single'
  list.hidden=mode.value!=='multiple'
  const codes=selection(),n=codes.reduce((sum,c)=>sum+groups.get(c).length,0)
  save.disabled=!n
  status.textContent=!groups.size?'Add an image before exporting.':!n?'Select subjects to export.':n+(n===1?' page':' pages')
 }
 $('pdfOpen').onclick=()=>{
  groups=new Map()
  for(const row of rows){
   if(!groups.has(row.code))groups.set(row.code,[])
   groups.get(row.code).push(row)
  }
  groups=new Map([...groups].sort(([a],[b])=>a.localeCompare(b)))
  single.replaceChildren();list.replaceChildren()
  const current=$('subject').value
  for(const [code,items] of groups){
   items.sort((a,b)=>a.num-b.num)
   const title=code+' · '+subjects[code]+' ('+items.length+')'
   single.add(new Option(title,code))
   const label=document.createElement('label'),box=document.createElement('input')
   box.type='checkbox';box.value=code;box.checked=current===code
   label.append(box,title);list.append(label)
  }
  if(groups.has(current))single.value=current
  mode.value='single';update();dialog.showModal()
 }
 dialog.onchange=update
 function cancel(){job=null;dialog.close()}
 dialog.oncancel=$('pdfCancel').onclick=cancel
 function lock(value){
  for(const el of [mode,single,save,...list.querySelectorAll('input')])el.disabled=value
 }
 save.onclick=async()=>{
  const codes=selection(),items=codes.flatMap(code=>groups.get(code))
  const token=job={},database=db
  lock(true)
  try{
   // Read all original Blob references in a single consistent snapshot.
   const tx=database.transaction(['files','settings'])
   const [state,...files]=await Promise.all([request(tx.objectStore('settings').get('state')),
    ...items.map(item=>request(tx.objectStore('files').get(item.id)))])
   check(state?.revision===revision&&items.every(item=>rows.includes(item)),'Gallery changed. Reopen Export PDF.')
   const pdf=await build(items,files,()=>job===token&&database===db)
   if(job!==token)return
   check(pdf,'Account changed. Reopen Export PDF.')
   const name=mode.value==='all'?'All':codes.length<=6?codes.join('-'):codes.length+'-subjects'
   download(pdf,'Revision-'+name+'-'+today()+'.pdf')
   dialog.close()
  }catch(e){if(job===token)status.textContent=e.message}
  finally{if(job===token)job=null;if(!job)lock(false)}
 }
 dialog.addEventListener('close',()=>{if(!dialog.open){job=null;lock(false)}})

 // Stream RGB strips through lossless PDF Flate compression.
 async function pixels(canvas){
  const {width:w,height:h}=canvas,ctx=canvas.getContext('2d')
  ctx.globalCompositeOperation='destination-over';ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
  let y=0
  const stream=new ReadableStream({pull(controller){
   if(y>=h)return controller.close()
   const count=Math.min(64,h-y),data=ctx.getImageData(0,y,w,count).data
   for(let i=0,j=0;i<data.length;i+=4){
    data[j++]=data[i];data[j++]=data[i+1];data[j++]=data[i+2]
   }
   controller.enqueue(new Uint8Array(data.buffer,0,w*count*3));y+=count
  }})
  return new Response(stream.pipeThrough(new CompressionStream('deflate'))).blob()
 }
 async function build(items,files,active){
  const parts=[],offsets=[0],canvas=document.createElement('canvas')
  let size=0
  // Structural strings are ASCII, so their lengths equal byte offsets.
  function write(data){parts.push(data);size+=typeof data==='string'?data.length:data.size}
  function object(dict,stream){
   offsets.push(size)
   write(offsets.length-1+' 0 obj\n<< '+dict)
   if(stream){
    write(' /Length '+(stream.size??stream.length)+' >>\nstream\n')
    write(stream);write('\nendstream')
   }else write(' >>')
   write('\nendobj\n')
  }
  write('%PDF-1.4\n')
  object('/Type /Catalog /Pages 2 0 R')
  object('/Type /Pages /Count '+items.length+' /Kids ['+items.map((_,i)=>(3+i*3)+' 0 R').join(' ')+']')
  for(const [i,item] of items.entries()){
   if(!active())return
   status.textContent='Preparing '+item.id+' · '+(i+1)+' of '+items.length
   try{
    const img=await decode(files[i])
    compose(canvas,img,item.ink)
    const w=canvas.width,h=canvas.height,scale=842/Math.max(w,h)
    const x=(w*scale).toFixed(4),y=(h*scale).toFixed(4),page=offsets.length
    object('/Type /Page /Parent 2 0 R /MediaBox [0 0 '+x+' '+y+'] /Resources << /XObject << /Im '+(page+2)+' 0 R >> >> /Contents '+(page+1)+' 0 R')
    object('','q '+x+' 0 0 '+y+' 0 0 cm /Im Do Q')
    object('/Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode',await pixels(canvas))
   }catch(e){throw Error(item.id+' could not be exported. '+e.message)}
   finally{canvas.width=0}
  }
  if(!active())return
  const start=size
  write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  for(const n of offsets.slice(1))write(String(n).padStart(10,'0')+' 00000 n \n')
  write('trailer\n<< /Root 1 0 R /Size '+offsets.length+' >>\nstartxref\n'+start+'\n%%EOF\n')
  return new Blob(parts,{type:'application/pdf'})
 }
})()
