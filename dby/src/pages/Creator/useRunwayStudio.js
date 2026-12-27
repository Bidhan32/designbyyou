import { useCallback, useEffect, useRef, useState } from "react";

// Keep one WebGL context, shader cache and camera clock across the native dialog.
export function useRunwayStudio(){
  const [host,setHost]=useState(false);
  const [active,setActive]=useState(false);
  const runtime=useRef(null);
  const target=useRef(null);
  useEffect(()=>{
    if(!host){setActive(false);return;}
    if(!window.WebGL2RenderingContext)return;
    let stopped=false;
    const canvas=document.createElement("canvas");
    canvas.style.cssText="display:block;width:100%;height:100%";
    import("./runwayScene").then(({mountStudio})=>{
      if(stopped)return;
      runtime.current=mountStudio(canvas,setActive);
      runtime.current.attach(target.current);
    }).catch(()=>{if(!stopped)setActive(false);});
    return ()=>{
      stopped=true;
      runtime.current?.destroy();
      runtime.current=null;
    };
  },[host]);
  const bind=useCallback(node=>{
    target.current=node;
    if(node)runtime.current?.attach(node);
    setHost(!!node);
  },[]);
  return {bind,active};
}
