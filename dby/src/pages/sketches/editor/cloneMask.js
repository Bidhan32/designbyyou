import {drawSelection} from "./imageFabric.js";

// Rebuild saved image Pattern Mask marks in their original coordinate system,
// then map the visible regions through the same crop and transform as Konva.
export async function cloneMask(scene){
  const {layers,matrix,width,height,crop,naturalWidth:w,naturalHeight:h}=scene.maskData;
  const mask=document.createElement("canvas"),tile=document.createElement("canvas");
  mask.width=scene.image.width;
  mask.height=scene.image.height;
  const ratio=Math.min(1,2048/Math.max(w,h));
  tile.width=Math.max(1,Math.round(w*ratio));
  tile.height=Math.max(1,Math.round(h*ratio));
  const ctx=mask.getContext("2d");
  ctx.scale(mask.width/scene.width,mask.height/scene.height);
  ctx.transform(...matrix);
  for(const layer of layers){
    const marks=[];
    for(const mark of layer.marks){
      if(mark.type!=="auto"){marks.push(mark);continue;}
      if(!/^data:image\/(png|webp|jpeg);base64,/i.test(mark.mask))throw Error("Invalid automatic mask.");
      const image=new Image();
      image.src=mark.mask;
      await image.decode();
      marks.push({...mark,mask:image});
    }
    drawSelection(tile.getContext("2d"),marks,tile.width,tile.height);
    if(crop?.width>0 && crop.height>0)
      ctx.drawImage(tile,crop.x*ratio,crop.y*ratio,crop.width*ratio,crop.height*ratio,0,0,width,height);
    else ctx.drawImage(tile,0,0,width,height);
  }
  ctx.resetTransform();
  ctx.globalCompositeOperation="destination-in";
  ctx.drawImage(scene.selection,0,0);
  return mask;
}
