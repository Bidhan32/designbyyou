import {isAdvanced} from "../layers/advancedBlend.js";
const modes={
  "source-over":["Normal","Standard","Keep the original colours. Adjust opacity for a sheer finish."],
  multiply:["Multiply","Darken","Deepen shadows and let lighter areas of a print fade away."],
  darken:["Darken","Darken","Keep the darker tones from each layer."],
  "color-burn":["Color Burn","Darken","Intensify dark dye and deepen contrast."],
  screen:["Screen","Lighten","Lighten highlights and let dark backgrounds fade away."],
  lighten:["Lighten","Lighten","Keep the lighter tones from each layer."],
  "color-dodge":["Color Dodge","Lighten","Brighten reflections for a high-shine finish."],
  overlay:["Overlay","Contrast","Add texture while keeping the garment’s folds and highlights."],
  "soft-light":["Soft Light","Contrast","Add subtle fabric grain or gentle shading."],
  "hard-light":["Hard Light","Contrast","Create stronger highlights and sharper shadows."],
  difference:["Difference","Effects","Highlight colour differences between layers."],
  exclusion:["Exclusion","Effects","Create a softer inverted colour effect."],
  hue:["Hue","Colour","Change the hue while preserving underlying lightness and saturation."],
  saturation:["Saturation","Colour","Adjust colour intensity using this layer."],
  color:["Color","Colour","Transfer colour while preserving the light and dark folds."],
  luminosity:["Luminosity","Colour","Transfer light and shadow while keeping the underlying colour."],
  "linear-dodge":["Add (Linear Dodge)","Advanced","Build bright reflections on jewellery or metallic threads."],
  "linear-burn":["Linear Burn","Advanced","Deepen the fabric colour and shadow together."],
  subtract:["Subtract","Advanced","Darken the base by the colour of the print."],
  divide:["Divide","Advanced","Lift dark tones for a faded, washed finish."],
  "linear-light":["Linear Light","Advanced","Use mid-grey relief maps to emboss a weave."],
  "pin-light":["Pin Light","Advanced","Replace extreme tones for a two-tone print."],
  "hard-mix":["Hard Mix","Advanced","Posterise a print into bold blocks of colour."],
  "vivid-light":["Vivid Light","Advanced","Intensify contrast for high-shine highlights and deep folds."],
};
export const blendOptions=Object.entries(modes).map(([id,[name,group,hint]])=>({id,name,group,hint}));
export const blendName=id=>modes[id]?.[0]||"Normal";

// Use the editor's own draw pass, including nested clips and layers above
// the target. Restore synchronously before Konva's next animation frame.
export function captureBlend(node,capture,mode,opacity,edge,strength=1){
  if(!node?.isVisible() || !Object.hasOwn(modes,mode) ||
    !Number.isFinite(opacity) || opacity<0 || opacity>1)throw Error("Layer unavailable");
  const previous=node.globalCompositeOperation(),alpha=node.opacity();
  const priorStrength=node.getAttr("blendStrength");
  const priorMode=node.getAttr("advancedBlendMode");
  try{
    node.setAttr("advancedBlendMode",isAdvanced(mode)?mode:null);
    node.globalCompositeOperation(isAdvanced(mode)?"source-over":mode);
    node.setAttr("blendStrength",strength);
    node.opacity(opacity);
    return capture(null,edge);
  }finally{
    node.setAttr("blendStrength",priorStrength);
    node.opacity(alpha);
    node.setAttr("advancedBlendMode",priorMode);
    node.globalCompositeOperation(previous);
  }
}

export function commitBlend(store,layer,mode,opacity,strength=layer.blendStrength??1){
  const current=store.layers.find(item=>item.id===layer.id);
  if(!current || current!==layer || current.locked || current.visible===false ||
    store.activeLayerId!==layer.id || !Object.hasOwn(modes,mode) ||
    !Number.isFinite(opacity) || opacity<0 || opacity>1)return false;
  if(!Number.isFinite(strength)||strength<0||strength>1)return false;
  if(current.blendMode===mode && current.opacity===opacity && (current.blendStrength??1)===strength)return true;
  return store.updateLayer(layer.id,{blendMode:mode,opacity,blendStrength:strength},"Blend layer");
}
