const prefix='ayb-revision-images-shell-'
const cacheName=prefix+'5'
const assets=['./','index.html','backup.js','sync.js','drive.js','auth.js','ink.js','store.js','app.js','pdf.js','viewer.js','style.css','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png']
self.addEventListener('install',e=>{
 e.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)))
})
self.addEventListener('activate',e=>{
 e.waitUntil((async()=>{
  for(const key of await caches.keys()){
   if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
  }
  await self.clients.claim()
 })())
})
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 e.respondWith((async()=>{
  const cache=await caches.open(cacheName)
  return await cache.match(e.request,{ignoreSearch:true})||fetch(e.request)
 })())
})

