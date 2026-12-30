import {textiles,textileTile} from "../sketches/brushes/TextileBrush.js";
import {getPatternLayers} from "../sketches/editor/GarmentPatternLayers.js";
import {colour,swatches,validHex} from "./packFabrics.js";
import {makePage} from "./packPages.js";
import {finishes} from "../sketches/brushes/SurfaceFinish.js";
import {fabricMaterial,fabricName} from "../sketches/brushes/fabricMaterial.js";
import {isCustomFabric} from "../sketches/brushes/CustomFabric.js";

function materialNote(region,finish,placement){
  const parts=[];
  if(finish?.accent)parts.push("accent "+finish.accent);
  if(finish?.shine)parts.push("shine "+finish.shine+"%");
  if(finish?.density)parts.push("thread density "+finish.density+"%");
  if(finish?.gap)parts.push("gap "+finish.gap+"%");
  if(placement){
    const {scale,rotation,opacity}=placement;
    if(Number.isFinite(scale))parts.push("repeat "+Math.round(scale*100)+"%");
    if(Number.isFinite(rotation))parts.push("angle "+rotation+"°");
    if(Number.isFinite(opacity))parts.push("opacity "+Math.round(opacity*100)+"%");
  }
  return parts.length?region+" — "+parts.join(", "):"";
}

const caption=value=>String(value||"").replace(/[-_]+/g," ").trim().slice(0,80);
export function editorMaterials(objects,layers,brushes=[],selected=null){
  const samples=new Map(),palette=[],seen=new Set(),built=new Map();
  const visible=new Set(layers.filter(l=>l.visible!==false&&l.opacity!==0).map(l=>l.id));
  let truncated=false;
  function addColour(region,hex){
    if(!validHex(hex))return;
    const key=region+hex.toLowerCase();
    if(seen.has(key))return;
    seen.add(key);
    if(palette.length<12)palette.push(colour(region,hex));
    else truncated=true;
  }
  function sample(src,name,region,hex,note=""){
    if(typeof src!=="string" || !/^data:image\/(png|jpeg|webp);base64,/i.test(src))return;
    if(src.length>3000000){truncated=true;return;}
    if(samples.has(src)){
      const item=samples.get(src);
      if(!item.places.includes(region)){
        if(item.places.length<12)item.places.push(region);
        else truncated=true;
      }
      if(note&&!item.notes.includes(note)){
        if(item.notes.length<12)item.notes.push(note);
        else truncated=true;
      }
      if(hex&&!item.hex){item.hex=hex;item.name=caption(name);}
      return;
    }
    if(samples.size===swatches.length){truncated=true;return;}
    samples.set(src,{src,name:caption(name),places:[region],notes:note?[note]:[],hex:validHex(hex)?hex:""});
  }
  function brush(id,tone,region,finish,placement){
    const custom=brushes.find(b=>b.id===id);
    if(custom)return sample(custom.src,custom.name,region);
    const preset=textiles.find(b=>b.id===id);
    if(!preset)return;
    finish=fabricMaterial({id,finish}).finish;
    const hex=validHex(tone)?tone:preset.color;
    addColour(region,hex);
    if(finish?.accent)addColour(region,finish.accent);
    const key=id+hex+JSON.stringify(finish);
    if(!built.has(key)){
      if(samples.size===swatches.length){truncated=true;return;}
      built.set(key,textileTile(id,hex,undefined,finish).toDataURL("image/png"));
    }
    sample(built.get(key),preset.name,region,hex,materialNote(region,finish,placement));
  }
  for(const item of selected?[selected]:Object.values(objects)){
    if(!item||item.visible===false||item.opacity===0||!visible.has(item.layerId))continue;
    const meta=item.metadata||{};
    const piece=meta.inspiration;
    if(piece?.base){
      const id=piece.settings?.finish;
      const finish=Object.hasOwn(finishes,id)?finishes[id]:"Original";
      const placement=caption(piece.name)||"Inspiration piece";
      const shades=Array.isArray(piece.palette)?piece.palette.filter(validHex).slice(0,7):[];
      sample(piece.swatch||item.src,finish+" finish",placement,shades[0]);
      for(const hex of shades)addColour(placement,hex);
    }
    if(item.fashion?.id&&item.strokeOpacity!==0)brush(item.fashion.id,item.color,"Brushwork",item.fashion.finish);
    const fill=meta.panelFill?.fabric;
    if(fill)brush(fill.id,fill.color,"Panel fill",fill.finish);
    for(const [part,hex] of Object.entries(meta.clothingColours||{}))addColour(caption(part),hex);
    for(const [part,stack] of Object.entries(meta.clothingArtworkLayers||{})){
      for(const pattern of getPatternLayers(stack)){
        if(pattern.hidden||pattern.opacity===0)continue;
        const fabric=fabricMaterial(pattern.fabric);
        const region=caption(part);
        if(fabric){
          addColour(region,fabric.color);
          if(fabric.finish?.accent)addColour(region,fabric.finish.accent);
        }
        sample(pattern.source,fabricName(fabric)||"Panel pattern",region,fabric?.color,materialNote(region,fabric?.finish,pattern));
      }
    }
    for(const layer of meta.fabricMask?.layers||[]){
      const st=layer.settings;
      if(layer.hidden||!st||st.unpainted||st.opacity===0)continue;
      const placement={scale:st.scale/100,rotation:st.angle,opacity:st.opacity/100};
      if(isCustomFabric(st.fabric?.id)){
        const source=brushes.find(b=>b.id===st.fabric.id)?.src||st.tile;
        sample(source,fabricName(st.fabric),"Image mask",null,materialNote("Image mask",null,placement));
      }else if(st.fabric)brush(st.fabric.id,st.fabric.color,"Image mask",st.fabric.finish,placement);
      else sample(st.tile,"Masked fabric","Image mask",null,materialNote("Image mask",null,placement));
    }
  }
  const images={},pages=[];
  for(const item of samples.values()){
    const view=swatches[pages.length];
    images[view]=item.src;
    const page=makePage("fabric",view);
    const note=item.notes.join("\n");
    if(note.length>1500||item.places.join(", ").length>120)truncated=true;
    page.note=note.slice(0,1500);
    Object.assign(page.fabric,{name:item.name,placement:item.places.join(", ").slice(0,120),code:item.hex});
    page.title=item.name.slice(0,64)||"Fabric specifications";
    pages.push(page);
  }
  if(palette.length)pages.push({...makePage("colourway"),title:"Original colourway",colours:palette});
  return {images,pages,truncated};
}
