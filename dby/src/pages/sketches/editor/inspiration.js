import {clipOutline,validOutline} from "./garmentMask.js";
import {surfaceFinish,finishes} from "../brushes/SurfaceFinish.js";

const make=()=>document.createElement("canvas");
const bound=(v,min,max,fallback)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):fallback;
export function settingsFor(value={}) {
  return {
    finish:Object.hasOwn(finishes,value.finish)?value.finish:"plain",
    amount:bound(value.amount,0,100,70), angle:bound(value.angle,-180,180,0),
    bend:bound(value.bend,-60,60,0), stretch:bound(value.stretch,50,200,100),
    mirror:value.mirror===true,
  };
}

export function extractPalette(canvas) {
  const ctx=canvas.getContext("2d");
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const bins=new Map();
  const stride=Math.max(1,Math.floor(pixels.length/4/16000));
  for(let i=0;i<pixels.length;i+=4*stride){
    if(pixels[i+3]<24)continue;
    const key=(pixels[i]>>5)*64+(pixels[i+1]>>5)*8+(pixels[i+2]>>5);
    const bin=bins.get(key)||[0,0,0,0];
    for(let j=0;j<3;j++)bin[j]+=pixels[i+j];
    bin[3]++;
    bins.set(key,bin);
  }
  const shades=[];
  for(const [r,g,b,n] of [...bins.values()].sort((a,b)=>b[3]-a[3])){
    const rgb=[r,g,b].map(v=>Math.round(v/n));
    if(shades.some(old=>Math.hypot(...rgb.map((v,i)=>v-old[i]))<46))continue;
    shades.push(rgb);
    if(shades.length===7)break;
  }
  return shades.map(rgb=>"#"+rgb.map(n=>n.toString(16).padStart(2,"0")).join(""));
}

export function cropReference(source,points,limit=1280,create=make){
  const canvas=create();
  const {width:w,height:h}=source;
  const area=points.length>0;
  if(area&&!validOutline(points))throw Error("Trace a larger area or select the whole image.");
  const xs=area?points.map(p=>p[0]):[0,1],ys=area?points.map(p=>p[1]):[0,1];
  const x=Math.floor(Math.min(...xs)*w), y=Math.floor(Math.min(...ys)*h);
  const width=Math.ceil(Math.max(...xs)*w)-x, height=Math.ceil(Math.max(...ys)*h)-y;
  const scale=Math.min(1,limit/Math.max(width,height));
  canvas.width=Math.max(1,Math.round(width*scale));
  canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext("2d");
  ctx.save();
  ctx.scale(canvas.width/width,canvas.height/height);
  ctx.translate(-x,-y);
  if(area)clipOutline(ctx,points,w,h);
  ctx.drawImage(source,0,0,w,h);
  ctx.restore();
  return canvas;
}

// Keep the clipped original separate. Each adjustment starts from the same pixels.
export function renderPiece(base,settings,limit=1600,create=make) {
  const {stretch,bend,mirror,amount,angle,finish}=settingsFor(settings);
  const dest=create();
  const w=base.width*stretch/100,h=base.height;
  const bow=Math.abs(bend)*w/100;
  const scale=Math.min(1,limit/Math.max(w+bow,h));
  dest.width=Math.max(1,Math.round((w+bow)*scale));
  dest.height=Math.max(1,Math.round(h*scale));
  const ctx=dest.getContext("2d");
  if(mirror){ctx.translate(dest.width,0);ctx.scale(-1,1);}
  if(!bow)ctx.drawImage(base,0,0,dest.width,dest.height);
  else {
    const scaled=create();
    scaled.width=Math.max(1,Math.round(w*scale));scaled.height=dest.height;
    scaled.getContext("2d").drawImage(base,0,0,scaled.width,scaled.height);
    for(let y=0;y<dest.height;y++){
      const t=(y+.5)/dest.height;
      const curve=4*t*(1-t);
      const dx=(dest.width-scaled.width)*(bend>0?curve:1-curve);
      ctx.drawImage(scaled,0,y,scaled.width,1,dx,y,scaled.width,1);
    }
  }
  surfaceFinish(ctx,finish,amount,angle);
  return dest;
}

export async function readReference(source){
  const file=typeof source!=="string";
  if(file && (!/^image\/(png|jpeg|webp|avif)$/.test(source.type)||source.size>20*1024*1024))
    throw Error("Choose a PNG, JPEG, WebP or AVIF up to 20 MB.");
  if(!file && !/^data:image\/(png|jpeg|webp|avif);base64,/i.test(source))
    throw Error("Use a raster image for this reference.");
  const url=file?URL.createObjectURL(source):source;
  try {
    const img=new Image();
    img.src=url;
    await img.decode();
    const canvas=cropReference(img,[]);
    return {id:crypto.randomUUID(),canvas,thumbnail:cropReference(canvas,[],320).toDataURL("image/webp",.85)};
  }finally{if(file)URL.revokeObjectURL(url);}
}
