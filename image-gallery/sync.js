let retryTimer,failures=0,lastError='',confirmed=false
function showStatus(){
 const status=!navigator.onLine?'⚪ Offline':!account?'':busy?'🔵 Syncing':!authorized()?'🟡 Reconnect':lastError?'🔴 Sync failed':queue.length||!confirmed?'🟠 Pending':'🟢 Synced'
 const last=cloud.last?new Date(cloud.last).toLocaleString():'Never'
 $('status').textContent=status+(account&&cloud.last?' · '+new Date(cloud.last).toLocaleTimeString():'')
 $('status').title=lastError||'Last sync: '+last
 if(account)$('account').textContent=account.email+' · '+queue.length+' pending · Last sync: '+last+(lastError?' · '+lastError:'')
}
function schedule(delay=600){
 confirmed=false;showStatus()
 clearTimeout(retryTimer)
 if(account&&authorized())retryTimer=setTimeout(synchronize,delay)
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
 const page=await drive.changes(state.cursor)
 for(const f of page.files){
  if(f.trashed){delete state.files[f.id];continue}
  state.files[f.id]=f
  const key=f.appProperties?.key||''
  if(key.startsWith('event:')&&!state.events[key.slice(6)]){
   const event=JSON.parse(await (await drive.read(f.id)).text())
   check('event:'+event.rev===key&&/^[a-f0-9-]{36}$/.test(event.rev),'Invalid Drive metadata.')
   state.events[event.rev]=event
  }
 }
 state.cursor=page.cursor
 return page.files.length
}
async function push(state,changes){
 const d=directory(state.files)
 for(const change of changes){
  const {file,...event}=change
  if(state.events[event.rev])continue
  if(file&&!changes.some(later=>later.parent===event.rev)){
   event.hash=await digest(file);event.type=file.type
   const sibling=Object.values(state.events).some(e=>event.parent&&e.parent===event.parent&&e.rev!==event.rev)
   const key='asset:'+(sibling?event.rev:event.uuid)+':'+event.hash
   if(!d.keys.has(key)&&Object.values(state.events).some(e=>e.uuid===event.uuid&&e.hash===event.hash))localStorage.removeItem('ayb.id.'+account.id+'.'+key)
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
 for(const item of result){
  const meta=state.files[item.asset]
  check(meta?.appProperties?.key?.startsWith('asset:'),'Original missing in Drive. Check Drive trash.')
  live.add(item.asset)
  const old=rows.find(x=>x.rev===item.rev)
  const hidden=old?.evicted&&!download
  let file=hidden?null:old?await original(old.id):null
  if(!hidden&&!file)file=await fetchOriginal(item)
  items.push({...item,evicted:!!hidden,file,thumb:old?.thumb||await thumbnail(file)})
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
 check(revision===before&&!editingActive(),'Local changes pending. Retrying.')
 const conflicts=items.some(i=>i.uuid!==state.events[i.rev].uuid||i.num!==state.events[i.rev].num)
 state.last=Date.now()
 await commit(items,rows.map(x=>x.id),cats,state)
 const scroll=scrollY
 fillSubjects();render();scrollTo(0,scroll)
 if(conflicts)notify('Both versions kept. Conflicting IDs were renumbered.')
}
async function synchronize(download=false){
 if(busy||!account||!navigator.onLine||!authorized()||editingActive()){
  accountUI();return
 }
 clearTimeout(retryTimer)
 busy=true;confirmed=false;lastError='';showStatus()
 try{
  const before=revision,changes=queue.slice()
  const state=structuredClone({files:{},events:{},...cloud})
  const changed=await pull(state)
  check(revision===before,'Local gallery changed.')
  await push(state,changes)
  if(changes.length){
   await pull(state)
   check(changes.every(e=>state.events[e.rev]),'Waiting for Drive confirmation.')
  }
  if(changed||changes.length||download===true||!cloud.cursor)await reconcile(state,before,download===true)
  else{
   check(revision===before,'New local changes.')
   state.last=Date.now()
   await commit([],[],subjects,state)
  }
  confirmed=!queue.length;failures=0
 }catch(err){
  lastError=err.message;failures++
  if(authorized())schedule(Math.min(300000,2000*2**Math.min(8,failures)))
 }finally{busy=false;accountUI()}
}
$('sync').onclick=$('syncNow').onclick=()=>authorized()?synchronize():authorize()
$('offlineAll').onclick=()=>authorized()?synchronize(true):authorize()
window.addEventListener('online',()=>schedule(100))
window.addEventListener('offline',showStatus)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(150)})
document.addEventListener('close',()=>{if(queue.length)schedule()},true)
setInterval(()=>{if(!document.hidden&&navigator.onLine&&!authenticating&&!lastError)synchronize()},60000)
