// ZIP method 0. Original images already use compression.
const utf8=new TextEncoder()
const table=Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?(n>>>1)^0xedb88320:n>>>1
 return n>>>0
})
function crc32(bytes){
 let n=0xffffffff
 for(const b of bytes)n=table[(n^b)&255]^(n>>>8)
 return (n^0xffffffff)>>>0
}
async function zip(parts){
 const local=[],directory=[]
 let offset=0,size=0
 check(parts.length<65535,'Too many files for ZIP32.')
 for(const [path,file] of parts){
  const name=utf8.encode(path)
  const crc=crc32(new Uint8Array(await file.arrayBuffer()))
  for(const central of [false,true]){
   const h=new DataView(new ArrayBuffer(central?46:30))
   const short=(i,n)=>h.setUint16(i,n,true),long=(i,n)=>h.setUint32(i,n,true)
   const p=central?6:4
   long(0,central?0x02014b50:0x04034b50)
   if(central){short(4,20);long(42,offset)}
   short(p,20);short(p+8,33)
   long(p+10,crc);long(p+14,file.size);long(p+18,file.size);short(p+22,name.length)
   if(central){directory.push(h,name);size+=46+name.length}
   else local.push(h,name,file)
  }
  offset+=30+name.length+file.size
  check(offset+size<0xffffffff,'Backup exceeds the 4 GB ZIP32 limit.')
 }
 const end=new DataView(new ArrayBuffer(22))
 end.setUint32(0,0x06054b50,true)
 end.setUint16(8,parts.length,true);end.setUint16(10,parts.length,true)
 end.setUint32(12,size,true);end.setUint32(16,offset,true)
 return new Blob([...local,...directory,end],{type:'application/zip'})
}
async function unzip(blob){
 const result=new Map()
 let offset=0
 while(offset+4<blob.size){
  const h=new DataView(await blob.slice(offset,offset+30).arrayBuffer())
  if(h.getUint32(0,true)===0x02014b50)return result
  check(h.getUint32(0,true)===0x04034b50&&h.getUint16(8,true)===0,'Choose an exported AYB Revision Images ZIP.')
  const size=h.getUint32(18,true),len=h.getUint16(26,true)
  const path=await blob.slice(offset+30,offset+30+len).text()
  offset+=30+len+h.getUint16(28,true)
  const file=blob.slice(offset,offset+size)
  check(file.size===size&&crc32(new Uint8Array(await file.arrayBuffer()))===h.getUint32(14,true),'Corrupt backup.')
  result.set(path,file);offset+=size
 }
 throw Error('Incomplete ZIP.')
}
async function availableOriginal(row){
 const file=await original(row.id)
 if(file)return file
 check(authorized()&&navigator.onLine,'Reconnect to download this original.')
 return fetchOriginal(row)
}
async function backup(){
 const version=revision,items=[],parts=[]
 for(const {id,code,num,date,source,ink,updated,uuid,...other} of rows){
  const file=await availableOriginal({id,...other})
  const path=code+'/'+id+'.'+extension(file.type)
  parts.push([path,file])
  items.push({id,code,num,date,source,ink,updated,uuid,path,type:file.type})
 }
 check(version===revision,'Gallery changed during export. Retry.')
 parts.push(['revision.json',new Blob([JSON.stringify({format:'AYB-REVISION-1',subjects,items})])])
 return zip(parts)
}
async function restore(blob,merge=false){
 const parts=await unzip(blob)
 check(parts.has('revision.json'),'Missing revision.json.')
 const data=JSON.parse(await parts.get('revision.json').text())
 check(data.format==='AYB-REVISION-1'&&Array.isArray(data.items),'Invalid revision backup.')
 const cats={...subjects},add=[],used=new Set(rows.map(row=>row.id)),known=new Set(rows.map(row=>row.uuid))
 for(const [code,name] of Object.entries(data.subjects)){
  check(/^[A-Z]{1,12}$/.test(code)&&(!Object.hasOwn(cats,code)||cats[code]===name),'Conflicting subject '+code)
  cats[code]=name
 }
 validate(cats,data.items)
 for(let {id,uuid,code,num,date,source,ink,updated,type,path} of data.items){
  check(typeof uuid==='string'&&/^[a-f0-9-]{36}$/.test(uuid)&&types.includes(type)&&parts.has(path),'Invalid revision item.')
  if(known.has(uuid)||(!merge&&used.has(id)))continue
  while(used.has(id))id=code+(++num)
  const file=parts.get(path).slice(0,undefined,type)
  add.push({id,uuid,code,num,date,source,ink,updated,file,thumb:await thumbnail(file,ink)})
  known.add(uuid);used.add(id)
 }
 await commit(add,[],cats)
 return add.length+' imported · '+(data.items.length-add.length)+' existing IDs skipped'
}
async function usage(){
 if(!navigator.storage?.estimate)return
 const {usage,quota}=await navigator.storage.estimate()
 const mb=n=>(n/1048576).toFixed(1)+' MB'
 $('usage').textContent='Site storage · '+mb(usage)+' used · '+mb(quota-usage)+' available'+(quota-usage<52428800?' · Low storage. Export a backup.':'')
}
async function evict(list){
 check(authorized()&&navigator.onLine&&!busy&&!queue.length&&confirmed,'Sync first. Pending changes are protected.')
 const before=revision
 const keep=[]
 for(const row of list){
  if(!row.asset||row.evicted)continue
  const meta=await api('files/'+row.asset,{fields})
  check(!meta.trashed&&meta.appProperties?.key?.endsWith(row.hash),'Drive original unavailable.')
  keep.push({...row,evicted:true})
 }
 check(before===revision&&!busy,'Sync changed. Retry.')
 await commit(keep,keep.map(r=>r.id),subjects,cloud)
 render();usage();notify('Removed '+keep.length+' local originals. Thumbnails remain.')
}
$('removeAll').onclick=guard(async()=>{
 if(confirm('Remove downloaded originals from this device? Keep thumbnails and Google Drive originals.'))await evict(rows)
})

