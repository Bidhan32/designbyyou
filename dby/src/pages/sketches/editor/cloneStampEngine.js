// All brush coordinates are snapshot pixels. Keep the source immutable so
// overlapping strokes never sample the in-progress result.
export function sourcePoint(p,{origin,anchor,angle,scale,flipX,flipY}){
  const x=(p.x-anchor.x)/scale,y=(p.y-anchor.y)/scale;
  const c=Math.cos(angle),s=Math.sin(angle);
  return {x:origin.x+(flipX?-1:1)*(x*c+y*s),y:origin.y+(flipY?-1:1)*(y*c-x*s)};
}
export function paintClone(ctx,pattern,stroke){
  const {points,size,opacity,origin,anchor,angle,scale,flipX,flipY,mask}=stroke;
  const first=sourcePoint(points[0],stroke);
  ctx.save();
  ctx.translate(anchor.x,anchor.y);
  ctx.rotate(angle);
  ctx.scale(flipX?-scale:scale,flipY?-scale:scale);
  ctx.translate(-origin.x,-origin.y);
  ctx.globalAlpha=opacity;
  ctx.fillStyle=ctx.strokeStyle=pattern;
  ctx.lineCap=ctx.lineJoin="round";
  ctx.lineWidth=size/scale;
  ctx.beginPath();
  if(points.length===1){
    ctx.arc(first.x,first.y,size/(2*scale),0,Math.PI*2);
    ctx.fill();
  }else{
    ctx.moveTo(first.x,first.y);
    for(let i=1;i<points.length;i++){
      const p=sourcePoint(points[i],stroke);
      ctx.lineTo(p.x,p.y);
    }
    ctx.stroke();
  }
  ctx.restore();
  if(mask){
    ctx.save();
    ctx.globalCompositeOperation="destination-in";
    ctx.drawImage(mask,0,0);
    ctx.restore();
  }
}

export function cloneSession(source,output,preview){
  const {width,height}=source;
  const canvas=output.getContext("2d"),live=preview.getContext("2d");
  const pattern=canvas.createPattern(source,"no-repeat");
  const patterns=new Map([[source,pattern]]);
  if(!pattern)throw Error("Could not sample this artwork.");
  const done=[],future=[];
  let origin=null,anchor=null,current=null,total=0;
  const defaults={scale:1,angle:0,flipX:false,flipY:false,fixed:false};
  let dirty=null;
  function clear(){
    if(dirty)live.clearRect(...dirty);
    dirty=null;
  }
  function render(stroke){
    clear();
    dirty=strokeBounds(preview,stroke);
    if(!dirty)return;
    live.save();
    try{
      live.beginPath();
      live.rect(...dirty);
      live.clip();
      paintClone(live,stroke.pattern,stroke);
    }finally{live.restore();}
  }
  function cancel(){clear();current=null;}
  function sample(p,settings={}){
    if(current)return sourcePoint(p,current);
    return !anchor||settings.fixed?origin:sourcePoint(p,{...defaults,...settings,anchor,origin});
  }
  function commit(stroke){
    render(stroke);
    if(dirty)canvas.drawImage(preview,...dirty,...dirty);
    clear();
  }
  function inside(p){return p.x>=0 && p.x<width && p.y>=0 && p.y<height;}
  function reset(){
    cancel();
    canvas.clearRect(0,0,width,height);
    for(const stroke of done)commit(stroke);
    anchor=done.at(-1)?.anchor||null;
    origin=done.at(-1)?.origin||null;
  }
  return {
    status:()=>({undo:done.length,redo:future.length,origin,painting:!!current}),
    select(p){origin=p;anchor=null;},
    sample,inside,cancel,
    start(p,size,opacity,settings={}){
      if(!origin)throw Error("Pick a source point first.");
      if(done.length>=100 || total>=50000)throw Error("Apply these strokes before continuing.");
      if(!inside(sample(p,settings)))throw Error("The source is outside the artwork. Pick a new source.");
      const input=settings.input||source;
      if(!patterns.has(input))patterns.set(input,live.createPattern(input,"no-repeat"));
      current={...defaults,...settings,pattern:patterns.get(input),origin,anchor:settings.fixed?p:anchor||p,size,opacity,points:[p]};
    },
    move(p){
      if(!current)return;
      const last=current.points.at(-1);
      if(Math.hypot(p.x-last.x,p.y-last.y)<.4)return;
      if(current.points.length>=8192 || total+current.points.length>=50000){
        cancel();
        throw Error("Stroke too long. Try shorter strokes.");
      }
      current.points.push(p);
    },
    preview(){
      if(!current)return;
      render(current);
    },
    finish(){
      if(!current)return;
      commit(current);
      done.push(current);
      future.length=0;
      anchor=current.anchor;
      total+=current.points.length;
      cancel();
    },
    pieces(scene){
      const pieces=[];
      let bytes=0;
      try{
        for(const stroke of done){
          render(stroke);
          const piece=cropClone(preview,scene,stroke);
          if(!piece)continue;
          bytes+=piece.src.length;
          if(bytes>16*1024*1024)throw Error("Clone selection too large. Apply fewer strokes at once.");
          pieces.push(piece);
        }
      }finally{clear();}
      if(!pieces.length)throw Error("No visible pixels copied. Check the source and mask.");
      return pieces;
    },
    undo(){
      if(!done.length)return;
      const stroke=done.pop();
      total-=stroke.points.length;
      future.push(stroke);
      reset();
      if(!origin)origin=stroke.origin;
    },
    redo(){
      if(!future.length)return;
      const stroke=future.pop();
      total+=stroke.points.length;
      commit(stroke);
      done.push(stroke);
      origin=stroke.origin;anchor=stroke.anchor;
    },
  };
}

