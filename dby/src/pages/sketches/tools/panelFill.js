import { SceneCanvas } from "konva/lib/Canvas";
import { panelRegion } from "./panelBoundary";
import { createImageObject } from "./ImageTool";
import { textileTile, textiles, repeatSize } from "../brushes/TextileBrush";

export function fillPanel(state, point, color, opacity, remove) {
  const result=panelRegion(state,point);
  if(typeof result==="string")return result;
  const {region,index,scale,width,outlines,layer,objects}=result;
  const {left,top,seen}=region;
  const bounds={x:left/scale,y:top/scale,width:region.w/scale,height:region.h/scale};
  const old = objects.find(o=>{
    const seed=o.metadata?.panelFill;
    return seed && o.type==="image" && seen[index(seed)] && !o.rotation && o.scaleX===1 && o.scaleY===1 &&
      Object.keys(bounds).every(key=>Math.abs(o[key]-bounds[key])<.01);
  });
  if (old?.locked) return "Unlock the colour patch to change it.";
  if (remove) {
    if (!old) return "Tap a previously filled panel to clear it.";
    state.deleteObjects([old.id],"Clear panel colour");
    return;
  }
  const tile=document.createElement("canvas");
  tile.width=region.w; tile.height=region.h;
  const paint=tile.getContext("2d");
  const image=paint.createImageData(tile.width,tile.height);
  for(let y=0;y<tile.height;y++) {
    for(let x=0;x<tile.width;x++) {
      if (seen[(top+y)*width+left+x]) image.data[(y*tile.width+x)*4+3]=255;
    }
  }
  paint.putImageData(image,0,0);
  paint.globalCompositeOperation="source-in";
  const material=state.fill?.panelFabric;
  const preset=textiles.find(item=>item.id===material?.id);
  if (preset) {
    const repeat=textileTile(preset.id,color,tile,material.finish);
    const ratio=repeatSize(preset.id)*Math.max(.25,Math.min(3,Number(material.spacing)||1))*scale/repeat.width;
    // Anchor all panels at the same document origin, even across separate taps.
    paint.beginPath();
    paint.rect(0,0,tile.width,tile.height);
    paint.translate(-left,-top);
    if (Number.isFinite(material.fabricAngle)) paint.rotate(material.fabricAngle*Math.PI/180);
    paint.scale(ratio,ratio);
    paint.fillStyle=paint.createPattern(repeat,"repeat");
    paint.fill();
  } else {
    paint.fillStyle=color;
    paint.fillRect(0,0,tile.width,tile.height);
  }
  const asset={name:preset ? preset.name+" panel" : "Panel colour",dataUrl:tile.toDataURL(),naturalWidth:tile.width,naturalHeight:tile.height};
  const patch=createImageObject({id:old?.id || "panel",layerId:layer.id,asset,bounds,opacity});
  patch.metadata.panelFill={x:point.x,y:point.y};
  if (preset) patch.metadata.panelFill.fabric={...material,color};
  if(old) state.updateObject(old.id,patch,"Change panel colour");
  else {
    delete patch.id;
    state.addObject(patch,{label:"Fill panel",select:false,below:outlines[0].id});
  }
}
