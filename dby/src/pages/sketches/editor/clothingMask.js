import { FilesetResolver, ImageSegmenter } from "@mediapipe/tasks-vision";
import {refineEdges,removeFootwear,repairFabric,outfitWindows,recoverEdges} from "./outfitSelection.js";

const files=import.meta.glob("../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_*.*",
  {eager:true,query:"?url",import:"default"});
let pending,idle;

async function load(){
  const suffix=await FilesetResolver.isSimdSupported()?"internal":"nosimd_internal";
  const asset=ext=>Object.entries(files).find(([key])=>key.endsWith("vision_wasm_"+suffix+ext))?.[1];
  return ImageSegmenter.createFromOptions({wasmLoaderPath:asset(".js"),wasmBinaryPath:asset(".wasm")},{
    baseOptions:{modelAssetPath:"/images/mockups/clothing.tflite"},
    runningMode:"IMAGE",outputCategoryMask:false,outputConfidenceMasks:true
  });
}

// MediaPipe SelfieMulticlass v1. Flat lays without a skin/hair signal
// use the silhouette instead. Only the model is fetched over the network.
const predictions=new WeakMap();
export function clothingMask(image){
  // A decoded photo can be shared by the paint and mask tools. Mutable
  // canvases are cached only by their owning studio for its lifetime.
  if(image.tagName!=="IMG")return predict(image);
  const key=image.currentSrc||image.src;
  const hit=predictions.get(image);
  if(hit?.key===key)return hit.result;
  const result=predict(image).catch(error=>{
    if(predictions.get(image)?.result===result)predictions.delete(image);
    throw error;
  });
  predictions.set(image,{key,result});
  return result;
}
async function predict(image){
  pending??=load().catch(error=>{pending=null;throw error;});
  const segmenter=await pending;
  clearTimeout(idle);
  idle=setTimeout(()=>{segmenter.close();pending=null;},45000);
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,768/Math.max(image.width,image.height));
  const w=canvas.width=Math.max(1,Math.round(image.width*scale));
  const h=canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
  const original=ctx.getImageData(0,0,w,h);
  let first,confidence;
  const protectedArea=new Uint8Array(w*h);
  // A second close crop gives small garments more model pixels. Keep
  // confident background and skin decisions from the full composition.
  segmenter.segment(canvas,({confidenceMasks:masks})=>{
    const [,hair,skin,face,cloth]=masks.map(m=>m.getAsFloat32Array());
    const alpha=ctx.createImageData(w,h);
    let person=0,count=0;
    for(let i=0;i<cloth.length;i++){
      const nonFabric=face[i]+skin[i]+hair[i];
      if(nonFabric>.65)person++;
      if(nonFabric>.52)protectedArea[i]=1;
      if(cloth[i]>.6)count++;
      alpha.data[i*4+3]=255*(cloth[i]-.35)/.50;
    }
    if(person>w*h*.003 && count>w*h*.008){
      first=alpha;confidence=cloth.slice();
    }
  });
  if(!first)return null;
  const close=new Float32Array(w*h);
  for(const {left,top,cw,ch} of outfitWindows(first.data,w,h)){
    if(cw*ch>=w*h*.9 || Math.min(cw,ch)<32)continue;
    const crop=document.createElement("canvas");
    crop.width=cw;crop.height=ch;
    const detail=crop.getContext("2d");
    detail.fillStyle="white";detail.fillRect(0,0,cw,ch);
    detail.drawImage(image,left*image.width/w,top*image.height/h,
      cw*image.width/w,ch*image.height/h,0,0,cw,ch);
    try{
      segmenter.segment(crop,({confidenceMasks:masks})=>{
        const [,hair,skin,face,cloth]=masks.map(m=>m.getAsFloat32Array());
        for(let i=0;i<cloth.length;i++){
          const k=4*((top+Math.floor(i/cw))*w+left+i%cw)+3;
          const a=first.data[k];
          if(protectedArea[(k-3)/4])continue;
          const person=hair[i]+skin[i]+face[i];
          if(person>.78 && cloth[i]<.12)protectedArea[(k-3)/4]=1;
          else if(!a){close[(k-3)/4]=cloth[i];continue;}
          else if(a<255){
            close[(k-3)/4]=cloth[i];
            first.data[k]=a*.6+102*Math.min(1,Math.max(0,(cloth[i]-.35)/.5));
          }
        }
      });
    }catch{ /* The first pass remains usable on memory-constrained devices. */ }
  }
  recoverEdges(first.data,confidence,close,protectedArea,w,h);
  refineEdges(original.data,first.data,w,h);
  repairFabric(original.data,first.data,protectedArea,w,h);
  removeFootwear(first.data,w,h);
  ctx.putImageData(first,0,0);
  return canvas;
}
