// Files stay separate from editable state. Scrolling updates only a small record.
const stores=['files','edits','recent'];
let connection;
function database(){
  if(connection)return connection;
  connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open('ayb-pdf-reader',1);
    request.onupgradeneeded=()=>stores.forEach(name=>request.result.createObjectStore(name));
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>{db.close();connection=null};
      resolve(db);
    };
  });
  return connection;
}
async function read(name,key){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const store=db.transaction(name).objectStore(name);
    const request=key===undefined?store.getAll():store.get(key);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function identify(bytes){
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
export const list=()=>read('recent');
export const fileFor=id=>read('files',id);
export async function restore(id){
  const [meta,edits]=await Promise.all([read('recent',id),read('edits',id)]);
  if(meta&&(!edits||edits.version!==meta.version))throw Error('Incomplete save');
  return meta?{...meta,pages:edits.pages}:null;
}
export async function save(meta,expected,file,pages){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(file?stores:pages?['recent','edits']:['recent'],'readwrite');
    const recent=tx.objectStore('recent');
    let conflict=false;
    tx.oncomplete=()=>resolve(meta.version);
    tx.onabort=()=>reject(conflict?Error('conflict'):tx.error);
    const check=recent.get(meta.id);
    check.onsuccess=()=>{
      // Never overwrite another tab's newer edits or recreate a removed copy.
      if(check.result?.version!==expected){conflict=true;tx.abort();return}
      try{
        if(file)tx.objectStore('files').put(file,meta.id);
        if(pages)tx.objectStore('edits').put({version:meta.version,pages},meta.id);
        recent.put(meta,meta.id);
      }catch{tx.abort()}
    };
  });
}
export async function remove(id){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,'readwrite');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
    for(const name of stores){
      const store=tx.objectStore(name);
      if(id)store.delete(id);else store.clear();
    }
  });
}
