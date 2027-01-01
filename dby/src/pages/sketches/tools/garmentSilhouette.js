// Flood only connected edge pixels. Keep enclosed light areas (e.g. a white shirt).
export function silhouette(image) {
  const scale=Math.min(1,768/Math.max(image.width,image.height));
  const w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale));
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");
  ctx.drawImage(image,0,0,w,h);
  const data=ctx.getImageData(0,0,w,h);
  const p=data.data;
  const queue=new Int32Array(w*h), seen=new Uint8Array(w*h);
  let head=0,tail=0;
  const samples=[0,w-1,w*(h-1),w*h-1].map(i=>p.slice(i*4,i*4+4));
  const similar=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]))<30;
  // A sleeve or a watermark can reach one corner. Prefer corroborated
  // background colours and tolerate a single transparent corner on a photo.
  const solid=samples.filter(c=>c[3]>=32);
  const supported=solid.filter(a=>solid.some(b=>b!==a && similar(a,b)));
  const corners=supported.length ? supported : solid;
  const transparent=solid.length<=2 || (solid.length<4 && !supported.length);
  function visit(i) {
    if(seen[i])return;
    seen[i]=1;
    const k=4*i;
    if(p[k+3]<32 || (!transparent && corners.some(c=>
      Math.max(Math.abs(c[0]-p[k]),Math.abs(c[1]-p[k+1]),Math.abs(c[2]-p[k+2]))<30))) queue[tail++]=i;
  }
  for(let i=0;i<w;i++){visit(i);visit(w*(h-1)+i);}
  for(let i=0;i<h;i++){visit(i*w);visit(i*w+w-1);}
  while(head<tail){
    const i=queue[head++];
    p[4*i+3]=0;
    if(i%w)visit(i-1);
    if(i%w<w-1)visit(i+1);
    if(i>=w)visit(i-w);
    if(i+w<w*h)visit(i+w);
  }
  ctx.putImageData(data,0,0);
  return canvas;
}
