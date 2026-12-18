const viewer=$('viewer'),stage=$('stage'),photo=$('photo')
let index,current,fileBlob,scale=1,x=0,y=0,ticket=0
function paint(){
 const limit=(offset,extent)=>Math.sign(offset)*Math.min(Math.abs(offset),Math.max(0,extent/2))
 x=limit(x,photo.naturalWidth*scale-stage.clientWidth)
 y=limit(y,photo.naturalHeight*scale-stage.clientHeight)
 photo.style.transform='translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+scale+')'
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
 const token=++ticket
 index=(i+visible.length)%visible.length
 const item=visible[index],blob=await availableOriginal(item)
 check(blob,'Image unavailable. Reload the gallery.')
 const img=await decode(blob)
 if(token!==ticket)return
 current=item;fileBlob=blob
 $('removeOne').hidden=!account||!item.asset||item.evicted;$('delete').textContent=account?'Delete from all devices':'Delete'
 URL.revokeObjectURL(photo.src)
 photo.onload=()=>resetView(fitScale())
 photo.src=URL.createObjectURL(blob);photo.alt=item.id
 $('caption').textContent=[item.id,sourceLabel(item.source),format(item.date)].filter(Boolean).join(' · ')+' · '+img.width+' × '+img.height
 if(!viewer.open)viewer.showModal()
})
viewer.onclose=()=>{ticket++;URL.revokeObjectURL(photo.src);photo.removeAttribute('src');points.clear();fileBlob=null}
$('prev').onclick=()=>view(index-1)
$('next').onclick=()=>view(index+1)
$('plus').onclick=()=>zoom(scale*1.3)
$('minus').onclick=()=>zoom(scale/1.3)
$('actual').onclick=()=>resetView(1)
$('fit').onclick=()=>resetView(fitScale())
viewer.onkeydown=e=>{
 const action={ArrowLeft:'prev',ArrowRight:'next','+':'plus','-':'minus'}[e.key]
 if(action){e.preventDefault();$(action).click()}
}
new ResizeObserver(()=>{if(viewer.open&&photo.naturalWidth)resetView(fitScale())}).observe(stage)
$('download').onclick=()=>download(fileBlob,current.id+'.'+(fileBlob.type==='image/jpeg'?'jpg':fileBlob.type.split('/')[1]))
$('edit').onclick=guard(()=>{
 const blob=fileBlob
 viewer.close()
 return edit(current,blob)
})
$('delete').onclick=guard(async()=>{
 if(!confirm('Delete '+current.id+(account?' from all devices and Google Drive?':' from this browser?')))return
 await commit([],[current.id]);viewer.close();render()
})
async function png(blob){
 if(blob.type==='image/png')return blob
 const img=await decode(blob),canvas=document.createElement('canvas')
 canvas.width=img.width;canvas.height=img.height
 canvas.getContext('2d').drawImage(img,0,0)
 return new Promise(resolve=>canvas.toBlob(resolve))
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
 stage.setPointerCapture(e.pointerId)
 points.set(e.pointerId,localPoint(e))
 swipe=points.size===1&&scale<=fitScale()+.0001?localPoint(e):null
}
stage.onpointermove=e=>{
 if(!points.has(e.pointerId))return
 const before=gesture()
 points.set(e.pointerId,localPoint(e))
 const after=gesture()
 x+=after.x-before.x;y+=after.y-before.y
 if(before.d&&after.d)zoom(scale*after.d/before.d,after.x,after.y)
 else paint()
}
stage.onpointerup=e=>{
 points.delete(e.pointerId)
 const p=localPoint(e)
 if(swipe&&Math.abs(p.x-swipe.x)>Math.max(52,Math.abs(p.y-swipe.y)*1.4))view(index+(p.x<swipe.x?1:-1))
 swipe=null
}
stage.onpointercancel=e=>{swipe=null;points.delete(e.pointerId)}
$('removeOne').onclick=guard(async()=>{
 if(!confirm('Remove this local original? It will stay on Drive.'))return
 await evict([current]);viewer.close()
})

