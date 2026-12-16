const days=['D1','D3','D7','D15','D30'];
const types=['Conceptual','Formula','Silly mistake','Arithmetic','Logical','Time management','Guesswork','Recall'];
const subjects=['General Aptitude','Engineering Mathematics','Discrete Mathematics','Digital Logic','Computer Organization','Programming in C','Data Structures','Algorithms','Theory of Computation','Compiler Design','Operating Systems','Databases','Computer Networks'];

export function mistakeDialog(onPlace){
  const dialog=document.createElement('dialog');
  dialog.id='mistakeDialog';
  dialog.setAttribute('aria-labelledby','mistakeTitle');
  dialog.innerHTML=`<form>
    <header><strong id="mistakeTitle">Mistake notebook</strong><button type="button" aria-label="Close mistake form">×</button></header>
    <div class="facts">
      <label>Subject<input list="subjects" name="subject" maxlength="70" placeholder="Select or type" required autofocus></label>
      <datalist id="subjects">${subjects.map(s=>'<option value="'+s+'"></option>').join('')}</datalist>
      <label>Topic name<input name="topic" maxlength="100" placeholder="e.g. Cache mapping" required></label>
      <label>Mistake type<select name="kind" required><option value="">Select type</option>${types.map(s=>'<option>'+s+'</option>').join('')}</select></label>
      <label>Date<input type="date" name="date" required></label>
    </div>
    <div class="notes">
      <label>My mistake<textarea name="mistake" maxlength="600" rows="4" placeholder="What did I get wrong?" required></textarea></label>
      <label>Root cause<textarea name="cause" maxlength="600" rows="4" placeholder="Why did it happen?"></textarea></label>
    </div>
    <div class="revisions"><b>Revision</b>${days.map(day=>'<label><input type="checkbox" name="revision" value="'+day+'">'+day+'</label>').join('')}</div>
    <footer><small>Use the hand tool to tick revisions on the page.</small><button>Preview on page</button></footer>
  </form>`;
  document.body.append(dialog);
  const form=dialog.querySelector('form');
  form.querySelector('header button').onclick=()=>dialog.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const data=new FormData(form);
    const card={...Object.fromEntries(data),checks:days.map(day=>data.getAll('revision').includes(day))};
    dialog.close();
    onPlace({...renderCard(card),card});
  };
  return {dialog,reset:()=>form.reset(),open(){
    const now=new Date();
    form.elements.date.value||=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
    dialog.showModal();
  }};
}

export function wrap(ctx,value,max){
  const lines=[];
  for(const row of value.split('\n')){
    let line='';
    for(const token of row.split(/(\s+)/)){
      if(line&&ctx.measureText(line+token).width>max){lines.push(line.trimEnd());line=''}
      if(!token)continue;
      if(ctx.measureText(token).width<=max){line+=token;continue}
      for(const ch of token){
        if(line&&ctx.measureText(line+ch).width>max){lines.push(line);line=''}
        line+=ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

function renderCard(card){
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  const W=1800,ink='#142c48',teal='#007c75',rule='#b1ccd1';
  const rows=[
    [['Subject',card.subject,450],['Topic name',card.topic,550],['Mistake type',card.kind,450],['Date',card.date,350]],
    [['My mistake',card.mistake,900],['Root cause',card.cause,900]]
  ];
  ctx.font='36px Arial';
  const cells=rows.map(row=>row.map(([title,value,w])=>({title,w,lines:wrap(ctx,value,w-60)})));
  const heights=cells.map(row=>88+46*Math.max(...row.map(cell=>cell.lines.length)));
  const H=heights[0]+heights[1]+106;
  const scale=Math.min(1,6000/H);
  c.width=Math.round(W*scale);c.height=Math.round(H*scale);
  ctx.scale(scale,scale);ctx.fillStyle='white';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#edf8f6';ctx.fillRect(0,H-106,W,106);
  let y=0;
  cells.forEach((row,i)=>{
    let x=0;
    for(const {title,w,lines} of row){
      ctx.strokeStyle=rule;ctx.lineWidth=2;ctx.strokeRect(x,y,w,heights[i]);
      ctx.font='bold 29px Arial';ctx.fillStyle=teal;ctx.fillText(title,x+30,y+44);
      ctx.font='36px Arial';ctx.fillStyle=ink;
      lines.forEach((line,j)=>ctx.fillText(line,x+30,y+97+j*46));
      x+=w;
    }
    y+=heights[i];
  });
  ctx.font='bold 34px Arial';ctx.fillText('Revision',30,y+65);
  days.forEach((day,i)=>{
    const x=330+300*i;
    ctx.strokeStyle=teal;ctx.lineWidth=4;ctx.strokeRect(x,y+32,42,42);
    if(card.checks[i]){
      ctx.fillStyle=teal;ctx.fillRect(x,y+32,42,42);
      ctx.strokeStyle='white';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(x+7,y+53);
      ctx.lineTo(x+18,y+64);ctx.lineTo(x+36,y+42);ctx.stroke();
    }
    ctx.fillStyle=ink;ctx.fillText(day,x+62,y+65);
  });
  ctx.strokeStyle=ink;ctx.lineWidth=7;ctx.strokeRect(0,0,W,H);
  return {png:c.toDataURL(),aspect:H/W};
}

// Invert the stamp transform so revision targets follow zoom and quarter turns.
export function toggleRevision(marks,[x,y]){
  for(let i=marks.length-1;i>=0;i--){
    const mark=marks[i];
    if(!mark.png)continue;
    const [[a,b],[r,s],[u,v]]=mark.points;
    const det=(r-a)*(v-b)-(u-a)*(s-b);
    if(!det)continue;
    const X=((x-a)*(v-b)-(y-b)*(u-a))/det;
    const Y=((y-b)*(r-a)-(x-a)*(s-b))/det;
    if(X<0||X>1||Y<0||Y>1)continue;
    if(!mark.card||(1-Y)*1800*mark.aspect>106)return false;
    const index=Math.floor((X*1800-270)/300);
    if(index<0||index>=days.length)return false;
    const card=structuredClone(mark.card);
    card.checks[index]=!card.checks[index];
    marks[i]={...mark,card,...renderCard(card)};
    return true;
  }
  return false;
}
