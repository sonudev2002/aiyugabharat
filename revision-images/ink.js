// Paths use original image coordinates. Erasure only touches this transparent layer.
function strokePart(ctx,line,i){
 const p=line.points
 ctx.globalCompositeOperation=line.color?'source-over':'destination-out'
 ctx.strokeStyle=ctx.fillStyle=line.color||'#000000'
 ctx.lineCap='round'
 ctx.lineWidth=line.width
 ctx.beginPath()
 if(!i){
  ctx.arc(p[0],p[1],line.width/2,0,Math.PI*2)
  ctx.fill()
 }else{
  ctx.moveTo(p[i-2],p[i-1]);ctx.lineTo(p[i],p[i+1]);ctx.stroke()
 }
}
function replayInk(canvas,lines,w,h){
 const ctx=canvas.getContext('2d')
 check(ctx,'Drawing unavailable on this device.')
 ctx.clearRect(0,0,canvas.width,canvas.height)
 ctx.save()
 ctx.scale(canvas.width/w,canvas.height/h)
 for(const line of lines){
  for(let i=0;i<line.points.length;i+=2)strokePart(ctx,line,i)
 }
 ctx.restore()
}
function overlayInk(canvas,img,lines){
 if(!lines?.length)return
 const layer=document.createElement('canvas')
 layer.width=canvas.width;layer.height=canvas.height
 replayInk(layer,lines,img.naturalWidth,img.naturalHeight)
 canvas.getContext('2d').drawImage(layer,0,0)
}
function validInk(lines){
 return lines==null||Array.isArray(lines)&&lines.every(s=>s&&
  (s.color===null||/^#[a-f0-9]{6}$/i.test(s.color))&&Number.isFinite(s.width)&&s.width>0&&
  Array.isArray(s.points)&&s.points.length>=2&&s.points.length%2===0&&s.points.every(Number.isFinite))
}
