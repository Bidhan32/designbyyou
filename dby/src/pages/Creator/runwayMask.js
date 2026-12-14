import { FilesetResolver, ImageSegmenter } from "@mediapipe/tasks-vision";

// Vite serves the installed runtime locally, including its matching WASM binaries.
const files=import.meta.glob("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_*.*",
  {eager:true,query:"?url",import:"default"});
let pending, idle;
async function createSegmenter(){
  const suffix=await FilesetResolver.isSimdSupported()?"internal":"nosimd_internal";
  const asset=ext=>Object.entries(files).find(([key])=>key.endsWith("vision_wasm_"+suffix+ext))?.[1];
  return ImageSegmenter.createFromOptions({wasmLoaderPath:asset(".js"),wasmBinaryPath:asset(".wasm")},{
    // Google MediaPipe selfie segmenter, float16, version 1
    // https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite
    baseOptions:{modelAssetPath:"/images/runway/selfie_segmenter.tflite"},
    runningMode:"IMAGE", outputCategoryMask:false, outputConfidenceMasks:true
  });
}

export async function portraitMask(img,signal){
  let bitmap;
  try{
    const url=new URL(img.src,location.href);
    if(url.origin!==location.origin && url.protocol==="https:"){
      const response=await fetch(url,{signal,credentials:"omit"});
      if(!response.ok)throw Error("Photo unavailable");
      bitmap=await createImageBitmap(await response.blob());
    }
    if(signal.aborted)return;
    const source=bitmap || img;
    const scale=Math.min(1,720/Math.max(source.naturalHeight || source.height,source.naturalWidth || source.width));
    const canvas=document.createElement("canvas");
    canvas.width=Math.max(1,Math.round((source.naturalWidth || source.width)*scale));
    canvas.height=Math.max(1,Math.round((source.naturalHeight || source.height)*scale));
    const ctx=canvas.getContext("2d");
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    if(ctx.getImageData(0,0,1,1).data[3]<10)return;
    pending??=createSegmenter().catch(error=>{pending=null;throw error;});
    const segmenter=await pending;
    clearTimeout(idle);
    idle=setTimeout(()=>{segmenter.close();pending=null;},60000);
    if(signal.aborted)return;
    let mask;
    segmenter.segment(canvas,({confidenceMasks})=>{
      const foreground=confidenceMasks[0];
      const pixels=foreground.getAsFloat32Array();
      const alpha=ctx.createImageData(foreground.width,foreground.height);
      let count=0;
      for(let i=0;i<pixels.length;i++){
        if(pixels[i]>.5)count++;
        alpha.data[4*i+3]=255*(pixels[i]-.22)/.48;
      }
      if(count<pixels.length*.035 || count>pixels.length*.95)return;
      canvas.width=foreground.width;
      canvas.height=foreground.height;
      ctx.putImageData(alpha,0,0);
      mask=canvas.toDataURL();
    });
    return mask;
  }finally{bitmap?.close();}
}
