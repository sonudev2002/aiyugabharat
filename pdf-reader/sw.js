const version='ayb-reader-shell-pro-1';
const root=self.registration.scope;
const appFiles=['writing.js','navigation.js','reading.js','./','panel.js','reader.js?v=8','local-pdfs.js?v=7','reader.css?v=8','install.js?v=4','pdf.min.js','pdf.worker.min.js','pdf-writer.js','vector-ink.js?v=8','wasm/openjpeg.wasm','wasm/jbig2.wasm','wasm/qcms_bg.wasm','wasm/openjpeg_nowasm_fallback.js','manifest.webmanifest','icon-192.png','icon-512.png','maskable-512.png'];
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
  if(!home&&!urls.includes(req.url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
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
