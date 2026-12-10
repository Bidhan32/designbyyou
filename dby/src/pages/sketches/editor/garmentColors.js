export const starterNames={bodice:"Strapless bodice",bandeau:"Bandeau top",waistband:"Wide waistband"};
export const panelNames=["Front right","Right front side","Right back side","Back right","Back left","Left back side","Left front side","Front left"];
export function garmentPanels(seams,active){
  if(!active)return [];
  if(active.garmentId)return seams.filter(s=>s.garmentId===active.garmentId);
  // Early projects stored starter panels in a fixed order without a garment ID.
  const [garment,panel]=(active.name||"").split(" · ");
  if(!Object.values(starterNames).includes(garment))return [];
  const offset=panelNames.indexOf(panel);
  const start=seams.indexOf(active)-offset;
  if(offset<0 || start<0)return [];
  const group=seams.slice(start,start+panelNames.length);
  if(group.length!==panelNames.length || group.some((s,i)=>s.garmentId || s.name!==garment+" · "+panelNames[i]))return [];
  const ids=new Set(group.map(s=>s.id));
  return [...group,...seams.filter(s=>!ids.has(s.id) && ids.has(s.peer))];
}

export function fabricColor(panel,region){
  let key=region||"r";
  while(key){
    if(panel.fills?.[key])return panel.fills[key];
    key=key.slice(0,-1);
  }
  return panel.color;
}

export function replaceFabricColor(panel,from,to){
  const matches=color=>color?.toLowerCase()===from.toLowerCase();
  const entries=Object.entries(panel.fills||{});
  if(!matches(panel.color) && !entries.some(([,color])=>matches(color)))return panel;
  return {...panel,color:matches(panel.color)?to:panel.color,
    ...(panel.fills && {fills:Object.fromEntries(entries.map(([key,color])=>[key,matches(color)?to:color]))})};
}