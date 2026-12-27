import { segmentPortrait } from "./runwaySegment";

// Process one transferable bitmap at a time to bound GPU and WASM memory.
self.onmessage=async ({data:bitmap})=>{
  try{
    const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);
    const url=await segmentPortrait(canvas,bitmap);
    self.postMessage({url});
  }catch{
    self.postMessage({failed:true});
  }finally{
    bitmap.close();
  }
};
