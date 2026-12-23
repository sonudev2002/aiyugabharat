// Public OAuth Web client ID only. No secret or long-lived token belongs here.
const webClient='952066851769-42in8dcu7j90a6pv12o4bsjj6cilm38j.apps.googleusercontent.com',scope='https://www.googleapis.com/auth/drive.file'
const accountKey='ayb.revision.account'
let account=JSON.parse(localStorage.getItem(accountKey)||'null')
const guestName=()=>localStorage.aybRevisionGuest||'ayb-revision-images'
let token='',expiry=0,busy=false,authenticating=false,expiryTimer
function authorized(){return token&&Date.now()<expiry}
function accountUI(){
 $('account').textContent=account?account.email:'Revision images · this browser only'
 $('connected').hidden=$('sync').hidden=!account
 $('drive').textContent=$('authorize').textContent=!account?'Connect Google Drive':authorized()?'Google Drive':'Reconnect'
 $('privacy').textContent=account?'Revision images linked to '+account.email+'.':'Saved only in this browser on this device.'
 $('authorize').hidden=!!authorized()
 if(typeof showStatus==='function')showStatus()
 if(typeof usage==='function')usage()
}
function loadGIS(){
 if(window.google?.accounts?.oauth2)return Promise.resolve()
 return new Promise((resolve,reject)=>{
  const s=document.createElement('script')
  s.src='https://accounts.google.com/gsi/client'
  s.onload=resolve;s.onerror=()=>reject(Error('Google unavailable. Check your connection.'))
  document.head.append(s)
 })
}
async function acceptToken(response){
 check(response.access_token&&!response.error,'Authorization cancelled.')
 const res=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress)',{headers:{Authorization:'Bearer '+response.access_token}})
 check(res.ok,'Could not verify Drive account. Check that Drive API is enabled.')
 const {user}=await res.json()
 check(user.permissionId&&user.emailAddress,'Missing Drive identity.')
 const key='ayb.revision.drive.'+user.permissionId
 check((account?.database||guestName())===db.name,'Gallery changed. Reload first.')
 check(!editingActive(),'Close the editor first.')
 if(account&&account.id!==user.permissionId&&!confirm('Switch to '+user.emailAddress+'? Each account keeps its own revision collection.'))return
 let database=localStorage[key]||key
 if(!account&&(rows.length||Object.keys(subjects).length>13)){
  if(!confirm('Merge this revision collection with '+user.emailAddress+' and sync its images?'))return
  if(!localStorage[key]){
   database=db.name
   localStorage.aybRevisionGuest='ayb-revision-guest-'+crypto.randomUUID()
  }else{
   const saved=await backup()
   const old=db
   try{await connect(database);await restore(saved,true)}
   catch(e){db=old;await reload();throw e}
   old.close()
   localStorage.aybRevisionGuest='ayb-revision-guest-'+crypto.randomUUID()
  }
 }
 if(database!==db.name){
  const old=db
  await connect(database);old.close()
 }
 account={id:user.permissionId,email:user.emailAddress,database}
 localStorage[key]=database
 localStorage[accountKey]=JSON.stringify(account)
 token=response.access_token;expiry=Date.now()+1000*(response.expires_in-30)
 clearTimeout(expiryTimer)
 expiryTimer=setTimeout(()=>{token='';accountUI()},Math.max(0,expiry-Date.now()))
 confirmed=false;lastError='';fullScan=true
 $('options').close();$('reset').click();fillSubjects();render();accountUI()
 if(typeof schedule==='function')schedule(0)
}
function editingActive(){return !!document.querySelector('dialog[open]:not(#options)')}
const authorize=guard(async()=>{
 check(!busy&&!authenticating,'Wait for the current operation.')
 const client=webClient||localStorage.aybRevisionClient
 if(!client){
  const value=prompt('Google Drive setup · Enter the public Web client ID for this site. Never enter a secret.')
  if(!value)return
  check(/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(value.trim()),'Invalid Web client ID.')
  localStorage.aybRevisionClient=value.trim()
 }
 authenticating=true
 try{
  await loadGIS()
  const response=await new Promise((resolve,reject)=>{
   google.accounts.oauth2.initTokenClient({client_id:client||localStorage.aybRevisionClient,scope,include_granted_scopes:false,
    callback:resolve,error_callback:()=>reject(Error('Allow Google popups and retry.'))}).requestAccessToken({prompt:'select_account'})
  })
  check(!busy,'Please retry after sync.')
  await acceptToken(response)
 }finally{authenticating=false;if(uploadRequested&&authorized())schedule(0)}
})
$('drive').onclick=()=>authorized()?$('more').click():authorize()
$('authorize').onclick=$('switch').onclick=authorize
$('disconnect').onclick=guard(()=>{
 check(!busy&&!authenticating,'Wait for sync to finish.')
 if(!confirm('Disconnect Google Drive? Pending changes stay on this device for this account.'))return
 // The two apps share an OAuth client. Only disconnect this app locally.
 clearTimeout(expiryTimer)
 token='';localStorage.removeItem(accountKey);location.reload()
})
window.addEventListener('storage',e=>{
 if(e.key===accountKey||e.key==='aybRevisionGuest')location.reload()
})

