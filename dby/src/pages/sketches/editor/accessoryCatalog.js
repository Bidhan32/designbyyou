import {accessories,accessoryById} from "./IllustrationAccessories.js";
import {fashionBrushes} from "../brushes/StampBrush.js";
import {trimFamily} from "../brushes/TrimStyles.js";
import {studs} from "./decorativeStuds.js";
import {shoeStyle} from "./shoeStyles.js";

export const styles = {
  Ruffle: fashionBrushes.filter(item=>item.ruffleFamily),
  Lacing: fashionBrushes.filter(item=>item.id.startsWith("cord-")),
  Button: fashionBrushes.filter(item=>item.group==="Trims" && trimFamily(item.id)==="Buttons" && item.id!=="button"),
  Zipper: fashionBrushes.filter(item=>item.id.startsWith("zip-")),
  Stitch: fashionBrushes.filter(item=>item.group==="Trims" && trimFamily(item.id)==="Stitches"),
};
const classics={Button:"Classic button",Zipper:"Classic zipper",Chain:"Link chain",Lacing:"Cross lacing"};
export const catalog=[
  ...accessories.map(item=>({key:"art/"+item.id,name:item.name,kind:item.kind,item})),
  ...Object.entries(classics).map(([kind,name])=>({key:kind+"/classic",kind,name})),
  ...studs.map(stud=>({key:"Stud/"+stud.id,kind:"Stud",name:stud.name,stud})),
  ...Object.entries(styles).flatMap(([kind,list])=>list.map(style=>({key:kind+"/"+style.id,kind,name:style.name,style}))),
];
const byKey=new Map(catalog.map(entry=>[entry.key,entry]));
export function accessoryLabel(object){
  const meta=object?.metadata;
  const art=accessoryById(meta?.illustrationAccessory?.id);
  if(art)return art;
  if(object?.fashion?.id?.startsWith("stud-"))return byKey.get("Stud/"+object.fashion.id.slice(5));
  if(object?.fashion?.id)return catalog.find(e=>e.style?.id===object.fashion.id);
  return byKey.get(meta?.trimKey);
}

const aliases={strand:"pearl necklace",chandelier:"earrings",trainer:"trainers sneakers",high:"high top sneakers",studgem:"earring"};
export function findAccessories(query,keys){
  const words=query.toLowerCase().trim().replace(/jewelry/g,"jewellery").split(/[\s-]+/);
  const entries=keys?keys.map(key=>byKey.get(key)).filter(Boolean):catalog;
  return entries.filter(({kind,name,item,stud,style})=>{
    const shoe=shoeStyle(item?.id);
    const text=[kind,name,aliases[shoe?.base||item?.id]||"",shoe?"footwear "+shoe.family+" "+shoe.profile:"",stud?"decorative studs "+stud.family:"",
      kind==="Ruffle"?"ruffles frill flounce "+style.ruffleFamily+" "+style.material:kind==="Lacing"?"laces "+(style?.keywords||""):""].join(" ").toLowerCase();
    return words.every(word=>text.includes(word)||word.length>3&&word.endsWith("s")&&text.includes(word.slice(0,-1)));
  });
}

export function readChoices(key){
  const empty={stars:[],recent:[]};
  if(!key)return empty;
  try{
    const saved=JSON.parse(window.localStorage.getItem(key));
    for(const list of ["stars","recent"]){
      if(Array.isArray(saved?.[list]))empty[list]=[...new Set(saved[list].filter(id=>byKey.has(id)))].slice(0,list==="recent"?12:catalog.length);
    }
  }catch{/* Private browsing may disable storage. */}
  return empty;
}
