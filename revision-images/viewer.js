const viewer=$('viewer'),stage=$('stage'),photo=$('photo')
let index,current,fileBlob,scale=1,x=0,y=0,ticket=0
function paint(){
 const limit=(offset,extent)=>Math.sign(offset)*Math.min(Math.abs(offset),Math.max(0,extent/2))
 x=limit(x,photo.naturalWidth*scale-stage.clientWidth)
 y=limit(y,photo.naturalHeight*scale-stage.clientHeight)
 photo.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+scale+')'
 inkCanvas.style.transform=photo.style.transform
 $('scale').textContent=Math.round(scale*100)+'%'
}
function fitScale(){return Math.min(stage.clientWidth/photo.naturalWidth,stage.clientHeight/photo.naturalHeight,1)}
function resetView(value){x=y=0;scale=value;paint()}
function zoom(value,cx=0,cy=0){
 const next=Math.min(16,Math.max(Math.min(.05,fitScale()),value))
 x=cx+(x-cx)*next/scale;y=cy+(y-cy)*next/scale
 scale=next;paint()
}
const view=guard(async i=>{
 if(savingInk)return
 const token=++ticket
 if(viewer.open)discardInk()
 loadingImage=true
 index=(i+visible.length)%visible.length
 try{
 const item=visible[index],blob=await availableOriginal(item)
 check(blob,'Image unavailable. Reload the gallery.')
 const img=await decode(blob)
 if(token!==ticket)return
 current=item;fileBlob=blob
 $('removeOne').hidden=!account||!item.asset||item.evicted;$('delete').textContent=account?'Delete from all devices':'Delete'
 URL.revokeObjectURL(photo.src)
 prepareInk(img)
 photo.onload=()=>{if(photo.naturalWidth)resetView(fitScale())}
 photo.src=URL.createObjectURL(blob);photo.alt=item.id
 $('caption').textContent=[item.id,sourceLabel(item.source),format(item.date)].filter(Boolean).join(' · ')+' · '+img.width+' × '+img.height
 if(!viewer.open)viewer.showModal()
 }finally{if(token===ticket)loadingImage=false}
})
viewer.oncancel=e=>{if(savingInk)e.preventDefault()}
viewer.onclose=()=>{ticket++;releaseInk();URL.revokeObjectURL(photo.src);photo.removeAttribute('src');points.clear();fileBlob=null;render()}
$('prev').onclick=()=>view(index-1)
$('next').onclick=()=>view(index+1)
$('plus').onclick=()=>zoom(scale*1.3)
$('minus').onclick=()=>zoom(scale/1.3)
$('actual').onclick=()=>resetView(1)
$('fit').onclick=()=>resetView(fitScale())
viewer.onkeydown=e=>{
 if(e.target.tagName==='INPUT')return
 const action={ArrowLeft:'prev',ArrowRight:'next','+':'plus','-':'minus'}[e.key]
 if(action){e.preventDefault();$(action).click()}
}
new ResizeObserver(()=>{if(viewer.open&&photo.naturalWidth)resetView(fitScale())}).observe(stage)
$('download').onclick=guard(async()=>{
 const item=current,blob=fileBlob
 if(item.ink?.length)download(await png(blob,item.ink),item.id+'.png')
 else download(blob,item.id+'.'+extension(blob.type))
})
$('edit').onclick=guard(()=>{
 const blob=fileBlob
 viewer.close()
 return edit(current,blob)
})
$('delete').onclick=guard(async()=>{
 if(!confirm('Delete '+current.id+(account?' from all devices and Google Drive?':' from this browser?')))return
 await commit([],[current.id]);viewer.close();render()
})
async function png(blob,ink=current.ink){
 if(blob.type==='image/png'&&!ink?.length)return blob
 const img=await decode(blob),canvas=document.createElement('canvas')
 canvas.width=img.width;canvas.height=img.height
 canvas.getContext('2d').drawImage(img,0,0)
 overlayInk(canvas,img,ink)
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Image export failed.'))))
}
$('copy').onclick=guard(async()=>{
 check(navigator.clipboard?.write&&window.ClipboardItem,'Clipboard unavailable. Use Download.')
 await navigator.clipboard.write([new ClipboardItem({'image/png':png(fileBlob)})])
 notify('Image copied')
})
function localPoint(e){
 const rect=stage.getBoundingClientRect()
 return {x:e.clientX-rect.left-rect.width/2,y:e.clientY-rect.top-rect.height/2}
}
stage.onwheel=e=>{
 e.preventDefault()
 const p=localPoint(e);zoom(scale*(e.deltaY<0?1.15:1/1.15),p.x,p.y)
}
const points=new Map()
let swipe
function gesture(){
 const [a,b]=points.values()
 return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)}:a
}
stage.onpointerdown=e=>{
 if(savingInk||loadingImage||!photo.naturalWidth)return
 if(mode!=='move'&&e.button===0){startLine(e);return}
 if(mode!=='move')return
 stage.setPointerCapture(e.pointerId)
 points.set(e.pointerId,localPoint(e))
 swipe=points.size===1&&scale<=fitScale()+.0001?localPoint(e):null
}
stage.onpointermove=e=>{
 if(activeLine?.id===e.pointerId){extendLine(e);return}
 if(!points.has(e.pointerId))return
 const before=gesture()
 points.set(e.pointerId,localPoint(e))
 const after=gesture()
 x+=after.x-before.x;y+=after.y-before.y
 if(before.d&&after.d)zoom(scale*after.d/before.d,after.x,after.y)
 else paint()
}
stage.onpointerup=e=>{
 if(activeLine?.id===e.pointerId){extendLine(e);activeLine=null;return}
 points.delete(e.pointerId)
 const p=localPoint(e)
 if(swipe&&Math.abs(p.x-swipe.x)>Math.max(52,Math.abs(p.y-swipe.y)*1.4))view(index+(p.x<swipe.x?1:-1))
 swipe=null
}
stage.onpointercancel=stage.onlostpointercapture=e=>{if(activeLine?.id===e.pointerId)activeLine=null;swipe=null;points.delete(e.pointerId)}
$('removeOne').onclick=guard(async()=>{
 if(!confirm('Remove this local original? It will stay on Drive.'))return
 await evict([current]);viewer.close()
})

