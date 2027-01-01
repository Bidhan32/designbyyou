import {drawSelection} from "./imageFabric.js";
import {partMask} from "./detectPhotoParts.js";
import {validFrame} from "./textureProjection.js";

export function garmentMark(result,automatic){
  if(!result?.parts?.length)return null;
  // Separate outfits have numbered labels. Never choose a wearer by guessing.
  if(automatic&&result.parts.some(part=>/^\d+ \/ /.test(part.name)))return null;
  return {type:"auto",region:"Detected garment",mask:partMask(result)};
}

// Use the final mask, including brush additions and eraser corrections.
export function selectionFrame(image,marks){
  if(!marks.length)return null;
  const scale=Math.min(1,768/Math.max(image.width,image.height));
  const canvas=document.createElement("canvas");
  const w=canvas.width=Math.max(1,Math.round(image.width*scale));
  const h=canvas.height=Math.max(1,Math.round(image.height*scale));
  const ctx=canvas.getContext("2d");
  drawSelection(ctx,marks,w,h);
  const data=ctx.getImageData(0,0,w,h).data;
  let left=w,top=h,right=0,bottom=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(data[(y*w+x)*4+3]<12)continue;
    left=Math.min(left,x);right=Math.max(right,x+1);
    top=Math.min(top,y);bottom=Math.max(bottom,y+1);
  }
  if(left>=right||top>=bottom)return null;
  const l=Math.max(0,(left-1)/w),r=Math.min(1,(right+1)/w);
  const t=Math.max(0,(top-1)/h),b=Math.min(1,(bottom+1)/h);
  const frame=[[l,t],[r,t],[r,b],[l,b]];
  return validFrame(frame)?frame:null;
}