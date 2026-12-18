// Grow a four-connected colour region. Compare to the seed, so a gradual
// lighting change cannot walk through the entire photograph.
export function pickArea(source,allowed,x,y,tolerance){
  const {width:w,height:h,data:p}=source,alpha=allowed.data;
  const seed=Math.floor(y)*w+Math.floor(x);
  if(x<0||x>=w||y<0||y>=h||alpha[4*seed+3]<32)return false;
  const seen=new Uint8Array(w*h),queue=new Int32Array(w*h);
  let start=0,end=0;
  function visit(i){
    if(seen[i])return;
    seen[i]=1;
    if(alpha[i*4+3]<32)return;
    for(let j=0;j<3;j++)if(Math.abs(p[4*i+j]-p[4*seed+j])>tolerance)return;
    seen[i]=2;queue[end++]=i;
  }
  visit(seed);
  while(start<end){
    const i=queue[start++];
    if(i%w)visit(i-1);
    if(i%w<w-1)visit(i+1);
    if(i>=w)visit(i-w);
    if(i<w*(h-1))visit(i+w);
  }
  for(let i=0;i<w*h;i++)if(seen[i]!==2)alpha[4*i+3]=0;
  return true;
}

// Crop inside the two template frames, excluding the dashed borders and captions.
// Read frame geometry from the catalog, never assume an arbitrary upload is paired.
export async function splitBoard(source,svg){
  const doc=new DOMParser().parseFromString(svg,"image/svg+xml");
  const frames=[...doc.querySelectorAll("svg > rect")].filter(node=>node.hasAttribute("stroke-dasharray"));
  if(frames.length!==2 || !doc.querySelector('[data-clothing-view="back"]'))return {front:source};
  const image=new Image();
  image.src=source;await image.decode();
  const view=doc.documentElement.viewBox.baseVal;
  const scale=image.naturalWidth/view.width;
  const [front,rearGuide]=frames.map(frame=>{
    const value=key=>Number(frame.getAttribute(key));
    const w=value("width")-8,h=value("height")-8;
    const canvas=document.createElement("canvas");
    canvas.width=w*2;canvas.height=h*2;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,(value("x")+4)*scale,(value("y")+4)*scale,w*scale,h*scale,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/png");
  });
  return {front,rearGuide};
}