const inkCanvas=$('ink')
let mode='move',draft=[],activeLine=null,savingInk=false,loadingImage=false
function setTool(next){
 mode=next;activeLine=null;points.clear();swipe=null
 for(const key of ['move','pen','erase'])$(key+'Tool').setAttribute('aria-pressed',String(mode===key))
 stage.dataset.tool=mode
}
function inkStatus(){
 const dirty=draft.length>0
 $('saveInk').disabled=$('undoInk').disabled=$('resetInk').disabled=!dirty
 $('inkState').textContent=dirty?'Unsaved · leaving clears changes':current?.ink?.length?'Saved on device':'Only Save keeps your writing'
}
function repaintInk(){
 replayInk(inkCanvas,[...(current.ink||[]),...draft],inkCanvas.width,inkCanvas.height)
 inkStatus()
}
function discardInk(){
 activeLine=null;draft=[]
 if(current&&inkCanvas.width)repaintInk()
}
function releaseInk(){
 activeLine=null;draft=[];inkCanvas.width=inkCanvas.height=0;setTool('move')
}
function prepareInk(img){
 releaseInk()
 inkCanvas.width=img.naturalWidth;inkCanvas.height=img.naturalHeight
 repaintInk()
}
function inkPoint(e){
 const rect=inkCanvas.getBoundingClientRect()
 return [Math.round((e.clientX-rect.left)*inkCanvas.width/rect.width*10)/10,
         Math.round((e.clientY-rect.top)*inkCanvas.height/rect.height*10)/10]
}
function startLine(e){
 if(activeLine||!e.isPrimary)return
 const [a,b]=inkPoint(e)
 if(a<0||b<0||a>inkCanvas.width||b>inkCanvas.height)return
 stage.setPointerCapture(e.pointerId)
 const line={color:mode==='erase'?null:$('inkColor').value,width:(mode==='erase'?Math.max(14,+$('inkSize').value*4):+$('inkSize').value)/scale,points:[a,b]}
 activeLine={id:e.pointerId,line}
 draft.push(line)
 strokePart(inkCanvas.getContext('2d'),line,0)
 inkStatus()
}
function extendLine(e){
 const {line}=activeLine,p=line.points,[a,b]=inkPoint(e)
 if(a===p.at(-2)&&b===p.at(-1))return
 p.push(a,b)
 strokePart(inkCanvas.getContext('2d'),line,p.length-2)
}
for(const key of ['move','pen','erase'])$(key+'Tool').onclick=()=>setTool(key)
$('inkColor').oninput=()=>setTool('pen')
$('inkSize').oninput=()=>$('inkWidth').value=$('inkSize').value
$('undoInk').onclick=()=>{activeLine=null;draft.pop();repaintInk()}
$('resetInk').onclick=discardInk
$('saveInk').onclick=guard(async()=>{
 if(savingInk||loadingImage||!draft.length)return
 const item=current,blob=fileBlob,token=ticket
 savingInk=true;activeLine=null;viewer.inert=true
 try{
  const ink=[...(item.ink||[]),...draft]
  const thumb=await thumbnail(blob,ink)
  check(viewer.open&&ticket===token&&rows.some(r=>r.rev===item.rev&&r.id===item.id),'Image changed. Reopen it before saving.')
  await commit([{...item,file:blob,evicted:false,ink,thumb,updated:Date.now()}],[item.id])
  current=rows.find(r=>r.id===item.id)
  draft=[];inkStatus();visible[index]=current
  notify(!account?'Saved on this device':!authorized()?'Saved on device · Reconnect to sync':'Saved on device · Queued for Drive')
 }finally{savingInk=false;viewer.inert=false}
})
window.addEventListener('pagehide',()=>{if(viewer.open&&!savingInk)discardInk()})
