import {silhouette} from "./imageFabric.js";
import {detectRegions} from "./photoRegions.js";

const colours=["#14b8a6","#e88f39","#7b80e6","#df5590","#65a445","#449cce"];
const cache=new WeakMap();

export function photoParts(image){
  if(!cache.has(image))cache.set(image,analyse(image).catch(error=>{
    cache.delete(image);
    throw error;
  }));
  return cache.get(image);
}

async function analyse(image){
  const outline=silhouette(image);
  const {width:w,height:h}=outline;
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");
  ctx.drawImage(image,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h);
  let detected=null,timer;
  // A small isolated cutout already carries its boundary in its alpha channel.
  let transparent=0;
  for(let i=3;i<pixels.data.length;i+=4)if(pixels.data[i]<16)transparent++;
  if(!(Math.max(w,h)<128&&transparent>w*h*.05))try {
    const {clothingMask}=await import("./clothingMask");
    detected=await Promise.race([clothingMask(image),new Promise(resolve=>{
      timer=setTimeout(()=>resolve(null),10000);
    })]);
  }catch{
    // Offline or unsupported devices can still use the local silhouette.
  }finally{clearTimeout(timer);}
  const mask=(detected || outline).getContext("2d").getImageData(0,0,w,h);
  let count=0;
  for(let k=3;k<mask.data.length;k+=4)if(mask.data[k]>80)count++;
  if(count<32 || (!detected && count>w*h*.94))return null;

  const result=detectRegions(pixels.data,mask.data,w,h);
  if(!result.parts.length)return null;
  const palette=colours.map(hex=>parseInt(hex.slice(1),16));
  for(let i=0;i<result.labels.length;i++){
    const id=result.labels[i],k=4*i;
    if(!id){pixels.data[k+3]*=.25;continue;}
    const colour=palette[(id-1)%palette.length];
    for(let c=0;c<3;c++)pixels.data[k+c]=pixels.data[k+c]*.3+((colour>>((2-c)*8))&255)*.7;
  }
  ctx.putImageData(pixels,0,0);
  const thumb=document.createElement("canvas");
  const scale=Math.min(1,320/Math.max(w,h));
  thumb.width=Math.max(1,Math.round(w*scale));thumb.height=Math.max(1,Math.round(h*scale));
  thumb.getContext("2d").drawImage(canvas,0,0,thumb.width,thumb.height);
  return {...result,photo:!!detected,thumbnail:thumb.toDataURL(),
    parts:result.parts.map(part=>({...part,colour:colours[(part.id-1)%colours.length]}))};
}

export function partMask({w,h,labels,alpha},id){
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");
  const pixels=ctx.createImageData(w,h);
  for(let i=0;i<labels.length;i++){
    if(labels[i] && (!id || labels[i]===id))pixels.data[4*i+3]=alpha[i];
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}
