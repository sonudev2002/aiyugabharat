'use strict'
const $=id=>document.getElementById(id)
let batch=[], visible=[], editing, selected, previewToken=0, timer
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
const format=d=>new Date(d+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
function notify(msg){
 const t=$('toast')
 ;([...document.querySelectorAll('dialog[open]')].at(-1)||document.body).append(t)
 t.textContent=msg;t.hidden=false
 clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,4200)
}
const guard=fn=>async e=>{try{await fn(e)}catch(err){notify(err.name==='QuotaExceededError'?'Storage full. Free space or export a backup.':err.message)}}
function download(blob,name){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download=name;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function fillSubjects(){
 const current=$('subject').value
 $('subject').replaceChildren(new Option('All subjects',''))
 $('subjects').replaceChildren()
 $('custom').replaceChildren(new Option('Add new subject',''))
 for(const [code,name] of Object.entries(subjects)){
  $('subject').add(new Option(code+' · '+name,code))
  $('subjects').append(new Option(code,name))
  if(!Object.hasOwn(defaults,code))$('custom').add(new Option(name,code))
 }
 $('subject').value=Object.hasOwn(subjects,current)?current:''
}
function sourceLabel(s){
 if(s?.kind==='pyq')return 'PYQ '+s.year+' · '+(s.shift==='Unknown'?'Shift unknown':s.shift)
 if(s?.kind==='mock')return s.company+' · Mock '+s.number
 return ''
}
function updateSource(){
 for(const kind of ['pyq','mock']){
  const group=$(kind+'Fields')
  group.hidden=$('source').value!==kind
  for(const field of group.querySelectorAll('input,select'))field.disabled=group.hidden
 }
}
$('source').onchange=updateSource
function readSource(){
 const kind=$('source').value
 if(kind==='pyq')return {kind,year:+$('examYear').value,shift:$('examShift').value}
 if(kind==='mock')return {kind,company:$('company').value.trim(),number:+$('mockNum').value}
 return null
}
const searchKey=text=>text.toUpperCase().replace(/[\s·]+/g,'')
function render(){
 const query=$('query').value.trim().toUpperCase(), code=$('subject').value
 const range=$('serial').value.trim().match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/)
 const start=$('start').value,end=$('end').value||start
 $('dates').textContent=start||end?'Date •':'Any date ▾'
 $('dates').classList.toggle('active',!!(start||end))
 const filter=$('sourceFilter').value
 visible=rows.filter(x=>(!filter||(x.source?.kind||'none')===filter)&&
 (x.id.includes(query)||subjects[x.code].toUpperCase().includes(query)||searchKey(sourceLabel(x.source)).includes(searchKey(query)))&&(!code||x.code===code)&&
 (!start||x.date>=start)&&(!end||x.date<=end)&&
 (!$('serial').value.trim()||range&&x.num>=+range[1]&&x.num<=+(range[2]||range[1])))
 const sort=$('sort').selectedIndex
 if(sort)visible.sort((a,b)=>sort<3?a.date.localeCompare(b.date)*(sort===1?-1:1):(a.num-b.num)*(sort===3?1:-1))
 $('count').textContent=visible.length+(rows.length===visible.length?'':' of '+rows.length)+(rows.length===1?' image':' images')
 $('empty').hidden=!!rows.length
 const grid=$('grid')
 grid.querySelectorAll('img').forEach(i=>URL.revokeObjectURL(i.src))
 grid.replaceChildren()
 if(!visible.length&&rows.length)grid.textContent='No matches. Try resetting the filters.'
 visible.forEach((x,i)=>{
  const card=document.createElement('button')
  card.className='card'
  card.innerHTML='<img loading="lazy" alt=""><span class="row"><strong></strong><time></time></span>'
  card.firstChild.src=URL.createObjectURL(x.thumb)
  card.querySelector('strong').textContent=x.id
  card.querySelector('time').textContent=format(x.date)
  if(x.source){
   const note=document.createElement('small')
   note.textContent=sourceLabel(x.source)
   card.append(note)
  }
  card.onclick=()=>view(i)
  grid.append(card)
 })
}
$('filters').onsubmit=e=>e.preventDefault()
$('filters').oninput=$('calendar').oninput=render
$('dates').onclick=()=>$('calendar').showModal()
$('clearDate').onclick=()=>{$('start').value=$('end').value='';render()}
$('reset').onclick=()=>{HTMLFormElement.prototype.reset.call($('filters'));$('clearDate').click()}
$('size').oninput=()=>{
 document.documentElement.style.setProperty('--size',$('size').value+'px')
 localStorage.aybRevisionSize=$('size').value
}
function theme(dark){
 document.documentElement.classList.toggle('dark',dark)
 $('theme').textContent=dark?'☀':'☾'
 localStorage.aybRevisionTheme=dark?'dark':'light'
}
$('theme').onclick=()=>theme(!document.documentElement.classList.contains('dark'))
document.addEventListener('click',e=>{if(e.target.matches('[data-close]'))e.target.closest('dialog').close()})
$('more').onclick=$('backupLink').onclick=()=>{accountUI();$('options').showModal()}
$('export').onclick=guard(async()=>download(await backup(),'Revision-Images-'+today()+'.zip'))
$('import').onclick=()=>$('archive').click()
$('archive').onchange=guard(async e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 const message=await restore(file)
 fillSubjects();render();$('options').close();notify(message)
})
$('custom').onchange=()=>{
 $('code').value=$('custom').value
 $('name').value=subjects[$('custom').value]||''
}
$('manage').onclick=$('newCat').onclick=()=>{
 $('custom').value='';$('custom').onchange();$('categories').showModal()
}
$('categoryForm').onsubmit=guard(async e=>{
 e.preventDefault()
 check(!editing||!$('editor').open||!$('custom').value,'Edit subjects from Revision options.')
 const old=$('custom').value,code=$('code').value.toUpperCase(),name=$('name').value.trim()
 check(old===code||!Object.hasOwn(subjects,code),'Code already in use.')
 check(!Object.keys(subjects).some(k=>k!==old&&(k===name.toUpperCase()||subjects[k].toUpperCase()===code)),'Choose a distinct name and code.')
 const cats={...subjects,[code]:name}
 const moved=[],remove=[]
 if(old&&old!==code){
  delete cats[old]
  for(const x of rows.filter(r=>r.code===old)){
   remove.push(x.id)
   moved.push({...x,id:code+x.num,code,file:await availableOriginal(x)})
  }
 }
 await commit(moved,remove,cats)
 fillSubjects();render();$('categories').close()
 if($('editor').open){$('choice').value=name;choose()}
 else notify('Subject saved')
})
let editingOriginal=null
let manualNumbers=[],previewURLs=[]
function resetBatch(){
 for(const url of previewURLs)URL.revokeObjectURL(url)
 previewURLs=[];manualNumbers=[]
 $('orderList').replaceChildren()
 $('numberMode').value='sequence'
 $('numbering').hidden=true
 $('serialLabel').hidden=$('num').disabled=false
 $('serialText').textContent='Serial'
 $('numberError').hidden=true
 $('editor').classList.remove('multi')
}
function manualMode(){return batch.length>1&&$('numberMode').value==='manual'}
function numbers(manual=manualMode()){
 const code=$('readCode').value
 const used=new Set(rows.filter(r=>r.id!==editing?.id).map(r=>r.id))
 let n=code?Number($('num').value):1
 return batch.map((_,i)=>{
  if(manual)return Number(manualNumbers[i])
  if(i)while(Number.isSafeInteger(n)&&used.has(code+n))n++
  return n++
 })
}
function badge(){
 const code=$('readCode').value,nums=numbers(),manual=manualMode()
 const used=new Set(rows.filter(r=>r.id!==editing?.id).map(r=>r.id))
 const seen=new Set()
 let error=''
 nums.forEach((n,i)=>{
  const id=code+n
  const invalid=!Number.isSafeInteger(n)||n<1
  const issue=invalid?'Enter a positive whole number.':used.has(id)?id+' is already saved.':seen.has(id)?id+' appears twice.':''
  seen.add(id)
  if(code&&issue&&!error)error=issue
  const node=$('orderList').children[i]
  if(node){
   node.querySelector('strong').textContent=manual?code:code&&!invalid?id:'—'
   node.classList.toggle('conflict',!!(code&&issue))
  }
 })
 $('badge').textContent=nums.length>1?nums.length+' images':code+$('num').value
 $('numberError').hidden=!error
 $('numberError').textContent=error
 return nums
}
function renderOrder(){
 const list=$('orderList'),manual=manualMode()
 $('serialLabel').hidden=$('num').disabled=manual
 $('orderHint').textContent=manual?'Enter a unique number for each image. Numbers move with images.':'Use ↑ and ↓ to reorder. The sequence skips occupied numbers after the first.'
 list.replaceChildren()
 batch.forEach((file,i)=>{
  const item=document.createElement('div')
  item.className='orderItem'
  item.innerHTML='<img alt="" loading="lazy"><span></span><strong></strong><input type="number" min="1" inputmode="numeric"><button type="button">↑</button><button type="button">↓</button>'
  item.querySelector('img').src=previewURLs[i]
  const name=file.name||'Image '+(i+1)
  item.querySelector('span').textContent=name
  item.querySelector('span').title=name
  const input=item.querySelector('input')
  input.hidden=input.disabled=!manual
  input.required=manual
  input.setAttribute('aria-label','Serial for '+name)
  input.value=manualNumbers[i]??''
  input.oninput=()=>{manualNumbers[i]=input.value;badge()}
  item.querySelectorAll('button').forEach((btn,k)=>{
   const j=i+(k?1:-1)
   btn.disabled=j<0||j>=batch.length
   btn.setAttribute('aria-label','Move '+name+(k?' down':' up'))
   btn.onclick=()=>{
    for(const a of [batch,manualNumbers,previewURLs])[a[i],a[j]]=[a[j],a[i]]
    selected=batch[0]
    renderOrder()
    list.children[j].scrollIntoView({block:'nearest'})
   }
  })
  list.append(item)
 })
 badge()
}
$('numberMode').onchange=()=>{
 if(manualMode()&&!manualNumbers.length){
  manualNumbers=numbers(false).map(n=>n>0?n:'')
 }
 renderOrder()
}
function choose(){
 const v=$('choice').value.trim().toLowerCase()
 const code=Object.keys(subjects).find(k=>subjects[k].toLowerCase()===v)||Object.keys(subjects).find(k=>k.toLowerCase()===v)||''
 $('readCode').value=code
 $('num').value=code?(editing?.code===code?editing.num:nextNumber(code)):''
 badge()
}
$('choice').oninput=choose
$('choice').onfocus=e=>e.target.select()
$('num').oninput=badge
async function preview(file){
 resetBatch()
 const token=++previewToken
 batch=[];selected=null;$('save').disabled=true
 const img=$('preview')
 URL.revokeObjectURL(img.src);img.hidden=true
 $('hint').textContent='Paste, drop or select · PNG, JPG, WebP'
 if(!file)return
 const list=file instanceof Blob?[file]:Array.from(file)
 check(!editing||list.length===1,'Choose one replacement image.')
 file=list[0]
 await decode(file)
 if(token!==previewToken)return
 batch=list;selected=file
 if(list.length>1){
  img.hidden=true;img.removeAttribute('src')
  $('editor').classList.add('multi')
  $('numbering').hidden=false
  $('serialText').textContent='Start at'
  previewURLs=batch.map(f=>URL.createObjectURL(f))
  renderOrder()
 }else{img.src=URL.createObjectURL(file);img.hidden=false;badge()}
 $('hint').textContent=list.length>1?list.length+' images · Change selection':'Replace image'
 $('save').disabled=false
}
function edit(row,file){
 editing=row;editingOriginal=row?file:null
 const s=row?.source
 $('source').value=s?.kind||''
 $('examYear').value=s?.year||''
 $('examShift').value=s?.shift||''
 $('company').value=s?.company||''
 $('mockNum').value=s?.number||''
 updateSource()
 $('title').textContent=row?'Edit image':'Add image'
 $('choice').value=subjects[row?.code||$('subject').value||localStorage['last-'+db.name]]||''
 $('date').value=row?.date||today()
 choose();$('editor').showModal();$('choice').focus()
 return preview(file)
}
$('editor').onclose=()=>{resetBatch();previewToken++;batch=[];selected=null;URL.revokeObjectURL($('preview').src)}
$('add').onclick=()=>edit()
$('empty').onclick=()=>{edit();$('picker').click()}
$('drop').onclick=()=>$('picker').click()
$('capture').onclick=()=>$('camera').click()
$('camera').onchange=$('picker').onchange=guard(e=>{
 const f=Array.from(e.target.files);e.target.value=''
 if(f.length)return preview(f)
})
function receive(e,file){
 if(!file||document.querySelector('dialog[open]:not(#editor)'))return
 e.preventDefault()
 return $('editor').open?preview(file):edit(null,file)
}
document.onpaste=guard(e=>receive(e,e.clipboardData.files[0]))
document.ondragover=e=>e.preventDefault()
document.ondrop=guard(e=>{e.preventDefault();return receive(e,e.dataTransfer.files.length?e.dataTransfer.files:null)})
$('entry').onsubmit=guard(async e=>{
 e.preventDefault()
 const code=$('readCode').value,serials=badge(),id=code+serials[0],file=selected
 check(code,'Choose a listed subject or use + to add one.')
 check(file,'Select an image.')
 if(!$('numberError').hidden)return
 $('entry').inert=true
 $('save').disabled=true
 try{
  const attempt=previewToken
  const source=readSource(),items=[],group=batch.slice(),date=$('date').value,now=Date.now()
  for(const [i,file] of group.entries()){
   const n=serials[i]
   const ink=file===editingOriginal?editing?.ink:undefined
   items.push({id:code+n,code,num:n,date,source,ink,updated:now+group.length-1-i,file,thumb:await thumbnail(file,ink)})
  }
  check($('editor').open&&attempt===previewToken,'Selection changed. Please save again.')
  await commit(items,editing?[editing.id]:[])
  localStorage['last-'+db.name]=code
  $('editor').close();render()
  notify((items.length>1?items.length+' images':id)+' saved on device · '+(!account?'Connect Google Drive':!navigator.onLine?'Waiting for internet':!authorized()?'Reconnect to sync':'Queued for Drive')+(visible.some(x=>x.id===id)?'':' · Hidden by filters'))
 }finally{$('entry').inert=false;$('save').disabled=false}
})
window.addEventListener("DOMContentLoaded",guard(async()=>{
 theme(localStorage.aybRevisionTheme?localStorage.aybRevisionTheme==='dark':matchMedia('(prefers-color-scheme:dark)').matches)
 $('size').value=localStorage.aybRevisionSize||280
 $('size').oninput()
 await connect();fillSubjects();render();accountUI();if(account&&authorized())schedule(100)
}))
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').catch(()=>notify('Offline setup failed. Reload while online.'))
}
window.addEventListener('beforeinstallprompt',e=>{
 e.preventDefault()
 $('install').hidden=false
 $('install').onclick=async()=>{
  await e.prompt()
  $('install').hidden=true
 }
})

