const version='ayb-reader-shell-5';
const root=self.registration.scope;
const appFiles=['./','reader.js?v=5','reader.css?v=5','install.js?v=5','pdf.min.js','pdf.worker.min.js','pdf-writer.js','manifest.webmanifest?v=5','icon-192.png','icon-512.png','maskable-512.png'];
const urls=appFiles.map(name=>new URL(name,root).href);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(cache=>cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys()){
      if(name.startsWith('ayb-reader-shell-')&&name!==version)await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// Shared documents are kept in memory only, never in the offline cache.
const pending=new Map();
self.addEventListener('message',event=>{
  const source=event.source;
  if(!source?.url?.startsWith(root)||event.data?.type!=='claim-pdf')return;
  const entry=pending.get(event.data.key);
  if(entry)entry.finish();
  event.ports[0]?.postMessage(entry?.file||null);
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method==='POST'&&url.href===new URL('receive',root).href){
    let done;
    event.waitUntil(new Promise(resolve=>{done=resolve}));
    event.respondWith((async()=>{
      try{
        const file=(await req.formData()).get('document');
        if(!(file instanceof File)||!(file.type==='application/pdf'||/\.pdf$/i.test(file.name)))throw Error();
        const key=crypto.randomUUID();
        const finish=()=>{clearTimeout(timer);pending.delete(key);done()};
        const timer=setTimeout(finish,60000);
        pending.set(key,{file,finish});
        return Response.redirect(root+'?share='+key,303);
      }catch{done();return Response.redirect(root+'?share=failed',303)}
    })());
    return;
  }
  if(req.method!=='GET')return;
  const home=url.pathname===new URL(root).pathname||url.pathname===new URL('index.html',root).pathname;
  const manifest=url.origin===new URL(root).origin&&url.pathname===new URL('manifest.webmanifest',root).pathname;
  if(!home&&!manifest&&!urls.includes(req.url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    if(manifest){
      // Manifest changes must reach the browser for OS file associations to refresh.
      try{
        const response=await fetch(req,{cache:'no-cache'});
        if(response.ok)return response;
      }catch{}
      return (await cache.match(new URL('manifest.webmanifest?v=5',root).href))||Response.error();
    }
    if(home){
      try{
        const response=await fetch(req);
        if(response.ok)return response;
      }catch{}
      return (await cache.match(root))||Response.error();
    }
    return (await cache.match(req))||fetch(req);
  })());
});
