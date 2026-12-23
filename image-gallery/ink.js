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
// The original image is the coordinate system. Strokes may extend beyond its edges.
function bounds(w,h,lines){
 let left=0,top=0,right=w,bottom=h
 for(const {points:p,width,color} of lines||[]){
  if(!color)continue
  for(let i=0;i<p.length;i+=2){
   left=Math.min(left,p[i]-width/2);top=Math.min(top,p[i+1]-width/2)
   right=Math.max(right,p[i]+width/2);bottom=Math.max(bottom,p[i+1]+width/2)
  }
 }
 left=Math.floor(left);top=Math.floor(top)
 return {left,top,w:Math.ceil(right)-left,h:Math.ceil(bottom)-top}
}
function drawLines(ctx,lines){
 for(const line of lines||[])for(let i=0;i<line.points.length;i+=2)strokePart(ctx,line,i)
}
function compose(canvas,img,lines,limit=Infinity){
 const b=bounds(img.naturalWidth,img.naturalHeight,lines)
 const ratio=Math.min(1,limit/Math.max(b.w,b.h))
 const w=Math.max(1,Math.round(b.w*ratio)),h=Math.max(1,Math.round(b.h*ratio))
 check(w*h<=64000000&&Math.max(w,h)<=32767,'Writing extends too far for an image export. Use ZIP backup.')
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d')
 if(b.w>img.naturalWidth||b.h>img.naturalHeight){ctx.fillStyle='#edf2f5';ctx.fillRect(0,0,w,h)}
 ctx.save();ctx.scale(w/b.w,h/b.h);ctx.translate(-b.left,-b.top);ctx.drawImage(img,0,0);ctx.restore()
 if(!lines?.length)return
 const layer=document.createElement('canvas')
 layer.width=w;layer.height=h
 const pen=layer.getContext('2d')
 pen.scale(w/b.w,h/b.h);pen.translate(-b.left,-b.top);drawLines(pen,lines)
 ctx.drawImage(layer,0,0)
}
function validInk(lines){
 return lines==null||Array.isArray(lines)&&lines.every(s=>s&&
  (s.color===null||/^#[a-f0-9]{6}$/i.test(s.color))&&Number.isFinite(s.width)&&s.width>0&&
  Array.isArray(s.points)&&s.points.length>=2&&s.points.length%2===0&&s.points.every(Number.isFinite))
}
