import React,{useEffect} from "react";
import {Shape} from "react-konva";
import {insideClip} from "../tools/panelBoundary";
import {useFashionEditorStore} from "../useFashionEditorStore";

const advancedKey="dby.brush.boundary.v1";
const modes=[["auto","Auto"],[true,"Stay Inside"],[false,"Free Paint"]];
const button="min-h-11 min-w-11 shrink-0 rounded-md px-2 text-xs font-semibold touch-manipulation aria-pressed:bg-action aria-pressed:text-on-action";

export function useBoundaryPreference(setFillSettings,beginner=false){
  const key=beginner?advancedKey+".beginner":advancedKey;
  useEffect(()=>{
    let saved;
    try{saved=JSON.parse(localStorage.getItem(key));}catch{ /* Private browsing */ }
    setFillSettings({
      stayInside:modes.some(([value])=>value===saved?.stayInside)?saved.stayInside:"auto",
      insidePhotoMode:["auto","tight","whole"].includes(saved?.insidePhotoMode)?saved.insidePhotoMode:"auto",
      insideEdge:saved?.insideEdge==="precise"?"precise":"smooth",insideInset:saved?.insideInset===1?1:0,
      insideGap:[0,2,4,8,12].includes(saved?.insideGap)?saved.insideGap:4
    });
  },[key,setFillSettings]);
  return patch=>{
    setFillSettings(patch);
    const {stayInside,insidePhotoMode,insideGap,insideEdge,insideInset}=useFashionEditorStore.getState().fill;
    try{localStorage.setItem(key,JSON.stringify({stayInside,insidePhotoMode,insideGap,insideEdge,insideInset}));}catch{ /* Session only */ }
  };
}

export function BrushBoundary({fill,change,notify,compact,quick=false,busy,beginner=false}){
  const choose=value=>{
    change({stayInside:value,...(value==="auto"?{insidePhotoMode:"auto"}:{})});
    notify(value==="auto"?"Auto follows closed outlines and photos. Open canvas areas allow free painting.":
      value?"Start inside an outline or on visible fabric.":"Free Paint is on.","info");
  };
  return <div role="group" aria-label={quick?"Quick brush boundary":"Brush boundary"}
    data-guide={quick||!compact?"stay-inside":undefined}
    className={"inline-flex items-center shrink-0 rounded-lg border border-line bg-subtle "+(!quick?"max-w-full flex-wrap":"flex-nowrap")}>
    {modes.map(([value,label])=><button type="button" key={label} className={button}
      aria-pressed={fill.stayInside===value} onClick={()=>choose(value)}>{label}</button>)}
    {!beginner&&!quick&&fill.stayInside&&<>
      <select aria-label="Boundary edge" className={button+" bg-surface"} value={fill.insideEdge||"smooth"} onChange={e=>change({insideEdge:e.target.value})}>
        <option value="smooth">Smooth</option><option value="precise">Precise</option>
      </select>
      <label className="flex min-h-11 items-center gap-1 px-2 text-xs"><input type="checkbox" checked={fill.insideInset===1} onChange={e=>change({insideInset:e.target.checked?1:0})}/>Inset</label>
      <label className="flex items-center gap-1 px-2 text-xs font-semibold">Photo
        <select aria-label="Photo boundary" className={button+" bg-surface"} value={fill.insidePhotoMode||"auto"}
          onChange={e=>{
            const mode=e.target.value;
            change({insidePhotoMode:mode,...(mode==="whole"?{stayInside:true}:{})});
            notify(mode==="tight"?"Start on visible fabric to isolate a smaller area.":mode==="whole"?
              "Paint across connected clothing, including different colours.":"Start on the fabric you want to paint.","info");
          }}>
          <option value="auto">Auto</option><option value="tight">Tight</option><option value="whole">Whole outfit</option>
        </select>
      </label>
      <label className="flex items-center gap-1 px-2 text-xs font-semibold">Gap
        <select aria-label="Bridge outline gaps" className={button+" bg-surface"} value={fill.insideGap??4}
          onChange={e=>change({insideGap:Number(e.target.value)})}>
          {[0,2,4,8,12].map(n=><option key={n} value={n}>{n?n+" px":"Off"}</option>)}
        </select>
      </label>
      {compact&&<p className="w-full px-2 py-1 text-xs text-muted">Start on visible fabric. Try Tight for overlaps or draw a Pen line along the seam.</p>}
    </>}
    {busy&&fill.stayInside&&<span className="px-2 text-xs text-muted" role="status">Finding clothing...</span>}
  </div>;
}

// Interaction-layer feedback only. Never insert a preview into project data.
export function BoundaryPreview({stageRef,getPoint}){
  const enabled=useFashionEditorStore(s=>s.fill.stayInside);
  const revision=useFashionEditorStore(s=>s.revision);
  const viewport=useFashionEditorStore(s=>s.viewport);
  const mode=useFashionEditorStore(s=>s.fill.insidePhotoMode);
  const gap=useFashionEditorStore(s=>s.fill.insideGap);
  const shape=React.useRef(null);
  useEffect(()=>{
    const stage=stageRef.current,node=shape.current;
    if(!stage||!node||!enabled)return;
    let timer,version=0;
    function clear(){
      clearTimeout(timer);
      version++;
      node.hide();
    }
    function preview(event){
      clear();
      const down=event.type==="pointerdown";
      if(!down&&(event.evt.buttons||event.evt.pointerType==="touch"))return;
      const token=version;
      async function draw(){
        if(token!==version)return;
        const state=useFashionEditorStore.getState(),point=getPoint();
        if(!point?.insideDocument||state.symmetry?.enabled)return;
        const clip=insideClip(state,point.documentPoint,stage);
        if(clip?.then){await clip;if(token===version)draw();return;}
        if(!clip?.rects)return;
        const {rects,scale}=clip;
        node.sceneFunc(ctx=>{
          ctx.setAttr("fillStyle","#22c9a5");
          for(let i=0;i<rects.length;i+=4)ctx.fillRect(rects[i]/scale,rects[i+1]/scale,rects[i+2]/scale,rects[i+3]/scale);
        });
        node.show();
      }
      timer=setTimeout(()=>draw().catch(clear),down?0:170);
    }
    stage.on("pointermove.inside pointerdown.inside",preview);
    stage.on("pointerup.inside pointercancel.inside pointerleave.inside wheel.inside",clear);
    return ()=>{clear();stage.off(".inside");};
  },[stageRef,getPoint,enabled,mode,gap,revision,viewport]);
  return <Shape ref={shape} visible={false} listening={false} opacity={0.17} perfectDrawEnabled={false}/>;
}
