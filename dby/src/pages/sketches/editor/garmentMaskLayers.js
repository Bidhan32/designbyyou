import { getPatternLayers, withPatternLayers } from "./GarmentPatternLayers.js";
import { validOutline, validPanelBox } from "./garmentMask.js";

export function emptyMask() {
  return {id:"mask-"+crypto.getRandomValues(new Uint32Array(3)).join("-"),mode:"custom",
    selected:[],points:[],source:"",fabric:null,scale:1,angle:0,opacity:1};
}

export function readMasks(stacks,ids) {
  const layers=[];
  for(const id of ids) {
    for(const entry of getPatternLayers(stacks[id])) {
      if(!validPanelBox(entry.panelBox) || !entry.source)continue;
      const {x,y,width,height}=entry.panelBox;
      const custom=validOutline(entry.outline);
      const same=!custom && layers.find(l=>l.id===entry.id && l.source===entry.source &&
        l.scale===entry.scale && l.angle===entry.rotation && l.opacity===entry.opacity &&
        l.hidden===entry.hidden && l.mode==="parts" && !l.selected.includes(id));
      if(same) {
        same.selected.push(id);
        same.originals[id]=entry;
      } else {
        layers.push({id:entry.id,mode:custom?"custom":"parts",selected:[id],
          points:custom?entry.outline.map(([u,v])=>[x+u*width,y+v*height]):[],
          source:entry.source,fabric:entry.fabric,scale:entry.scale??1,angle:entry.rotation??0,
          opacity:entry.opacity??1,hidden:entry.hidden,order:entry.maskOrder,
          originals:{[id]:entry}});
      }
    }
  }
  // One whole-garment mask can split when its panels are edited separately.
  // Give each resulting layer its own ID before it can expand to other panels.
  const used=new Set();
  for(const layer of layers) {
    if (!layer.id || used.has(layer.id)) layer.id=emptyMask().id;
    used.add(layer.id);
    if(layer.mode==="parts" && layer.selected.length===ids.length)layer.mode="all";
  }
  return layers.sort((a,b)=>(a.order??0)-(b.order??0));
}

export function maskPanels(layers,boxes,previous) {
  const panels={};
  for(const id of Object.keys(boxes)) {
    if(getPatternLayers(previous[id]).some(item=>validPanelBox(item.panelBox))) panels[id]=[];
  }
  layers.forEach((layer,i)=>{
    const {mode,selected,points,source,scale,angle,opacity,hidden}=layer;
    const targets=mode==="all"?Object.keys(boxes):selected;
    if(!source && !points.length && !targets.length)return;
    if(!targets.length || !source)throw new Error(`Choose a region and fabric on layer ${i+1}.`);
    for(const id of targets) {
      const panelBox=boxes[id];
      if(!validPanelBox(panelBox))throw new Error("This region has no drawable area.");
      const {x,y,width,height}=panelBox;
      const unit=n=>Math.min(1,Math.max(0,n));
      const outline=mode==="custom"?points.map(([u,v])=>[unit((u-x)/width),unit((v-y)/height)]):undefined;
      if(mode==="custom" && !validOutline(outline))throw new Error(`Finish the outline on layer ${i+1}.`);
      (panels[id]??=[]).push({...layer.originals?.[id],id:layer.id,type:"pattern",
        source,fabric:layer.fabric,scale,rotation:angle,opacity,hidden:!!hidden,maskOrder:i,panelBox,outline});
    }
  });
  return panels;
}

// Replace only mask slots, leaving ordinary repeats, logos, studio and text intact.
export function replaceMasks(stack,entries) {
  const remaining=[...entries];
  const patterns=getPatternLayers(stack).flatMap(item=>validPanelBox(item.panelBox)
    ? remaining.splice(0,1) : [item]);
  return withPatternLayers(stack,[...patterns,...remaining]);
}
