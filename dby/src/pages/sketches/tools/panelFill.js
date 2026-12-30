import { SceneCanvas } from "konva/lib/Canvas";
import { Line } from "konva/lib/shapes/Line";
import { createImageObject } from "./ImageTool";
import { textileTile, textiles, repeatSize } from "../brushes/TextileBrush";

// Draw only sewing outlines from the current layer. A croquis, photo or earlier
// colour patch must never define the boundary of a new region.
function drawBoundary(canvas, item, scale) {
  const source = item.flatPoints?.length ? item.flatPoints : item.points;
  if (!source?.length) return;
  const points = typeof source[0] === "number" ? source : source.flatMap(p=>[p.x,p.y]);
  const line = new Line({
    points, stroke:"#000", strokeWidth:Math.max(1/scale,item.strokeWidth ?? item.size ?? 1),
    tension:item.tension || 0, lineCap:"round", lineJoin:"round",
    x:item.x || 0,y:item.y || 0,rotation:item.rotation || 0,
    offsetX:item.offsetX || 0,offsetY:item.offsetY || 0,
    scaleX:item.scaleX ?? 1,scaleY:item.scaleY ?? 1,
    skewX:item.skewX || 0,skewY:item.skewY || 0,perfectDrawEnabled:false
  });
  line.drawScene(canvas);
  line.destroy();
}

// Four-connected search with an explicit memory ceiling. Never colour an
// unbounded area, even when a gap leads around the side of another panel.
function trace(pixels, width, height, start) {
  const blocked = i => pixels[4*i+3] >= 32;
  if (blocked(start)) return null;
  const seen = new Uint8Array(width*height);
  const queue = new Uint32Array(width*height);
  queue[0] = start;
  seen[start] = 1;
  let end=1,left=width,right=0,top=height,bottom=0;
  function visit(i) {
    if (seen[i]) return;
    seen[i] = 1;
    if (!blocked(i)) queue[end++] = i;
  }
  for (let k=0;k<end;k++) {
    const i=queue[k], x=i%width, y=Math.floor(i/width);
    if (!x || !y || x===width-1 || y===height-1) return null;
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
    visit(i-1); visit(i+1); visit(i-width); visit(i+width);
  }
  // Include the inner edge under the ink to prevent a white halo.
  return {seen,left:left-1,top:top-1,w:right-left+3,h:bottom-top+3};
}

export function fillPanel(state, point, color, opacity, remove) {
  const layer = state.layers.find(l=>l.id===state.activeLayerId);
  if (!layer || layer.locked || !layer.visible || !layer.opacity) return "Choose a visible, unlocked drawing layer.";
  const objects = layer.objectIds.map(id=>state.objects[id]).filter(o=>o && o.visible !== false);
  const outlines = objects.filter(o=>o.type==="brush" && !o.fashion && o.opacity!==0 && o.strokeOpacity!==0 &&
    (o.brushType==="pencil" || o.objectKind==="pen" || o.objectKind==="line"));
  if (!outlines.length) return "Draw a closed outline with Pencil, Pen or Line on this layer first.";
  const {width:w,height:h} = state.document;
  if (!point || point.x<0 || point.y<0 || point.x>=w || point.y>=h) return "Tap inside an outline.";
  const scale = Math.min(2,Math.sqrt(2000000/(w*h)),2400/Math.max(w,h));
  const width=Math.ceil(w*scale),height=Math.ceil(h*scale);
  const mask = new SceneCanvas({width,height,pixelRatio:1,willReadFrequently:true});
  const ctx=mask.getContext();
  ctx.scale(scale,scale);
  for (const item of outlines) drawBoundary(mask,item,scale);
  const index = p => Math.floor(p.y*scale)*width+Math.floor(p.x*scale);
  const region=trace(ctx.getImageData(0,0,width,height).data,width,height,index(point));
  mask.setSize(0,0);
  if (!region) return "Tap inside the panel. If it stays empty, close any gaps in the outline.";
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
