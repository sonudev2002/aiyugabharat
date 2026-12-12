export function setup(open){
  const el=id=>document.getElementById(id);
  const install=el('install'),steps=el('steps'),offline=el('offline');
  const platform=/android/i.test(navigator.userAgent)?'android':/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'ios':'windows';
  const installed=matchMedia('(display-mode: standalone)');
  let prompt;
  function sync(){install.hidden=installed.matches||!!navigator.standalone}
  sync();
  installed.addEventListener?.('change',sync);
  function guide(){
    for(const item of steps.querySelectorAll('details'))item.open=item.id===platform;
    steps.showModal();
  }
  el('guide').onclick=guide;
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e});
  window.addEventListener('appinstalled',()=>{install.hidden=true;prompt=null});
  install.onclick=async()=>{
    if(!prompt)return guide();
    const event=prompt;prompt=null;
    try{await event.prompt();await event.userChoice}catch{guide()}
  };
  const report=message=>{
    const target=el('viewer').hidden?el('status'):el('notice');
    target.textContent=message;
  };
  const failed=()=>report('Could not receive the PDF. Choose Open PDF to select it.');
  const supportsFileLaunch=typeof window.launchQueue?.setConsumer==='function';
  el('fileHandlingHelp').textContent=supportsFileLaunch
    ? 'This browser supports file launching. Windows registration still requires installation and your permission.'
    : 'File launching is not available in this browser. Use current desktop Edge or Chrome to install and register the reader.';
  // Register before waiting for the service worker. The browser delivers the
  // local File directly, including on a cold start or an offline launch.
  if(supportsFileLaunch){
    let pending=Promise.resolve();
    try{
      window.launchQueue.setConsumer(launch=>{
        const handle=launch?.files?.[0];
        if(!handle)return; // Ordinary app startup.
        pending=pending.then(async()=>{
          const file=await handle.getFile();
          if(!(file instanceof File)||!(file.type==='application/pdf'||/\.pdf$/i.test(file.name))){
            report('Choose a PDF document (.pdf).');
            return;
          }
          await open(file);
          if(launch.files.length>1)report('Open additional PDFs separately to keep each document in its own reader.');
        }).catch(failed);
        return pending;
      });
    }catch{report('File launching is unavailable. Choose Open PDF to select a document.')}
  }
  const key=new URL(location.href).searchParams.get('share');
  if(key)history.replaceState(null,'',location.pathname);
  if(!('serviceWorker' in navigator)){
    if(key)failed();
    return;
  }
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready)
    .then(reg=>{
      offline.textContent='Ready offline';
      if(!key)return;
      const channel=new MessageChannel();
      const timer=setTimeout(()=>{channel.port1.close();failed()},8000);
      channel.port1.onmessage=e=>{
        clearTimeout(timer);channel.port1.close();
        if(e.data instanceof File)open(e.data);else failed();
      };
      reg.active.postMessage({type:'claim-pdf',key},[channel.port2]);
    }).catch(()=>{offline.textContent='Offline mode unavailable';if(key)failed()});
}
