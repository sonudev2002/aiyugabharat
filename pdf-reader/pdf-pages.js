export function pageLayout(w,h,size,margin){
    let [width,height] = size==='Letter' ? [612,792] : [595.28,841.89];
    if (w>h) [width,height]=[height,width];
    if (size==='Fit to image') {
      width=w*.75+2*margin;
      height=h*.75+2*margin;
    }
    const scale=Math.min((width-2*margin)/w,(height-2*margin)/h);
    return {width,height,scale};
}

// Each page embeds one opaque JPEG. Track byte offsets, including binary streams.
export async function makePDF(pages, size, margin, encode) {
  const parts = [], offsets = [0];
  let bytes = 0;
  function append(part) {
    parts.push(part);
    bytes += typeof part === 'string' ? part.length : part.size;
  }
  function object(id, ...body) {
    offsets[id] = bytes;
    append(id+' 0 obj\n');
    body.forEach(append);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
  for (const [i,page] of pages.entries()) {
    const {jpeg,w,h,paper} = await encode(page,i);
    const id = 3+i*3;
    const {width,height,scale}=paper??pageLayout(w,h,size,margin);
    const matrix=[w*scale,0,0,h*scale,(width-w*scale)/2,(height-h*scale)/2].map(v=>v.toFixed(4)).join(' ');
    const content='q '+matrix+' cm /Photo Do Q\n';
    object(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /XObject << /Photo '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
    object(id+1,'<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.size+' >>\nstream\n',jpeg,'\nendstream');
    object(id+2,'<< /Length '+content.length+' >>\nstream\n',content,'endstream');
  }
  const start=bytes;
  append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  offsets.slice(1).forEach(n=>append(String(n).padStart(10,'0')+' 00000 n \n'));
  append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
