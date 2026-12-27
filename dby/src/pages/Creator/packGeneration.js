import {replaceChart} from "./packSizing.js";
import {makePage,pagesFor,titles} from "./packPages.js";

export const sections={
  fabric:"Fabric specifications",colours:"Colour placement",hardware:"Hardware and trims",
  labels:"Labels and packaging",quality:"Production checks"
};
export const choices={
  cover:titles.cover,drawings:titles.drawings,construction:titles.construction,
  hardware:sections.hardware,colours:sections.colours,fabric:sections.fabric,
  materials:titles.materials,measurements:titles.measurements,
  campaign:"Campaign reference page",labels:sections.labels,quality:sections.quality
};
function starterFabric(pack){
  const [shell,trims]=pack.materials;
  if(pack.materials.length!==2 || shell[0]!=="Shell" || trims[0]!=="Trims" ||
    shell.slice(2).some(Boolean) || trims.slice(1).some(Boolean))return null;
  return shell[1];
}
export function initialSelection(pack,figures){
  const existing=pagesFor(pack);
  return Object.fromEntries(Object.keys(choices).map(key=>{
    if(key==="campaign")return [key,!!figures["Campaign reference"]];
    if(key==="measurements")return [key,!pack.sizing && !pack.verified && !pack.measurements.some(row=>row.slice(1).some(v=>v.trim()))];
    if(key==="materials")return [key,starterFabric(pack)!==null || !pack.materials.length];
    if(key==="construction")return [key,!pack.notes.trim()];
    if(key==="fabric"&&existing.some(p=>p.kind==="fabric"))return [key,false];
    if(key==="colours"&&existing.some(p=>p.kind==="colourway"))return [key,false];
    if(sections[key])return [key,!existing.some(p=>p.kind==="notes"&&p.title===sections[key])];
    return [key,true];
  }));
}

export function planJobs(selected,figures){
  const jobs=[];
  if(Object.keys(selected).some(key=>selected[key] && !["cover","campaign","drawings"].includes(key)))jobs.push("specs");
  if(selected.drawings && !figures["Front flat"] && !figures["Back flat"])jobs.push("drawings");
  return jobs;
}

// Preserve existing order, edits and duplicate pages. A blank project can omit unused defaults.
export function composePack(pack,figures,selected,result){
  let draft={...pack};
  const pages=pagesFor(pack).filter(p=>pack.pages || selected[p.kind] || p.kind==="overview" ||
    (p.kind==="construction" && pack.notes.trim()) ||
    (p.kind==="measurements" && (pack.verified || pack.measurements.some(row=>row.slice(1).some(v=>v.trim())))) ||
    (p.kind==="materials" && pack.materials.some(row=>row.slice(1).some(v=>v.trim()))));
  const skipped=[];
  const added=[];
  function insert(page,at=pages.length){
    pages.splice(at,0,page);
    added.push(page.title);
  }
  const has=kind=>pages.some(p=>p.kind===kind);
  if(selected.cover&&!has("cover"))insert(makePage("cover"),0);
  if(selected.drawings&&!has("drawings")&&(result.drawings||figures["Front flat"]||figures["Back flat"])){
    const drawing=makePage("drawings");
    if(result.drawings)drawing.note="AI draft. Check both elevations against the garment, especially unseen details.";
    insert(drawing,pages.findIndex(p=>p.kind==="overview")+1);
  }
  if(result.specs){
    const specs=result.specs;
    if(!draft.style.trim() && planJobs(selected,figures).includes("specs"))draft.style=specs.style;
    for(const key of ["construction","materials","measurements"]){
      if(!selected[key])continue;
      if(!has(key))insert(makePage(key));
      if(key==="measurements"){
        draft=replaceChart(draft,specs.measurements);
      }else if(key==="construction")draft.notes=specs.notes;
      else {
        draft.materials=specs.materials;
        const fabric=starterFabric(pack);
        if(fabric && specs.materials!==pack.materials){
          const index=specs.materials.findIndex(row=>/^(shell|main fabric|outer fabric|outer shell)$/i.test(row[0].trim()));
          draft.materials=index<0 ? [["Shell",fabric,"",""],...specs.materials]
            : specs.materials.map((row,i)=>i===index?[row[0],fabric,row[2],row[3]]:row);
        }
      }
    }
    for(const [key,title] of Object.entries(sections)){
      if(!selected[key])continue;
      const content=result.sections?.[key];
      if(!content){skipped.push(title);continue;}
      const note="AI draft for sample review\n\n"+content;
      if(!pages.some(p=>p.title.startsWith(title) && p.note===note)){
        const duplicate=pages.some(p=>p.title===title);
        const type=key==="fabric"?"fabric":key==="colours"?"colourway":"notes";
        const page=makePage(type);
        if(type==="fabric")page.fabric.name=(draft.materials[0]?.[1]||"").slice(0,120);
        if(type==="colourway")page.colours=[];
        insert({...page,title:duplicate?title+" (draft)":title,note});
      }
    }
  }
  if(selected.campaign && figures["Campaign reference"] && !pages.some(p=>p.kind==="detail"&&p.view==="Campaign reference")){
    insert({...makePage("detail","Campaign reference"),title:choices.campaign});
  }
  return {draft:{...draft,pages},skipped,added};
}

export function maxPages(pack,figures,selected){
  const {draft}=composePack(pack,figures,selected,{specs:pack,drawings:true});
  return draft.pages.length+Object.keys(sections).filter(key=>selected[key]).length;
}
