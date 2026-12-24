const prefix='ayb-revision-images-shell-'
const cacheName=prefix+'10'
const assets=['./','index.html','backup.js','sync.js','drive.js','auth.js','ink.js','store.js','app.js','pdf.js','viewer.js','style.css','manifest.webmanifest?v=2','icon.svg','icon-192.png','icon-512.png']
self.addEventListener('install',e=>{
 e.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  // Revalidate the whole shell before replacing a previous offline version.
  await cache.addAll(assets.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})))
  // Existing documents keep their unsaved work. Next navigation gets the update.
  await self.skipWaiting()
 })())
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

