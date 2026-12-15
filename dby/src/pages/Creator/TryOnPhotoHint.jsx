import { useEffect, useState } from "react";

// Advisory only. A simple print or a dark fabric may genuinely have little texture.
function assess(photo){
  if(Math.min(photo.naturalWidth,photo.naturalHeight)<400)
    return "A larger photo will help preserve details. Aim for at least 400 pixels on the shorter side.";
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=128;
  const context=canvas.getContext("2d");
  context.fillStyle="white";
  context.fillRect(0,0,128,128);
  context.drawImage(photo,0,0,128,128);
  const data=context.getImageData(0,0,128,128).data;
  let brightness=0,edges=0;
  const grey=new Float32Array(128*128);
  for(let i=0;i<grey.length;i++){
    grey[i]=data[4*i]*.299+data[4*i+1]*.587+data[4*i+2]*.114;
    brightness+=grey[i];
    if(i>=128 && i%128 && Math.max(Math.abs(grey[i]-grey[i-1]),Math.abs(grey[i]-grey[i-128]))>18)edges++;
  }
  if(brightness/grey.length<30)return "This photo looks dark. Try brighter, even lighting.";
  if(edges<80)return "Very little detail is visible. Check focus and contrast before generating.";
  return "";
}

export default function TryOnPhotoHint({src}){
  const [hint,setHint]=useState(null);
  useEffect(()=>{
    if(!src || !src.startsWith("blob:"))return;
    const photo=document.createElement("img");
    photo.onload=()=>{
      try{setHint({src,text:assess(photo)});}catch{ /* Keep the server's image validation as the fallback. */ }
    };
    photo.src=src;
    return ()=>{photo.onload=null;};
  },[src]);
  return hint?.src===src && hint?.text ? <p className="mt-2 text-sm text-action" role="status">{hint.text}</p> : null;
}
