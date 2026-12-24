let progress='',fullScan=false
function reportSync(message){progress=message;showStatus()}
async function parallelRead(list,fn){
 let next=0,error
 async function worker(){
  while(!error&&next<list.length){
   const i=next++
   try{await fn(list[i],i)}catch(e){error=error||e}
  }
 }
 await Promise.all(Array.from({length:Math.min(5,list.length)},worker))
 if(error)throw error
}
let uploadRequested=false,waitingForClose=false
let retryTimer,failures=0,lastError='',confirmed=false
function showStatus(){
 const status=!navigator.onLine?'⚪ Offline':!account?'Local only':busy?'🔵 Syncing · '+progress:!authorized()?(session?'🟠 Restoring Drive':'🟡 Reconnect'):lastError?'🔴 '+lastError:queue.length||!confirmed?'🟠 Pending':'🟢 Synced'
 const last=cloud.last?new Date(cloud.last).toLocaleString():'Never'
 const pending=queue.length?' · '+queue.length+' pending':''
 $('status').textContent=status+pending+(account&&cloud.last?' · Last sync '+new Date(cloud.last).toLocaleTimeString():'')
 $('status').title=lastError||'Last sync: '+last
 if(account)$('account').textContent=account.email+' · '+queue.length+' pending · Last sync: '+last+(busy?' · '+progress:lastError?' · '+lastError:'')
}
// A local transaction already persisted the changes. Keep a follow-up
// request even if a previous Drive request is still in flight.
function requestUpload(){
 uploadRequested=true
 lastError=''
 confirmed=false
 showStatus()
 if(!busy)schedule(0)
}
function schedule(delay=0){
 confirmed=false;showStatus()
 clearTimeout(retryTimer)
 if(account&&authorized()&&navigator.onLine)retryTimer=setTimeout(synchronize,delay)
}
async function digest(file){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
}
const extension=type=>type==='image/jpeg'?'jpg':type.split('/')[1]
// Each immutable event supersedes one parent. Concurrent heads remain separate images.
function materialize(events){
 const all=Object.values(events).sort((a,b)=>a.updated-b.updated||a.rev.localeCompare(b.rev))
 const cats={...defaults},removed=new Set(),ids=new Set(),uuids=new Set(),result=[]
 for(const e of all){
  if(e.subject&&!Object.hasOwn(defaults,e.code)){
   check(/^[A-Z]{1,12}$/.test(e.code)&&typeof e.name==='string','Invalid Drive subject.')
   if(e.name)cats[e.code]=e.name
   else delete cats[e.code]
  }
  if(e.parent)removed.add(e.parent)
 }
 for(const e of all){
  if(e.subject||e.deleted||removed.has(e.rev))continue
  check(/^[A-Z]{1,12}$/.test(e.code)&&Number.isSafeInteger(e.num)&&types.includes(e.type)&&/^[a-f0-9-]{36}$/.test(e.uuid),'Invalid Drive image.')
  const item={...e}
  if(!Object.hasOwn(cats,e.code))cats[e.code]=e.code+' (recovered)'
  if(uuids.has(item.uuid))item.uuid=item.rev
  uuids.add(item.uuid)
  while(ids.has(item.code+item.num)){
   check(Number.isSafeInteger(item.num+1),'Serial limit reached.')
   item.num++
  }
  item.id=item.code+item.num;ids.add(item.id)
  result.push(item)
 }
 validate(cats,result)
 return {cats,result}
}
async function pull(state){
 reportSync('Checking Drive')
 const page=await drive.changes(state.cursor)
 const pending=new Map()
 for(const f of page.files){
  if(f.trashed){delete state.files[f.id];pending.delete(f.id);continue}
  state.files[f.id]=f
  const key=f.appProperties?.key||''
  if(key.startsWith('event:')&&!state.events[key.slice(6)])pending.set(f.id,key)
 }
 let done=0
 if(pending.size)reportSync('Reading details 0/'+pending.size)
 await parallelRead([...pending],async ([id,key])=>{
  const event=JSON.parse(await (await drive.read(id)).text())
  check('event:'+event.rev===key&&/^[a-f0-9-]{36}$/.test(event.rev),'Invalid Drive metadata.')
  state.events[event.rev]=event
  reportSync('Reading details '+(++done)+'/'+pending.size)
 })
 state.cursor=page.cursor
 return page.files.length
}
async function push(state,changes){
 const d=directory(state.files)
 let sent=0
 for(const change of changes){
  reportSync("Uploading "+(++sent)+"/"+changes.length)
  const {file,...event}=change
  if(state.events[event.rev])continue
  if(file&&!changes.some(later=>later.parent===event.rev)){
   event.hash=await digest(file);event.type=file.type
   const sibling=Object.values(state.events).some(e=>event.parent&&e.parent===event.parent&&e.rev!==event.rev)
   const key='asset:'+(sibling?event.rev:event.uuid)+':'+event.hash
   if(!d.keys.has(key)&&Object.values(state.events).some(e=>e.uuid===event.uuid&&e.hash===event.hash))localStorage.removeItem('ayb.revision.id.'+account.id+'.'+key)
   const parent=await d.folder([event.code])
   const asset=await d.put(key,event.code+event.num+'.'+extension(file.type),parent,file)
   event.asset=asset.id
  }
  const folder=await d.folder(['Metadata',event.subject?'Subjects':'Images'])
  await d.put('event:'+event.rev,event.rev+'.json',folder,new Blob([JSON.stringify(event)],{type:'application/json'}))
 }
}
async function fetchOriginal(item){
 check(/^[\w-]+$/.test(item.asset),'Invalid Drive file ID.')
 const blob=await drive.read(item.asset)
 check(await digest(blob)===item.hash,'Original failed integrity check.')
 return blob.slice(0,blob.size,item.type)
}
async function reconcile(state,before,download){
 const {cats,result}=materialize(state.events)
 const d=directory(state.files),live=new Set(),items=[]
 // Only a new browser with no local edits may checkpoint partial downloads.
 // Keep the cursor unset so interruptions always resume with a full listing.
 const initial=!queue.length&&!cloud.cursor&&(!rows.length||cloud.partial===true)
 let firstFailure
 const local=new Map(rows.map(r=>[r.rev,r]))
 const ordered=result.slice().reverse()
 let done=0
 reportSync('Loading images 0/'+ordered.length)
 for(let start=0;start<ordered.length;start+=10){
  const batch=ordered.slice(start,start+10),loaded=[]
  await parallelRead(batch,async (item,i)=>{
   try{
   const meta=state.files[item.asset]
   check(meta?.appProperties?.key?.startsWith('asset:'),item.id+' missing in Drive. Check Drive trash.')
   live.add(item.asset)
   const old=local.get(item.rev)
   const hidden=old?.evicted&&!download
   let file=hidden?null:old?await original(old.id):null
   if(!hidden&&!file)file=await fetchOriginal(item)
   loaded[i]={...item,evicted:!!hidden,file,thumb:old?.thumb||await thumbnail(file,item.ink)}
   }catch(err){
    if(!initial||!authorized()||!navigator.onLine)throw err
    firstFailure=firstFailure||err
   }
   reportSync('Loading images '+(++done)+'/'+ordered.length)
  })
  const ready=loaded.filter(Boolean)
  items.push(...ready)
  if(revision!==before){uploadRequested=true;return}
  if(editingActive()){waitingForClose=true;return}
  const fresh=initial?ready.filter(item=>!local.has(item.rev)&&!rows.some(row=>row.id===item.id)):[]
  if(fresh.length&&(done<ordered.length||firstFailure)){
   await commit(fresh,[],cats,{...state,cursor:null,last:0,partial:true})
   if(revision!==before+1||queue.length){uploadRequested=true;return}
   before=revision
   fillSubjects();render()
  }
 }
 if(firstFailure)throw Error(rows.length+' images available · '+firstFailure.message)
 delete state.partial
 reportSync('Finishing '+items.length+' images')
 for(const item of items){
  const meta=state.files[item.asset]
  const folder=await d.folder([item.code]),name=item.id+'.'+extension(item.type)
  if(meta.name!==name||meta.parents?.[0]!==folder){
   const params=meta.parents?.[0]===folder?{}:{addParents:folder,removeParents:meta.parents.join(',')}
   state.files[meta.id]=await drive.patch(meta.id,{name},params)
  }
 }
 // Trash only superseded gallery assets observed in the event history.
 for(const e of Object.values(state.events)){
  const f=state.files[e.asset]
  if(!live.has(e.asset)&&f?.appProperties?.key?.startsWith('asset:')&&f.appProperties.key.endsWith(':'+e.hash)){
   await drive.patch(f.id,{trashed:true});delete state.files[f.id]
  }
 }
 if(revision!==before){uploadRequested=true;return}
 if(editingActive()){waitingForClose=true;return}
 const conflicts=items.some(i=>i.uuid!==state.events[i.rev].uuid||i.num!==state.events[i.rev].num)
 state.last=Date.now()
 await commit(items,rows.map(x=>x.id),cats,state)
 const scroll=scrollY
 fillSubjects();render();scrollTo(0,scroll)
 if(conflicts)notify('Both versions kept. Conflicting IDs were renumbered.')
}
async function synchronize(download=false){
 if(busy||authenticating||!account||!navigator.onLine||!authorized()){
  accountUI();return
 }
 if(editingActive()&&!queue.length){waitingForClose=true;return}
 clearTimeout(retryTimer)
 uploadRequested=false
 waitingForClose=false
 busy=true;confirmed=false;lastError='';reportSync('Checking Drive')
 try{
  const before=revision,changes=queue.slice()
  const state=structuredClone({files:{},events:{},...cloud})
  const scan=fullScan||!state.cursor
  if(scan)state.cursor=null
  const changed=await pull(state)
  if(revision!==before){uploadRequested=true;return}
  await push(state,changes)
  if(changes.length){
   await pull(state)
   check(changes.every(e=>state.events[e.rev]),'Waiting for Drive confirmation.')
  }
  // Upload while a viewer/editor is open, but never replace its local rows.
  if(revision!==before){uploadRequested=true;return}
  if(editingActive()){waitingForClose=true;return}
  if(scan||changed||changes.length||download===true||!cloud.cursor)await reconcile(state,before,download===true)
  else{
   check(revision===before,'New local changes.')
   state.last=Date.now()
   await commit([],[],subjects,state)
  }
  confirmed=!waitingForClose&&!uploadRequested&&!queue.length;failures=0
  if(confirmed)fullScan=false
 }catch(err){
  lastError=err.message;failures++
  if(authorized())schedule(Math.min(300000,2000*2**Math.min(8,failures)))
 }finally{
  busy=false
  accountUI()
  if(uploadRequested)schedule(0)
 }
}
$('sync').onclick=$('syncNow').onclick=()=>{if(busy)return;fullScan=true;return authorized()?synchronize():authorize()}
$('offlineAll').onclick=()=>authorized()?synchronize(true):authorize()
window.addEventListener('online',()=>schedule(0))
window.addEventListener('beforeunload',e=>{
 if(account&&queue.length){e.preventDefault();e.returnValue=true}
})
window.addEventListener('offline',showStatus)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(0)})
document.addEventListener('close',()=>{if(!editingActive()&&(waitingForClose||queue.length)&&!busy)schedule(0)},true)
setInterval(()=>{if(!document.hidden&&navigator.onLine&&!authenticating&&!lastError)synchronize()},60000)

