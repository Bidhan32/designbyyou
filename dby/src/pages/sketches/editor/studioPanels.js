// Map the flat board to the same local coordinates used by the SVG clips
// and the 3D texture renderer. Only use geometry from the built-in catalog.
export function panelGeometry(svg,regions,w,h){
  const doc=new DOMParser().parseFromString(svg,"image/svg+xml");
  const box=doc.documentElement.viewBox.baseVal;
  const scale=Math.min(w/box.width,h/box.height);
  const root=new DOMMatrix().translate((w-box.width*scale)/2,(h-box.height*scale)/2)
    .scale(scale).translate(-box.x,-box.y);
  const panels=new Map();
  const measure=document.createElementNS("http://www.w3.org/2000/svg","svg");
  measure.style.cssText="position:fixed;left:-10000px;top:0;visibility:hidden;pointer-events:none";
  document.body.append(measure);
  try{
    for(const node of doc.querySelectorAll("path[data-mask-panel]")){
      const id=node.getAttribute("data-clothing-region");
      const region=regions.find(r=>r.id===id);
      if(!region)continue;
      const group=node.closest("[data-clothing-view]");
      const side=group?.getAttribute("data-clothing-view");
      const matrix=group?.transform.baseVal.consolidate()?.matrix;
      const transform=matrix?root.multiply(matrix):root;
      const d=node.getAttribute("d");
      const shape=document.createElementNS(measure.namespaceURI,"path");
      shape.setAttribute("d",d);measure.append(shape);
      const bounds=shape.getBBox();
      if(!bounds.width || !bounds.height)continue;
      const panel=panels.get(id)||{id,side:side||"front",label:[side,region.label||id].filter(Boolean).join(" / "),
        path:new Path2D(),transform,rule:node.getAttribute("fill-rule")||"nonzero"};
      panel.path.addPath(new Path2D(d),transform);
      const prev=panel.box||bounds;
      const x=Math.min(prev.x,bounds.x),y=Math.min(prev.y,bounds.y);
      panel.box={x,y,width:Math.max(prev.x+prev.width,bounds.x+bounds.width)-x,
        height:Math.max(prev.y+prev.height,bounds.y+bounds.height)-y};
      panels.set(id,panel);
    }
  }finally{measure.remove();}
  return [...panels.values()];
}

// The projected 3D mesh can extend past the flat pattern outline. Extend
// its nearest interior texel (including transparency) into this unused margin
// rather than exposing white slivers around curved shoulders or pockets.
export function padPanel(pixels,inside,w,h){
  const queue=new Int32Array(w*h);
  let head=0,tail=0;
  for(let i=0;i<w*h;i++)if(inside[i*4+3]>128)queue[tail++]=i;
  function extend(i,from){
    const k=4*i;
    if(inside[k+3]>128)return;
    inside[k+3]=255;
    for(let c=0;c<4;c++)pixels[k+c]=pixels[from*4+c];
    queue[tail++]=i;
  }
  while(head<tail){
    const i=queue[head++];
    if(i%w)extend(i-1,i);
    if(i%w<w-1)extend(i+1,i);
    if(i>=w)extend(i-w,i);
    if(i<w*h-w)extend(i+w,i);
  }
}

export function extractPaint(board,panels,opacity){
  if(!panels.length)throw new Error("This garment has no mapped panels.");
  const result={};
  const crop=document.createElement("canvas");
  for(const {id,path,transform,box,rule} of panels){
    crop.width=Math.max(1,Math.ceil(box.width*Math.hypot(transform.a,transform.b)));
    crop.height=Math.max(1,Math.ceil(box.height*Math.hypot(transform.c,transform.d)));
    const ctx=crop.getContext("2d",{willReadFrequently:true});
    ctx.scale(crop.width/box.width,crop.height/box.height);
    ctx.translate(-box.x,-box.y);
    const m=transform.inverse();
    ctx.transform(m.a,m.b,m.c,m.d,m.e,m.f);
    ctx.fill(path,rule);
    const inside=ctx.getImageData(0,0,crop.width,crop.height).data;
    ctx.globalCompositeOperation="copy";
    ctx.globalAlpha=opacity/100;
    ctx.drawImage(board,0,0);
    const image=ctx.getImageData(0,0,crop.width,crop.height);
    for(let i=3;i<image.data.length;i+=4)if(image.data[i] && inside[i]>128){
      padPanel(image.data,inside,crop.width,crop.height);
      ctx.putImageData(image,0,0);
      result[id]={id:"studio-"+id,source:crop.toDataURL("image/png"),type:"image",
        fit:"fill",scale:1,rotation:0,offsetX:0,offsetY:0,opacity:1,panelBox:box};
      break;
    }
  }
  return result;
}
