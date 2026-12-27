import {swatches,blankFabric,colour} from "./packFabrics.js";
export const titles = {
  overview: "Garment views", materials: "Bill of materials",
  measurements: "Garment measurements", construction: "Construction and finishing",
  fabric:"Fabric specifications",colourway:"Colourway",
  cover: "Style cover", drawings: "Technical drawings", detail: "Detail reference", notes: "Additional notes"
};
export const closeUps=["Close-up 1","Close-up 2","Close-up 3","Close-up 4"];
export function usedFigures(pack,figures){
  const used=new Set(pagesFor(pack).map(p=>p.view));
  return Object.fromEntries(Object.entries(figures).filter(([k])=>k==="Brand logo"?pack.brand?.logo:(!closeUps.includes(k)&&!swatches.includes(k))||used.has(k)));
}
export const pageLimit = 20;
export const makePage = (kind, view = "") => ({kind, title: titles[kind], note: "", view,
  ...(kind==="fabric"?{fabric:blankFabric()}:{}),
  ...(kind==="colourway"?{colours:[colour("Shell")]}:{})
});
export const pagesFor = pack => pack.pages ?? Object.keys(titles).slice(0,4).map(kind => makePage(kind));

// Keep removed specifications in the editable project only.
export function forBooking(pack) {
  const visible = new Set(pagesFor(pack).map(p => p.kind));
  const copy={...pack,
    materials: visible.has("materials") ? pack.materials : [],
    measurements: visible.has("measurements") ? pack.measurements : [],
    verified: visible.has("measurements") && !!pack.verified,
    notes: visible.has("construction") ? pack.notes : ""
  };
  if(!visible.has("measurements"))delete copy.sizing;
  return copy;
}
export function figuresFor(page, figures) {
  if(page.kind === "cover") return [["Front",figures.Front]].filter(([,src])=>src);
  if(page.kind === "drawings") return ["Front flat","Back flat"].filter(k=>figures[k]).map(k=>[k,figures[k]]);
  if(page.kind === "overview") return Object.entries(figures).filter(([key,src])=>src&&key!=="Brand logo"&&!closeUps.includes(key)&&!swatches.includes(key));
  if(page.kind === "detail" && figures[page.view]) return [[page.view,figures[page.view]]];
  return [];
}

export function seedMaterials(pack,source){
  if(!source?.pages?.length)return pack;
  return {...pack,pages:[...pagesFor(pack),...source.pages]};
}
