import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import vm from 'node:vm';

const path = name => new URL('../pdf-reader/'+name, import.meta.url);
const src = name => readFile(path(name),'utf8');
const root = 'https://aiyugabharat.com/pdf-reader/';
const manifestUrl = root+'manifest.webmanifest?v=5';
const manifest = JSON.parse(await src('manifest.webmanifest'));
const html = await src('index.html');
const reader = await src('reader.js');
const install = await src('install.js');
const sw = await src('sw.js');

test('manifest retains installed app identity, scope and standalone display, and registers PDF only',()=>{
  assert.equal(new URL(manifest.id,manifestUrl).href,root);
  assert.equal(new URL(manifest.start_url,manifestUrl).href,root);
  assert.equal(new URL(manifest.scope,manifestUrl).href,root);
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.name,'AYB PDF Reader');
  assert.deepEqual(manifest.file_handlers,[{action:'/pdf-reader/',accept:{'application/pdf':['.pdf']},launch_type:'multiple-clients'}]);
  assert.equal(new URL(manifest.file_handlers[0].action,manifestUrl).href,root);
  assert.equal(manifest.launch_handler.client_mode,'navigate-new');
  assert.ok(manifest.icons.every(i=>existsSync(path(i.src))));
  assert.match(html,/href="\.\/manifest\.webmanifest\?v=5"/);
  assert.match(reader,/from '.\/install.js\?v=5'/);
  assert.match(html,/id="viewer" class="right"/);
  assert.match(reader,/getDocument\(\{data:new Uint8Array\(await file.arrayBuffer\(\)\)/);
});

async function simulate({viewerHidden=true,withLaunch=true,setupThrows=false}={}){
  const nodes=new Map();
  const el=id=>{
    if(!nodes.has(id))nodes.set(id,{hidden:id==='viewer'?viewerHidden:false,textContent:'',querySelectorAll:()=>[],showModal(){}});
    return nodes.get(id);
  };
  let consumer;
  const received=[];
  const window={addEventListener(){}};
  if(withLaunch)window.launchQueue={setConsumer(fn){if(setupThrows)throw Error('registration denied');consumer=fn}};
  const context=vm.createContext({window,document:{getElementById:el},matchMedia:()=>({matches:false,addEventListener(){}}),navigator:{userAgent:'Windows',platform:'Win32'},URL,location:{href:root},File,Promise});
  vm.runInContext(install.replace('export function setup','function setup')+'\nsetup(file=>received.push(file))',Object.assign(context,{received}));
  return {consumer,received,el};
}

test('cold and warm file launches deliver the original local File object without conversion',async()=>{
  const state=await simulate();
  const bytes=new Uint8Array([37,80,68,70,45,49,46,55,10]);
  const original=new File([bytes],'GATE Practice.PDF',{type:'application/pdf'});
  const second=new File([bytes],'signed notes.PDF'); // Windows can provide an empty MIME type
  await state.consumer({files:[]});
  await state.consumer({files:[{getFile:async()=>original}]});
  await state.consumer({files:[{getFile:async()=>second}]});
  assert.equal(state.received.length,2);
  assert.equal(state.received[0],original);
  assert.equal(state.received[1],second);
  assert.deepEqual(new Uint8Array(await state.received[0].arrayBuffer()),bytes);
});

test('rejected, incorrect and missing file handles fail safely and subsequent PDF still opens',async()=>{
  const state=await simulate({viewerHidden:false});
  await state.consumer({files:[{getFile:async()=>{throw Error('denied')}}]});
  assert.match(state.el('notice').textContent,/Could not receive/);
  await state.consumer({files:[{getFile:async()=>new File(['text'],'notes.txt',{type:'text/plain'})}]});
  assert.match(state.el('notice').textContent,/Choose a PDF/);
  await state.consumer({files:[{getFile:async()=>new File(['%PDF'],'recovery.pdf')}]});
  assert.equal(state.received.length,1);
});
test('unsupported browser and failed launch registration show a safe fallback',async()=>{
  const absent=await simulate({withLaunch:false});
  assert.match(absent.el('fileHandlingHelp').textContent,/not available/);
  const rejected=await simulate({setupThrows:true});
  assert.match(rejected.el('status').textContent,/File launching is unavailable/);
});
test('manifest requests use the network when online and packaged manifest when offline',async()=>{
  let handlers={}, cached=[], calls=[], offline=false;
  let cache={addAll:async reqs=>{cached=reqs.map(r=>r.url)},match:async key=>key===manifestUrl?new Response('cached manifest'):undefined};
  let context=vm.createContext({URL,Request,Response,Map,self:{registration:{scope:root},addEventListener:(type,fn)=>handlers[type]=fn},caches:{open:async()=>cache},fetch:async(req,options)=>{calls.push(options);if(offline)throw Error('offline');return new Response('latest manifest')}});
  vm.runInContext(sw,context);
  let installFinished;handlers.install({waitUntil:p=>installFinished=p});await installFinished;
  for(const entry of [root,manifestUrl,root+'reader.js?v=5',root+'install.js?v=5',root+'reader.css?v=5',root+'pdf.min.js',root+'pdf.worker.min.js',root+'pdf-writer.js'])assert.ok(cached.includes(entry),entry);
  for(const url of [root+'manifest.webmanifest',manifestUrl]){
    let response;handlers.fetch({request:new Request(url),respondWith:p=>response=p});
    assert.equal(await (await response).text(),'latest manifest');
    assert.equal(calls.at(-1).cache,'no-cache');
  }
  offline=true;
  let response;handlers.fetch({request:new Request(root+'manifest.webmanifest'),respondWith:p=>response=p});
  assert.equal(await (await response).text(),'cached manifest');
});
