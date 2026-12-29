import {measurementViews} from "./packSizing.js";
import {closeUps} from "./packPages.js";

const labels=[...measurementViews,"Detail",...closeUps,"Campaign reference"];
const raster=/^data:image\/(png|jpeg|webp);base64,/i;

export function editorViews(figures){
  return labels.filter(key=>typeof figures[key]==="string" &&
    (raster.test(figures[key]) || /^(https?:\/\/|blob:|\/[^/])/.test(figures[key])));
}

export function garmentViews(available){
  return available.filter(name=>measurementViews.includes(name));
}

async function encode(canvas,type){
  if(!canvas.toBlob || typeof FileReader==="undefined")return canvas.toDataURL(type,.95);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,type,.95));
  if(!blob)return "";
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function embed(src,budget,cover,signal){
  const image=new Image();
  image.crossOrigin="anonymous";
  image.src=src;
  await image.decode();
  signal?.throwIfAborted();
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w || !h)throw Error("No pixels");
  const canvas=document.createElement("canvas");
  let thumbnail;
  try{
    if(cover){
      const ratio=Math.min(1,320/Math.max(w,h));
      canvas.width=Math.max(1,Math.round(w*ratio));
      canvas.height=Math.max(1,Math.round(h*ratio));
      canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
      thumbnail=canvas.toDataURL("image/webp",.82);
    }
    if(raster.test(src) && src.length<=budget && Math.max(w,h)<=2048)return {src,w,h,thumbnail};
    for(const side of new Set([2048,1440,1024,768,512].map(n=>Math.min(n,Math.max(w,h))))){
      const scale=Math.min(1,side/Math.max(w,h));
      canvas.width=Math.max(1,Math.round(w*scale));
      canvas.height=Math.max(1,Math.round(h*scale));
      canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
      for(const type of ["image/png","image/webp"]){
        const encoded=await encode(canvas,type);
        signal?.throwIfAborted();
        if(raster.test(encoded) && encoded.length<=budget)
          return {src:encoded,w:canvas.width,h:canvas.height,thumbnail};
      }
    }
    throw Error("Too large");
  }finally{canvas.width=canvas.height=1;}
}

// Transfer only selected pixels. Never copy measurements, private notes,
// account details or temporary blob URLs into a shareable editor project.
export async function packEditorProject(style,figures,selected,{signal,progress}={}){
  const allowed=editorViews(figures);
  if(!selected.length || selected.length>6 || new Set(selected).size!==selected.length ||
    selected.some(key=>!allowed.includes(key)))throw Error("Choose one to six available views.");
  const title=(style?.trim() || "Technical pack").slice(0,80)+" - Editor copy";
  const layers=[],objects={};
  const cols=selected.length>4?3:Math.min(2,selected.length);
  const rows=Math.ceil(selected.length/cols);
  const cell=cols===3?800:1080;
  const height=cell*1.25;
  const budget=Math.min(4500000,Math.floor(12000000/selected.length));
  let thumbnail;
  for(const [i,name] of selected.entries()){
    let asset;
    signal?.throwIfAborted();
    progress?.(i+1);
    try{asset=await embed(figures[name],budget,i===0,signal);}
    catch{
      signal?.throwIfAborted();
      throw Error("Could not prepare "+name+". Replace that image or deselect it and try again.");
    }
    const {src,w,h}=asset;
    if(i===0)thumbnail=asset.thumbnail;
    const scale=Math.min((cell-64)/w,(height-64)/h);
    const width=w*scale,frameHeight=h*scale;
    const id=crypto.randomUUID(),layerId=crypto.randomUUID();
    layers.push({id:layerId,name,objectIds:[id],visible:true,locked:false});
    objects[id]={id,layerId,type:"image",objectKind:"image",name,src,metadata:{technicalPackView:name},
      visible:true,locked:false,selectable:true,opacity:1,
      x:(i%cols)*cell+(cell-width)/2,y:Math.floor(i/cols)*height+(height-frameHeight)/2,
      width,height:frameHeight,naturalWidth:w,naturalHeight:h,aspectRatio:w/h,
      preserveAspectRatio:true,fit:"contain",mimeType:src.slice(5,src.indexOf(";")),fileName:name};
  }
  return {title,project_data:{schemaVersion:2,thumbnail,
    document:{id:crypto.randomUUID(),name:title,width:cols*cell,height:rows*height,background:"#ffffff"},
    layers,objects,activeLayerId:layers[0].id}};
}
