import {brushSnapshot} from "./useEditorShortcuts";
import React,{useEffect,useRef,useState} from "react";
import {MAX_ZOOM,MIN_ZOOM,useFashionEditorStore as store} from "../useFashionEditorStore";
import {trimRecipe} from "./trimRecipe";

export function fitArtwork(stage,fallback){
  const art=stage?.findOne?.(".fashion-editor-artwork-group");
  if(!art)return fallback();
  const bounds=art.getClientRect({relativeTo:art,skipShadow:true});
  if(!bounds.width||!bounds.height)return fallback();
  const width=stage.width(),height=stage.height();
  const zoom=Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,(width-48)/bounds.width,(height-48)/bounds.height));
  store.getState().setViewport({zoom,x:width/2-(bounds.x+bounds.width/2)*zoom,y:height/2-(bounds.y+bounds.height/2)*zoom});
}

export function useWorkspace({shortcuts,guest,project,version,loading,colour,brush,isBrush,selectedTrim,selectedObjects,stageRef,fitCanvas,
    setFocusMode,setColour,restoreBrush,restoreTrim,notify}){
  const {update,rememberColour}=shortcuts;
  const ownsScreen=useRef(false);
  useEffect(()=>{
    if(!guest&&project&&version&&!loading)update({lastProject:String(project)});
  },[project,version,guest,loading,update]);
  useEffect(()=>{
    const timer=setTimeout(()=>rememberColour(colour),350);
    return ()=>clearTimeout(timer);
  },[colour,rememberColour]);
  useEffect(()=>{
    let entered=false;
    function sync(){
      if(document.fullscreenElement)entered=true;
      else if(entered){entered=false;ownsScreen.current=false;setFocusMode(false);}
    }
    document.addEventListener("fullscreenchange",sync);
    return ()=>{
      document.removeEventListener("fullscreenchange",sync);
      if(ownsScreen.current&&document.fullscreenElement===document.documentElement)document.exitFullscreen().catch(()=>{});
    };
  },[setFocusMode]);
  const currentBrush=isBrush&&!brush.fashion?.ruffle?.fabricId&&brushSnapshot({
    id:brush.fashion?.id||brush.presetId,color:colour,size:brush.size,opacity:brush.opacity,
    fashion:Boolean(brush.fashion?.id),options:brush.fashion||brush});
  const combination=selectedObjects.length>=2&&selectedObjects.length<=8?
    selectedObjects.map(o=>trimRecipe(o.metadata?.trimRecipe)):null;
  return {currentBrush,selectedTrim,combination,restoreBrush,restoreTrim,setColour,fit:()=>fitArtwork(stageRef.current,fitCanvas),
    fullscreen:async()=>{
      if(document.fullscreenElement)return document.exitFullscreen().catch(()=>{});
      setFocusMode(true);
      try{await document.documentElement.requestFullscreen();ownsScreen.current=true;}
      catch{notify("Browser full screen is unavailable. Focus mode is on.","info");}
    }};
}

export function BrushDock({brush,colour,setColour,change,focus,left,undo,redo}){
  const [folded,fold]=useState(false);
  const compact=folded||focus;
  return <div role="group" aria-label="Quick brush settings"
    className={"absolute bottom-2 z-20 flex max-w-md items-center gap-1 rounded-xl border border-line bg-surface px-1 shadow-lg "+
      (compact?(left?"left-2":"right-2"):"inset-x-1 mx-auto ")+(left?" flex-row-reverse":"")}>
    <input aria-label="Brush colour" type="color" className="size-11 shrink-0 bg-transparent" value={colour} onChange={e=>setColour(e.target.value)}/>
    {!focus&&<button type="button" className="size-11 shrink-0 text-xs" aria-expanded={!folded} aria-label="Toggle brush sliders" onClick={()=>fold(!folded)}>{folded?"Size":"Hide"}</button>}
    {!compact&&<>
      <label className="min-w-0 flex-1 text-[11px]">Size {Math.round(brush.size)}
        <input type="range" className="block h-8 w-full accent-action" min={brush.minimumSize??0.25} max={brush.maximumSize??300} step="0.25" value={brush.size} onChange={e=>change({size:Number(e.target.value)})}/>
      </label>
      <label className="min-w-0 flex-1 text-[11px]">{Math.round(brush.opacity*100)}%
        <input type="range" aria-label="Brush opacity" className="block h-8 w-full accent-action" min="0.01" max="1" step="0.01" value={brush.opacity} onChange={e=>change({opacity:Number(e.target.value)})}/>
      </label>
    </>}
    {!focus&&<>
      <button type="button" className="size-11 shrink-0 text-xs disabled:opacity-40" title="Undo last brush edit" disabled={!undo} onClick={undo}>Undo</button>
      <button type="button" className="size-11 shrink-0 text-xs disabled:opacity-40" title="Redo brush edit" disabled={!redo} onClick={redo}>Redo</button>
    </>}
  </div>;
}

