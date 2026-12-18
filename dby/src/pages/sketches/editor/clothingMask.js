import { FilesetResolver, ImageSegmenter } from "@mediapipe/tasks-vision";
import {refineEdges,removeFootwear} from "./outfitSelection.js";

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
export async function clothingMask(image){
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
  let output=null,first;
  // A second close crop gives small garments more model pixels. Keep
  // confident background and skin decisions from the full composition.
  segmenter.segment(canvas,({confidenceMasks:masks})=>{
    const [,hair,skin,face,cloth]=masks.map(m=>m.getAsFloat32Array());
    const alpha=ctx.createImageData(w,h);
    let person=0,count=0;
    for(let i=0;i<cloth.length;i++){
      if(face[i]+skin[i]+hair[i]>.65)person++;
      if(cloth[i]>.6)count++;
      alpha.data[i*4+3]=255*(cloth[i]-.35)/.50;
    }
    if(person>w*h*.003 && count>w*h*.008){
      first=alpha;
    }
  });
  if(!first)return null;
  let left=w,right=0,top=h,bottom=0;
  for(let i=0;i<w*h;i++)if(first.data[i*4+3]>80){
    const x=i%w,y=Math.floor(i/w);
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const pad=Math.ceil(Math.max(right-left,bottom-top)*.19);
  left=Math.max(0,left-pad);top=Math.max(0,top-pad);
  const cw=Math.min(w,right+pad+1)-left,ch=Math.min(h,bottom+pad+1)-top;
  if(cw*ch<w*h*.78 && Math.min(cw,ch)>48){
    const crop=document.createElement("canvas");
    crop.width=cw;crop.height=ch;
    crop.getContext("2d").drawImage(canvas,-left,-top);
    try{
      segmenter.segment(crop,({confidenceMasks:masks})=>{
        const [,hair,skin,face,cloth]=masks.map(m=>m.getAsFloat32Array());
        for(let i=0;i<cloth.length;i++){
          const k=4*((top+Math.floor(i/cw))*w+left+i%cw)+3;
          const a=first.data[k];
          if(!a)continue;
          const person=hair[i]+skin[i]+face[i];
          if(person>.88 && cloth[i]<.08) first.data[k]=a*.08;
          else if(a<255)first.data[k]=a*.6+102*Math.min(1,Math.max(0,(cloth[i]-.35)/.5));
        }
      });
    }catch{ /* The first pass remains usable on memory-constrained devices. */ }
  }
  refineEdges(original.data,first.data,w,h);
  removeFootwear(first.data,w,h);
  ctx.putImageData(first,0,0);output=canvas;
  return output;
}
