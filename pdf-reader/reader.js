import {mistakeDialog,toggleRevision,wrap,renderCard} from './mistake.js?v=3';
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
  if(el('insertBar')&&!draft){
    if(id==='typeText')configureBar('ready');else bar.hidden=true;
  }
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
  for(const mark of page.marks){
    if(mark===draft?.original)continue;
    const stroke=gesture?.mark===mark&&gesture.next?gesture.next:mark;
    if(stroke.png)paintInsert(ctx,stroke,g,page);else paint(ctx,stroke,g);
  }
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
  el('undo').disabled=!page.marks.length&&!page.edits?.length;
  el('redo').disabled=!page.future.length&&!page.redos?.length;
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
desk.onscroll=()=>{
  if(selected&&!gesture){
    const r=frame.getBoundingClientRect();
    if(r.bottom<0||r.top>desk.clientHeight||r.right<0||r.left>desk.clientWidth)clearFrame();
  }
  if(selected||editingText())positionEditor();
  sync();scheduleDetail();recordPosition()};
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
  if(selected)positionEditor();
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
          rotation:p.rotation,marks:savedMarks(p),future:draft?.snapshot&&draft.page===p?[]:p.future}))):null;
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
  endStroke();saveTyping();persist();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()});
window.addEventListener('pagehide',flush);
async function leaveReader(){
  if(busy)return false;
  if(draft&&!draft.image){
    if(el('place').disabled&&field.value.trim())return false;
    finishInsert(!!field.value.trim());
  }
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
  clearFrame();finishInsert(false);notebook.dialog.close();notebook.reset();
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
  for(const s of new Set([...p.marks,...p.future,...[...p.edits||[],...p.redos||[]].map(e=>e.mark)]))s.points=s.points.map(([x,y])=>[1-y,x]);
  layout(zoom);jump(p.index);changed();
};
function historyMove(back){
  if(active||busy)return;
  const p=pages[current],a=back?p.marks:p.future,b=back?p.future:p.marks;
  clearFrame();
  const edits=p.edits??=[],redos=p.redos??=[];
  const stack=back?edits:redos,other=back?redos:edits;
  if(stack.at(-1)?.depth===p.marks.length){
    const entry=stack.pop();
    if(entry.deleted){
      if(back)p.marks.splice(entry.index,0,entry.mark);
      else p.marks.splice(entry.index,1);
      other.push({...entry,depth:p.marks.length});
    }else{
      other.push({...entry,mark:p.marks[entry.index]});
      p.marks[entry.index]=entry.mark;
    }
  }else if(a.length)b.push(a.pop());
  else return;
  changed();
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
<label id="scaleLabel" for="insertSize">Size</label><input type="range" id="insertSize" min="2" max="100">
<button id="discard">Cancel</button><button id="place">Place</button></div>`;
viewer.append(bar);
const field=document.createElement('textarea'),tint=bar.querySelector('input'),size=el('insertSize'),fontSize=el('fontSize');
field.id='inlineText';field.setAttribute('aria-label','Type on PDF');field.maxLength=4000;
let defaultFont=16;
try{
  const n=Number(localStorage.getItem('ayb-text-size'));
  if(Number.isInteger(n)&&n>=6&&n<=72)defaultFont=n;
}catch{}
fontSize.value=defaultFont;
function configureBar(mode){
  const photo=mode==='photo';
  tint.hidden=photo;
  bar.hidden=!photo;bar.classList.remove('above');
  if(mode==='ready')fontSize.value=defaultFont;
}
function textSize(){return draft?.font||defaultFont}
fontSize.oninput=()=>{
  if(!fontSize.value||!fontSize.validity.valid)return;
  defaultFont=Number(fontSize.value);
  try{localStorage.setItem('ayb-text-size',String(defaultFont))}catch{}
  if(selected?.mark.text){
    const {page,mark}=selected;
    beginInsert(page,null,mark.text,mark.points[0],mark);
    fontSize.value=defaultFont;fontSize.focus({preventScroll:true});
  }
  if(editingText()){draft.font=defaultFont;updateDraft();queueText()}
};
fontSize.onblur=()=>{fontSize.value=draft?.font||defaultFont};
fontSize.onkeydown=e=>{
  if(e.key==='Enter'){
    e.preventDefault();e.stopPropagation();
    (draft?field:desk).focus({preventScroll:true});
  }
};
const actions=document.createElement('section');
actions.id='objectActions';actions.hidden=true;
actions.innerHTML=`<button id="editObject"></button>
<label>W <input id="objW" aria-label="Width as percent of page" type="number" min="0.1" max="100" step="0.1">%</label>
<label>H <input id="objH" aria-label="Height as percent of page" type="number" min="0.1" max="100" step="0.1">%</label>
<button id="copyObject">Copy</button><button id="pasteObject">Paste</button><button id="deleteObject">Delete</button>
<button id="hideObject"  aria-label="Close edit menu">Close</button>`;
viewer.append(actions);
actions.prepend(tint);
tint.hidden=true;
const pencil=document.createElement('button');
pencil.id='editPencil';pencil.hidden=true;
pencil.title='Edit selected item';
pencil.setAttribute('aria-label',pencil.title);
pencil.setAttribute('aria-controls','objectActions');
pencil.setAttribute('aria-expanded','false');
pencil.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1 1-5ZM14 6l4 4"/></svg>';
viewer.append(pencil);
function closeMenu(){
  actions.hidden=true;
  pencil.setAttribute('aria-expanded','false');
}
function positionEditor(){
  if(!frame.isConnected||(!selected&&!editingText())||gesture){
    pencil.hidden=true;closeMenu();return;
  }
  const r=frame.getBoundingClientRect(),v=desk.getBoundingClientRect();
  const off=r.bottom<v.top||r.top>v.bottom||r.right<v.left||r.left>v.right;
  pencil.hidden=off;
  if(off){closeMenu();return}
  const x=clamp(r.right-34,v.left+4,v.right-42);
  const y=clamp(r.top>=v.top+45?r.top-42:r.bottom+12,v.top+4,v.bottom-40);
  pencil.style.left=x+'px';pencil.style.top=y+'px';
  if(actions.hidden)return;
  const w=actions.offsetWidth,h=actions.offsetHeight;
  actions.style.left=clamp(x+32-w,v.left+4,v.right-w-5)+'px';
  actions.style.top=clamp(y+38+h<=v.bottom?y+38:y-h-5,v.top+4,v.bottom-h-5)+'px';
}
pencil.onclick=()=>{
  if(!actions.hidden){closeMenu();return}
  actions.hidden=false;pencil.setAttribute('aria-expanded','true');positionEditor();
};
document.addEventListener('pointerdown',e=>{
  if(!actions.hidden&&!actions.contains(e.target)&&!pencil.contains(e.target))closeMenu();
},true);

function showActions(page,mark){
  const isText=!!mark.text||editingText();
  actions.classList.toggle('textMode',!!isText);
  tint.hidden=!isText;el('editObject').hidden=!!isText;
  el('copyObject').disabled=!!editingText()&&el('place').disabled;
  el('pasteObject').disabled=!copied;
  if(mark.text){fontSize.value=mark.font;tint.value=mark.color}
  if(isText){
    positionEditor();
    return;
  }
  el('editObject').textContent=mark.card?'Edit form':'Replace image';
  const b=bounds(mark);
  el('objW').value=(100*b.w).toFixed(1);el('objH').value=(100*b.h).toFixed(1);
  positionEditor();
}
function fitCard(page,mark){
  const [[a,b],[r,s],[u,v]]=mark.points,viewport=view(page);
  const len=(x,y)=>Math.hypot((x-a)*viewport.width,(y-b)*viewport.height);
  return {...mark,...renderCard(mark.card,len(u,v)/len(r,s))};
}
function applyObject(target,next){
  const {page,mark}=target;
  if(!pages.includes(page)||!page.marks.includes(mark)||busy)return;
  if(next.card)next=fitCard(page,next);
  replaceObject(page,mark,next);selectObject(page,next);
}
for(const id of ['objW','objH']){
  const input=el(id);
  input.onchange=()=>{
    if(!selected)return;
    const {page,mark}=selected,b=bounds(mark);
    if(!input.value||!input.validity.valid){showActions(page,mark);return}
    const w=id==='objW'?input.value/100:b.w,h=id==='objH'?input.value/100:b.h;
    const x=Math.min(1-w,b.x),y=Math.min(1-h,b.y);
    applyObject(selected,{...mark,points:mark.points.map(([a,c])=>[x+(a-b.x)*w/b.w,y+(c-b.y)*h/b.h])});
  };
  input.onkeydown=e=>{if(e.key==='Enter')input.blur()};
}
el('hideObject').onclick=()=>{closeMenu();pencil.focus({preventScroll:true})};
const replacement=document.createElement('input');
replacement.type='file';replacement.accept='image/png,image/jpeg,image/webp,image/gif';
el('editObject').onclick=()=>{
  if(!selected)return;
  const target=selected;closeMenu();
  if(target.mark.card){
    notebook.open(target.mark.card,photo=>applyObject(target,{...target.mark,...photo}));
  }else{
    replacement.onchange=()=>{if(replacement.files.length)loadPhoto(replacement.files[0],target);replacement.value=''};
    replacement.click();
  }
};
const notebook=mistakeDialog(photo=>beginInsert(pages[current],photo));

el('mistake').onclick=()=>{endStroke();popup(false);notebook.open()};
const preview=new Image();
preview.id='placement';preview.alt='Move preview';preview.draggable=false;
const picker=document.createElement('input');
picker.type='file';picker.accept='image/png,image/jpeg,image/webp,image/gif';
let draft;
// Object coordinates use the same normalized page space as pen strokes.
const frame=document.createElement('div');
frame.id='objectFrame';
let selected=null,gesture=null;
// Keep an editable copy in this tab. The clipboard carries only a reference
// plus ordinary text, never executable or trusted object data from elsewhere.
let copied=null;
const objectType='application/x-ayb-reader-object';
function editingText(){return draft&&!draft.image}
function copyObject(event){
  const entry=editingText()?(!el('place').disabled&&{page:draft.page,mark:textMark(draft)}):selected;
  if(!entry)return;
  const {page,mark}=entry,v=view(page);
  copied={mark:structuredClone(mark),id:crypto.randomUUID(),width:v.width,height:v.height};
  if(event){
    event.preventDefault();
    event.clipboardData.setData('text/plain',mark.text||(mark.card?
      [mark.card.subject,mark.card.topic,mark.card.kind,mark.card.date,mark.card.mistake,mark.card.cause].join('\n'):'PDF image'));
    event.clipboardData.setData(objectType,copied.id);
  }
  el('pasteObject').disabled=false;el('pasteHere').hidden=false;
  indicator('Copied · Paste on any page',true);
}
function pasteObject(){
  if(!copied||busy||gesture||draft?.image||notebook.dialog.open||options.open)return;
  if(editingText())finishInsert(!!field.value.trim());
  if(draft)return;
  const page=pages[current],v=view(page),mark=structuredClone(copied.mark);
  const b=bounds(mark),r=page.node.getBoundingClientRect(),viewport=desk.getBoundingClientRect();
  const k=Math.min(1,v.width/(b.w*copied.width),v.height/(b.h*copied.height));
  const sx=k*copied.width/v.width,sy=k*copied.height/v.height;
  const base=selected?.page===page?bounds(selected.mark):b;
  function offset(pos,extent,start,px){
    const max=Math.max(0,1-extent);
    const candidate=pos+18/px;
    if(candidate>max||candidate<start)return clamp(Math.max(start,0)+12/px,0,max);
    return candidate;
  }
  const x=offset(base.x,b.w*sx,(viewport.left-r.left)/r.width,r.width);
  const y=offset(base.y,b.h*sy,(viewport.top-r.top)/r.height,r.height);
  mark.points=mark.points.map(([a,c])=>[x+(a-b.x)*sx,y+(c-b.y)*sy]);
  if(mark.text){
    const vertical=mark.points[1][0]===mark.points[0][0];
    mark.boxWidth=Math.min(1,(mark.boxWidth|| (vertical?b.h:b.w))*(vertical?sy:sx));
  }
  selectTool('hand',false);clearFrame();
  page.marks.push(mark);page.future=[];page.redos=[];changed();redraw(page);
  selectObject(page,mark);desk.focus({preventScroll:true});
}
function deleteObject(){
  if(gesture||busy)return;
  let entry=selected;
  if(editingText()){
    entry=draft.original?{page:draft.page,mark:draft.original}:null;
    if(!entry&&field.value.trim()&&!el('place').disabled){
      const page=draft.page;finishInsert(true);entry={page,mark:page.marks.at(-1)};
    }else{draft.modified=false;finishInsert(false)}
  }
  if(entry)removeMark(entry);
}
function removeMark(entry){
  const {page,mark}=entry,index=page.marks.indexOf(mark);
  if(index<0)return;
  rememberEdit(page,mark);
  const edit=page.edits.at(-1);
  edit.deleted=true;edit.depth--;
  page.marks.splice(index,1);current=page.index;
  clearFrame();changed();redraw(page);controls();desk.focus({preventScroll:true});
}
el('copyObject').onclick=()=>copyObject();
el('pasteObject').onclick=el('pasteHere').onclick=pasteObject;
el('deleteObject').onclick=deleteObject;
document.addEventListener('copy',e=>{
  if(viewer.hidden||busy||notebook.dialog.open||options.open)return;
  if(e.target===field){
    if(field.selectionStart!==field.selectionEnd)return;
  }else if(e.target.closest('input,textarea,select,[contenteditable]'))return;
  if(selected||editingText())copyObject(e);
});

// Work in text-local coordinates so width stays parallel to the baseline.
function dragText(e,dir){
  if(gesture||busy||e.button!==0)return;
  e.preventDefault();e.stopPropagation();
  if(selected?.mark.text){
    const {page,mark}=selected;
    beginInsert(page,null,mark.text,mark.points[0],mark);
  }
  if(!editingText())return;
  const d=draft,node=d.page.node,axis=textAxes(d),start=point(e,node);
  const x=d.x,y=d.y,w=d.lineWidth,turn=d.turn;
  const min=Math.min(w,Math.max(2*textSize()/axis.width,48/(turn%2?node.clientHeight:node.clientWidth)));
  const height=field.offsetHeight/(turn%2?node.clientWidth:node.clientHeight);
  const left=['w','n','e','s'][turn];
  gesture={page:d.page};node.setPointerCapture(e.pointerId);
  function move(ev){
    if(ev.pointerId!==e.pointerId)return;
    const p=point(ev,node),a=p[0]-start[0],b=p[1]-start[1];
    const [dx,dy]=[[a,b],[b,-a],[-a,-b],[-b,a]][turn];
    let u=x,v=y;
    if(dir==='move'){
      u=clamp(x+dx,0,1-w);v=clamp(y+dy,0,Math.max(0,1-height));
    }else if(dir===left){
      u=clamp(x+dx,0,x+w-min);d.boxWidth=x+w-u;
    }else d.boxWidth=clamp(w+dx,min,1-x);
    [d.anchorX,d.anchorY]=axis.toPage(u,v);
    updateDraft();queueText();
  }
  function end(ev){
    if(ev.pointerId!==e.pointerId)return;
    gesture=null;node.removeEventListener('pointermove',move);
    for(const t of ['pointerup','pointercancel','lostpointercapture'])node.removeEventListener(t,end);
    positionEditor();field.focus({preventScroll:true});
  }
  node.addEventListener('pointermove',move);
  for(const t of ['pointerup','pointercancel','lostpointercapture'])node.addEventListener(t,end);
}

const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
function bounds(mark){
  const xs=mark.points.map(p=>p[0]),ys=mark.points.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}
function objectAt(page,[x,y]){
  return page.marks.findLast(m=>{
    if(!m.png)return false;
    const b=bounds(m);
    return x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
  });
}
function clearFrame(){
  selected=null;frame.remove();pencil.hidden=true;closeMenu();
  if(!editingText()&&document.activeElement!==fontSize)fontSize.value=defaultFont;
}
function showFrame(page,b,text=false){
  if(frame.parentNode!==page.node)page.node.append(frame);
  Object.assign(frame.style,{left:b.x*100+'%',top:b.y*100+'%',width:b.w*100+'%',height:b.h*100+'%'});
  frame.classList.toggle('textBox',text);
  const vertical=draft?draft.turn%2:selected?.mark.points[0][0]===selected?.mark.points[1][0];
  for(const grip of frame.children){
    const dir=grip.dataset.dir;
    grip.hidden=text?!['move',...(vertical?['n','s']:['w','e'])].includes(dir):dir==='move';
    if(dir==='move'){
      grip.style.left=vertical?(b.x*page.node.clientWidth>18?'-13px':'calc(100% + 13px)'):'50%';
      grip.style.top=vertical?'50%':(b.y*page.node.clientHeight>18?'-13px':'calc(100% + 13px)');
    }
  }
}
function selectObject(page,mark){
  selected={page,mark};current=page.index;controls();
  const b=bounds(mark);
  if(mark.text&&mark.boxWidth){
    const [[x,y],[u,v]]=mark.points;
    if(x===u){b.h=Math.min(mark.boxWidth,v>y?1-y:y);b.y=v>y?y:y-b.h}
    else{b.w=Math.min(mark.boxWidth,u>x?1-x:x);b.x=u>x?x:x-b.w}
  }
  showFrame(page,b,!!mark.text);showActions(page,mark);
}
function redraw(page){
  if(page.ink)repaint(page.ink,page,geometry(page.ink));
}
function rememberEdit(page,old){
  const edits=page.edits??=[];
  edits.push({index:page.marks.indexOf(old),depth:page.marks.length,mark:old});
  if(edits.length>40)edits.shift();
  page.future=[];page.redos=[];
}
function replaceObject(page,old,next){
  rememberEdit(page,old);
  page.marks[page.marks.indexOf(old)]=next;
  current=page.index;changed();controls();redraw(page);
}
function startGesture(e,page,mark,dir){
  if(gesture||busy||e.button!==0)return;
  e.preventDefault();e.stopPropagation();
  const target=e.currentTarget;
  target.setPointerCapture(e.pointerId);
  const start=point(e,page.node),b=mark?bounds(mark):{...draft};
  let moved=false,next=mark;
  gesture={page,mark};positionEditor();
  function move(ev){
    if(ev.pointerId!==e.pointerId)return;
    if(!moved&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<3)return;
    moved=true;
    const [x,y]=point(ev,page.node),dx=x-start[0],dy=y-start[1];
    const mw=Math.min(b.w,36/page.node.clientWidth),mh=Math.min(b.h,30/page.node.clientHeight);
    let left=b.x,top=b.y,right=left+b.w,bottom=top+b.h;
    if(dir==='move'){
      left=clamp(left+dx,0,1-b.w);top=clamp(top+dy,0,1-b.h);
      right=left+b.w;bottom=top+b.h;
    }else{
      if(dir.includes('w'))left=clamp(left+dx,0,right-mw);
      if(dir.includes('e'))right=clamp(right+dx,left+mw,1);
      if(dir.includes('n'))top=clamp(top+dy,0,bottom-mh);
      if(dir.includes('s'))bottom=clamp(bottom+dy,top+mh,1);
    }
    const w=right-left,h=bottom-top;
    if(!mark){
      Object.assign(draft,{w,h});size.value=w*100;positionDraft(left,top);return;
    }
    next={...mark,points:mark.points.map(([u,v])=>[left+(u-b.x)*w/b.w,top+(v-b.y)*h/b.h])};
    showFrame(page,bounds(next),!!mark.text);
    if(decoded.has(mark))decoded.set(next,decoded.get(mark));
    gesture.next=next;redraw(page);
  }
  function end(ev){
    if(ev.pointerId!==e.pointerId)return;
    for(const type of ['pointerup','pointercancel','lostpointercapture'])target.removeEventListener(type,end);
    target.removeEventListener('pointermove',move);
    gesture=null;
    if(!mark){
      if(draft?.card&&dir!=='move'){
        const v=view(page);
        Object.assign(draft,renderCard(draft.card,draft.h*v.height/(draft.w*v.width)));
        preview.src=draft.png;
      }
      return;
    }
    if(ev.type!=='pointerup'){selectObject(page,mark);redraw(page);return}
    if(moved){
      if(next.card&&dir!=='move')next=fitCard(page,next);
      replaceObject(page,mark,next);selectObject(page,next);return;
    }
    positionEditor();
    if(dir!=='move')return;
    if(mark.text){
      beginInsert(page,null,mark.text,mark.points[0],mark);
    }else if(mark.card){
      const copy=[mark];
      if(toggleRevision(copy,start)){
        replaceObject(page,mark,copy[0]);selectObject(page,copy[0]);
      }
    }
  }
  target.addEventListener('pointermove',move);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])target.addEventListener(type,end);
}
for(const dir of ['nw','n','ne','w','e','sw','s','se','move']){
  const grip=document.createElement('i');
  grip.dataset.dir=dir;
  grip.title=dir==='move'?'Move text':'Drag to resize';
  if(dir!=='move')Object.assign(grip.style,{left:dir.includes('w')?'0':dir.includes('e')?'100%':'50%',
    top:dir.includes('n')?'0':dir.includes('s')?'100%':'50%',cursor:dir+'-resize'});
  grip.onpointerdown=e=>editingText()||selected?.mark.text?dragText(e,dir):startGesture(e,selected?.page||draft.page,selected?.mark,dir);
  frame.append(grip);
}

// Keep the original local text axes, including when a page is rotated after typing.
function textAxes(d){
  const v=view(d.page),turn=d.turn||0;
  const [originX,originY]=[d.anchorX,d.anchorY];
  const [x,y]=[[originX,originY],[originY,1-originX],[1-originX,1-originY],[1-originY,originX]][turn];
  return {x,y,width:turn%2?v.height:v.width,height:turn%2?v.width:v.height,
    toPage:(a,b)=>[[a,b],[1-b,a],[1-a,1-b],[b,1-a]][turn]};
}
function textMark(d){
  renderText(d);
  const {toPage}=textAxes(d),{x,y,w,h}=d;
  return {kind:'text',boxWidth:d.lineWidth,text:field.value,font:textSize(),color:tint.value,png:d.png,
    points:[toPage(x,y),toPage(x+w,y),toPage(x,y+h)]};
}
let typingTimer;
function queueText(){
  if(!draft||draft.image||(field.value.trim()&&el('place').disabled))return;
  draft.modified=true;
  dirty=true;clearTimeout(typingTimer);
  typingTimer=setTimeout(saveTyping,300);
}
function saveTyping(){
  clearTimeout(typingTimer);
  if(!draft||draft.image||!draft.modified||(field.value.trim()&&el('place').disabled))return;
  draft.snapshot=field.value.trim()?textMark(draft):null;changed();
}
function savedMarks(p){
  if(!draft||draft.page!==p||draft.snapshot===undefined)return p.marks;
  if(!draft.snapshot)return p.marks.filter(m=>m!==draft.original);
  return draft.original?p.marks.map(m=>m===draft.original?draft.snapshot:m):[...p.marks,draft.snapshot];
}

function positionDraft(x,y){
  const d=draft;
  d.x=Math.min(1-d.w,Math.max(0,x));
  d.y=Math.min(1-d.h,Math.max(0,y));
  showFrame(d.page,d);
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
  const font=textSize(),axis=textAxes(d);
  const node=d.page.node,scale=node.clientWidth/v.width;
  d.x=clamp(axis.x,0,Math.max(0,1-font/axis.width));
  d.y=clamp(axis.y,0,Math.max(0,1-font*1.3/axis.height));
  const [left,top]=axis.toPage(d.x,d.y);
  d.lineWidth=Math.min(1-d.x,Math.max(font/axis.width,d.boxWidth||.48));
  Object.assign(field.style,{left:left*100+'%',top:top*100+'%',width:d.lineWidth*axis.width*scale+'px',
    transform:'rotate('+d.turn*90+'deg)',color:tint.value,fontSize:font*scale+'px',height:'1px'});
  const available=Math.ceil((1-d.y)*axis.height*scale);
  field.style.height=Math.min(field.scrollHeight+2,available)+'px';
  const overflow=field.scrollHeight>available+1;
  el('place').disabled=overflow||!field.value.trim();
  el('notice').textContent=overflow?'Text extends past the page. Widen the box or reduce the font size.':'';
  const h=field.offsetHeight/(axis.height*scale);
  showFrame(d.page,bounds({points:[[left,top],axis.toPage(d.x+d.lineWidth,d.y),axis.toPage(d.x,d.y+h)]}),true);
  showActions(d.page,{});
}
function renderText(d){
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  const v=textAxes(d),font=textSize(),scale=80/font;
  ctx.font='80px Arial';
  const lines=wrap(ctx,field.value,d.lineWidth*v.width*scale);
  const w=Math.ceil(Math.max(1,...lines.map(l=>ctx.measureText(l).width)))+3,h=lines.length*104;
  const k=Math.min(1,4096/w,4096/h);
  c.width=Math.ceil(w*k);c.height=Math.ceil(h*k);
  ctx.scale(k,k);ctx.font='80px Arial';ctx.fillStyle=tint.value;
  lines.forEach((line,i)=>ctx.fillText(line,0,80+i*104));
  d.png=c.toDataURL();d.w=Math.min(1-d.x,w/scale/v.width);d.h=Math.min(1-d.y,h/scale/v.height);
}
function beginInsert(page,photo,text='',anchor,original){
  if(busy||draft||!pages.includes(page))return;
  endStroke();popup(false);el('notice').textContent='';
  const r=page.node.getBoundingClientRect(),b=desk.getBoundingClientRect();
  const [x,y]=anchor||[Math.max(0,(b.left-r.left)/r.width)+.08,Math.max(0,(b.top-r.top)/r.height)+.08];
  clearFrame();
  const turn=original?Math.round(Math.atan2(original.points[1][1]-y,original.points[1][0]-x)*2/Math.PI+4)%4:0;
  draft={page,original,turn,wasDirty:dirty,image:!!photo,x,y,anchorX:x,anchorY:y,...photo};
  field.value=text;configureBar(photo?'photo':'text');
  draft.font=original?.font||defaultFont;
  draft.boxWidth=original?.boxWidth||(original?Math.max(.48,turn%2?bounds(original).h:bounds(original).w):.48);
  fontSize.value=draft.font;
  if(photo)size.value=photo.card?84:40;
  if(original){tint.value=original.color;redraw(page)}
  if(photo){
    page.node.append(preview);preview.src=photo.png;
    el('insertHint').textContent='Drag to move · Pull a border handle to resize';
  }else page.node.append(field);
  bar.hidden=!photo;bar.classList.remove('above');
  viewer.classList.add('placing');el('dock').inert=!!photo;
  updateDraft();
  (photo?size:field).focus({preventScroll:true});
  if(!photo){
    field.setSelectionRange(text.length,text.length);
    if(text&&!original)queueText();
  }
}
function finishInsert(place){
  if(!draft)return;
  if(place&&el('place').disabled)return;
  clearTimeout(typingTimer);
  const {page,x,y,w,h,png,image,card,aspect,original,modified,wasDirty,snapshot}=draft;
  const erased=original&&modified&&!field.value.trim();
  const next=place?(image?{kind:card?'mistake':'image',...(card?{card,aspect,revisionHeight:draft.revisionHeight}:{}),png,
    points:[[x,y],[x+w,y],[x,y+h]]}:textMark(draft)):null;
  if(place&&card)notebook.reset();
  clearFrame();field.remove();draft=null;preview.remove();preview.removeAttribute('src');bar.hidden=true;
  el('dock').inert=false;viewer.classList.remove('placing');field.value='';
  el('notice').textContent='';fontSize.value=defaultFont;selectTool('hand',false);
  if(erased){removeMark({page,mark:original});return}
  if(next){
    if(original){
      if(modified)replaceObject(page,original,next);else redraw(page);
    }else{
      page.marks.push(next);page.future=[];page.redos=[];current=page.index;changed();controls();redraw(page);
    }
  }else{
    if(snapshot!==undefined)changed();else if(modified)dirty=wasDirty;
    redraw(page);
  }
}
function commitOnTool(e){
  if(e.target.closest('#typeSize,#pasteHere'))return;
  if(!draft)clearFrame();
  if(draft&&!draft.image){
    if(field.value.trim()&&el('place').disabled){e.preventDefault();e.stopPropagation();return}
    finishInsert(!!field.value.trim());
  }
}
for(const type of ['pointerdown','click'])el('dock').addEventListener(type,commitOnTool,true);
function movePreview(e){
  const [x,y]=point(e,draft.page.node);
  positionDraft(x-draft.dx,y-draft.dy);
  if(e.clientY>innerHeight-bar.offsetHeight-24)bar.classList.add('above');
  else if(e.clientY<bar.offsetHeight+24)bar.classList.remove('above');
}
field.oninput=tint.oninput=size.oninput=()=>{
  if(!draft&&selected?.mark.text){
    const {page,mark}=selected,color=tint.value;
    beginInsert(page,null,mark.text,mark.points[0],mark);tint.value=color;
  }
  if(draft){updateDraft();queueText()}
};
preview.onpointerdown=e=>startGesture(e,draft.page,null,'move');
el('place').onclick=()=>finishInsert(true);
el('discard').onclick=()=>draft?finishInsert(false):selectTool('hand',false);
el('typeText').onclick=()=>{endStroke();selectTool(tool==='typeText'?'hand':'typeText',false)};
el('picture').onclick=()=>picker.click();
picker.onchange=()=>{if(picker.files.length)loadPhoto(picker.files[0]);picker.value=''};
async function loadPhoto(file,target){
  const page=pages[current];
  try{
    const bitmap=await createImageBitmap(file);
    const c=document.createElement('canvas'),scale=Math.min(1,4096/Math.max(bitmap.width,bitmap.height));
    c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
    c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close();
    if(target)applyObject(target,{...target.mark,png:c.toDataURL()});
    else beginInsert(page,{png:c.toDataURL(),aspect:c.height/c.width});
  }catch{el('notice').textContent='Cannot open this image. Try PNG or JPEG.'}
}
document.addEventListener('paste',e=>{
  if(!viewer.hidden&&copied&&e.clipboardData.getData(objectType)===copied.id&&
    !notebook.dialog.open&&!options.open&&(e.target===field||!e.target.closest('input,textarea,[contenteditable]'))){
    e.preventDefault();pasteObject();return;
  }
  if(viewer.hidden||busy||draft||notebook.dialog.open||options.open||e.target.closest('input,textarea,[contenteditable]'))return;
  const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
  const text=e.clipboardData.getData('text/plain');
  if(file||text.trim()){
    e.preventDefault();
    if(file)loadPhoto(file);else beginInsert(pages[current],null,text);
  }
});

desk.addEventListener('pointerdown',e=>{
  if(gesture||frame.contains(e.target)||e.target===field||e.target===preview||e.target.classList.contains('ink'))return;
  if(selected)clearFrame();
  if(draft&&!draft.image)finishInsert(!!field.value.trim());
});
function bindInk(page,ink){
  const g=geometry(ink);
  ink.onpointerdown=e=>{
    if(gesture||busy||active||e.button!==0)return;
    if(!draft)clearFrame();
    if(draft&&!draft.image){
      e.preventDefault();
      if(!field.value.trim())finishInsert(false);
      else finishInsert(true);
      return;
    }
    if(!draft&&(tool==='hand'||tool==='typeText')){
      const mark=objectAt(page,point(e,ink));
      if(mark&&(tool==='hand'||mark.text)){
        if(tool==='typeText')beginInsert(page,null,mark.text,mark.points[0],mark);
        else{selectObject(page,mark);startGesture(e,page,mark,'move')}
        return;
      }
    }
    if(!draft&&tool==='typeText'){
      e.preventDefault();
      beginInsert(page,null,'',point(e,ink));return;
    }
    if(draft){
      if(draft.page!==page){
        const old=view(draft.page),v=view(page);
        draft.page=page;page.node.append(preview);
        draft.h=Math.min(1,draft.h*old.height/old.width*v.width/v.height);
      }
      draft.dx=draft.dy=0;movePreview(e);return;
    }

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
    if(!active&&!gesture)ink.style.cursor=tool==='hand'&&!draft&&objectAt(page,point(e,ink))?'move':'';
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
    page.marks.push(stroke);page.future=[];page.redos=[];changed();
    repaint(page.ink,page,geometry(page.ink));controls();
  }else sync();
  if(!nearby.has(page))release(page);
}
document.addEventListener('keydown',e=>{
  if(gesture||notebook.dialog.open||e.isComposing)return;
  if(!actions.hidden&&e.key==='Escape'){e.preventDefault();closeMenu();pencil.focus({preventScroll:true});return}
  if(!viewer.hidden&&!busy&&!options.open&&selected&&['Backspace','Delete'].includes(e.key)&&!e.target.closest('input,textarea,select')){
    e.preventDefault();deleteObject();return;
  }
  if(draft){
    if(e.key==='Escape')finishInsert(!draft.image&&!!field.value.trim());
    if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();finishInsert(true)}
    return;
  }
  if(viewer.hidden||busy||options.open||e.target===el('pageNo'))return;
  if(e.key==='Escape'){clearFrame();popup(false);if(tool==='typeText')selectTool('hand',false)}
  if(e.target.closest('input,textarea,select'))return;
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

