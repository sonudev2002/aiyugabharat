// PDF coordinates use a decimal grammar without exponent notation.
const numbers=(...values)=>values.map(n=>Number(n.toFixed(5))).join(' ');

// Intersect the current clip with the complement of a round-ended segment.
// Each segment gets its own clip so overlaps and loops stay erased.
function subtract(a,b,r,box){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  const u=length?dx/length:1,v=length?dy/length:0;
  const pt=(x,y)=>numbers(a[0]+u*x-v*y,a[1]+v*x+u*y);
  const k=r*.55228475,L=length;
  return [box,pt(0,r)+' m',pt(L,r)+' l',
    pt(L+k,r),pt(L+r,k),pt(L+r,0)+' c',
    pt(L+r,-k),pt(L+k,-r),pt(L,-r)+' c',pt(0,-r)+' l',
    pt(-k,-r),pt(-r,-k),pt(-r,0)+' c',
    pt(-r,k),pt(-k,r),pt(0,r)+' c h W* n'].join(' ');
}

export async function appendInk(page,marks,viewport,[x0,y0,x1,y1]){
  const ctx=page.doc.context;
  const w=x1-x0,h=y1-y0,box=numbers(x0,y0,w,h)+' re';
  const groups=[{lines:[],cuts:[]}];
  let alpha;
  for(const stroke of marks){
    const pts=stroke.points.map(([x,y])=>viewport.convertToPdfPoint(x*viewport.width,y*viewport.height));
    const width=stroke.weight*Math.max(w,h);
    let group=groups.at(-1);
    if(stroke.kind==='eraser'){
      if(!group.lines.length)continue;
      for(let i=1;i<Math.max(2,pts.length);i++)
        group.cuts.push(subtract(pts[i-1],pts[i]||pts[0],width/2,box));
      continue;
    }
    if(group.cuts.length){group={lines:[],cuts:[]};groups.push(group)}
    if(stroke.png){
      const image=await page.doc.embedPng(stroke.png);
      const name=page.node.newXObject('Insert',image.ref);
      const [[x,y],[r,s],[u,v]]=pts;
      group.lines.push('q',numbers(r-x,s-y,x-u,y-v,u,v)+' cm',name+' Do Q');
      continue;
    }
    const marker=stroke.kind==='marker';
    if(marker&&!alpha)alpha=page.node.newExtGState('AYB',ctx.obj({Type:'ExtGState',CA:.38}));
    const color=stroke.color.slice(1).match(/../g).map(c=>parseInt(c,16)/255);
    if(pts.length===1)pts.push(pts[0]);
    group.lines.push('q',marker?alpha+' gs':'',numbers(...color)+' RG',numbers(width)+' w',
      ...pts.map((p,i)=>numbers(...p)+(i?' l':' m')),'S Q');
  }
  // Apply later erasers first, then restore one clip at a time in drawing
  // order. Limit graphics-state depth even for long editing sessions.
  const ops=['q 1 J 1 j'];
  for(let start=0;start<groups.length;start+=20){
    const end=Math.min(groups.length,start+20);
    ops.push('q');
    for(let i=groups.length-1;i>=start;i--){
      if(i<end)ops.push('q');
      ops.push(groups[i].cuts.join('\n'));
    }
    for(let i=start;i<end;i++)ops.push(groups[i].lines.join('\n'),'Q');
    ops.push('Q');
  }
  ops.push('Q');
  page.node.addContentStream(ctx.register(ctx.flateStream(ops.join('\n')+'\n')));
}

