import {sourceLight,regionTone,lightFabric,foldField} from "./fabricLight.js";
import { isSheer } from "../brushes/TextileBrush.js";
import {projectTexture,validFrame} from "./textureProjection.js";
import {applyGrain,wovenTile} from "./textureGrain.js";
import {finishFabric,hasFinish} from "./fabricFinish.js";
import {blendSource,isAdvanced,blendAmount} from "../layers/advancedBlend.js";
import {blendOptions} from "./blendPreview.js";

const nativeModes=new Set(blendOptions.map(({id})=>id).filter(id=>id!=="source-over"&&!isAdvanced(id)));

// Blend against the artwork colour, then apply the result through its
// existing alpha. Directly blending on the image would fill transparent
// cutouts and increase opacity at soft garment edges.
function nativeFabric(ctx,layer,buffers,mode,w,h){
  const rows=Math.min(h,Math.max(1,Math.floor(262144/w)));
  const tile=buffers.blend ||= surface(w,rows);
  const mix=tile.getContext("2d");
  for(let y=0;y<h;y+=rows){
    const height=Math.min(rows,h-y);
    const base=ctx.getImageData(0,y,w,height);
    for(let i=3;i<base.data.length;i+=4)base.data[i]=255;
    mix.putImageData(base,0,0);
    mix.globalCompositeOperation=mode;
    mix.drawImage(layer,0,y,w,height,0,0,w,height);
    ctx.drawImage(tile,0,0,w,height,0,y,w,height);
  }
}

// Paths are normalized to the original image so a responsive preview and export share one mask.
function surface(w,h) {
  const canvas=document.createElement("canvas");
  canvas.width=w;
  canvas.height=h;
  return canvas;
}

export {silhouette} from "../tools/garmentSilhouette.js";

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
    buffers.fold=null;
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
  let field;
  if(natural&&(settings.foldDetail>0||settings.drape>0)){
    // Retain only the active selection's field across slider changes.
    if(buffers.fold?.marks===marks&&buffers.fold.light===buffers.light)field=buffers.fold.field;
    else{
      field=foldField(paint,buffers.light,mid);
      if(preview)buffers.fold={marks,light:buffers.light,field};
    }
  }
  paint.globalCompositeOperation="source-in";
  paint.fillStyle=settings.colour;
  const tile=wovenTile(settings)||settings.tile;
  if(settings.originalGrain){
    paint.drawImage(ctx.canvas,0,0);
  }else if(tile && (settings.placement==="single" || validFrame(settings.frame) || (field&&settings.drape>0))){
    projectTexture(paint,{...settings,tile},field);
  }else if(tile){
    const size=Math.max(w,h)*settings.scale/100;
    const fabric=paint.createPattern(tile,"repeat");
    fabric.setTransform(new DOMMatrix().translate(w*settings.x/100,h*settings.y/100)
      .rotate(settings.angle).scale(size/tile.width));
    paint.fillStyle=fabric;
    paint.fillRect(0,0,w,h);
  }else paint.fillRect(0,0,w,h);
  ctx.save();
  try{
    ctx.globalAlpha=settings.opacity/100;
    if(natural){
      lightFabric(paint,buffers.light,mid,settings,field);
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
    const amount=blendAmount(settings.blendStrength);
    const native=nativeModes.has(settings.textureBlend);
    if(isAdvanced(settings.textureBlend)||(native&&amount<1)){
      blendSource(paint,ctx,settings.textureBlend,0,0,w,h,amount,native);
    }
    ctx.globalCompositeOperation="source-atop";
    if(native&&amount===1)nativeFabric(ctx,layer,buffers,settings.textureBlend,w,h);
    else ctx.drawImage(layer,0,0);
  }finally{ctx.restore();}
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
