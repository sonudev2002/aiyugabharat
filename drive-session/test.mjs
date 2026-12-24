import worker from './worker.mjs'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('schema.sql','utf8'))
const env={GOOGLE_CLIENT_SECRET:'fake',SESSION_KEY:btoa('x'.repeat(32)),DB:{prepare:q=>({bind:(...a)=>({run:()=>db.prepare(q).run(...a),first:()=>db.prepare(q).get(...a)})})}}
function call(path,body,app='image-gallery',Origin='https://aiyugabharat.com'){
 return worker.fetch(new Request('https://test.invalid/'+path,{method:'POST',headers:{Origin,'X-AYB-Drive':'1','Content-Type':'application/json'},body:JSON.stringify({app,...body})}),env)
}
global.fetch=async(url,{body})=>Response.json(body.has('code')?{access_token:'first',expires_in:3600,refresh_token:'private-refresh'}:{access_token:body.get('refresh_token')==='private-refresh'?'second':'wrong',expires_in:3600})
assert.equal((await call('exchange',{code:'x'},'image-gallery','https://example.com')).status,403)
let r=await (await call('exchange',{code:'x'})).json()
assert.ok(r.session&&!r.refresh_token)
const {session}=r
assert.ok(!db.prepare('SELECT payload FROM grants').get().payload.includes('private-refresh'))
assert.equal((await call('renew',{session},'revision-images')).status,401)
assert.equal((await (await call('renew',{session})).json()).access_token,'second')
assert.equal((await call('logout',{session})).status,200)
assert.equal((await call('renew',{session})).status,401)
console.log('Worker mock exchange, origin, isolation, renewal and logout passed')
