import {sizingFor} from "./packSizing.js";
import {pagesFor,titles} from "./packPages.js";
function fields(pack){
  const out=new Map();
  const add=(key,value)=>out.set(key,String(value??""));
  for(const key of ["style","code","version","season","notes","units","verified"])add(key,pack[key]);
  add("Brand",pack.brand?.name);add("Contact",pack.brand?.contact);
  const {base,sizes,steps,arrows}=sizingFor(pack);
  add("Sample",base);add("Size order",sizes.join(", "));
  pack.measurements.forEach(([name,...values],i)=>{
    const key="Measurement "+(i+1);
    add(key,name);
    sizes.forEach((size,j)=>add(key+" / "+size,values[j]));
    add(key+" tolerance",values.at(-1));add(key+" step",steps[i]);
    add(key+" arrow",JSON.stringify(arrows[i]));
  });
  pack.materials.forEach((r,i)=>add("Material "+(i+1),r.join(" · ")));
  pagesFor(pack).forEach((p,i)=>{
    const key="Page "+(i+1);
    add(key,p.title||titles[p.kind]);add(key+" type",titles[p.kind]);add(key+" note",p.note);add(key+" image",p.view);
    for(const [k,v] of Object.entries(p.fabric||{}))add(key+" "+k,v);
    p.colours?.forEach((r,j)=>add(key+" colour "+(j+1),[r.placement,r.name,r.code,r.hex].join(" · ")));
    p.pins?.forEach((r,j)=>add(key+" marker "+(j+1),[r.label,r.note,r.x,r.y,r.bx,r.by,r.zoom].join(" · ")));
  });
  return out;
}
export function changes(before,after){
  const a=fields(before.pack),b=fields(after.pack),rows=[];
  for(const key of new Set([...a.keys(),...b.keys()])){
    if(a.get(key)!==b.get(key))rows.push([key,a.get(key),b.get(key)]);
  }
  const images=new Map(before.images.map(img=>[img.label,img.src]));
  for(const {label,src} of after.images){
    if(images.get(label)!==src)rows.push([label,images.has(label)?"Previous image":"", "New image"]);
    images.delete(label);
  }
  for(const label of images.keys())rows.push([label,"Previous image","Removed"]);
  return rows;
}
