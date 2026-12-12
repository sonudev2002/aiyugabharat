export const clampZoom=n=>Math.max(.25,Math.min(16,n))
export default function reading(a){
  const {button,element,field,desk}=a
  let trail=[],cursor=-1,travel=false
  a.events.addEventListener('close',()=>{trail=[];cursor=-1;desk.classList.remove('focusMode')})
  a.events.addEventListener('page',()=>{
    const page=a.page
    if(!page)return
    if(!travel&&trail[cursor]!==page){trail.splice(++cursor);trail.push(page)}
    a.el('progressRead').value=(page.index+1)/a.pages.length
  })
  const go=n=>{if(trail[cursor+n]&&a.pages.includes(trail[cursor+n])){travel=true;a.jump(trail[cursor+=n].index);travel=false}}
  a.section('Reading',root=>{
    const v=a.view(a.page)
    element('h3',root,a.file.name)
    element('small',root,Math.ceil(a.file.size/1024)+' KB · '+a.pages.length+' pages · '+Math.round(v.width)+' × '+Math.round(v.height)+' pt')
    const mode=field(root,'Layout',a.mode,['Continuous','Single page','Two pages','Book'])
    mode.onchange=()=>a.setMode(mode.value)
    const scale=field(root,'Zoom %',Math.round(a.zoom*100))
    Object.assign(scale,{type:'number',min:25,max:1600})
    scale.onchange=()=>{if(scale.reportValidity()&&scale.value)a.layout(+scale.value/100)}
    const fit=()=>{const p=a.view(a.page);return (desk.clientHeight-32)*p.width/((desk.clientWidth-32)*p.height)*(a.columns)}
    for(const [label,fn] of [['Fit width',()=>1],['Fit height',fit],['Fit page',()=>Math.min(1,fit)]])
      button(root,label,()=>{a.layout(fn());scale.value=Math.round(a.zoom*100)})
    button(root,'First page',()=>a.jump(0));button(root,'Last page',()=>a.jump(a.pages.length-1))
    button(root,'Go back',()=>go(-1));button(root,'Go forward',()=>go(1))
    button(root,'Focus mode',()=>{a.hide();desk.classList.toggle('focusMode')})
    if(document.fullscreenEnabled)button(root,'Toggle full screen',()=>document.fullscreenElement?document.exitFullscreen():a.viewer.requestFullscreen())
  })
  desk.addEventListener('wheel',e=>{
    if(!e.ctrlKey||a.busy)return
    e.preventDefault();a.layout(clampZoom(a.zoom*(e.deltaY<0?1.15:1/1.15)))
  },{passive:false})
  desk.ondblclick=()=>{if(a.tool==='hand')a.layout(a.zoom===1?2:1)}
  document.addEventListener('keydown',e=>{
    if(!a.page||a.busy||e.target.closest('input,textarea,select,dialog'))return
    if(e.key==='Escape')desk.classList.remove('focusMode')
    if(e.key==='Home'||e.key==='End'){e.preventDefault();a.jump(e.key==='Home'?0:a.pages.length-1)}
  })
}
