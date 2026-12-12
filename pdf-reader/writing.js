export function smooth(points,level){
  if(!level||points.length<3)return points
  return points.map((pt,i)=>!i||i===points.length-1?pt:pt.map((v,j)=>v*(1-level)+(points[i-1][j]+points[i+1][j])*level/2))
}
export default function writing(a){
  const {button,field,element}=a
  a.section('Writing',root=>{
    const mode=field(root,'Tool',a.tool==='marker'?'Highlighter':'Pen',['Pen','Highlighter','Eraser'])
    mode.onchange=()=>{a.select({Pen:'pen',Highlighter:'marker',Eraser:'eraser'}[mode.value]);a.show('Writing')}
    const id=a.tool==='hand'?'pen':a.tool,b=a.brushes[id]
    if(id==='eraser'){
      button(root,'Use partial eraser',()=>{a.select('eraser');a.hide()})
      button(root,'Clear this page',()=>{if(confirm('Clear ink on this page?')){a.page.marks=[];a.page.future=[];a.refresh(a.page);a.changed()}})
      return
    }
    const color=field(root,'Custom ink',b.color);color.type='color'
    const hex=field(root,'Hex color',b.color)
    color.oninput=()=>hex.value=color.value
    hex.onchange=()=>{if(/^#[0-9a-f]{6}$/i.test(hex.value))color.value=hex.value}
    function slider(label,min,max,val){const f=field(root,label,'');Object.assign(f,{type:'range',min,max,value:val});return f}
    const alpha=slider('Opacity',5,100,(b.alpha??(id==='marker'?.38:1))*100)
    const width=slider('Thickness',1,65,b.width||b.sizes[b.index])
    const smoothing=slider('Smoothing',0,80,(b.smooth||0)*100)
    const pen=field(root,'Stylus only','');pen.type='checkbox';pen.checked=a.penOnly
    const pressure=field(root,'Use initial pen pressure','');pressure.type='checkbox';pressure.checked=b.pressure
    function apply(){
      Object.assign(b,{color:color.value,alpha:+alpha.value/100,width:+width.value,smooth:+smoothing.value/100,pressure:pressure.checked})
      a.penOnly=pen.checked;a.select(id);a.hide()
    }
    button(root,'Apply and write',apply)
    const presets=JSON.parse(localStorage.getItem('ayb-pens')||'[]')
    button(root,'Save preset',()=>{apply();localStorage.setItem('ayb-pens',JSON.stringify([{...b,id},...presets].slice(0,10)))})
    for(const preset of presets)button(root,preset.id+' · '+preset.color+' · '+preset.width,()=>{Object.assign(a.brushes[preset.id],preset);a.select(preset.id);a.hide()}).style.borderLeft='6px solid '+preset.color
    element('small',root,'Presets are stored in this browser.')
  })
}