export function SheetGrip({close}){
  const start=useRef(null);
  const [tall,setTall]=useState(false);
  const resize=(el,expand)=>{
    setTall(expand);
    const panel=el.closest("#editor-tool-options");
    if(panel)panel.style.maxHeight=expand?"78dvh":"";
  };
  return <button type="button" aria-label={tall?"Shrink settings":"Expand settings"} aria-expanded={tall}
    className="grid w-11 shrink-0 touch-none place-items-center"
    onPointerDown={e=>{start.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);}}
    onPointerCancel={()=>{start.current=null;}}
    onPointerUp={e=>{
      if(start.current==null)return;
      const dy=e.clientY-start.current;
      start.current=null;
      if(dy>38&&!tall)close();
      else if(Math.abs(dy)>38)resize(e.currentTarget,dy<0);
      else resize(e.currentTarget,!tall);
    }} onClick={e=>{if(!e.detail)resize(e.currentTarget,!tall);}}>
    <span className="h-1 w-7 rounded bg-current"/>
  </button>;
}

const btn="min-h-11 rounded-lg border border-line px-2 text-xs font-semibold hover:bg-subtle disabled:opacity-50";
export function WorkspaceTools({shortcuts,currentBrush,selectedTrim,combination,run,restoreBrush,restoreTrim,setColour,fit,fullscreen,resumeProject}){
  const {value,update}=shortcuts;
  const [name,setName]=useState("");
  const recipe=trimRecipe(selectedTrim);
  const setReady=combination?.every(r=>r&&!r.ruffle?.fabricId);
  const add=(type,data)=>{
    const label=name.trim();
    if(!label)return;
    update({kits:[{type,label,data},...value.kits.filter(k=>k.label!==label||k.type!==type)].slice(0,20)});
    setName("");
  };
  return <details className="my-2 rounded-xl border border-line p-2">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">My workspace</summary>
    <div className="grid grid-cols-2 gap-1">
      {resumeProject&&<button type="button" className={btn+" col-span-2"} onClick={run(resumeProject)}>Resume last saved project</button>}
      <button className={btn} type="button" onClick={run(fit)}>Fit artwork</button>
      <button className={btn} type="button" onClick={run(fullscreen)}>Full screen</button>
      <button className={btn} type="button" aria-pressed={value.penOnly} onClick={()=>update({penOnly:!value.penOnly})}>Stylus only {value.penOnly?"on":"off"}</button>
      <button className={btn} type="button" aria-pressed={value.topSheet} onClick={()=>update({topSheet:!value.topSheet})}>Phone settings {value.topSheet?"top":"bottom"}</button>
      <button className={btn} type="button" aria-pressed={value.leftHand} onClick={()=>update({leftHand:!value.leftHand})}>Left-handed controls {value.leftHand?"on":"off"}</button>
      <button className={btn} type="button" aria-pressed={value.phoneHistory} onClick={()=>update({phoneHistory:!value.phoneHistory})}>Phone undo {value.phoneHistory?"on":"off"}</button>
    </div>
    <h3 className="mt-3 text-xs font-semibold">Recent colours</h3>
    <div className="flex flex-wrap">{value.palette.map(c=><button type="button" key={c} title={c} aria-label={"Use "+c} className="grid size-11 place-items-center"
      onClick={run(()=>setColour(c))}><span className="size-7 rounded-full border border-line" style={{backgroundColor:c}}/></button>)}</div>
    <p className="my-2 text-xs text-muted">Choose a brush or select a placed button, stud row, lace or ruffle. Select 2 to 8 of these details to save a set and reuse individual pieces. Save up to 20 presets in this browser. Reusing a name replaces that preset.</p>
    <input className="min-h-11 w-full rounded border border-line bg-surface px-2 text-base" aria-label="Preset name" placeholder="Preset name" value={name} maxLength={36} onChange={e=>setName(e.target.value)}/>
    <div className="my-1 flex flex-wrap gap-1">
      {combination&&<button type="button" className={btn} disabled={!name.trim()||!setReady} onClick={()=>add("Set",combination)}>Save accessory set</button>}
      <button type="button" className={btn} disabled={!currentBrush||!name.trim()} onClick={()=>add("Brush",currentBrush)}>Save brush</button>
      <button type="button" className={btn} disabled={!recipe||!!recipe.ruffle?.fabricId||!name.trim()} onClick={()=>add("Accessory",recipe)}>Save accessory</button>
    </div>
    {value.kits.map((k,i)=><div key={k.type+k.label} className="mt-1 flex gap-1">
      {k.type==="Set"?<details className="min-w-0 flex-1">
        <summary className={btn+" cursor-pointer py-3"}>{k.label} ({k.data.length})</summary>
        {k.data.map((r,j)=><button key={j} type="button" className={btn+" w-full text-left"} onClick={run(()=>restoreTrim(r))}>
          <span className="mr-2 inline-block size-3 rounded-full" style={{backgroundColor:r.color}}/>{r.id.replaceAll("-"," ")}
        </button>)}
      </details>:<button type="button" className={btn+" min-w-0 flex-1 truncate text-left"} onClick={run(()=>k.type==="Brush"?restoreBrush(k.data):restoreTrim(k.data))}>{k.type} &middot; {k.label}</button>}
      <button type="button" aria-label={"Remove "+k.label} className={btn} onClick={()=>update({kits:value.kits.filter((_,j)=>i!==j)})}>Remove</button>
    </div>)}
  </details>;
}
