const defaults = {
 GA:'General Aptitude', EM:'Engineering Mathematics', DM:'Discrete Mathematics',
 DL:'Digital Logic', COA:'Computer Organization', C:'Programming in C',
 DS:'Data Structures', ALGO:'Algorithms', TOC:'Theory of Computation',
 CD:'Compiler Design', OS:'Operating Systems', DBMS:'Database Management Systems', CN:'Computer Networks'
}
let db, rows=[], subjects={}, revision=0
const types=['image/png','image/jpeg','image/webp']
const request=r=>new Promise((resolve,reject)=>{
 r.onsuccess=()=>resolve(r.result)
 r.onerror=()=>reject(r.error)
})
async function connect(){
 const r=indexedDB.open('ayb-image-gallery',1)
 r.onupgradeneeded=()=>['cards','files','settings'].forEach(k=>r.result.createObjectStore(k))
 db=await request(r)
 await reload()
}
async function reload(){
 const t=db.transaction(['cards','settings'])
 const [list,state]=await Promise.all([request(t.objectStore('cards').getAll()),request(t.objectStore('settings').get('state'))])
 rows=list.sort((a,b)=>b.updated-a.updated)
 subjects=state?.subjects||{...defaults}
 revision=state?.revision||0
}
function original(id){return request(db.transaction('files').objectStore('files').get(id))}
function check(ok,message){if(!ok) throw Error(message)}
function validate(cats,items){
 const names=new Set(), ids=new Set()
 for(const [code,name] of Object.entries(cats)){
  check(/^[A-Z]{1,12}$/.test(code)&&typeof name==='string'&&name.trim()&&name.length<=80,'Use a subject name and a code of 1–12 letters.')
  check(!names.has(name.trim().toLowerCase()),'Subject name already exists.')
  names.add(name.trim().toLowerCase())
 }
 for(const {id,code,num,date,updated} of items){
  check(Object.hasOwn(cats,code)&&Number.isSafeInteger(num)&&num>0&&id===code+num&&Number.isSafeInteger(updated)&&updated>0,'Invalid image details.')
  check(/^\d{4}-\d\d-\d\d$/.test(date)&&new Date(date).toISOString().startsWith(date),'Invalid date.')
  check(!ids.has(id),id+' already exists. Choose a different number.')
  ids.add(id)
 }
}
// Compare revisions inside the write transaction so another tab cannot overwrite changes.
async function commit(add=[],remove=[],cats=subjects){
 validate(cats,[...rows.filter(x=>!remove.includes(x.id)),...add])
 const t=db.transaction(['cards','files','settings'],'readwrite')
 const settings=t.objectStore('settings'), cards=t.objectStore('cards'), files=t.objectStore('files')
 await new Promise((resolve,reject)=>{
  t.oncomplete=resolve
  t.onabort=()=>reject(t.error||Error('Gallery changed in another tab. Reload and retry.'))
  const r=settings.get('state')
  r.onsuccess=()=>{
   if((r.result?.revision||0)!==revision)return t.abort()
   for(const id of remove){cards.delete(id);files.delete(id)}
   for(const {file,...card} of add){cards.put(card,card.id);files.put(file,card.id)}
   settings.put({subjects:cats,revision:revision+1},'state')
  }
 })
 await reload()
}
function nextNumber(code){return rows.reduce((n,x)=>x.code===code?Math.max(n,x.num+1):n,1)}
async function decode(file){
 check(file&&types.includes(file.type),'Choose a PNG, JPG or WebP image.')
 const img=new Image()
 img.src=URL.createObjectURL(file)
 try{await img.decode();return img}finally{URL.revokeObjectURL(img.src)}
}
async function thumbnail(file){
 const img=await decode(file), canvas=document.createElement('canvas')
 const scale=Math.min(1,960/Math.max(img.width,img.height))
 canvas.width=Math.max(1,Math.round(img.width*scale))
 canvas.height=Math.max(1,Math.round(img.height*scale))
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Thumbnail failed')),'image/webp',.9))
}
// Length-prefixed JSON followed by unchanged image bytes.
async function backup(){
 const version=revision, files=[], items=[]
 for(const {thumb,...meta} of rows){
  const file=await original(meta.id)
  files.push(file);items.push({...meta,size:file.size,type:file.type})
 }
 const state=await request(db.transaction('settings').objectStore('settings').get('state'))
 check((state?.revision||0)===version,'Reload before exporting.')
 const header=new TextEncoder().encode(JSON.stringify({format:'AYB1',subjects,items}))
 const length=new DataView(new ArrayBuffer(4))
 length.setUint32(0,header.length)
 return new Blob([length,header,...files],{type:'application/octet-stream'})
}
async function restore(blob){
 let pos=4+new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0)
 const data=JSON.parse(await blob.slice(4,pos).text())
 check(data.format==='AYB1'&&Array.isArray(data.items),'Invalid gallery backup.')
 const cats={...subjects}, add=[]
 for(const [k,v] of Object.entries(data.subjects)){
  check(!Object.hasOwn(cats,k)||cats[k]===v,'Conflicting subject code '+k)
  Object.defineProperty(cats,k,{value:v,enumerable:true,configurable:true,writable:true})
 }
 validate(cats,data.items)
 for(const {id,num,date,code,updated,type,size} of data.items){
  check(Number.isSafeInteger(size)&&size>0&&pos+size<=blob.size&&types.includes(type),'Invalid backup data.')
  const file=blob.slice(pos,pos+size,type)
  pos+=size
  if(!rows.some(x=>x.id===id))add.push({id,num,date,code,updated,file,thumb:await thumbnail(file)})
 }
 check(pos===blob.size,'Invalid backup length.')
 await commit(add,[],cats)
 return add.length+' imported · '+(data.items.length-add.length)+' existing IDs skipped'
}
