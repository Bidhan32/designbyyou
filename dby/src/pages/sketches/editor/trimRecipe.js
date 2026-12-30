import {studs,studFinishes} from "./decorativeStuds.js";
import {garmentLaces} from "../brushes/GarmentLaces.js";

// Old image-only placements stay untouched. Never feed unbounded project values to a canvas.
export function trimRecipe(raw){
  if(raw?.version!==1)return null;
  const stud=studs.find(s=>"stud-"+s.id===raw.id);
  const lace=garmentLaces.find(s=>s.id===raw.id);
  if(!stud&&!lace)return null;
  const number=(key,min,max,fallback)=>Number.isFinite(raw[key])?Math.min(max,Math.max(min,raw[key])):fallback;
  const ink=(value,fallback)=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  const base={version:1,id:raw.id,count:Math.round(number("count",stud?1:2,14,6)),color:ink(raw.color,lace?.color||"#d8a347")};
  return lace?{...base,hardware:ink(raw.hardware,"#be975d"),spacing:number("spacing",.55,3,1),
    weight:number("weight",.5,2,1),laceBend:number("laceBend",-1,1,0)}
    :{...base,mode:["single","straight","curve","circle"].includes(raw.mode)?raw.mode:"straight",
      studSize:number("studSize",18,54,42),gap:number("gap",72,144,96),sweep:number("sweep",-360,360,120),
      align:raw.align!==false,studFinish:studFinishes.some(([name])=>name===raw.studFinish)?raw.studFinish:"Custom",
      studAccent:ink(raw.studAccent,"#9bd3ef")};
}
