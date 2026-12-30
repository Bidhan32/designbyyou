import {textiles,textileTile} from "../sketches/brushes/TextileBrush.js";
import {getPatternLayers} from "../sketches/editor/GarmentPatternLayers.js";
import {colour,swatches,validHex} from "./packFabrics.js";
import {makePage} from "./packPages.js";
import {finishes} from "../sketches/brushes/SurfaceFinish.js";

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
  function sample(src,name,region,hex){
    if(typeof src!=="string" || src.length>3000000 || !/^data:image\/(png|jpeg|webp);base64,/i.test(src))return;
    if(samples.has(src)){
      const item=samples.get(src);
      if(item.places.length<12&&!item.places.includes(region))item.places.push(region);
      return;
    }
    if(samples.size===swatches.length){truncated=true;return;}
    samples.set(src,{src,name:caption(name),places:[region],hex:validHex(hex)?hex:""});
  }
  function brush(id,tone,region){
    const custom=brushes.find(b=>b.id===id);
    if(custom)return sample(custom.src,custom.name,region);
    const preset=textiles.find(b=>b.id===id);
    if(!preset)return;
    const hex=validHex(tone)?tone:preset.color;
    addColour(region,hex);
    const key=id+hex;
    if(!built.has(key)){
      if(samples.size===swatches.length){truncated=true;return;}
      built.set(key,textileTile(id,hex).toDataURL("image/png"));
    }
    sample(built.get(key),preset.name,region,hex);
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
    if(item.fashion?.id&&item.strokeOpacity!==0)brush(item.fashion.id,item.color,"Brushwork");
    for(const [part,hex] of Object.entries(meta.clothingColours||{}))addColour(caption(part),hex);
    for(const [part,stack] of Object.entries(meta.clothingArtworkLayers||{})){
      for(const pattern of getPatternLayers(stack)){
        if(!pattern.hidden&&pattern.opacity!==0)sample(pattern.source,"Panel pattern",caption(part));
      }
    }
    for(const layer of meta.fabricMask?.layers||[]){
      const st=layer.settings;
      if(layer.hidden||!st||st.opacity===0)continue;
      if(st.fabric)brush(st.fabric.id,st.fabric.color,"Image mask");
      else sample(st.tile,"Masked fabric","Image mask");
    }
  }
  const images={},pages=[];
  for(const item of samples.values()){
    const view=swatches[pages.length];
    images[view]=item.src;
    const page=makePage("fabric",view);
    Object.assign(page.fabric,{name:item.name,placement:item.places.join(", ").slice(0,120),code:item.hex});
    page.title=item.name.slice(0,64)||"Fabric specifications";
    pages.push(page);
  }
  if(palette.length)pages.push({...makePage("colourway"),title:"Original colourway",colours:palette});
  return {images,pages,truncated};
}
