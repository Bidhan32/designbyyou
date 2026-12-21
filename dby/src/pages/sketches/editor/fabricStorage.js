// Only editable mask inputs use references. Keep previews and studio artwork
// directly readable by Showcase, Runway and older project thumbnail readers.
export function mapFabricSources(metadata,restore=false) {
  if (!metadata?.clothingArtworkLayers && !metadata?.fabricMask?.layers) return metadata;
  const seen=new Map(), originals=[];
  function mapEntry(entry,key) {
    const src=entry?.[key];
    if (restore && Number.isInteger(src?.fabricRef)) {
      const value=originals[src.fabricRef];
      if (!value) throw new Error("A saved fabric is missing. Reopen the original project.");
      return {...entry,[key]:value};
    }
    if (typeof src!=="string" || !src.startsWith("data:image/")) return entry;
    if (!restore && seen.has(src)) return {...entry,[key]:{fabricRef:seen.get(src)}};
    seen.set(src,originals.length);
    originals.push(src);
    return entry;
  }
  const result={...metadata};
  if (metadata.clothingArtworkLayers) {
    result.clothingArtworkLayers=Object.fromEntries(Object.entries(metadata.clothingArtworkLayers)
      .sort(([a],[b])=>a<b?-1:a>b?1:0)
      .map(([id,stack])=>{
        if (!Array.isArray(stack?.patterns))return [id,stack];
        const patterns=stack.patterns.map(item=>mapEntry(item,"source"));
        const pattern=mapEntry(stack.pattern,"source");
        return [id,{...stack,patterns,...(pattern?{pattern}:{})}];
      }));
  }
  if (Array.isArray(metadata.fabricMask?.layers)) {
    result.fabricMask={...metadata.fabricMask,layers:metadata.fabricMask.layers.map(layer=>({
      ...layer,settings:mapEntry(layer.settings,"tile"),
    }))};
  }
  return result;
}

export function assertProjectSize(project, reserve=0) {
  const bytes=new Blob([JSON.stringify(project)]).size;
  if (bytes+reserve>25*1024*1024) {
    throw new Error("This edit would exceed the 25 MB storage limit. Remove a large layer or choose a smaller fabric.");
  }
}
