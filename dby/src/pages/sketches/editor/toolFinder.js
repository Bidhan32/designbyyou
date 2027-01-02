const synonyms={
  "open-glitter":"shiny dress sparkle glitter crystals shine gems",
  "open-cutout":"cut flower from photo select and crop extract lasso wand",
  "open-trims":"accessories embellishment decorations",
  "trim-Ruffle":"add folds frills pleats ruffles jhalar",
  "trim-Button":"add buttons snaps",
  "trim-Shoes":"sneakers pumps footwear boots sandals heels",
  "trim-Lacing":"lace drawstring trouser laces",
  image:"upload add photo picture",
  eraser:"remove unwanted part erase",
  "open-projects":"resume continue design",
  "open-inspiration":"reference inspiration studio",
  "open-fabrics":"fabric cloth print kapada material",
  "open-blend":"blending modes multiply screen",
  "open-layers":"layer visibility hide unlock",
  "open-library":"saved pieces variations",
  "start-figure":"mannequin fashion illustration pose figure model",
  "quick-colour":"change button colour edit button color button rang",
  "quick-alpha":"make transparent transparency opacity",
  "quick-inside":"stay inside paint inside dress brush outline",
  "quick-detect":"detect garment clothing find clothes remove background isolate outfit",
  "quick-mask":"kapada ko colour change rang fabric change dress color pattern mask",
  "quick-start":"getting started welcome start drawing"
};
const clean=s=>s.toLowerCase().replace(/colour/g,"color").replace(/[^\p{L}\p{N}]+/gu," ").trim();
export function findTools(query,tools,accessories,brushes){
  const text=clean(query);
  if(!text)return [];
  const tokens=text.split(" ").filter(t=>!["the","a","my","to","and","ko","from"].includes(t));
  if(!tokens.length)return [];
  const results=[];
  function add(id,label,group,key="",extra=""){
    const name=clean(label),haystack=name+" "+clean(group+" "+(synonyms[id]||"")+" "+extra);
    if(!tokens.every(t=>haystack.includes(t)))return;
    const rank=name===text?0:name.startsWith(text)?1:tokens.every(t=>name.includes(t))?2:3;
    results.push({id,label,key,group,rank});
  }
  for(const t of tools)if(t.enabled!==false)add(t.id,t.label,"Tool");
  if(tools.some(t=>t.id==="open-trims"&&t.enabled))for(const a of accessories)add("open-trims",a.name,a.kind,a.key);
  if(tools.some(t=>t.id==="open-brushes"&&t.enabled))for(const b of brushes)add("open-brushes",b.name||b.label||b.id,b.group||"Brush",b.id);
  return results.sort((a,b)=>a.rank-b.rank).slice(0,32);
}
