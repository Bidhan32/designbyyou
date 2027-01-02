import { SceneCanvas } from "konva/lib/Canvas";
import { Line } from "konva/lib/shapes/Line";

import { Rect } from "konva/lib/shapes/Rect";
import { Ellipse } from "konva/lib/shapes/Ellipse";
import { bridgeGaps, photoAtPoint, constrainToPhoto } from "./paintBoundaries";

function drawShape(canvas,item,scale){
  const {width,height}=item;
  if(!(width>0&&height>0))return;
  const kind=item.shapeType||item.shape?.type||item.metadata?.shapeType;
  const style={stroke:"#000",strokeWidth:Math.max(1/scale,item.strokeWidth||1),perfectDrawEnabled:false};
  let shape;
  if(kind==="circle"||kind==="ellipse"){
    const r=Math.min(width,height)/2;
    shape=new Ellipse({...style,x:width/2,y:height/2,radiusX:kind==="circle"?r:width/2,radiusY:kind==="circle"?r:height/2});
  }else if(kind==="triangle"||kind==="polygon"){
    const points=item.flatPoints?.length?item.flatPoints:item.points?.flatMap(p=>[p.x,p.y]);
    if(!points||points.length<6)return;
    shape=new Line({...style,points,closed:true});
  }else shape=new Rect({...style,width,height,cornerRadius:item.cornerRadius||0});
  const ctx=canvas.getContext()._context;
  ctx.save();
  try{
    ctx.translate(item.x||0,item.y||0);
    ctx.rotate((item.rotation||0)*Math.PI/180);
    ctx.transform(1,item.skewY||0,item.skewX||0,1,0,0);
    ctx.scale(item.scaleX??1,item.scaleY??1);
    ctx.translate(-(item.offsetX||0),-(item.offsetY||0));
    shape.drawScene(canvas);
  }finally{ctx.restore();shape.destroy();}
}
function drawBoundary(canvas, item, scale) {
  if(item.type==="shape")return drawShape(canvas,item,scale);
  const source = item.flatPoints?.length ? item.flatPoints : item.points;
  if (!source?.length) return;
  const points = typeof source[0] === "number" ? source : source.flatMap(p=>[p.x,p.y]);
  const line = new Line({
    points, stroke:"#000", strokeWidth:Math.max(1/scale,item.strokeWidth ?? item.size ?? 1),
    tension:item.tension || 0, lineCap:"round", lineJoin:"round",
    x:item.x || 0,y:item.y || 0,rotation:item.rotation || 0,
    offsetX:item.offsetX || 0,offsetY:item.offsetY || 0,
    scaleX:item.scaleX ?? 1,scaleY:item.scaleY ?? 1,
    skewX:item.skewX || 0,skewY:item.skewY || 0,perfectDrawEnabled:false
  });
  line.drawScene(canvas);
  line.destroy();
}

// Four-connected search with an explicit memory ceiling. Never colour an
// unbounded area, even when a gap leads around the side of another panel.
function trace(pixels, width, height, start, painting, photo=false) {
  const blocked = i => pixels[4*i+3] >= 32;
  if (blocked(start)) return null;
  const seen = new Uint8Array(width*height);
  const queue = new Uint32Array(width*height);
  queue[0] = start;
  seen[start] = 1;
  let end=1,left=width,right=0,top=height,bottom=0;
  function visit(i) {
    if (seen[i]) return;
    seen[i] = painting && blocked(i) ? 2 : 1;
    if (!blocked(i)) queue[end++] = i;
  }
  for (let k=0;k<end;k++) {
    const i=queue[k], x=i%width, y=Math.floor(i/width);
    if (!photo && (!x || !y || x===width-1 || y===height-1)) return null;
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
    if(x)visit(i-1);
    if(x<width-1)visit(i+1);
    if(y)visit(i-width);
    if(y<height-1)visit(i+width);
  }
  if(painting)return {seen,left,top,w:right-left+1,h:bottom-top+1};
  // Include the inner edge under the ink to prevent a white halo.
  return {seen,left:left-1,top:top-1,w:right-left+3,h:bottom-top+3};
}

