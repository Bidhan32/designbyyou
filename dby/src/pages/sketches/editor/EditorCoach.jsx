import React,{useEffect,useRef,useState} from "react";

const messages={
  trim:["Change this detail or select matching items together.","edit","similar"],
  boundary:["Use this garment boundary again for fabric or glitter.","mask","glitter"],
  stack:["Several items selected. Open Layers to organize them.","layers"],
  photo:["Edit this photo with fabric or paint inside the garment.", "mask","inside"],
  garment:["Add fabric, patterns or accessories to this garment.", "mask","accessories"],
  outline:["Outline ready. Fill it or start painting inside.", "fill","inside"],
  tight:["Painting across a seam? Tight mode separates overlapping garments.", "tight"],
  finish:["Ready to finish your design?", "save","pack","book"],
  saved:["Project saved. What would you like to do next?", "pack","book"]
};
const labels={edit:"Edit detail",similar:"Select similar",glitter:"Glitter",layers:"Layers",mask:"Fabric & pattern",inside:"Paint inside",accessories:"Accessories",fill:"Fill",
  tight:"Use Tight",save:"Save project",pack:"Technical pack",book:"Book designer"};

export function outlineReady(item){
  if(!item||item.fashion||item.metadata?.insideClip)return false;
  if(item.type==="shape")return item.width>0&&item.height>0;
  if(item.type!=="brush"||!(item.brushType==="pencil"||["pen","line"].includes(item.objectKind)))return false;
  const p=item.points;
  if(!Array.isArray(p)||p.length<6)return false;
  return !!item.closed||Math.hypot(p[0]-p.at(-2),p[1]-p.at(-1))<=4;
}

// Only identifiers and timing live here. Suggestions never send canvas data to a service.
export default function EditorCoach({kind,target,blocked,pointers,actions,revision}){
  const [visible,setVisible]=useState(null);
  const seen=useRef(new Set());
  const key=kind+":"+target;
  useEffect(()=>{
    setVisible(null);
    if(!kind||blocked||seen.current.has(kind))return;
    let timer;
    let retries=0;
    function display(){
      if(pointers.current.size||document.querySelector('dialog[open],[aria-modal="true"]:not(dialog):not([hidden])')){
        if(retries++<5)timer=setTimeout(display,1000);
        return;
      }
      seen.current.add(kind);
      setVisible(key);
      timer=setTimeout(()=>setVisible(null),15000);
    }
    timer=setTimeout(display,kind==="finish"?20000:kind==="tight"?500:1200);
    return ()=>clearTimeout(timer);
  },[kind,key,blocked,pointers,revision]);
  useEffect(()=>{
    if(!visible)return;
    const hide=e=>{if(!e.target.closest?.("[data-editor-coach]"))setVisible(null);};
    document.addEventListener("pointerdown",hide,true);
    return ()=>document.removeEventListener("pointerdown",hide,true);
  },[visible]);
  if(!kind||blocked||visible!==key)return null;
  const [message,...choices]=messages[kind];
  const available=choices.filter(id=>actions[id]);
  if(!available.length)return null;
  return <aside aria-label="Editor assistant" data-editor-coach=""
    className="absolute inset-x-1 top-1 z-20 mx-auto max-h-[70%] max-w-sm overflow-y-auto rounded-xl border border-line bg-surface p-2 text-xs shadow-lg">
    <div className="flex items-center gap-2">
      <span role="status" className="flex-1"><strong className="block text-action">Editor assistant</strong>{message}</span>
      <button type="button" className="min-h-11 px-1 font-semibold" onClick={()=>setVisible(null)}>Dismiss</button>
    </div>
    <div className="mt-1 flex flex-wrap gap-1">{available.map(id=>
      <button key={id} type="button" className="min-h-11 flex-1 rounded-lg bg-subtle px-2 font-semibold text-action"
        onClick={()=>{setVisible(null);actions[id]();}}>{labels[id]}</button>)}</div>
  </aside>;
}
