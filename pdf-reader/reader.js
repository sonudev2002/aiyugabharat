let originalFile;
const el=id=>document.getElementById(id);
const viewer=el('viewer'),desk=el('desk'),stack=el('stack'),palette=el('palette');
let pages=[],doc,current=0,busy=false,dirty=false,filename='',zoom=1,active=null,tool='hand',last='pen';
const paths={
 position:'M3 4h18v16H3ZM3 15h18',
 close:'M5 5l14 14M19 5 5 19',prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',
 minus:'M5 12h14',plus:'M5 12h14M12 5v14',
 turn:'M5 9a8 8 0 1 1 1 9M5 3v6h6M10 10h5v6h-5Z',
 hand:'M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7q0 7-7 7-3 0-5-3l-4-6q-1-3 2-2l2 2',
 pen:'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1 1-5ZM14 6l4 4M4 16l4 4',
 marker:'M4 15 16 3l5 5L9 20ZM6 17l-3 3h5M11 8l5 5M13 21h8',
 eraser:'M9 20 3 14 14 3l7 7-10 10H9Zm-2-10 7 7M10 20h11',
 undo:'M9 5 3 11l6 6M4 11h10q7 0 7 8',redo:'M15 5l6 6-6 6M20 11H10q-7 0-7 8',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4'
};
for(const b of viewer.querySelectorAll('button[title]')){
  b.setAttribute('aria-label',b.title);
  if(paths[b.id])b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[b.id]+'"/></svg>';
}
const shades=[
 ['Gray','ffffff','c5cbd3','818994','444a53','121318'],
 ['Red','ffc6cb','ff858e','f34250','cf1838','860929'],
 ['Gold','fff8a3','ffec52','ffc122','f08b09','a35303'],
 ['Green','b4f7ce','63d99a','18b864','008549','005135'],
 ['Blue','bedcff','7db8ff','3485fc','195acd','0e3282']
];
const brushes={
 pen:{sizes:[1,2,3,5,8],index:1,color:'#195acd'},
 marker:{sizes:[8,12,18,25,34],index:2,color:'#ffec52'},
 eraser:{sizes:[5,10,18,30,48],index:2,color:'#cbd1da'}
};
function popup(open){
  palette.hidden=!open;
  el('style').setAttribute('aria-expanded',open);
  if(!open)return;
  palette.style.setProperty('--anchorY',Math.max(180,Math.min(innerHeight-180,el('style').getBoundingClientRect().top+18))+'px');
  const x=el('style').getBoundingClientRect().left+18;
  palette.style.setProperty('--anchor',Math.max(135,Math.min(innerWidth-135,x))+'px');
  const brush=brushes[last];
  el('brushTitle').textContent=el(last).title+' · Size';
  el('sizes').replaceChildren();
  brush.sizes.forEach((n,i)=>{
    const b=document.createElement('button');
    b.title='Size '+(i+1);
    b.setAttribute('aria-label',b.title);
    b.setAttribute('aria-pressed',i===brush.index);
    b.innerHTML='<span style="height:'+(1+2*i)+'px"></span>';
    b.onclick=()=>{brush.index=i;popup(last!=='eraser')};
    el('sizes').append(b);
  });
  el('colors').hidden=last==='eraser';
  el('colors').replaceChildren();
  for(let i=0;i<5;i++)for(const family of shades){
    const color='#'+family[i+1],b=document.createElement('button');
    b.title=family[0]+' shade '+(i+1);
    b.setAttribute('aria-label',b.title);
    b.style.setProperty('--swatch',color);
    b.setAttribute('aria-pressed',brush.color===color);
    b.onclick=()=>{brush.color=color;selectTool(last,false)};
    el('colors').append(b);
  }
}
function selectTool(id,open){
  tool=id;
  if(tool!=='hand')last=id;
  desk.classList.toggle('pan',tool==='hand');
  for(const name of ['hand',...Object.keys(brushes)])el(name).setAttribute('aria-pressed',name===tool);
  el('style').firstChild.style.background=brushes[last].color;
  popup(open);
}
for(const id of ['hand',...Object.keys(brushes)])el(id).onclick=()=>selectTool(id,id!=='hand'&&(tool!==id||palette.hidden));
el('style').onclick=()=>selectTool(last,palette.hidden);
el('dismiss').onclick=()=>popup(false);
selectTool('hand',false);