export function panelRegion(state, point, painting=false, stage=null) {
  const layer = state.layers.find(l=>l.id===state.activeLayerId);
  if (!layer || layer.locked || layer.visible===false || layer.opacity===0) return "Choose a visible, unlocked drawing layer.";
  // Stay Inside can trace visible reference layers, including locked line art.
  // Fill Panel still uses only the active layer.
  const layers=painting?state.layers.filter(l=>l.visible!==false&&l.opacity!==0):[layer];
  const objects=layers.flatMap(l=>l.objectIds.map(id=>state.objects[id])).filter(o=>o&&o.visible!==false);
  const gap=painting?Math.max(0,Math.min(12,Number(state.fill?.insideGap??4)||0)):0;
  const outlines = objects.filter(o=>painting&&o.type==="shape"&&o.opacity!==0&&o.strokeOpacity!==0||o.type==="brush" && !o.fashion && !o.metadata?.insideClip && o.opacity!==0 && o.strokeOpacity!==0 &&
    (o.brushType==="pencil" || o.objectKind==="pen" || o.objectKind==="line"));
  if (!painting&&!outlines.length) return "Draw a closed outline with Pencil, Pen or Line on this layer first.";
  const {width:w,height:h} = state.document;
  if (!point || point.x<0 || point.y<0 || point.x>=w || point.y>=h) return "Tap inside an outline.";
  const scale = Math.min(2,Math.sqrt(2000000/(w*h)),2400/Math.max(w,h));
  const width=Math.ceil(w*scale),height=Math.ceil(h*scale);
  const index = p => Math.floor(p.y*scale)*width+Math.floor(p.x*scale);
  const photos=painting?objects.filter(o=>o.type==="image"&&o.opacity!==0&&!o.metadata?.panelFill&&
    !o.metadata?.trimKey&&o.metadata?.selectionArt?.tab!=="Glitter"&&!o.metadata?.illustrationAccessory&&!o.metadata?.croquis):[];
  const photo=photoAtPoint(stage,photos,point);
  if(photo)photo.mode=state.fill?.insidePhotoMode||"auto";
  const photoKey=photo&&JSON.stringify([photo.mode,photo.matrix,photo.layout,photo.crop,photo.width,photo.height,photo.w,photo.h]);
  const automatic=painting&&state.fill?.stayInside==="auto";
  if(automatic&&!outlines.length&&!photo)return null;
  if(painting&&!outlines.length&&!photo)return "Start inside a visible outline or on a garment photo.";
  const cached=painting && lastRegion;
  if(cached && gap===cached.gap && cached.photoKey===photoKey && cached.image===photo?.image && scale===cached.scale && width===cached.width && height===cached.height &&
    outlines.length===cached.outlines.length && outlines.every((o,i)=>o===cached.outlines[i]) &&
    cached.region.seen[index(point)]===1)return cached;

  const mask = new SceneCanvas({width,height,pixelRatio:1,willReadFrequently:true});
  let region;
  try {
    const ctx=mask.getContext();
    ctx.scale(scale,scale);
    for (const item of outlines) drawBoundary(mask,item,scale);
    const pixels=ctx.getImageData(0,0,width,height).data;
    if(gap&&outlines.length)bridgeGaps(pixels,width,height,Math.round(gap*scale/2));
    if(outlines.length)region=trace(pixels,width,height,index(point),painting);
    if(!region&&photo){
      try{
        const detection=constrainToPhoto(mask,photo,pixels);
        if(detection?.then)return detection;
        if(detection)region=trace(pixels,width,height,index(point),true,true);
      }catch{
        return "Could not read this photo. Use a local upload or draw an outline.";
      }
      if(!region)return "No clear fabric here. Start farther inside the garment or try a different section.";
    }
  } finally { mask.setSize(0,0); }
  if (!region && automatic) return null;
  if (!region && painting) return "Start inside a closed outline or garment photo. Increase Gap for small breaks.";
  if (!region) return "Tap inside the panel. If it stays empty, close any gaps in the outline.";
  const result={region,index,scale,width,height,outlines,gap,photoKey,image:photo?.image};
  if(painting)lastRegion=result;
  else Object.assign(result,{layer,objects});
  return result;
}

