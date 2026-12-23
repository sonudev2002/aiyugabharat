const viewer=$('viewer'),stage=$('stage'),photo=$('photo')
let index,current,fileBlob,scale=1,x=0,y=0,ticket=0
function paint(){
 photo.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+scale+')'
 $('scale').textContent=Math.round(scale*100)+'%'
 repaintInk()
}
function frame(){
 const side=viewer.dataset.dock==='right'
 const right=side?$('tools').offsetWidth+16:8
 const top=$('viewBar').offsetHeight+16,bottom=side?8:$('tools').offsetHeight+16
 const b=bounds(photo.naturalWidth,photo.naturalHeight,allLines())
 return {b,dx:(8-right)/2,dy:(top-bottom)/2,
 fit:Math.min(1,Math.max(1,stage.clientWidth-8-right)/b.w,Math.max(1,stage.clientHeight-top-bottom)/b.h)}
}
function fitScale(){return frame().fit}
function resetView(value){
 const {b,dx,dy,fit}=frame()
 scale=value||fit
 x=dx-(b.left+(b.w-photo.naturalWidth)/2)*scale
 y=dy-(b.top+(b.h-photo.naturalHeight)/2)*scale
 paint()
}
function zoom(value,cx=0,cy=0){
 const next=Math.min(16,Math.max(Math.min(.05,fitScale()),value))
 x=cx+(x-cx)*next/scale;y=cy+(y-cy)*next/scale
 scale=next;paint()
}
const view=guard(async i=>{
 if(savingInk)return
 const token=++ticket
 hidePanels()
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
 photo.onload=()=>{if(photo.naturalWidth)resetView()}
 photo.src=URL.createObjectURL(blob);photo.alt=item.id
 $('caption').textContent=[item.id,sourceLabel(item.source),format(item.date)].filter(Boolean).join(' · ')+' · '+img.width+' × '+img.height
 $('caption').title=$('caption').textContent
 if(!viewer.open)viewer.showModal()
 }finally{if(token===ticket)loadingImage=false}
})
viewer.oncancel=e=>{if(savingInk||hidePanels())e.preventDefault()}
viewer.onclose=()=>{ticket++;hidePanels();releaseInk();URL.revokeObjectURL(photo.src);photo.removeAttribute('src');points.clear();fileBlob=null;render()}
$('prev').onclick=()=>view(index-1)
$('next').onclick=()=>view(index+1)
$('plus').onclick=()=>zoom(scale*1.3)
$('minus').onclick=()=>zoom(scale/1.3)
$('actual').onclick=()=>resetView(1)
$('fit').onclick=()=>resetView()
viewer.onkeydown=e=>{
 if(e.target.tagName==='INPUT')return
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
  e.preventDefault();$(e.shiftKey?'redoInk':'undoInk').click();return
 }
 const action={ArrowLeft:'prev',ArrowRight:'next','+':'plus','-':'minus'}[e.key]
 if(action){e.preventDefault();$(action).click()}
}
new ResizeObserver(()=>{if(viewer.open&&photo.naturalWidth)resetView()}).observe(stage)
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
 compose(canvas,img,ink)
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
 if(hidePanels()||savingInk||loadingImage||!photo.naturalWidth)return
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
let redo=[]
function allLines(){
 const clear=draft.lastIndexOf(null)
 return clear<0?[...(current?.ink||[]),...draft]:draft.slice(clear+1)
}
function inkStatus(){
 const dirty=draft.length>0
 $('saveInk').disabled=$('undoInk').disabled=$('resetInk').disabled=!dirty
 $('redoInk').disabled=!redo.length
 $('clearInk').disabled=!allLines().some(line=>line.color)
 $('inkState').textContent=dirty?'Unsaved':''
}
function repaintInk(){
 if(!viewer.open||!photo.naturalWidth)return
 const w=stage.clientWidth,h=stage.clientHeight
 if(!w||!h)return
 const ratio=Math.min(devicePixelRatio||1,2)
 if(inkCanvas.width!==Math.round(w*ratio))inkCanvas.width=Math.round(w*ratio)
 if(inkCanvas.height!==Math.round(h*ratio))inkCanvas.height=Math.round(h*ratio)
 const ctx=inkCanvas.getContext('2d')
 ctx.resetTransform();ctx.clearRect(0,0,inkCanvas.width,inkCanvas.height)
 ctx.scale(inkCanvas.width/w,inkCanvas.height/h)
 ctx.translate(w/2+x,h/2+y);ctx.scale(scale,scale)
 ctx.translate(-photo.naturalWidth/2,-photo.naturalHeight/2)
 drawLines(ctx,allLines());inkStatus()
}
function discardInk(){
 activeLine=null;draft=[];redo=[]
 if(current&&viewer.open)repaintInk()
}
function releaseInk(){
 activeLine=null;draft=[];redo=[];inkCanvas.width=inkCanvas.height=0;setTool('move')
}
function prepareInk(){releaseInk();inkStatus()}
function inkPoint(e){
 const p=localPoint(e)
 return [Math.round(((p.x-x)/scale+photo.naturalWidth/2)*10)/10,
         Math.round(((p.y-y)/scale+photo.naturalHeight/2)*10)/10]
}
function startLine(e){
 if(activeLine||!e.isPrimary)return
 const [a,b]=inkPoint(e)
 redo=[]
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
$('inkColor').oninput=()=>{setTool('pen');showColor()}
$('inkSize').oninput=()=>$('inkWidth').value=$('inkSize').value
$('undoInk').onclick=()=>{activeLine=null;redo.push(draft.pop());repaintInk()}
$('resetInk').onclick=discardInk
$('saveInk').onclick=guard(async()=>{
 if(savingInk||loadingImage||!draft.length)return
 const item=current,blob=fileBlob,token=ticket
 savingInk=true;activeLine=null;viewer.inert=true
 try{
  const ink=allLines()
  const thumb=await thumbnail(blob,ink)
  check(viewer.open&&ticket===token&&rows.some(r=>r.rev===item.rev&&r.id===item.id),'Image changed. Reopen it before saving.')
  await commit([{...item,file:blob,evicted:false,ink,thumb,updated:Date.now()}],[item.id])
  current=rows.find(r=>r.id===item.id)
  draft=[];redo=[];inkStatus();visible[index]=current
  notify(!account?'Saved on this device':!authorized()?'Saved on device · Reconnect to sync':'Saved on device · Queued for Drive')
 }finally{savingInk=false;viewer.inert=false}
})
window.addEventListener('pagehide',()=>{if(viewer.open&&!savingInk)discardInk()})

$('redoInk').onclick=()=>{activeLine=null;draft.push(redo.pop());repaintInk()}
$('clearInk').onclick=()=>{
 activeLine=null;redo=[];draft.push(null);repaintInk()
 notify('All writing cleared · Undo or Save')
}
function hidePanels(except){
 let closed=false
 for(const [panel,btn] of [['imageMenu','moreImage'],['brushPanel','brush']]){
  if(panel!==except&&!$(panel).hidden){
   $(panel).hidden=true;$(btn).setAttribute('aria-expanded','false');closed=true
  }
 }
 return closed
}
function togglePanel(id,button){
 hidePanels(id)
 $(id).hidden=!$(id).hidden
 $(button).setAttribute('aria-expanded',String(!$(id).hidden))
}
$('moreImage').onclick=()=>togglePanel('imageMenu','moreImage')
$('brush').onclick=()=>togglePanel('brushPanel','brush')
viewer.addEventListener('click',e=>{
 if(!e.target.closest('#brushPanel,#moreImage,#brush'))hidePanels()
})
function dock(value){
 viewer.dataset.dock=value
 const side=value==='right',label='Move toolbar to '+(side?'bottom':'right')
 $('position').title=label
 $('position').setAttribute('aria-label',label)
 $('position').querySelector('path').setAttribute('d','M3 4h18v16H3z'+(side?'M3 15h18':'M15 4v16'))
 if(viewer.open&&photo.naturalWidth)resetView()
}
$('position').onclick=()=>{
 dock(viewer.dataset.dock==='right'?'bottom':'right')
 localStorage.aybRevisionDock=viewer.dataset.dock
}
dock(localStorage.aybRevisionDock==='bottom'?'bottom':'right')
function showColor(){
 const c=$('inkColor').value
 $('brush').style.setProperty('--pen',c)
 for(const button of $('palette').children)button.setAttribute('aria-pressed',String(button.dataset.hex===c))
}
for(const [name,hex] of Object.entries({Red:'#e53935',Blue:'#1666ed',Green:'#07805e',Gold:'#ffb300',Purple:'#8c39dc',Black:'#12151a',White:'#ffffff'})){
 const b=document.createElement('button')
 b.title=name;b.setAttribute('aria-label',name);b.dataset.hex=hex;b.style.background=hex
 b.onclick=()=>{$('inkColor').value=hex;$('inkColor').oninput();hidePanels()}
 $('palette').append(b)
}
showColor()