function paint(ctx,stroke,g){
  const {points,kind,color,weight}=stroke;
  ctx.save();
  ctx.globalCompositeOperation=kind==='eraser'?'destination-out':'source-over';
  ctx.globalAlpha=kind==='marker'?.38:1;
  ctx.lineCap=ctx.lineJoin='round';
  ctx.strokeStyle=color;
  ctx.lineWidth=weight*Math.max(g.dw,g.dh);
  ctx.beginPath();
  for(const [x,y] of points)ctx.lineTo(g.x+x*g.dw,g.y+y*g.dh);
  if(points.length===1)ctx.lineTo(g.x+points[0][0]*g.dw+.01,g.y+points[0][1]*g.dh);
  ctx.stroke();
  ctx.restore();
}
function repaint(canvas,page,g){
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,g.W,g.H);
  for(const stroke of page.marks||[])paint(ctx,stroke,g);
}
function geometry(canvas){return {W:canvas.width,H:canvas.height,x:0,y:0,dw:canvas.width,dh:canvas.height}}
function view(page,scale=1){return page.source.getViewport({scale,rotation:page.rotation})}
function canvasFor(v){
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(v.width));canvas.height=Math.max(1,Math.round(v.height));
  return canvas;
}
// Redraw just the visible area directly from PDF at high zoom.
let detailTimer;
function clearDetail(page){
  page.detailTask?.cancel();page.detailTask=null;
  page.detail?.remove();page.detail=null;
}
function scheduleDetail(){
  clearTimeout(detailTimer);
  detailTimer=setTimeout(()=>nearby.forEach(detail),85);
}
async function detail(page){
  if(!page.ink)return;
  const rect=page.node.getBoundingClientRect();
  const bounds=desk.getBoundingClientRect();
  const ratio=Math.max(1.5,devicePixelRatio);
  if(page.ink.width>=rect.width*ratio-1)return;
  const left=Math.max(0,Math.floor(bounds.left-rect.left)-48);
  const top=Math.max(0,Math.floor(bounds.top-rect.top)-48);
  const width=Math.min(rect.width-left,Math.ceil(bounds.right-rect.left)-left+48);
  const height=Math.min(rect.height-top,Math.ceil(bounds.bottom-rect.top)-top+48);
  if(width<=0||height<=0){clearDetail(page);return}
  const dpi=Math.min(ratio,Math.sqrt(14000000/(width*height)),8000/Math.max(width,height));
  const v=view(page);
  const viewport=view(page,rect.width*dpi/v.width);
  const layer=canvasFor({width:width*dpi,height:height*dpi});
  layer.className='detail';
  Object.assign(layer.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px',pointerEvents:'none'});
  page.detailTask?.cancel();
  const task=page.source.render({canvasContext:layer.getContext('2d'),viewport,transform:[1,0,0,1,-left*dpi,-top*dpi]});
  page.detailTask=task;
  try{
    await task.promise;
    if(task!==page.detailTask||!page.ink)return;
    page.detail?.remove();
    page.detail=layer;
    page.ink.before(layer);
  }catch{ /* Keep the full-page view if this tile was cancelled. */ }
  finally{if(page.detailTask===task)page.detailTask=null}
}
function release(page){
  clearDetail(page);
  page.task?.cancel();page.task=null;
  for(const c of page.node.querySelectorAll('canvas')){c.remove();c.width=0}
  page.ink=null;
  page.source.cleanup();
}
async function draw(page){
  if(page.ink||page.task)return;
  const v=view(page);
  const target=Math.min(4000,Math.sqrt(8400000*Math.max(v.height/v.width,v.width/v.height)),
    Math.max(1200,page.node.clientWidth*Math.max(1.5,devicePixelRatio)*Math.max(1,v.height/v.width)));
  const viewport=view(page,target/Math.max(v.width,v.height));
  const base=canvasFor(viewport);
  const task=page.source.render({canvasContext:base.getContext('2d'),viewport});
  page.task=task;
  try{
    await task.promise;
    if(task!==page.task)return;
    const ink=page.ink=canvasFor(viewport);
    ink.className='ink';ink.setAttribute('aria-label','Drawing layer '+(page.index+1));
    repaint(ink,page,geometry(ink));
    page.node.append(base,ink);
    bindInk(page,ink);scheduleDetail();
  }catch(e){
    if(task===page.task)page.node.firstChild.textContent='Unable to render page '+(page.index+1);
  }finally{if(task===page.task)page.task=null}
}
const nearby=new Set();
const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
    const page=pages[Number(entry.target.dataset.index)];
    if(page?.node!==entry.target)continue;
    if(entry.isIntersecting){nearby.add(page);draw(page)}
    else{nearby.delete(page);if(active?.page!==page)release(page)}
  }
},{root:desk,rootMargin:'650px 0px'});
function controls(){
  if(!pages.length)return;
  const page=pages[current];
  if(document.activeElement!==el('pageNo'))el('pageNo').value=current+1;
  el('prev').disabled=current===0;
  el('next').disabled=current===pages.length-1;
  el('undo').disabled=!page.marks.length;
  el('redo').disabled=!page.future.length;
}
function sync(){
  if(!pages.length||active)return;
  const center=desk.scrollTop+desk.clientHeight*.5;
  let lo=0,hi=pages.length-1;
  while(lo<hi){
    const mid=(lo+hi)>>1,node=pages[mid].node;
    if(node.offsetTop+node.offsetHeight+6<center)lo=mid+1;else hi=mid;
  }
  if(desk.scrollTop<2)lo=0;
  else if(desk.scrollTop+desk.clientHeight>=desk.scrollHeight-2)lo=pages.length-1;
  current=lo;controls();
}
desk.onscroll=()=>{sync();scheduleDetail()};
function jump(i){
  if(!pages[i]||busy)return;
  endStroke();
  desk.focus({preventScroll:true});
  const n=pages[i].node;
  desk.scrollTop=n.offsetTop-Math.max(4,(desk.clientHeight-n.offsetHeight)/2);
  current=i;controls();popup(false);
}
function layout(value,reset=false){
  if(!pages.length)return;
  const anchor=pages[current].node;
  const fraction=reset?0:(desk.scrollTop+desk.clientHeight/2-anchor.offsetTop)/Math.max(1,anchor.offsetHeight);
  const horizontal=(desk.scrollLeft+desk.clientWidth/2)/Math.max(1,desk.scrollWidth);
  zoom=Math.max(.5,Math.min(4,value));
  const width=Math.floor(Math.min(1360,desk.clientWidth-32)*zoom);
  for(const page of pages){
    const v=view(page);
    page.node.style.width=width+'px';
    page.node.style.height=Math.round(width*v.height/v.width)+'px';
  }
  desk.scrollTop=reset?0:anchor.offsetTop+fraction*anchor.offsetHeight-desk.clientHeight/2;
  desk.scrollLeft=reset?0:horizontal*desk.scrollWidth-desk.clientWidth/2;
  el('fit').textContent=Math.round(100*zoom)+'%';
  el('minus').disabled=zoom<=.5;
  el('plus').disabled=zoom>=4;
  for(const page of nearby){release(page);draw(page)}
  sync();
}
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(!busy){endStroke();layout(zoom);popup(false)}},150)});
function dock(right){
  viewer.classList.toggle('right',right);
  const b=el('position');
  b.title=right?'Move toolbar to bottom':'Move toolbar to right';
  b.setAttribute('aria-label',b.title);
  b.querySelector('path').setAttribute('d',right?paths.position:'M3 4h18v16H3ZM15 4v16');
  popup(false);
  if(!viewer.hidden)layout(zoom);
}
try{dock(localStorage.getItem('ayb-reader-dock')!=='bottom')}catch{dock(true)}
el('position').onclick=()=>{
  const right=!viewer.classList.contains('right');
  dock(right);
  try{localStorage.setItem('ayb-reader-dock',right?'right':'bottom')}catch{}
};
async function openPDF(file){
  if(!file||busy)return;
  busy=true;
  el('open').disabled=true;
  const status=el('status');
  status.textContent='Opening PDF…';
  try{
    const lib=await import('./pdf.min.js');
    lib.GlobalWorkerOptions.workerSrc='./pdf.worker.min.js';
    doc=await lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise;
    originalFile=file;
    filename=file.name.replace(/\.pdf$/i,'');
    for(let i=0;i<doc.numPages;i++){
      const source=await doc.getPage(i+1);
      const node=document.createElement('section');
      node.className='page';node.dataset.index=i;
      node.setAttribute('aria-label','Page '+(i+1));
      const label=document.createElement('span');label.textContent='Page '+(i+1);
      node.append(label);stack.append(node);
      pages.push({source,index:i,node,rotation:source.rotate,marks:[],future:[]});
      if(i%20===0)status.textContent='Opening page '+(i+1)+' / '+doc.numPages;
    }
    current=0;dirty=false;
    el('home').hidden=true;viewer.hidden=false;
    el('total').textContent='/ '+doc.numPages;
    el('pageNo').max=doc.numPages;
    document.title=filename+' · AYB PDF Reader';
    layout(1,true);
    for(const page of pages)observer.observe(page.node);
    desk.focus();status.textContent='';
  }catch{
    status.textContent='Unable to open this file. Choose a valid, unlocked PDF.';
    closeReader();
  }finally{busy=false;el('open').disabled=false}
}
function closeReader(){
  observer.disconnect();nearby.clear();active=null;
  pages.forEach(release);pages=[];stack.replaceChildren();
  doc?.destroy();doc=null;originalFile=null;dirty=false;
  viewer.hidden=true;el('home').hidden=false;
  el('notice').textContent='';
  document.title='AYB PDF Reader';selectTool('hand',false);
}
el('open').onclick=()=>el('file').click();
el('file').onchange=e=>{openPDF(e.target.files[0]);e.target.value=''};
window.ondragover=e=>{e.preventDefault();el('drop').classList.add('over')};
window.ondragleave=()=>el('drop').classList.remove('over');
window.ondrop=e=>{e.preventDefault();window.ondragleave();if(viewer.hidden)openPDF(e.dataTransfer.files[0])};
el('close').onclick=()=>{if(!busy&&(!dirty||confirm('Close without downloading your edits?')))closeReader()};
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}};
el('prev').onclick=()=>jump(current-1);
el('next').onclick=()=>jump(current+1);
el('pageNo').onchange=e=>{
  const i=e.target.valueAsNumber-1;
  if(pages[i])jump(i);else e.target.value=current+1;
};
el('pageNo').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
el('minus').onclick=()=>layout(zoom-.25);
el('plus').onclick=()=>layout(zoom+.25);
el('fit').onclick=()=>layout(1);
el('turn').onclick=()=>{
  endStroke();
  const p=pages[current];
  p.rotation=(p.rotation+90)%360;
  for(const s of [...p.marks,...p.future])s.points=s.points.map(([x,y])=>[1-y,x]);
  dirty=true;layout(zoom);jump(p.index);
};
function historyMove(back){
  if(active||busy)return;
  const p=pages[current],a=back?p.marks:p.future,b=back?p.future:p.marks;
  if(!a.length)return;
  b.push(a.pop());dirty=true;
  if(p.ink)repaint(p.ink,p,geometry(p.ink));
  controls();
}
el('undo').onclick=()=>historyMove(true);
el('redo').onclick=()=>historyMove(false);
function point(e,ink){
  const r=ink.getBoundingClientRect();
  return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
}
function bindInk(page,ink){
  const g=geometry(ink);
  ink.onpointerdown=e=>{
    if(busy||active||e.button!==0)return;
    popup(false);el('notice').textContent='';
    if(tool==='hand'&&e.pointerType==='touch')return;
    ink.setPointerCapture(e.pointerId);
    active={id:e.pointerId,page,x:e.clientX+desk.scrollLeft,y:e.clientY+desk.scrollTop};
    if(tool==='hand')return;
    current=page.index;controls();
    const brush=brushes[tool];
    active.stroke={kind:tool,color:brush.color,weight:brush.sizes[brush.index]/1000,points:[point(e,ink)]};
    paint(ink.getContext('2d'),active.stroke,g);
  };
  ink.onpointermove=e=>{
    if(active?.id!==e.pointerId)return;
    if(!active.stroke){desk.scrollTo(active.x-e.clientX,active.y-e.clientY);return}
    active.stroke.points.push(point(e,ink));
    const a=active;
    if(!a.frame)a.frame=requestAnimationFrame(()=>{
      if(a!==active)return;
      a.frame=0;repaint(ink,page,g);paint(ink.getContext('2d'),a.stroke,g);
    });
  };
  ink.onpointerup=ink.onpointercancel=ink.onlostpointercapture=endStroke;
}
function endStroke(e){
  if(!active||(e&&e.pointerId!==active.id))return;
  const {page,stroke}=active;active=null;
  if(stroke){
    if(e?.type==='pointerup')stroke.points.push(point(e,page.ink));
    page.marks.push(stroke);page.future=[];dirty=true;
    repaint(page.ink,page,geometry(page.ink));controls();
  }else sync();
  if(!nearby.has(page))release(page);
}
document.addEventListener('keydown',e=>{
  if(viewer.hidden||busy||e.target===el('pageNo'))return;
  if(e.key==='Escape')popup(false);
  if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
    e.preventDefault();historyMove(e.key.toLowerCase()==='z'&&!e.shiftKey);
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(current+(e.key==='ArrowRight'?1:-1))}
  if(['PageDown','PageUp','ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();desk.scrollBy(0,(e.key.startsWith('Page')?desk.clientHeight*.9:65)*(e.key.endsWith('Up')?-1:1));
  }
});
// Keep the original content streams. Convert screen coordinates through the
// rotated PDF viewport, including any non-zero crop box offset.
async function annotatedPDF(){
  const edited=pages.filter(p=>p.marks.length||p.rotation!==p.source.rotate);
  if(!edited.length)return originalFile;
  const {PDFDocument,degrees,rgb,LineCapStyle}=await import('./pdf-writer.js');
  const output=await PDFDocument.load(await originalFile.arrayBuffer(),{updateMetadata:false});
  for(const p of edited){
    el('notice').textContent='Saving page '+(p.index+1)+' / '+pages.length;
    const page=output.getPage(p.index);
    if(p.rotation!==p.source.rotate)page.setRotation(degrees(p.rotation));
    if(!p.marks.length)continue;
    const v=view(p);
    const [x0,y0,x1,y1]=p.source.view;
    const w=x1-x0,h=y1-y0;
    const point=([x,y])=>v.convertToPdfPoint(x*v.width,y*v.height);
    if(p.marks.some(stroke=>stroke.kind==='eraser')){
      // Composite partial erasures on transparent ink only, never the source page.
      const scale=3600/Math.max(w,h);
      const layer=canvasFor({width:w*scale,height:h*scale});
      const marks=p.marks.map(stroke=>({...stroke,points:stroke.points.map(pt=>{
        const [x,y]=point(pt);return [(x-x0)/w,(y1-y)/h];
      })}));
      repaint(layer,{marks},geometry(layer));
      const png=await new Promise(resolve=>layer.toBlob(resolve,'image/png'));
      layer.width=0;
      const image=await output.embedPng(await png.arrayBuffer());
      page.drawImage(image,{x:x0,y:y0,width:w,height:h});
      continue;
    }
    for(const stroke of p.marks){
      const pts=stroke.points.map(point);
      if(pts.length===1)pts.push([pts[0][0]+.01,pts[0][1]]);
      const path=pts.map(([x,y],i)=>(i?'L':'M')+x.toFixed(4)+' '+(-y).toFixed(4)).join(' ');
      const channels=stroke.color.slice(1).match(/../g).map(c=>parseInt(c,16)/255);
      page.drawSvgPath(path,{x:0,y:0,borderColor:rgb(...channels),borderOpacity:stroke.kind==='marker'?0.38:1,
        borderWidth:stroke.weight*Math.max(w,h),borderLineCap:LineCapStyle.Round});
    }
  }
  return new Blob([await output.save({updateFieldAppearances:false})],{type:'application/pdf'});
}
el('save').onclick=async()=>{
  if(busy)return;
  endStroke();popup(false);busy=true;el('dock').inert=true;
  try{
    const pdf=await annotatedPDF();
    const link=document.createElement('a');
    link.download=filename+' annotated.pdf';
    link.href=URL.createObjectURL(pdf);document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);dirty=false;
    el('notice').textContent='PDF ready. Check your downloads.';
    setTimeout(()=>{if(!busy)el('notice').textContent=''},4000);
  }catch{el('notice').textContent='Export failed. Your marks are still open.'}
  finally{busy=false;el('dock').inert=false}
};

import {setup} from './install.js?v=5';
setup(async file=>{
  if(busy){el('notice').textContent='Finish the current operation, then open the PDF again.';return}
  if(doc){
    if(dirty&&!confirm('Open another PDF and discard unsaved annotations?'))return;
    closeReader();
  }
  await openPDF(file);
});
