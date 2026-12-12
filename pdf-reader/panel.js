export function openPanel(api){
  const {el}=api,box=el('panel'),area=el('panelBody'),tabs=el('sections')
  const actions=new Map()
  let controller
  function element(tag,parent,text){
    const node=document.createElement(tag)
    if(text!=null)node.textContent=text
    parent.append(node)
    return node
  }
  function button(parent,label,callback){
    const b=element('button',parent,label)
    b.type='button'
    b.onclick=async e=>{
      try{await callback(e)}catch(err){api.notify(err.message||'Action unavailable')}
    }
    return b
  }
  function field(parent,label,value,options){
    const row=element('label',parent,label)
    const input=element(options?'select':'input',row)
    if(options)for(const item of options)element('option',input,item).value=item
    input.value=value
    return input
  }
  function hide(){box.hidden=true;controller?.abort();el('toolsMenu').setAttribute('aria-expanded','false')}
  function show(name){
    if(!api.page)return
    hide()
    controller=new AbortController()
    box.hidden=false
    el('toolsMenu').setAttribute('aria-expanded','true')
    area.replaceChildren()
    area.scrollTop=0
    tabs.value=name
    const signal=controller.signal
    Promise.resolve(actions.get(name)(area,signal)).catch(e=>{if(!signal.aborted)api.notify(e.message)})
  }
  function section(name,fn){actions.set(name,fn);element('option',tabs,name)}
  Object.assign(api,{element,button,field,hide,show,section})
  tabs.onchange=()=>show(tabs.value)
  el('toolsMenu').onclick=()=>{api.end();box.hidden?show(tabs.value):hide()}
  el('hidePanel').onclick=hide
  document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()})
  api.events.addEventListener('close',hide)
}
