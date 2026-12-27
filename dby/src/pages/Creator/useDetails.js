import {useState} from "react";
export const limit=4;
export function useDetails(page,edit){
  const [selected,setSelected]=useState(0);
  const [placing,place]=useState(false);
  const pins=page.pins||[];
  const active=Math.min(selected,Math.max(0,pins.length-1));
  function select(i){setSelected(i);place(false);}
  function add(x,y){
    if(pins.length>=limit)return;
    edit({pins:[...pins,{x,y,bx:x>50?12:88,by:Math.min(90,Math.max(10,y+(y>50?-15:15))),zoom:3,label:"",note:""}]});
    select(pins.length);
  }
  function patch(index,data){
    edit({pins:pins.map((p,i)=>i===index?{...p,...data}:p)});
    select(index);
  }
  function remove(){
    edit({pins:pins.filter((_,i)=>i!==active)});
    select(Math.max(0,active-1));
  }
  return {active,select,placing:placing&&pins.length<limit,place,add,patch,remove};
}
