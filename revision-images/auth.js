// Public OAuth Web client ID only. No secret or long-lived token belongs here.
const webClient='952066851769-42in8dcu7j90a6pv12o4bsjj6cilm38j.apps.googleusercontent.com',scope='https://www.googleapis.com/auth/drive.file'
const accountKey='ayb.revision.account'
let account=JSON.parse(localStorage.getItem(accountKey)||'null')
const guestName=()=>localStorage.aybRevisionGuest||'ayb-revision-images'
let token='',expiry=0,busy=false,authenticating=false,expiryTimer
function authorized(){return token&&Date.now()<expiry}
// Configure only after verifying ownership and deployment of the session service.
const sessionHost=''
let session='',renewing=false,renewTimer
async function sessionCall(path,body){
 const res=await fetch(sessionHost+'/'+path,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
  headers:{'Content-Type':'application/json','X-AYB-Drive':'1'},
  body:JSON.stringify({...body,app:location.pathname.split('/')[1]}),signal:AbortSignal.timeout(16000)})
 if(res.status===401)return null
 check(res.ok,'Drive renewal service unavailable. Retry shortly.')
 return res.json()
}
function dropSession(value){
 if(value&&sessionHost)return sessionCall('logout',{session:value}).catch(()=>{})
}
async function renew(){
 if(!sessionHost||!session||!navigator.onLine||renewing||authenticating)return
 const active=session
 renewing=true
 clearTimeout(renewTimer)
 try{
  const result=await sessionCall('renew',{session:active})
  if(session!==active||localStorage[accountKey]!==JSON.stringify(account))return
  if(!result){invalidateGrant(false);return}
  const user=await driveIdentity(result)
  if(user.permissionId!==account.id){invalidateGrant(false);return}
  if(session!==active||localStorage[accountKey]!==JSON.stringify(account))return
  useGrant(result.access_token,Date.now()+1000*(result.expires_in-30))
  await rememberGrant().catch(()=>{})
  lastError=''
  if(!busy)schedule(0)
 }catch{
  if(session===active)renewTimer=setTimeout(renew,60000)
 }finally{renewing=false;accountUI()}
}
function resumeSession(){
 if(session&&Date.now()+60000>=expiry)renew()
 else if(token&&!authorized())invalidateGrant()
}
window.addEventListener('online',resumeSession)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)resumeSession()})
// Only reuse a verified short-lived grant for this app, database and login.
// A non-exportable key protects against accidental plaintext exports, not same-origin script.
const grantKey=accountKey+'.grant'
const grantBytes=new TextEncoder()
function grantParams(session,iv){
 return {name:'AES-GCM',iv,additionalData:grantBytes.encode(JSON.stringify([accountKey,webClient,session.id,session.login]))}
}
async function rememberGrant(){
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const data=await crypto.subtle.encrypt(grantParams(account,iv),key,grantBytes.encode(JSON.stringify({token,expiry,session,sessionHost})))
 const tx=db.transaction('settings','readwrite')
 tx.objectStore('settings').put({key,iv,data,login:account.login},grantKey)
 await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
}
async function forgetGrant(){
 const tx=db.transaction('settings','readwrite'),store=tx.objectStore('settings')
 const read=store.get(grantKey)
 read.onsuccess=()=>{if(read.result?.login===account?.login)store.delete(grantKey)}
 await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})
}
function useGrant(value,until){
 clearTimeout(expiryTimer)
 clearTimeout(renewTimer)
 if(session)renewTimer=setTimeout(renew,Math.max(1000,until-Date.now()-60000))
 token=value;expiry=until
 expiryTimer=setTimeout(()=>{if(!authorized())invalidateGrant()},Math.max(0,until-Date.now()+50))
}
function invalidateGrant(retry=true){
 clearTimeout(expiryTimer)
 token='';expiry=0
 if(session&&retry){renew();accountUI();return}
 session='';clearTimeout(renewTimer)
 forgetGrant().catch(()=>{})
 accountUI()
}
async function restoreGrant(){
 if(!account?.login||account.database!==db.name)return
 try{
  const record=await request(db.transaction('settings').objectStore('settings').get(grantKey))
  if(!record||record.login!==account.login)return
  const bytes=await crypto.subtle.decrypt(grantParams(account,record.iv),record.key,record.data)
  const grant=JSON.parse(new TextDecoder().decode(bytes))
  if(localStorage[accountKey]!==JSON.stringify(account))return
  if(sessionHost&&sessionHost===grant.sessionHost)session=grant.session||''
  if(session&&grant.expiry<=Date.now()){renew();return}
  if(!grant.token||grant.expiry<=Date.now()){await forgetGrant();return}
  if(localStorage[accountKey]===JSON.stringify(account))useGrant(grant.token,grant.expiry)
 }catch{await forgetGrant().catch(()=>{})}
}
function accountUI(){
 $('account').textContent=account?account.email:'Revision images · this browser only'
 $('connected').hidden=$('sync').hidden=!account
 $('drive').textContent=$('authorize').textContent=!account?'Connect Google Drive':authorized()?'Google Drive':session?'Drive · Waiting':'Reconnect'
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
async function driveIdentity(response){
 check(response.access_token&&!response.error,'Authorization cancelled.')
 const res=await fetch('https://www.googleapis.com/drive/v3/about?fields=user(permissionId,emailAddress)',{signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+response.access_token}})
 check(res.ok,'Could not verify Drive account. Check that Drive API is enabled.')
 const {user}=await res.json()
 check(user.permissionId&&user.emailAddress,'Missing Drive identity.')
 return user
}
async function acceptToken(response){
 const user=await driveIdentity(response)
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
 const previous=session
 session=response.session||''
 if(previous&&previous!==session)dropSession(previous)
 account={id:user.permissionId,email:user.emailAddress,database,login:crypto.randomUUID()}
 localStorage[key]=database
 localStorage[accountKey]=JSON.stringify(account)
 useGrant(response.access_token,Date.now()+1000*(Number(response.expires_in||3600)-30))
 try{await rememberGrant()}catch{notify('Browser could not remember this session. Drive remains connected in this tab.')}
 confirmed=false;lastError='';fullScan=true
 $('options').close();$('reset').click();fillSubjects();render();accountUI()
 if(typeof schedule==='function')schedule(0)
}
function editingActive(){return !!document.querySelector('dialog[open]:not(#options)')}
const authorize=guard(async event=>{
 check(!busy&&!authenticating,'Wait for the current operation.')
 check(!renewing,'Drive connection is being restored.')
 const switching=event?.currentTarget===$('switch')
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
   if(sessionHost){
    google.accounts.oauth2.initCodeClient({client_id:client,scope,include_granted_scopes:false,ux_mode:'popup',
     ...(account&&!switching?{login_hint:account.email}:{select_account:true}),
     callback:r=>r.code?sessionCall('exchange',{code:r.code}).then(resolve,reject):reject(Error('Authorization cancelled.')),
     error_callback:()=>reject(Error('Allow Google popups and retry.'))}).requestCode()
    return
   }
   google.accounts.oauth2.initTokenClient({client_id:client||localStorage.aybRevisionClient,scope,include_granted_scopes:false,
    ...(account&&!switching?{login_hint:account.email}:{}),
    callback:resolve,error_callback:()=>reject(Error('Allow Google popups and retry.'))}).requestAccessToken({prompt:account&&!switching?'':'select_account'})
  })
  check(!busy,'Please retry after sync.')
  check(response,'Google authorization expired. Please retry.')
  try{await acceptToken(response)}
  finally{if(response.session&&session!==response.session)dropSession(response.session)}
  if(sessionHost&&!session&&authorized())notify('Google granted temporary access only. Renew Drive consent to stay connected.')
 }finally{authenticating=false;if(uploadRequested&&authorized())schedule(0)}
})
$('drive').onclick=()=>authorized()?$('more').click():authorize()
$('authorize').onclick=$('switch').onclick=authorize
$('disconnect').onclick=guard(async()=>{
 check(!busy&&!authenticating,'Wait for sync to finish.')
 if(!confirm('Log out of Drive in this app? Pending changes stay on this device for this account.'))return
 clearTimeout(expiryTimer)
 const previous=session
 session='';clearTimeout(renewTimer)
 token='';expiry=0
 localStorage.removeItem(accountKey)
 await Promise.all([forgetGrant().catch(()=>{}),dropSession(previous)])
 location.reload()
})
window.addEventListener('storage',e=>{
 if(e.key===accountKey||e.key==='aybRevisionGuest')location.reload()
})

