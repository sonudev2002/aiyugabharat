'use strict'
const $=id=>document.getElementById(id)
let visible=[], editing, selected, previewToken=0, timer
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
const format=d=>new Date(d+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
function notify(msg){
 const t=$('toast')
 ;([...document.querySelectorAll('dialog[open]')].at(-1)||document.body).append(t)
 t.textContent=msg;t.hidden=false
 clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,4200)
}
const guard=fn=>async e=>{try{await fn(e)}catch(err){notify(err.message)}}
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
function render(){
 const query=$('query').value.trim().toUpperCase(), code=$('subject').value
 const range=$('serial').value.trim().match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/)
 const start=$('start').value,end=$('end').value||start
 $('dates').textContent=start||end?'Date •':'Any date ▾'
 $('dates').classList.toggle('active',!!(start||end))
 visible=rows.filter(x=>x.id.includes(query)&&(!code||x.code===code)&&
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
 localStorage.aybGallerySize=$('size').value
}
function theme(dark){
 document.documentElement.classList.toggle('dark',dark)
 $('theme').textContent=dark?'☀':'☾'
 localStorage.aybGalleryTheme=dark?'dark':'light'
}
$('theme').onclick=()=>theme(!document.documentElement.classList.contains('dark'))
document.addEventListener('click',e=>{if(e.target.matches('[data-close]'))e.target.closest('dialog').close()})
$('more').onclick=$('backupLink').onclick=()=>$('options').showModal()
$('export').onclick=guard(async()=>download(await backup(),'Gallery-'+today()+'.ayb'))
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
 const old=$('custom').value,code=$('code').value.toUpperCase(),name=$('name').value.trim()
 check(old===code||!Object.hasOwn(subjects,code),'Code already in use.')
 const cats={...subjects,[code]:name}
 const moved=[],remove=[]
 if(old&&old!==code){
  delete cats[old]
  for(const x of rows.filter(r=>r.code===old)){
   remove.push(x.id)
   moved.push({...x,id:code+x.num,code,file:await original(x.id)})
  }
 }
 await commit(moved,remove,cats)
 fillSubjects();render();$('categories').close()
 if($('editor').open){$('choice').value=name;choose()}
 else notify('Subject saved')
})
function badge(){$('badge').textContent=$('readCode').value+$('num').value}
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
 const token=++previewToken
 selected=null;$('save').disabled=true
 const img=$('preview')
 URL.revokeObjectURL(img.src);img.hidden=true
 $('hint').textContent='Paste, drop or select · PNG, JPG, WebP'
 if(!file)return
 await decode(file)
 if(token!==previewToken)return
 selected=file;img.src=URL.createObjectURL(file);img.hidden=false
 $('hint').textContent='Replace image';$('save').disabled=false
}
function edit(row,file){
 editing=row
 $('title').textContent=row?'Edit image':'Add image'
 $('choice').value=subjects[row?.code||$('subject').value]||''
 $('date').value=row?.date||today()
 choose();$('editor').showModal();$('choice').focus()
 return preview(file)
}
$('editor').onclose=()=>{previewToken++;selected=null;URL.revokeObjectURL($('preview').src)}
$('add').onclick=()=>edit()
$('empty').onclick=()=>{edit();$('picker').click()}
$('drop').onclick=()=>$('picker').click()
$('picker').onchange=guard(e=>{
 const f=e.target.files[0];e.target.value=''
 if(f)return preview(f)
})
function receive(e,file){
 if(!file||document.querySelector('dialog[open]:not(#editor)'))return
 e.preventDefault()
 return $('editor').open?preview(file):edit(null,file)
}
document.onpaste=guard(e=>receive(e,e.clipboardData.files[0]))
document.ondragover=e=>e.preventDefault()
document.ondrop=guard(e=>{e.preventDefault();return receive(e,e.dataTransfer.files[0])})
$('entry').onsubmit=guard(async e=>{
 e.preventDefault()
 const code=$('readCode').value,num=+$('num').value,id=code+num,file=selected
 check(code,'Choose a listed subject or use + to add one.')
 check(file,'Select an image.')
 $('save').disabled=true
 try{
  const item={id,code,num,date:$('date').value,updated:Date.now(),file,thumb:await thumbnail(file)}
  await commit([item],editing?[editing.id]:[])
  $('editor').close();render()
  notify(id+' saved'+(visible.some(x=>x.id===id)?'':' · Hidden by filters'))
 }finally{$('save').disabled=false}
})
guard(async()=>{
 theme(localStorage.aybGalleryTheme?localStorage.aybGalleryTheme==='dark':matchMedia('(prefers-color-scheme:dark)').matches)
 $('size').value=localStorage.aybGallerySize||280
 $('size').oninput()
 await connect();fillSubjects();render()
})()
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
