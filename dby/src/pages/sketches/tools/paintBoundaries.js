import {smartPhotoMask} from "./smartPhotoMask.js";

// Close narrow breaks on the temporary ink mask only. Each horizontal/vertical
// pass uses a running window, independent of the chosen gap width.
export function bridgeGaps(pixels,w,h,radius){
  if(radius<1)return;
  const ink=new Uint8Array(w*h),work=new Uint8Array(w*h);
  for(let i=0;i<ink.length;i++)ink[i]=pixels[4*i+3]>=32?1:0;
  function pass(input,output,length,lines,step,stride,expand){
    for(let n=0;n<lines;n++){
      const base=n*stride;
      let sum=0;
      for(let j=0;j<Math.min(radius,length);j++)sum+=input[base+j*step];
      for(let i=0;i<length;i++){
        if(i+radius<length)sum+=input[base+(i+radius)*step];
        if(i>radius)sum-=input[base+(i-radius-1)*step];
        output[base+i*step]=expand?Number(sum>0):Number(sum===2*radius+1);
      }
    }
  }
  for(const expand of [true,false]){
    pass(ink,work,w,h,1,w,expand);
    pass(work,ink,h,w,w,1,expand);
  }
  for(let i=0;i<ink.length;i++)if(ink[i])pixels[4*i+3]=255;
}

// Read the already decoded image, never the composited canvas or a remote URL.
// Only local object transforms belong in document coordinates (no viewport zoom).
export function photoAtPoint(stage,objects,point){
  if(!stage?.find || !objects.length)return null;
  const byId=new Map(objects.map(o=>[o.id,o]));
  const nodes=stage.find(".fashion-editor-image-geometry");
  for(let i=nodes.length-1;i>=0;i--){
    const node=nodes[i],root=node.findAncestor(".fashion-editor-image-object");
    const object=byId.get(root?.id());
    if(!object||!node.isVisible())continue;
    const transform=root.getTransform().copy();
    const local=transform.copy().invert().point(point);
    if(!(local.x>=0&&local.y>=0&&local.x<root.width()&&local.y<root.height()))continue;
    const image=node.image(),crop=node.crop();
    if(!image||!image.width||!image.height)continue;
    const layout=node.getTransform(),p=layout.copy().invert().point(local);
    if(!(p.x>=0&&p.y>=0&&p.x<node.width()&&p.y<node.height()))continue;
    const cropped=crop?.width&&crop.height;
    const u=cropped?((crop.x||0)+p.x/node.width()*crop.width)/image.width:p.x/node.width();
    const v=cropped?((crop.y||0)+p.y/node.height()*crop.height)/image.height:p.y/node.height();
    return {object,image,crop,u,v,matrix:transform.getMatrix(),layout:layout.getMatrix(),
      w:node.width(),h:node.height(),width:root.width(),height:root.height()};
  }
  return null;
}

export function constrainToPhoto(canvas,photo,pixels){
  const mask=smartPhotoMask(photo);
  if(mask?.then)return mask;
  if(!mask)return false;
  const {width,height}=canvas;
  const ctx=canvas.getContext()._context;
  ctx.save();
  try{
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,width,height);
  }finally{ctx.restore();}
  ctx.save();
  try{
    ctx.transform(...photo.matrix);
    ctx.beginPath();
    ctx.rect(0,0,photo.width,photo.height);
    ctx.clip();
    ctx.transform(...photo.layout);
    const c=photo.crop;
    if(c?.width&&c.height){
      const sx=mask.width/photo.image.width,sy=mask.height/photo.image.height;
      ctx.drawImage(mask,(c.x||0)*sx,(c.y||0)*sy,c.width*sx,c.height*sy,0,0,photo.w,photo.h);
    }else ctx.drawImage(mask,0,0,photo.w,photo.h);
  }finally{ctx.restore();}
  const alpha=ctx.getImageData(0,0,width,height).data;
  for(let i=3;i<pixels.length;i+=4)if(alpha[i]<128)pixels[i]=255;
  return true;
}
