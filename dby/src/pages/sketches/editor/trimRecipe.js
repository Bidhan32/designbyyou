import {extraTrims} from "../brushes/TrimStyles.js";
import {ruffleById,ruffleOptions} from "../brushes/Ruffles.js";
import {studs,studFinishes} from "./decorativeStuds.js";
import {garmentLaces} from "../brushes/GarmentLaces.js";

// A different object instance means the editor replaced or revised the target.
export function canCommitTrim(state,target){
  if(!target||state.objects[target.id]!==target||target.locked||target.visible===false)return false;
  if(state.selectedObjectIds.length!==1||state.selectedObjectIds[0]!==target.id)return false;
  return state.layers.some(layer=>layer.id===target.layerId&&!layer.locked&&layer.visible!==false);
}

// Old image-only placements stay untouched. Never feed unbounded project values to a canvas.
export function trimRecipe(raw){
  if(raw?.version!==1)return null;
  const stud=studs.find(s=>"stud-"+s.id===raw.id);
  const lace=garmentLaces.find(s=>s.id===raw.id);
  const ruffle=ruffleById(raw.id);
  const button=raw.id==="button"||raw.id==="snap"||extraTrims.some(([id])=>id.startsWith("btn-")&&id===raw.id);
  if(!stud&&!lace&&!ruffle&&!button)return null;
  const number=(key,min,max,fallback)=>Number.isFinite(raw[key])?Math.min(max,Math.max(min,raw[key])):fallback;
  const ink=(value,fallback)=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  if(button)return {version:1,id:raw.id,color:ink(raw.color,"#b38a51"),count:Math.round(number("count",1,14,1)),
    colors:Array.isArray(raw.colors)?raw.colors.slice(0,14).map(v=>ink(v,null)):[],
    gap:number("gap",72,144,96),holes:raw.holes===2?2:4,diameter:number("diameter",30,76,68),
    thread:ink(raw.thread,"#ece1cc"),rim:ink(raw.rim,ink(raw.color,"#b38a51")),metal:raw.metal!==false};
  if(ruffle)return {version:1,id:raw.id,count:Math.round(number("count",1,14,7)),
    size:number("size",3,100,ruffle.size),spacing:number("spacing",.55,3,1),color:ink(raw.color,ruffle.color),
    reverse:!!raw.reverse,ruffle:{...ruffleOptions(raw.id,raw.ruffle,true),path:raw.ruffle?.path==="curve"?"curve":"straight"}};
  const base={version:1,id:raw.id,count:Math.round(number("count",stud?1:2,14,6)),color:ink(raw.color,lace?.color||"#d8a347")};
  return lace?{...base,hardware:ink(raw.hardware,"#be975d"),spacing:number("spacing",.55,3,1),
    weight:number("weight",.5,2,1),laceBend:number("laceBend",-1,1,0)}
    :{...base,mode:["single","straight","curve","circle"].includes(raw.mode)?raw.mode:"straight",
      studSize:number("studSize",18,54,42),gap:number("gap",72,144,96),sweep:number("sweep",-360,360,120),
      align:raw.align!==false,studFinish:studFinishes.some(([name])=>name===raw.studFinish)?raw.studFinish:"Custom",
      studAccent:ink(raw.studAccent,"#9bd3ef")};
}
