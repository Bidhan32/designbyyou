// Vite bundles this as a classic worker so MediaPipe can load its local WASM glue via importScripts.
import MaskWorker from "./runwayMask.worker.js?worker";

let worker, idle, queue=Promise.resolve(), unsupported=false;

function stop(){
  clearTimeout(idle);
  worker?.terminate();
  worker=null;
}

async function offThread(source,width,height,signal){
  if(signal.aborted || unsupported)return;
  let timeout;
  const image=await createImageBitmap(source,{resizeWidth:width,resizeHeight:height});
  try{
    if(signal.aborted)return;
    clearTimeout(idle);
    worker??=new MaskWorker();
    return await new Promise((resolve,reject)=>{
      timeout=setTimeout(reject,20000);
      worker.onmessage=({data})=>data.failed?reject():resolve(data.url);
      worker.onerror=reject;
      worker.onmessageerror=reject;
      worker.postMessage(image,[image]);
    });
  }finally{
    image.close();
    clearTimeout(timeout);
    if(worker){
      worker.onmessage=worker.onerror=worker.onmessageerror=null;
      idle=setTimeout(stop,60000);
    }
  }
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
    const width=Math.max(1,Math.round((source.naturalWidth || source.width)*scale));
    const height=Math.max(1,Math.round((source.naturalHeight || source.height)*scale));
    if(!unsupported && window.Worker && window.OffscreenCanvas && window.createImageBitmap){
      const task=queue.then(()=>offThread(source,width,height,signal));
      queue=task.catch(()=>{unsupported=true;stop();});
      try{
        const result=await task;
        if(!unsupported)return result;
      }catch{ /* Retry locally if this browser cannot run the segmenter in a worker. */ }
    }
    if(signal.aborted)return;
    const {segmentPortrait}=await import("./runwaySegment");
    if(signal.aborted)return;
    const canvas=document.createElement("canvas");
    canvas.width=width;
    canvas.height=height;
    return segmentPortrait(canvas,source,signal);
  }finally{bitmap?.close();}
}
