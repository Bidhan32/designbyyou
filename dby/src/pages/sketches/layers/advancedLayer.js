import {SceneCanvas} from "konva/lib/Canvas";
import {blendSource,isAdvanced,blendAmount} from "./advancedBlend.js";

const scratch=new WeakMap();
const side=1536;

// Render just this logical layer against transparency. Keep the existing
// hit pass intact and draw back through the document's current clip.
export function installAdvancedLayer(group){
  if(!group)return;
  const original=group.drawScene;
  group.drawScene=function(canvas,top,buffer,region){
    const mode=group.getAttr("advancedBlendMode");
    const custom=isAdvanced(mode);
    const operation=group.globalCompositeOperation();
    const opacity=group.opacity();
    const strength=blendAmount(group.getAttr("blendStrength"));
    const native=!custom&&operation!=="source-over"&&strength===1;
    if(!canvas||!group.isVisible()||(!custom&&operation==="source-over"&&opacity===1))
      return original.call(group,canvas,top,buffer);
    const dest=canvas.getContext()._context;
    const transform=dest.getTransform();
    const [left,start,width,height]=region||[0,0,dest.canvas.width,dest.canvas.height];
    if(!width||!height)return group;
    let surface=scratch.get(dest.canvas);
    const sw=Math.min(width,side),sh=Math.min(height,side);
    if(!surface || surface.width<sw || surface.height<sh){
      surface=new SceneCanvas({width:sw,height:sh,pixelRatio:1,willReadFrequently:true});
      scratch.set(dest.canvas,surface);
    }
    const ctx=surface.getContext()._context;
    // Konva normally inherits both attributes on every child. Flatten first
    // so overlapping shapes receive the layer effect and opacity only once.
    // Avoid setters during drawing, which schedule another frame.
    const previous=group.attrs.globalCompositeOperation;
    group.attrs.globalCompositeOperation="source-over";
    if(opacity!==1){
      group.attrs.opacity=1;
      group._clearSelfAndDescendantCache("absoluteOpacity");
    }
    try{
      for(let y=start;y<start+height;y+=side)for(let x=left;x<left+width;x+=side){
        const w=Math.min(sw,left+width-x),h=Math.min(sh,start+height-y);
        ctx.clearRect(0,0,surface.width,surface.height);
        ctx.save();
        try{
          const m=transform;
          ctx.setTransform(m.a,m.b,m.c,m.d,m.e-x,m.f-y);
          original.call(group,surface,top,buffer);
        }finally{ctx.restore();}
        try{
          if(custom||(!native&&operation!=="source-over"))blendSource(ctx,dest,custom?mode:operation,x,y,w,h,strength);
        }catch(error){
          // A cross-origin reference can block pixel reads. Keep the artwork
          // visible with normal compositing, and discard any tainted buffer.
          scratch.delete(dest.canvas);
          if(error.name!=="SecurityError")throw error;
        }
        dest.save();
        try{
          dest.resetTransform();
          dest.globalAlpha=opacity;
          dest.globalCompositeOperation=native?operation:"source-over";
          dest.drawImage(ctx.canvas,0,0,w,h,x,y,w,h);
        }finally{dest.restore();}
      }
    }finally{
      if(previous===undefined)delete group.attrs.globalCompositeOperation;
      else group.attrs.globalCompositeOperation=previous;
      if(opacity!==1){
        group.attrs.opacity=opacity;
        group._clearSelfAndDescendantCache("absoluteOpacity");
      }
    }
    return group;
  };
  return ()=>{group.drawScene=original;};
}