function strokeBounds(output,stroke){
  const {width,height}=output;
  let x0=0,y0=0,x1=width,y1=height;
  if(stroke){
    x0=width;y0=height;x1=y1=0;
    const r=stroke.size/2+2;
    for(const p of stroke.points){
      x0=Math.min(x0,Math.floor(p.x-r));y0=Math.min(y0,Math.floor(p.y-r));
      x1=Math.max(x1,Math.ceil(p.x+r));y1=Math.max(y1,Math.ceil(p.y+r));
    }
    x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(width,x1);y1=Math.min(height,y1);
    if(x1<=x0||y1<=y0)return null;
  }
  return [x0,y0,x1-x0,y1-y0];
}

// Save only painted pixels, never the source or the cursor overlays.
export function cropClone(output,scene,stroke){
  const bounds=strokeBounds(output,stroke);
  if(!bounds)return null;
  const {width,height}=output;
  const [x0,y0,bw,bh]=bounds,x1=x0+bw,y1=y0+bh;
  const pixels=output.getContext("2d").getImageData(x0,y0,x1-x0,y1-y0).data;
  let left=width,top=height,right=-1,bottom=-1;
  for(let y=y0,i=3;y<y1;y++)for(let x=x0;x<x1;x++,i+=4){
    if(!pixels[i])continue;
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  if(right<0 && stroke)return null;
  if(right<0)throw Error("No visible pixels copied. Pick a source on the artwork.");
  const w=right-left+1,h=bottom-top+1,sx=scene.width/width,sy=scene.height/height;
  const tile=document.createElement("canvas");
  tile.width=w;tile.height=h;
  tile.getContext("2d").drawImage(output,left,top,w,h,0,0,w,h);
  const src=tile.toDataURL("image/png");
  if(!src.startsWith("data:image/png;base64,"))throw Error("Could not encode the cloned artwork. Try a smaller area.");
  return {src,width:w,height:h,
    bounds:{x:left*sx,y:top*sy,width:w*sx,height:h*sy}};
}
