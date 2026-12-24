const origin='https://aiyugabharat.com'
const client_id='952066851769-42in8dcu7j90a6pv12o4bsjj6cilm38j.apps.googleusercontent.com'
const scope='https://www.googleapis.com/auth/drive.file'
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS',
 'Access-Control-Allow-Headers':'Content-Type, X-AYB-Drive','Cache-Control':'no-store','Vary':'Origin'}
const reply=(data,status=200)=>Response.json(data,{status,headers})
async function hash(s){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
 return btoa(String.fromCharCode(...new Uint8Array(digest)))
}
async function handle(req,env){
 if(req.headers.get('Origin')!==origin)return new Response(null,{status:403})
 if(req.method==='OPTIONS')return new Response(null,{headers})
 if(req.method!=='POST'||req.headers.get('X-AYB-Drive')!=='1'||req.headers.get('Content-Type')!=='application/json')return reply({},403)
 const path=new URL(req.url).pathname
 const {app,code,session}=await req.json()
 if(!['revision-images','image-gallery'].includes(app))return reply({},400)
 if(!env.GOOGLE_CLIENT_SECRET||!env.DB||!env.SESSION_KEY)return reply({},503)
 const secret=await crypto.subtle.importKey('raw',Uint8Array.from(atob(env.SESSION_KEY),x=>x.charCodeAt(0)),'AES-GCM',false,['encrypt','decrypt'])
 const db=env.DB
 let params,id,previous
 if(path==='/exchange'&&typeof code==='string'&&code.length>0&&code.length<4096){
  params={grant_type:'authorization_code',code,redirect_uri:origin}
 }else if(['/renew','/logout'].includes(path)&&typeof session==='string'&&/^[a-f0-9]{64}$/.test(session)){
  id=await hash(app+':'+session)
  if(path==='/logout'){
   await db.prepare('DELETE FROM grants WHERE id=?').bind(id).run()
   return reply({ok:true})
  }
  previous=await db.prepare('SELECT payload FROM grants WHERE id=? AND expires>?').bind(id,Date.now()).first()
  if(!previous)return reply({},401)
  const bytes=Uint8Array.from(atob(previous.payload),x=>x.charCodeAt(0))
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(id)},secret,bytes.slice(12))
  params={grant_type:'refresh_token',refresh_token:new TextDecoder().decode(data)}
 }else return reply({},400)
 const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({...params,client_id,client_secret:env.GOOGLE_CLIENT_SECRET}),signal:AbortSignal.timeout(12000)})
 const result=await res.json()
 if(!res.ok){
  if(result.error==='invalid_grant'){
   if(id)await db.prepare('DELETE FROM grants WHERE id=?').bind(id).run()
   return reply({},401)
  }
  return reply({},502)
 }
 if(!result.access_token||!result.expires_in||result.scope&&result.scope!==scope)return reply({},403)
 const output={access_token:result.access_token,expires_in:result.expires_in}
 if(!id){
  if(!result.refresh_token)return reply(output)
  output.session=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')
  id=await hash(app+':'+output.session)
 }
 const until=Date.now()+180*86400000
 if(result.refresh_token){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)},secret,new TextEncoder().encode(result.refresh_token))
  const payload=btoa(String.fromCharCode(...iv,...new Uint8Array(encrypted)))
  if(previous)await db.prepare('UPDATE grants SET payload=?,expires=? WHERE id=?').bind(payload,until,id).run()
  else await db.prepare('INSERT INTO grants(id,payload,expires) VALUES(?,?,?)').bind(id,payload,until).run()
 }else await db.prepare('UPDATE grants SET expires=? WHERE id=?').bind(until,id).run()
 return reply(output)
}
export default {
 async fetch(req,env){try{return await handle(req,env)}catch{return reply({},503)}},
 async scheduled(event,env){await env.DB.prepare('DELETE FROM grants WHERE expires<=?').bind(Date.now()).run()}
}
