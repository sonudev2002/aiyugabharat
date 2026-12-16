import {mistakeDialog,toggleRevision,wrap} from './mistake.js?v=1';
import * as local from './local-pdfs.js?v=7';
let originalFile;
const logoUrl=new URL('./ayb-logo.webp',import.meta.url).href;
const markOpacity=0.085, markScale=0.58;
let logoBytes;
async function embedLogo(pdf){
  if(!logoBytes){
    const img=new Image();
    img.src=logoUrl;
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.93));
    logoBytes=new Uint8Array(await blob.arrayBuffer());
  }
  return pdf.embedJpg(logoBytes);
}
function watermark(page,logo){
  const {width,height}=page.getSize();
  const side=Math.min(width,height)*markScale;
  page.drawImage(logo,{x:(width-side)/2,y:(height-side)/2,width:side,height:side,opacity:markOpacity});
}
async function newSheet(){
  const {PDFDocument}=await import('./pdf-writer.js');
  const pdf=await PDFDocument.create();
  // Unique bytes keep local history and notes separate even for identical blank pages.
  pdf.setSubject('AYB notebook '+crypto.randomUUID());
  const page=pdf.addPage([595.28,841.89]);
  watermark(page,await embedLogo(pdf));
  const name='AYB Notes '+new Date().toISOString().replace('T',' ').slice(0,19).replaceAll(':','-')+' UTC.pdf';
  return new File([await pdf.save()],name,{type:'application/pdf'});
}
const el=id=>document.getElementById(id);
const viewer=el('viewer'),desk=el('desk'),stack=el('stack'),palette=el('palette');
let pages=[],doc,current=0,busy=false,dirty=false,filename='',zoom=1,active=null,tool='hand',last='pen';
const paths={
 mistake:'M8 4H4v18h16V4h-4M8 2h8v5H8ZM8 11h8M8 15l2 2 5-5',
 typeText:'M4 8V4h16v4M12 4v16M8 20h8',
 picture:'M3 3h18v18H3ZM3 17l6-6 5 5 3-3 4 4M17 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 addPage:'M14 2H5v20h14V7l-5-5ZM14 2v6h5M8 14h8M12 10v8',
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
  if(brushes[id])last=id;
  desk.classList.toggle('typing',id==='typeText');
  el('typeText').setAttribute('aria-pressed',id==='typeText');
  if(id==='typeText')el('notice').textContent='Click the page to type';
  else if(el('notice').textContent==='Click the page to type')el('notice').textContent='';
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
  for(const stroke of page.marks||[])stroke.png?paintInsert(ctx,stroke,g,page):paint(ctx,stroke,g);
}
function geometry(canvas){return {W:canvas.width,H:canvas.height,x:0,y:0,dw:canvas.width,dh:canvas.height}}
function view(page,scale=1){
  const rotation=page.rotation;
  if(page.source)return page.source.getViewport({scale,rotation});
  // Added sheets have a zero-based media box and no source PDF to render.
  const [w,h]=page.size,sideways=rotation%180!==0;
  return {width:(sideways?h:w)*scale,height:(sideways?w:h)*scale,
    convertToPdfPoint(x,y){
      x/=scale;y/=scale;
      switch(rotation){
        case 90:return [y,x];
        case 180:return [w-x,y];
        case 270:return [w-y,h-x];
        default:return [x,h-y];
      }
    }};
}
function canvasFor(v){
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(v.width));canvas.height=Math.max(1,Math.round(v.height));
  return canvas;
}
// Redraw just the visible area directly from PDF at high zoom.
// Sample at twice the screen density, including mobile pinch zoom.
const pixelScale=()=>2*devicePixelRatio*(window.visualViewport?.scale||1);
window.visualViewport?.addEventListener('resize',scheduleDetail);
window.visualViewport?.addEventListener('scroll',scheduleDetail);
let detailTimer;
function clearDetail(page){
  page.detailTask?.cancel();page.detailTask=null;
  page.detail?.remove();page.detail=null;page.tile=null;
}
function scheduleDetail(){
  if(!detailTimer)detailTimer=requestAnimationFrame(()=>{detailTimer=0;nearby.forEach(detail)});
}
async function detail(page){
  if(!page.ink||!page.source)return;
  const rect=page.node.getBoundingClientRect();
  const bounds=desk.getBoundingClientRect();
  const ratio=pixelScale();
  if(page.ink.width>=rect.width*ratio-1){clearDetail(page);return}
  const vv=window.visualViewport;
  const x=vv?.offsetLeft||0,y=vv?.offsetTop||0;
  const l=Math.max(0,Math.floor(Math.max(x,bounds.left)-rect.left));
  const t=Math.max(0,Math.floor(Math.max(y,bounds.top)-rect.top));
  const r=Math.min(rect.width,Math.ceil(Math.min(x+(vv?.width||innerWidth),bounds.right)-rect.left));
  const b=Math.min(rect.height,Math.ceil(Math.min(y+(vv?.height||innerHeight),bounds.bottom)-rect.top));
  if(l>=r||t>=b){clearDetail(page);return}
  const old=page.tile;
  if(old&&old.ratio===ratio&&l>=old.left&&t>=old.top&&r<=old.right&&b<=old.bottom)return;
  // Keep the last finished tile visible while the next one renders.
  if(page.detailTask)return;
  const pad=Math.ceil(180/(vv?.scale||1));
  const left=Math.max(0,l-pad),top=Math.max(0,t-pad);
  const right=Math.min(rect.width,r+pad),bottom=Math.min(rect.height,b+pad);
  const width=right-left,height=bottom-top;
  const dpi=Math.min(ratio,Math.sqrt(14000000/(width*height)),8000/Math.max(width,height));
  if(dpi<=page.ink.width/rect.width){clearDetail(page);return}
  const v=view(page);
  const viewport=view(page,rect.width*dpi/v.width);
  const layer=canvasFor({width:width*dpi,height:height*dpi});
  layer.className='detail';
  Object.assign(layer.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px',pointerEvents:'none'});
  const task=page.source.render({canvasContext:layer.getContext('2d',{alpha:false}),viewport,transform:[1,0,0,rect.height*dpi/viewport.height,-left*dpi,-top*dpi]});
  page.detailTask=task;
  try{
    await task.promise;
    if(task!==page.detailTask||!page.ink)return;
    page.detail?.remove();
    page.detail=layer;page.tile={left,top,right,bottom,ratio};
    scheduleDetail();
    page.ink.before(layer);
  }catch{ /* Keep the full-page view if this tile was cancelled. */ }
  finally{if(page.detailTask===task)page.detailTask=null}
}
function release(page){
  clearDetail(page);
  page.task?.cancel();page.task=null;
  for(const c of page.node.querySelectorAll('canvas')){c.remove();c.width=0}
  page.ink=null;
  page.source?.cleanup();
}
async function draw(page){
  if(page.ink||page.task)return;
  const v=view(page);
  const target=Math.min(4000,Math.sqrt(9000000*Math.max(v.height/v.width,v.width/v.height)),
    Math.max(1200,page.node.clientWidth*pixelScale()*Math.max(1,v.height/v.width)));
  const viewport=view(page,target/Math.max(v.width,v.height));
  const base=canvasFor(viewport);
  base.height=Math.max(1,Math.round(page.node.clientHeight*base.width/page.node.clientWidth));
  if(page.source){
    const task=page.source.render({canvasContext:base.getContext('2d',{alpha:false}),viewport,transform:[base.width/viewport.width,0,0,base.height/viewport.height,0,0]});
    page.task=task;
    try{
      await task.promise;
      if(task!==page.task)return;
      page.node.append(base);
    }catch{
      if(task===page.task)page.node.firstChild.textContent='Unable to render page '+(page.index+1);
      return;
    }finally{if(task===page.task)page.task=null}
  }
  const ink=page.ink=page.source?canvasFor(base):base;
  ink.className='ink';ink.setAttribute('aria-label','Drawing layer '+(page.index+1));
  repaint(ink,page,geometry(ink));
  page.node.append(ink);
  bindInk(page,ink);scheduleDetail();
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
desk.onscroll=()=>{sync();scheduleDetail();recordPosition()};
function jump(i){
  if(!pages[i]||busy)return;
  endStroke();
  desk.focus({preventScroll:true});
  const n=pages[i].node;
  desk.scrollTop=n.offsetTop-Math.max(4,(desk.clientHeight-n.offsetHeight)/2);
  current=i;controls();popup(false);recordPosition();
}
function layout(value,reset=false){
  if(!pages.length)return;
  const anchor=pages[current].node;
  const fraction=reset?0:(desk.scrollTop+desk.clientHeight/2-anchor.offsetTop)/Math.max(1,anchor.offsetHeight);
  const horizontal=(desk.scrollLeft+desk.clientWidth/2)/Math.max(1,desk.scrollWidth);
  zoom=Math.max(.5,Math.min(8,value));
  const width=Math.floor((desk.clientWidth-32)*zoom);
  for(const page of pages){
    const v=view(page);
    if(!page.source){
      const mark=page.node.querySelector('.ayb-mark');
      mark.style.width=100*markScale*Math.min(v.width,v.height)/v.width+'%';
      mark.style.transform='translate(-50%,-50%) rotate('+page.rotation+'deg)';
    }
    page.node.style.width=width+'px';
    page.node.style.height=Math.round(width*v.height/v.width)+'px';
  }
  desk.scrollTop=reset?0:anchor.offsetTop+fraction*anchor.offsetHeight-desk.clientHeight/2;
  desk.scrollLeft=reset?0:horizontal*desk.scrollWidth-desk.clientWidth/2;
  el('fit').textContent=Math.round(100*zoom)+'%';
  el('minus').disabled=zoom<=.5;
  el('plus').disabled=zoom>=8;
  for(const page of nearby){release(page);draw(page)}
  if(draft&&!draft.image)updateDraft();
  sync();recordPosition();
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
function numberPage(page,index){
  page.index=index;page.node.dataset.index=index;
  page.node.setAttribute('aria-label','Page '+(index+1));
  if(page.source)page.node.firstChild.textContent='Page '+(index+1);
  page.ink?.setAttribute('aria-label','Drawing layer '+(index+1));
}
function makePage(index,source,size){
  const node=document.createElement('section');
  node.className='page';
  if(source)node.append(document.createElement('span'));
  else{
    const mark=new Image();
    mark.alt='';mark.className='ayb-mark';mark.src=logoUrl;mark.draggable=false;
    mark.style.opacity=markOpacity;
    node.append(mark);
  }
  const page={source,size,node,rotation:source?.rotate??0,marks:[],future:[]};
  numberPage(page,index);
  return page;
}
const options=el('pageOptions'),count=el('pageCount');
let pageAnchor;
el('addPage').onclick=()=>{
  if(busy||!pages.length)return;
  endStroke();popup(false);
  pageAnchor=pages[current];
  count.value=1;
  el('pageHint').textContent='Same size and orientation as page '+(current+1)+'. Includes a light AYB watermark.';
  el('below').textContent='Below page '+(current+1);
  el('removeBlank').hidden=!!pageAnchor.source;
  options.showModal();
};
el('cancelPage').onclick=()=>options.close();
function refreshPages(start,target){
  options.close();
  for(let i=start;i<pages.length;i++)numberPage(pages[i],i);
  el('total').textContent='/ '+pages.length;
  el('pageNo').max=pages.length;
  el('notice').textContent='';
  current=target;
  layout(zoom,true);
  jump(target);changed();
}
function insertPages(atEnd){
  if(!count.reportValidity()||busy)return;
  const start=atEnd?pages.length:pageAnchor.index+1;
  const {width,height}=view(pageAnchor);
  const added=Array.from({length:count.valueAsNumber},(_,i)=>makePage(start+i,null,[width,height]));
  const fragment=document.createDocumentFragment();
  for(const p of added)fragment.append(p.node);
  stack.insertBefore(fragment,pages[start]?.node??null);
  pages.splice(start,0,...added);
  refreshPages(start,start);
  for(const p of added)observer.observe(p.node);
}
el('below').onclick=()=>insertPages(false);
el('atEnd').onclick=()=>insertPages(true);
el('removeBlank').onclick=()=>{
  if(busy||pageAnchor.source)return;
  if(pageAnchor.marks.length&&!confirm('Remove this added page and its annotations?'))return;
  const index=pageAnchor.index;
  observer.unobserve(pageAnchor.node);nearby.delete(pageAnchor);
  release(pageAnchor);pageAnchor.node.remove();pages.splice(index,1);
  refreshPages(index,Math.min(index,pages.length-1));
};
const remember=el('remember');
try{remember.checked=localStorage.getItem('ayb-remember')!=='off'}catch{}
remember.onchange=()=>{
  try{localStorage.setItem('ayb-remember',remember.checked?'on':'off')}catch{}
};
let session=null,positionTimer,indicatorTimer;
function indicator(message,temporary=false){
  clearTimeout(indicatorTimer);
  el('localStatus').textContent=message;
  if(temporary)indicatorTimer=setTimeout(()=>el('localStatus').textContent='',1800);
}
async function refreshRecent(){
  const section=el('recent'),rows=el('recentRows');
  try{
    const entries=await local.list();
    rows.replaceChildren();
    for(const item of entries.sort((a,b)=>b.time-a.time)){
      const row=document.createElement('div'),open=document.createElement('button');
      const name=document.createElement('strong'),detail=document.createElement('span');
      name.textContent=item.name;
      detail.textContent='Page '+(item.index+1)+' of '+item.count+' · '+Math.round(item.zoom*100)+'% · '+new Date(item.time).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
      open.append(name,detail);
      open.onclick=async()=>{
        if(busy)return;
        try{
          const file=await local.fileFor(item.id);
          if(!file)throw Error();
          await openPDF(file,item.id);
        }catch{el('status').textContent='Saved copy unavailable. Open the original PDF again.';refreshRecent()}
      };
      const remove=document.createElement('button');
      remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+item.name);
      remove.onclick=()=>forget(item);
      row.append(open,remove);rows.append(row);
    }
    section.hidden=!entries.length;
    el('home').classList.toggle('hasRecent',!!entries.length);
  }catch{
    el('status').textContent='Device storage unavailable. Download your changes before closing.';
  }
}
async function forget(item){
  if(busy||!confirm('Delete '+(item?'the saved copy of '+item.name:'all saved PDF copies')+' and local edits from this browser? Original files stay unchanged.'))return;
  try{await local.remove(item?.id);await refreshRecent()}
  catch{el('status').textContent='Unable to remove saved PDFs.'}
}
el('clearAll').onclick=()=>forget();
refreshRecent();

function position(){
  const node=pages[current].node;
  return {index:current,count:pages.length,zoom,top:(desk.scrollTop-node.offsetTop)/node.offsetHeight,
    left:desk.scrollLeft/Math.max(1,desk.scrollWidth-desk.clientWidth)};
}
function recordPosition(){
  if(!session||session.failed)return;
  clearTimeout(positionTimer);
  positionTimer=setTimeout(()=>persist(),250);
}
function changed(){
  dirty=true;
  if(!session||session.failed)return;
  session.changed=true;
  persist();
}
function persist(){
  clearTimeout(positionTimer);
  const s=session;
  if(!s||s.failed)return;
  if(s.pending){s.again=true;return s.pending}
  s.pending=(async()=>{
    try{
      do{
        s.again=false;
        const writing=s.changed||!s.version;
        s.changed=false;
        if(writing)indicator('Saving on device…');
        const meta={id:s.id,name:originalFile.name,time:Date.now(),...position(),
          version:writing?crypto.randomUUID():s.version};
        const edits=writing?structuredClone(pages.map(p=>({source:p.source?.pageNumber,size:p.size,
          rotation:p.rotation,marks:p.marks,future:p.future}))):null;
        s.version=await local.save(meta,s.version,s.version?null:originalFile,edits);
        if(session!==s)return;
        if(writing&&!s.changed){dirty=false;indicator('Saved on this device',true)}
      }while(s.again);
    }catch(error){
      s.failed=true;
      if(session===s)indicator(error?.message==='conflict'?'Saved copy changed in another tab. Download your edits.':'Autosave failed. Download your edits.');
    }
  })().finally(()=>{s.pending=null});
  return s.pending;
}
function flush(){
  if(viewer.hidden)return;
  endStroke();persist();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
window.addEventListener('pagehide',flush);
async function leaveReader(){
  if(busy)return false;
  endStroke();busy=true;viewer.inert=true;
  try{
    await persist();
    if(dirty&&!confirm('Local edits are not saved. Close without downloading them?'))return false;
    closeReader();return true;
  }finally{busy=false;viewer.inert=false}
}

el('newPdf').onclick=()=>openPDF(null,null,true);
async function openPDF(file,recentId,create=false){
  if((!file&&!create)||busy)return;
  busy=true;
  el('newPdf').disabled=el('open').disabled=true;
  const status=el('status');
  status.textContent='Opening PDF…';
  try{
    if(create){
      status.textContent='Creating blank PDF…';
      file=await newSheet();
    }
    const lib=await import('./pdf.min.js');
    lib.GlobalWorkerOptions.workerSrc='./pdf.worker.min.js';
    const bytes=new Uint8Array(await file.arrayBuffer());
    let id,saved,unavailable=false;
    if(recentId||remember.checked){
      try{
        id=recentId||await local.identify(bytes);
        saved=await local.restore(id);
        if(recentId&&!saved)throw Error();
      }catch{
        if(recentId){status.textContent='Cannot read the saved edits. Please try again.';return}
        unavailable=true;id=null;
      }
    }
    doc=await lib.getDocument({data:bytes,wasmUrl:new URL("./wasm/",import.meta.url).href,isEvalSupported:false,useSystemFonts:true}).promise;
    originalFile=file;
    filename=file.name.replace(/\.pdf$/i,'');
    const count=saved?.pages.length??doc.numPages;
    for(let i=0;i<count;i++){
      const state=saved?.pages[i];
      const number=state?state.source:i+1;
      const source=number?await doc.getPage(number):null;
      const page=makePage(i,source,state?.size);
      if(state){
        page.rotation=state.rotation;page.marks=state.marks;page.future=state.future;
      }
      stack.append(page.node);pages.push(page);
      if(i%20===0)status.textContent='Opening page '+(i+1)+' / '+count;
    }
    current=0;dirty=false;
    el('home').hidden=true;viewer.hidden=false;
    el('total').textContent='/ '+count;
    el('pageNo').max=count;
    document.title=filename+' · AYB PDF Reader';
    layout(saved?.zoom??1,true);
    if(saved){
      const node=pages[saved.index].node;
      desk.scrollTop=node.offsetTop+saved.top*node.offsetHeight;
      desk.scrollLeft=saved.left*(desk.scrollWidth-desk.clientWidth);
      sync();
    }
    if(id&&remember.checked){
      session={id,version:saved?.version};
      persist();
      if(saved)indicator('Resumed from this device',true);
    }else indicator(unavailable?'Storage unavailable. Download your edits.':'Autosave off · Download to keep edits');
    for(const page of pages)observer.observe(page.node);
    desk.focus();status.textContent='';
  }catch{
    status.textContent=create?'Unable to create a blank page. Please reload and try again.':'Unable to open this file. Choose a valid, unlocked PDF.';
    closeReader();
  }finally{busy=false;el('newPdf').disabled=el('open').disabled=false}
}
function closeReader(){
  finishInsert(false);notebook.dialog.close();notebook.reset();
  clearTimeout(positionTimer);session=null;indicator('');
  options.close();pageAnchor=null;
  observer.disconnect();nearby.clear();active=null;
  pages.forEach(release);pages=[];stack.replaceChildren();
  doc?.destroy();doc=null;originalFile=null;dirty=false;
  viewer.hidden=true;el('home').hidden=false;
  el('notice').textContent='';
  document.title='AYB PDF Reader';selectTool('hand',false);refreshRecent();
}
el('open').onclick=()=>el('file').click();
el('file').onchange=e=>{openPDF(e.target.files[0]);e.target.value=''};
window.ondragover=e=>{e.preventDefault();el('drop').classList.add('over')};
window.ondragleave=()=>el('drop').classList.remove('over');
window.ondrop=e=>{e.preventDefault();window.ondragleave();if(viewer.hidden)openPDF(e.dataTransfer.files[0])};
el('close').onclick=leaveReader;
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
  layout(zoom);jump(p.index);changed();
};
function historyMove(back){
  if(active||busy)return;
  const p=pages[current],a=back?p.marks:p.future,b=back?p.future:p.marks;
  if(!a.length)return;
  b.push(a.pop());changed();
  if(p.ink)repaint(p.ink,p,geometry(p.ink));
  controls();
}
el('undo').onclick=()=>historyMove(true);
el('redo').onclick=()=>historyMove(false);
function point(e,ink){
  const r=ink.getBoundingClientRect();
  return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
}

// The three corners are transformed by the same rotation and history code as ink.
const decoded=new WeakMap();
function paintInsert(ctx,mark,g,page){
  let img=decoded.get(mark);
  if(!img){
    img=new Image();
    decoded.set(mark,img);
    img.onload=()=>{if(page.ink)repaint(page.ink,page,geometry(page.ink))};
    img.src=mark.png;
  }
  if(!img.naturalWidth)return;
  const [[x,y],[r,s],[u,v]]=mark.points;
  ctx.save();
  ctx.transform((r-x)*g.dw,(s-y)*g.dh,(u-x)*g.dw,(v-y)*g.dh,x*g.dw,y*g.dh);
  ctx.drawImage(img,0,0,1,1);
  ctx.restore();
}
const bar=document.createElement('section');
bar.id='insertBar';bar.hidden=true;
bar.innerHTML=`<span id="insertHint"></span>
<div><input type="color" aria-label="Text color" value="#14253c">
<label for="insertSize">Size</label><input type="range" id="insertSize" min="1" max="100">
<button id="discard">Cancel</button><button id="place">Place</button></div>`;
viewer.append(bar);
const field=document.createElement('textarea'),tint=bar.querySelector('input'),size=el('insertSize');
field.id='inlineText';field.setAttribute('aria-label','Type on PDF');field.maxLength=4000;
const notebook=mistakeDialog(photo=>beginInsert(pages[current],photo));
el('mistake').onclick=()=>{endStroke();popup(false);notebook.open()};
const preview=new Image();
preview.id='placement';preview.alt='Move preview';preview.draggable=false;
const picker=document.createElement('input');
picker.type='file';picker.accept='image/png,image/jpeg,image/webp,image/gif';
let draft;
function positionDraft(x,y){
  const d=draft;
  d.x=Math.min(1-d.w,Math.max(0,x));
  d.y=Math.min(1-d.h,Math.max(0,y));
  Object.assign(preview.style,{left:d.x*100+'%',top:d.y*100+'%',width:d.w*100+'%',height:d.h*100+'%'});
}
function updateDraft(){
  const d=draft,v=view(d.page);
  if(d.image){
    const ratio=d.aspect*v.width/v.height;
    d.w=Math.min(size.value/100,1/ratio);d.h=d.w*ratio;
    el('place').disabled=false;
    positionDraft(d.x,d.y);
    return;
  }
  const font=Number(size.value);
  const node=d.page.node;
  d.x=Math.min(d.anchorX,Math.max(0,1-font/v.width));
  d.y=Math.min(d.anchorY,Math.max(0,1-font*1.3/v.height));
  Object.assign(field.style,{left:d.x*100+'%',top:d.y*100+'%',width:(1-d.x)*100+'%',
    color:tint.value,fontSize:font*node.clientWidth/v.width+'px',height:'1px'});
  const available=Math.floor((1-d.y)*node.clientHeight);
  field.style.height=Math.min(field.scrollHeight+2,available)+'px';
  const overflow=field.scrollHeight>available+1;
  el('place').disabled=overflow||!field.value.trim();
  el('insertHint').textContent=overflow?'Text extends past the page. Reduce the size or shorten it.':'Ctrl + Enter to finish · Esc to cancel';
  bar.classList.toggle('above',field.getBoundingClientRect().top>innerHeight*.55);
}
function renderText(d){
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  const v=view(d.page),font=Number(size.value),scale=80/font;
  ctx.font='80px Arial';
  const lines=wrap(ctx,field.value,(1-d.x)*v.width*scale);
  const w=Math.ceil(Math.max(1,...lines.map(l=>ctx.measureText(l).width)))+3,h=lines.length*104;
  const k=Math.min(1,4096/w,4096/h);
  c.width=Math.ceil(w*k);c.height=Math.ceil(h*k);
  ctx.scale(k,k);ctx.font='80px Arial';ctx.fillStyle=tint.value;
  lines.forEach((line,i)=>ctx.fillText(line,0,80+i*104));
  d.png=c.toDataURL();d.w=Math.min(1-d.x,w/scale/v.width);d.h=Math.min(1-d.y,h/scale/v.height);
}
function beginInsert(page,photo,text='',anchor){
  if(busy||draft||!pages.includes(page))return;
  endStroke();popup(false);el('notice').textContent='';
  const r=page.node.getBoundingClientRect(),b=desk.getBoundingClientRect();
  const [x,y]=anchor||[Math.max(0,(b.left-r.left)/r.width)+.08,Math.max(0,(b.top-r.top)/r.height)+.08];
  draft={page,image:!!photo,x,y,anchorX:x,anchorY:y,...photo};
  tint.hidden=!!photo;field.value=text;
  size.min=photo?2:6;size.max=photo?100:72;size.value=photo?(photo.card?84:40):16;
  if(photo){
    page.node.append(preview);preview.src=photo.png;
    el('insertHint').textContent='Drag the preview or tap the page to position it.';
  }else page.node.append(field);
  bar.hidden=false;bar.classList.remove('above');
  viewer.classList.add('placing');el('dock').inert=true;
  updateDraft();
  (photo?size:field).focus({preventScroll:true});
  if(!photo)field.setSelectionRange(text.length,text.length);
}
function finishInsert(place){
  if(!draft)return;
  if(place&&el('place').disabled)return;
  if(place&&!draft.image)renderText(draft);
  const {page,x,y,w,h,png,image,card,aspect}=draft;
  if(place&&card)notebook.reset();
  field.remove();
  if(place&&!el('place').disabled){
    page.marks.push({kind:card?'mistake':image?'image':'text',...(card?{card,aspect}:{}),png,points:[[x,y],[x+w,y],[x,y+h]]});
    page.future=[];current=page.index;changed();controls();
    if(page.ink)repaint(page.ink,page,geometry(page.ink));
  }
  if(!image||card)selectTool('hand',false);
  draft=null;preview.remove();preview.removeAttribute('src');bar.hidden=true;
  el('dock').inert=false;viewer.classList.remove('placing');field.value='';
}
function movePreview(e){
  const [x,y]=point(e,draft.page.node);
  positionDraft(x-draft.dx,y-draft.dy);
  if(e.clientY>innerHeight-bar.offsetHeight-24)bar.classList.add('above');
  else if(e.clientY<bar.offsetHeight+24)bar.classList.remove('above');
}
preview.onpointerdown=e=>{
  preview.setPointerCapture(e.pointerId);
  const [x,y]=point(e,draft.page.node);
  draft.dx=x-draft.x;draft.dy=y-draft.y;
};
preview.onpointermove=e=>{if(preview.hasPointerCapture(e.pointerId))movePreview(e)};
field.oninput=tint.oninput=size.oninput=updateDraft;
el('place').onclick=()=>finishInsert(true);
el('discard').onclick=()=>finishInsert(false);
el('typeText').onclick=()=>{endStroke();selectTool(tool==='typeText'?'hand':'typeText',false)};
el('picture').onclick=()=>picker.click();
picker.onchange=()=>{if(picker.files.length)loadPhoto(picker.files[0]);picker.value=''};
async function loadPhoto(file){
  const page=pages[current];
  try{
    const bitmap=await createImageBitmap(file);
    const c=document.createElement('canvas'),scale=Math.min(1,4096/Math.max(bitmap.width,bitmap.height));
    c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
    c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
    beginInsert(page,{png:c.toDataURL(),aspect:c.height/c.width});
  }catch{el('notice').textContent='Cannot open this image. Try PNG or JPEG.'}
}
document.addEventListener('paste',e=>{
  if(viewer.hidden||busy||draft||notebook.dialog.open||options.open||e.target.closest('input,textarea,[contenteditable]'))return;
  const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
  const text=e.clipboardData.getData('text/plain');
  if(file||text.trim()){
    e.preventDefault();
    if(file)loadPhoto(file);else beginInsert(pages[current],null,text);
  }
});

function bindInk(page,ink){
  const g=geometry(ink);
  let tap;
  ink.addEventListener('click',e=>{
    if(!tap||draft||busy||tool!=='hand'||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>5)return;
    tap=null;
    if(toggleRevision(page.marks,point(e,ink))){
      current=page.index;changed();controls();repaint(ink,page,g);
    }
  });
  ink.onpointerdown=e=>{
    tap=null;
    if(busy||active||e.button!==0)return;
    if(draft&&!draft.image){
      e.preventDefault();
      if(!field.value.trim())finishInsert(false);
      else finishInsert(true);
      return;
    }
    if(!draft&&tool==='typeText'){
      e.preventDefault();
      beginInsert(page,null,'',point(e,ink));return;
    }
    if(draft){
      draft.page=page;page.node.append(preview);updateDraft();
      draft.dx=draft.dy=0;movePreview(e);return;
    }
    if(tool==='hand')tap={x:e.clientX,y:e.clientY};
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
    page.marks.push(stroke);page.future=[];changed();
    repaint(page.ink,page,geometry(page.ink));controls();
  }else sync();
  if(!nearby.has(page))release(page);
}
document.addEventListener('keydown',e=>{
  if(notebook.dialog.open||e.isComposing)return;
  if(draft){
    if(e.key==='Escape')finishInsert(false);
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finishInsert(true)}
    return;
  }
  if(viewer.hidden||busy||options.open||e.target===el('pageNo'))return;
  if(e.key==='Escape'){popup(false);if(tool==='typeText')selectTool('hand',false)}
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
  const edited=pages.filter(p=>!p.source||p.marks.length||p.rotation!==p.source.rotate);
  if(!edited.length)return originalFile;
  const {PDFDocument,degrees}=await import('./pdf-writer.js');
  const {appendInk}=await import("./vector-ink.js?v=6");
  const output=await PDFDocument.load(await originalFile.arrayBuffer(),{updateMetadata:false});
  const logo=edited.some(p=>!p.source)?await embedLogo(output):null;
  for(const p of edited){
    el('notice').textContent='Saving page '+(p.index+1)+' / '+pages.length;
    const page=p.source?output.getPage(p.index):output.insertPage(p.index,p.size);
    if(!p.source)watermark(page,logo);
    if(p.rotation!==(p.source?.rotate??0))page.setRotation(degrees(p.rotation));
    if(!p.marks.length)continue;
    await appendInk(page,p.marks,view(p),p.source?.view??[0,0,...p.size]);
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

import {setup} from './install.js?v=4';
setup(async file=>{
  if(busy){el('notice').textContent='Finish the current operation, then open the PDF again.';return}
  if(doc&&!(await leaveReader()))return;
  await openPDF(file);
});

