import {sourceLight,regionTone,lightFabric} from "./fabricLight.js";
import { isSheer } from "../brushes/TextileBrush.js";
import {projectTexture,validFrame} from "./textureProjection.js";
import {applyGrain,wovenTile} from "./textureGrain.js";
import {finishFabric,hasFinish} from "./fabricFinish.js";
import {blendSource,isAdvanced} from "../layers/advancedBlend.js";

// Paths are normalized to the original image so a responsive preview and export share one mask.
function surface(w,h) {
  const canvas=document.createElement("canvas");
  canvas.width=w;
  canvas.height=h;
  return canvas;
}

// Flood only connected edge pixels. Keep enclosed light areas (e.g. a white shirt).
export function silhouette(image) {
  const scale=Math.min(1,768/Math.max(image.width,image.height));
  const w=Math.max(1,Math.round(image.width*scale)),h=Math.max(1,Math.round(image.height*scale));
  const canvas=surface(w,h), ctx=canvas.getContext("2d");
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

const previewBuffers=new WeakMap();
export function drawFabric(canvas,image,marks,settings,preview=false){
  drawFabricLayers(canvas,image,[{marks,settings}],preview ? 0 : null);
}

export function drawFabricLayers(canvas,image,layers,active=null){
  const preview=active!==null;
  const {width:w,height:h}=canvas;
  const ctx=canvas.getContext("2d");
  let buffers=previewBuffers.get(canvas);
  if(!buffers || buffers.layer.width!==w || buffers.layer.height!==h){
    buffers={layer:surface(w,h)};
    previewBuffers.set(canvas,buffers);
  }
  // The dialog uses an immutable decoded image and replaces changed layers.
  // Cache at most one flattened prefix while the user edits an upper layer.
  const reusable=preview && image.src && buffers.image===image && buffers.src===image.src;
  if(!reusable){
    buffers.image=image;
    buffers.src=image.src;
    buffers.light=null;
    buffers.prefix=null;
    buffers.tones=new WeakMap();
  }
  const cached=buffers.prefix;
  const reuse=cached && cached.length===active && cached.every((layer,i)=>layer===layers[i]);
  const needsLight=!buffers.light && layers.some(({hidden,marks,settings:s})=>
    !hidden && marks.length && !s.unpainted && (hasFinish(s) ||
      (!s.originalGrain && s.shade && s.lighting==="natural")));
  ctx.clearRect(0,0,w,h);
  if(!reuse || needsLight){
    ctx.drawImage(image,0,0,w,h);
    if(needsLight)buffers.light=sourceLight(ctx,w,h);
  }
  if(reuse){
    if(needsLight)ctx.clearRect(0,0,w,h);
    ctx.drawImage(buffers.base,0,0);
  }
  for (const [i,item] of layers.entries()) {
    if(reuse && i<active)continue;
    if(!reuse && i===active && active>0 && image.src){
      const base=buffers.base ||= surface(w,h);
      const baseCtx=base.getContext("2d");
      baseCtx.clearRect(0,0,w,h);
      baseCtx.drawImage(canvas,0,0);
      buffers.prefix=layers.slice(0,active);
    }
    if (item.hidden || !item.marks.length)continue;
    // Unpainted regions are selections. Only the active one gets a preview tint.
    if (item.settings.unpainted)continue;
    composite(ctx,image,item,buffers,w,h,preview,i);
  }
  const selected=layers[active];
  if(preview && selected?.settings.unpainted && !selected.hidden && selected.marks.length){
    composite(ctx,image,{marks:selected.marks,settings:{colour:"#00b89a",opacity:55}},buffers,w,h,true,active);
  }
  if(preview && !layers[active]?.hidden) drawGuide(ctx,layers[active]?.marks || [],w,h);
}

export function drawSelection(paint,marks,w,h){
  paint.globalCompositeOperation="source-over";
  paint.fillStyle="#000";
  paint.clearRect(0,0,w,h);
  for(const mark of marks){
    paint.globalCompositeOperation=mark.type==="erase"?"destination-out":"source-over";
    if(mark.type==="auto"){paint.drawImage(mark.mask,0,0,w,h);continue;}
    if(mark.type==="all"){paint.fillRect(0,0,w,h);continue;}
    paint.lineWidth=mark.size*Math.min(w,h);
    paint.lineCap=paint.lineJoin="round";
    paint.beginPath();
    for(const [x,y] of mark.points)paint.lineTo(x*w,y*h);
    if(mark.type==="outline"){
      paint.closePath();
      paint.fill("evenodd");
    }else{
      if(mark.points.length===1)paint.lineTo(mark.points[0][0]*w+.01,mark.points[0][1]*h);
      paint.stroke();
    }
  }
}

function composite(ctx,image,{marks,settings},buffers,w,h,preview,index) {
  const layer=buffers.layer, paint=layer.getContext("2d");
  drawSelection(paint,marks,w,h);
  const natural=!settings.originalGrain && settings.shade && settings.lighting==="natural";
  let mid=preview && natural ? buffers.tones.get(marks) : undefined;
  if(!preview || (natural && mid===undefined)){
    mid=regionTone(paint,natural ? buffers.light : null);
    if(!preview && mid===null)
      throw new Error(`Layer ${index+1} is empty. Draw a selection or clear that layer.`);
    if(preview)buffers.tones.set(marks,mid);
  }
  if(natural && mid===null)return;
  paint.globalCompositeOperation="source-in";
  paint.fillStyle=settings.colour;
  const tile=wovenTile(settings)||settings.tile;
  if(settings.originalGrain){
    paint.drawImage(ctx.canvas,0,0);
  }else if(tile && (settings.placement==="single" || validFrame(settings.frame))){
    projectTexture(paint,{...settings,tile});
  }else if(tile){
    const size=Math.max(w,h)*settings.scale/100;
    const fabric=paint.createPattern(tile,"repeat");
    fabric.setTransform(new DOMMatrix().translate(w*settings.x/100,h*settings.y/100)
      .rotate(settings.angle).scale(size/tile.width));
    paint.fillStyle=fabric;
    paint.fillRect(0,0,w,h);
  }else paint.fillRect(0,0,w,h);
  ctx.save();
  ctx.globalAlpha=settings.opacity/100;
  if(natural){
    lightFabric(paint,buffers.light,mid,settings);
  }else if(!settings.originalGrain && settings.shade){
    // Shade the fabric before compositing inside the original alpha.
    paint.globalCompositeOperation="multiply";
    const mask=buffers.mask ||= surface(w,h);
    const maskCtx=mask.getContext("2d");
    maskCtx.clearRect(0,0,w,h);
    maskCtx.drawImage(layer,0,0);
    // Openwork already exposes the original between threads. Full multiply
    // would dye pale threads the base colour and make them disappear.
    const sheer=isSheer(settings.fabric?.id);
    paint.globalAlpha=sheer ? .22 : 1;
    paint.drawImage(image,0,0,w,h);
    paint.globalAlpha=1;
    paint.globalCompositeOperation="destination-in";
    paint.drawImage(mask,0,0);
  }
  if(settings.noise)applyGrain(paint,settings);
  if(hasFinish(settings))finishFabric(paint,buffers.light,settings);
  if(isAdvanced(settings.textureBlend))blendSource(paint,ctx,settings.textureBlend,0,0,w,h);
  ctx.globalCompositeOperation="source-atop";
  ctx.drawImage(layer,0,0);
  ctx.restore();
}

function drawGuide(ctx,marks,w,h){
    const last=marks.at(-1);
    if(last?.type==="outline"){
      ctx.save();ctx.beginPath();
      for(const [x,y] of last.points)ctx.lineTo(x*w,y*h);
      ctx.closePath();ctx.lineWidth=2;ctx.strokeStyle="#009e87";ctx.stroke();
      ctx.fillStyle="#009e87";
      for(const [x,y] of last.points)ctx.fillRect(x*w-3,y*h-3,6,6);
      ctx.restore();
    }
}

export function imageFile(canvas,name){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(!blob)return reject(new Error("Cannot encode the design on this device."));
    resolve(new File([blob],name+".png",{type:blob.type}));
  },"image/png"));
}
