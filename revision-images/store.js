const defaults = {
 GA:'General Aptitude', EM:'Engineering Mathematics', DM:'Discrete Mathematics',
 DL:'Digital Logic', COA:'Computer Organization', C:'Programming in C',
 DS:'Data Structures', ALGO:'Algorithms', TOC:'Theory of Computation',
 CD:'Compiler Design', OS:'Operating Systems', DBMS:'Database Management Systems', CN:'Computer Networks'
}
let cloud={},queue=[],db, rows=[], subjects={}, revision=0
const types=['image/png','image/jpeg','image/webp']
const request=r=>new Promise((resolve,reject)=>{
 r.onsuccess=()=>resolve(r.result)
 r.onerror=()=>reject(r.error)
})
async function connect(name=account?.database||guestName()){
 const r=indexedDB.open(name,1)
 r.onupgradeneeded=()=>['cards','files','settings'].forEach(k=>r.result.createObjectStore(k))
 db=await request(r)
 await reload()
}
async function reload(){
 const t=db.transaction(['cards','settings'])
 const [list,state]=await Promise.all([request(t.objectStore('cards').getAll()),request(t.objectStore('settings').get('state'))])
 rows=list.sort((a,b)=>b.updated-a.updated)
 subjects=state?.subjects||{...defaults}
 revision=state?.revision||0;cloud=state?.cloud||{};queue=state?.queue||[]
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
 for(const {id,code,num,date,updated,ink,source:s} of items){
  check(validInk(ink),'Invalid handwriting data.')
  if(s!=null){
   if(s.kind==='pyq')check(Number.isInteger(s.year)&&s.year>=1900&&s.year<=9999&&['Shift 1','Shift 2','Shift 3','Single shift','Unknown'].includes(s.shift),'Enter a four-digit year and select a shift.')
   else check(s.kind==='mock'&&typeof s.company==='string'&&s.company.trim()&&s.company.length<=60&&Number.isSafeInteger(s.number)&&s.number>0,'Enter a company and positive mock number.')
  }
  check(Object.hasOwn(cats,code)&&Number.isSafeInteger(num)&&num>0&&id===code+num&&Number.isSafeInteger(updated)&&updated>0,'Invalid image details.')
  check(/^\d{4}-\d\d-\d\d$/.test(date)&&new Date(date).toISOString().startsWith(date),'Invalid date.')
  check(!ids.has(id),id+' already exists. Choose a different number.')
  ids.add(id)
 }
}
// Compare revisions inside the write transaction so another tab cannot overwrite changes.
async function commit(add=[],remove=[],cats=subjects,remote=null){
 const expectedRevision=revision
 validate(cats,[...rows.filter(x=>!remove.includes(x.id)),...add])
 add=add.map((row,i)=>({...row,uuid:row.uuid||rows.find(x=>x.id===remove[i])?.uuid||crypto.randomUUID()}))
 const pending=remote?[]:[...queue]
 if(!remote){
  for(const row of add){
   const {id,uuid,code,num,date,source,ink,updated,file}=row
   const parent=rows.find(x=>x.uuid===uuid)?.rev
   row.rev=crypto.randomUUID()
   pending.push({rev:row.rev,parent,uuid,code,num,date,source,ink,updated,file})
  }
  for(const id of remove){
   const old=rows.find(x=>x.id===id)
   if(old&&!add.some(x=>x.uuid===old.uuid))pending.push({rev:crypto.randomUUID(),parent:old.rev,uuid:old.uuid,deleted:true,updated:Date.now()})
  }
  for(const code of new Set([...Object.keys(subjects),...Object.keys(cats)])){
   if(cats[code]!==subjects[code])pending.push({subject:true,rev:crypto.randomUUID(),code,name:cats[code]||'',updated:Date.now()})
  }
 }
 const t=db.transaction(['cards','files','settings'],'readwrite')
 const settings=t.objectStore('settings'), cards=t.objectStore('cards'), files=t.objectStore('files')
 await new Promise((resolve,reject)=>{
  t.oncomplete=resolve
  t.onabort=()=>reject(t.error||Error('Gallery changed in another tab. Reload and retry.'))
  const r=settings.get('state')
  r.onsuccess=()=>{
   if((r.result?.revision||0)!==expectedRevision)return t.abort()
   for(const id of remove){cards.delete(id);files.delete(id)}
   for(const {file,...card} of add){cards.put(card,card.id);if(file)files.put(file,card.id)}
   settings.put({subjects:cats,cloud:remote||cloud,queue:pending,revision:expectedRevision+1},'state')
  }
 })
 await reload()
 if(!remote&&typeof requestUpload==="function")requestUpload()
}
function nextNumber(code){return rows.reduce((n,x)=>x.code===code?Math.max(n,x.num+1):n,1)}
async function decode(file){
 check(file&&types.includes(file.type),'Choose a PNG, JPG or WebP image.')
 const img=new Image()
 img.src=URL.createObjectURL(file)
 try{await img.decode();return img}finally{URL.revokeObjectURL(img.src)}
}
async function thumbnail(file,ink){
 const img=await decode(file), canvas=document.createElement('canvas')
 const scale=Math.min(1,960/Math.max(img.width,img.height))
 canvas.width=Math.max(1,Math.round(img.width*scale))
 canvas.height=Math.max(1,Math.round(img.height*scale))
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
 overlayInk(canvas,img,ink)
 return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Thumbnail failed')),'image/webp',.9))
}

