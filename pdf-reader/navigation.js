export function matches(text,query,exact,whole){
  const safe=query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const regex=new RegExp(whole?'(?<![\\p{L}\\p{N}_])'+safe+'(?![\\p{L}\\p{N}_])':safe,exact?'gu':'giu')
  return Array.from(text.matchAll(regex),m=>m.index)
}
export async function pageText(p){
  if(!p.source)return p.notes?.ocr||''
  return (await p.source.getTextContent()).items.map(i=>i.str).join(' ')+(p.notes?.ocr?' '+p.notes.ocr:'')
}
export default function navigation(a){
  const {button,element,field}=a
  const go=p=>{a.jump(p.index);if(innerWidth<700)a.hide()}
  a.section('Find text',(root,signal)=>{
    const query=field(root,'Find in PDF',''),exact=field(root,'Match case',''),whole=field(root,'Whole words','')
    exact.type=whole.type='checkbox'
    let results=[],index=0,run=0
    const report=()=>info.textContent=results.length?(index+1)+' of '+results.length:'No matches'
    const visit=i=>{if(!results.length)return;index=(i+results.length)%results.length;a.jump(results[index].index);report()}
    async function search(){
      const id=++run,q=query.value.trim()
      results=[];list.replaceChildren();index=0
      if(!q)return
      for(const p of a.pages){
        const text=await pageText(p)
        if(signal.aborted||id!==run)return
        for(const pos of matches(text,q,exact.checked,whole.checked)){
          const i=results.push(p)-1
          if(i>=300)continue
          const b=button(list,'',()=>visit(i))
          const span=element('span',b,p.index+1+' · '+text.slice(Math.max(0,pos-20),pos))
          element('mark',span,text.slice(pos,pos+q.length));span.append(text.slice(pos+q.length,pos+q.length+28))
        }
        info.textContent='Searching page '+(p.index+1)
      }
      report();visit(0)
    }
    button(root,'Search',search);query.onkeydown=e=>{if(e.key==='Enter')search()}
    const info=element('small',root,'Searchable text only')
    button(root,'Previous match',()=>visit(index-1));button(root,'Next match',()=>visit(index+1))
    const list=element('div',root)
    query.focus()
  })
  a.section('Bookmarks',async(root,signal)=>{
    const page=a.page
    const name=field(root,'Bookmark name',page.notes.bookmark?.name||'Page '+(page.index+1))
    const folder=field(root,'Folder',page.notes.bookmark?.folder||'Reading')
    const color=field(root,'Color',page.notes.bookmark?.color||'#81c9ff');color.type='color'
    button(root,'Save bookmark',()=>{page.notes.bookmark={name:name.value,folder:folder.value,color:color.value};a.changed();a.show('Bookmarks')})
    if(page.notes.bookmark)button(root,'Remove bookmark',()=>{delete page.notes.bookmark;a.changed();a.show('Bookmarks')})
    for(const p of a.pages.filter(p=>p.notes.bookmark)){
      const m=p.notes.bookmark
      button(root,m.folder+' · '+m.name+' ('+(p.index+1)+')',()=>go(p)).style.borderLeft='5px solid '+m.color
    }
    const outline=await a.doc.getOutline()
    if(!outline||signal.aborted)return
    element('h3',root,'Contents')
    const add=items=>items.forEach(item=>{
      if(item.dest)button(root,item.title,()=>follow(item.dest))
      if(item.items)add(item.items)
    })
    add(outline)
  })
  async function follow(dest){
    const d=typeof dest==='string'?await a.doc.getDestination(dest):dest
    if(!d)return
    const n=typeof d[0]==='number'?d[0]:await a.doc.getPageIndex(d[0])
    const page=a.pages.find(p=>p.source?.pageNumber===n+1)
    if(page)go(page)
  }
  a.section('Text and links',async(root,signal)=>{
    const p=a.page
    const text=element('textarea',root);text.rows=14;text.readOnly=true;text.setAttribute('aria-label','Page text')
    text.value=await pageText(p);text.placeholder='No selectable text on this page'
    button(root,'Copy page text',()=>navigator.clipboard.writeText(text.value))
    for(const link of await p.source?.getAnnotations()||[]){
      if(signal.aborted)return
      if(link.dest)button(root,'Jump to linked page',()=>follow(link.dest))
      if(/^https?:\/\//i.test(link.url))button(root,link.url,()=>window.open(link.url,'_blank','noopener,noreferrer'))
    }
  })
  a.section('Thumbnails',(root,signal)=>{
    const size=field(root,'Preview size','140');Object.assign(size,{type:'range',min:75,max:220,value:140})
    size.oninput=()=>root.style.setProperty('--thumb',size.value+'px')
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries){
        const c=e.target,p=a.pages[+c.dataset.page]
        if(!e.isIntersecting){c.task?.cancel();c.width=0;continue}
        if(!p)continue
        const v=a.view(p,260/a.view(p).width)
        c.width=v.width;c.height=Math.min(1500,v.height)
        const context=c.getContext('2d');context.fillStyle='white';context.fillRect(0,0,c.width,c.height)
        if(p.source){c.task=p.source.render({canvasContext:context,viewport:v});c.task.promise.catch(()=>{})}
      }
    },{root})
    signal.addEventListener('abort',()=>{observer.disconnect();root.querySelectorAll('canvas').forEach(c=>c.task?.cancel())})
    for(const p of a.pages){
      const b=button(root,'Page '+(p.index+1),()=>go(p));b.style.flexDirection='column'
      const c=element('canvas',b);c.dataset.page=p.index;c.style.cssText='width:var(--thumb,140px);max-width:100%;aspect-ratio:'+a.view(p).width+'/'+a.view(p).height
      observer.observe(c)
    }
  })
  document.addEventListener('keydown',e=>{if(a.page&&(e.ctrlKey||e.metaKey)&&e.key==='f'){e.preventDefault();a.show('Find text')}})
}