// A repeated stroke in the same panel can reuse the flood search. The store
// replaces outline objects on edits, moves, undo and redo.
let lastRegion=null;

export function insideClip(state,point,stage){
  const result=panelRegion(state,point,true,stage);
  if(!result||typeof result==="string"||result?.then)return result;
  const smooth=state.fill?.insideEdge!=="precise",inset=state.fill?.insideInset===1?1:0;
  if(result.clip&&result.clip.smooth===smooth&&result.clip.inset===inset)return result.clip;
  const {region,width,scale}=result;
  const {left,top,w,h,seen}=region;
  // Merge matching spans vertically, keeping holes and excluding outline ink.
  // Only the compact rectangles travel with the stroke, never the pixel buffer.
  const rects=[];
  const allowed=(i)=>seen[i]===1&&(!inset||(i%width>0&&i%width<width-1&&seen[i-1]===1&&seen[i+1]===1&&seen[i-width]===1&&seen[i+width]===1));
  let previous=new Map();
  for(let y=top;y<top+h;y++){
    const row=new Map();
    for(let x=left;x<left+w;){
      if(!allowed(y*width+x)){x++;continue;}
      const start=x;
      while(x<left+w&&allowed(y*width+x))x++;
      const key=start*(width+1)+x;
      let i=previous.get(key);
      if(i===undefined){
        if(rects.length>=64000)return "This outline is too complex. Try a simpler panel.";
        i=rects.length;
        rects.push(start,y,x-start,1);
      }else rects[i+3]++;
      row.set(key,i);
    }
    previous=row;
  }
  if(!rects.length)return "The boundary is too narrow. Turn off the inset.";
  result.clip={rects,scale,smooth,inset};
  return result.clip;
}

// Join adjacent scanlines with half-pixel slopes. Do not join across holes
// or disconnected pieces. Cache the path outside serialized project data.
const paths=new WeakMap();
export function smoothPath(clip){
  const {rects,scale}=clip;
  if(paths.has(clip))return paths.get(clip);
  const path=new Path2D(),starts=new Map(),ends=new Map();
  for(let i=0;i<rects.length;i+=4){
    const y=rects[i+1],bottom=y+rects[i+3];
    if(!starts.has(y))starts.set(y,new Set());
    if(!ends.has(bottom))ends.set(bottom,new Set());
    for(const x of [rects[i],rects[i]+rects[i+2]]){
      starts.get(y).add(x);ends.get(bottom).add(x);
    }
  }
  function edge(x,line){
    if(!line||line.has(x)||line.has(x-1)===line.has(x+1))return x;
    return x+(line.has(x-1)?-.5:.5);
  }
  for(let i=0;i<rects.length;i+=4){
    const l=rects[i],r=l+rects[i+2],y=rects[i+1],b=y+rects[i+3];
    const before=ends.get(y),after=starts.get(b);
    path.moveTo(edge(l,before)/scale,y/scale);
    path.lineTo(edge(r,before)/scale,y/scale);
    path.lineTo(r/scale,(y+.5)/scale);
    path.lineTo(r/scale,(b-.5)/scale);
    path.lineTo(edge(r,after)/scale,b/scale);
    path.lineTo(edge(l,after)/scale,b/scale);
    path.lineTo(l/scale,(b-.5)/scale);
    path.lineTo(l/scale,(y+.5)/scale);
    path.closePath();
  }
  paths.set(clip,path);
  return path;
}

export function panelClipFunction(clip){
  if(!clip)return undefined;
  const {rects,scale}=clip;
  // A damaged saved clip must never expose a full unrestricted stroke.
  if(!Array.isArray(rects)||rects.length%4||rects.length>64000||
     !Number.isFinite(scale)||scale<=0||!rects.every(Number.isFinite))return ()=>{};
  if(clip.smooth&&typeof Path2D!=="undefined"){
    const path=smoothPath(clip);
    return ()=>[path];
  }
  return ctx=>{
    for(let i=0;i<rects.length;i+=4)
      ctx.rect(rects[i]/scale,rects[i+1]/scale,rects[i+2]/scale,rects[i+3]/scale);
  };
}
