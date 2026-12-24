const fields='id,name,appProperties,parents,trashed,mimeType,size,createdTime'
const driveRoot='https://www.googleapis.com/'
async function api(path,params={},method='GET',body,contentType){
 check(authorized(),'Reconnect Google Drive.')
 const headers={Authorization:'Bearer '+token}
 if(contentType)headers['Content-Type']=contentType
 const url=driveRoot+(body instanceof Blob?'upload/':'')+'drive/v3/'+path+'?'+new URLSearchParams(params)
 const response=await fetch(url,{method,body,headers,signal:AbortSignal.timeout(120000)})
 if(response.status===401&&headers.Authorization==='Bearer '+token)invalidateGrant()
 if(!response.ok){
  const err=Error('Drive '+response.status+' · '+((await response.json().catch(()=>null))?.error?.message||'Retry sync.'))
  err.status=response.status;throw err
 }
 return params.alt==='media'?response.blob():response.json()
}
const drive={
 async changes(cursor){
  const files=[]
  if(!cursor){
   cursor=(await api('changes/startPageToken')).startPageToken
   let pageToken
   do{
    const page=await api('files',{q:"trashed=false and appProperties has { key='gallery' and value='ayb-revision-v1' }",
     pageSize:1000,fields:'nextPageToken,files('+fields+')',...(pageToken?{pageToken}:{})})
    files.push(...(page.files||[]).filter(f=>f.appProperties?.gallery==='ayb-revision-v1'));pageToken=page.nextPageToken
   }while(pageToken)
  }
  for(;;){
   const data=await api('changes',{pageToken:cursor,pageSize:1000,fields:'nextPageToken,newStartPageToken,changes(fileId,removed,file('+fields+'))'})
   for(const c of data.changes||[]){
    if(c.removed||c.file?.trashed)files.push({id:c.fileId,trashed:true})
    else if(c.file?.appProperties?.gallery==='ayb-revision-v1')files.push(c.file)
   }
   if(!data.nextPageToken)return {files,cursor:data.newStartPageToken}
   cursor=data.nextPageToken
  }
 },
 read:id=>api('files/'+encodeURIComponent(id),{alt:'media'}),
 patch:(id,values,params={})=>api('files/'+encodeURIComponent(id),{fields,...params},'PATCH',JSON.stringify(values),'application/json'),
 async create(key,name,parent,file){
  // Keep the same pre-generated Drive ID if a response is lost.
  const slot='ayb.revision.id.'+account.id+'.'+key
  const id=localStorage[slot]||(await api('files/generateIds',{count:1})).ids[0]
  localStorage[slot]=id
  const metadata={id,name,parents:[parent],appProperties:{gallery:'ayb-revision-v1',key},
   mimeType:file?.type||'application/vnd.google-apps.folder'}
  let result
  try{
   if(!file)result=await api('files',{fields},'POST',JSON.stringify(metadata),'application/json')
   else{
    const boundary='ayb'+crypto.randomUUID()
    const body=new Blob(['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
     JSON.stringify(metadata),'\r\n--'+boundary+'\r\nContent-Type: '+file.type+'\r\n\r\n',file,'\r\n--'+boundary+'--'])
    result=await api('files',{uploadType:'multipart',fields},'POST',body,'multipart/related; boundary='+boundary)
   }
  }catch(e){
   if(e.status!==409)throw e
   result=await api('files/'+id,{fields})
  }
  check(result.id===id&&result.appProperties?.key===key&&!result.trashed&&(!file||+result.size===file.size),'Drive verification failed.')
  return result
 }
}
function directory(files){
 const keys=new Map()
 for(const f of Object.values(files).sort((a,b)=>a.id.localeCompare(b.id))){
  const key=f.appProperties?.key
  if(key&&!f.trashed&&!keys.has(key))keys.set(key,f)
 }
 async function put(key,name,parent,blob){
  if(!keys.has(key)){
   const f=await drive.create(key,name,parent,blob)
   files[f.id]=f;keys.set(key,f)
  }
  return keys.get(key)
 }
 async function folder(path){
  let parent='root',key='folder'
  for(const name of ['AYB Revision Images',...path]){
   key+='/'+name
   parent=(await put(key,name,parent)).id
  }
  return parent
 }
 return {keys,put,folder}
}

