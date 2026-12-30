import {useEffect,useRef,useState} from "react";
import {accessories} from "./IllustrationAccessories.js";

import {figurePlacement,fitSettings,finishes,heelRange} from "./shoeFit.js";
import {poses} from "./croquis.js";

const choices=accessories.filter(item=>item.kind==="Shoes");
const field="min-w-0 min-h-11 rounded-lg border border-line bg-surface px-2 text-sm";
const button=field+" font-semibold aria-pressed:bg-action aria-pressed:text-on-action";
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const turn=value=>((value%360+540)%360)-180;

export default function ShoeFitting({initial,editing,onBack,onClose,onInsert,busy,setBusy,figure,getOutfit}){
  const automatic=figurePlacement(figure);
  const [outfit,setOutfit]=useState(null);
  const [position,setPosition]=useState(null);
  const outfitCanvas=useRef(null);
  const [settings,set]=useState(()=>({
    ...fitSettings(initial.id,initial),
    pose:editing && poses.includes(initial.pose)?initial.pose:null,
    id:initial.id,colour:initial.colour,accent:initial.accent || "#d4a65a",
    yaw:Number.isFinite(initial.yaw)?turn(initial.yaw):36,
    tilt:Number.isFinite(initial.tilt)?clamp(initial.tilt,-12,70):15,
    sex:initial.sex==="male" || (!editing && figure?.metadata?.croquis?.frame==="Masculine")?"male":"female",
    side:["left","right"].includes(initial.side)?initial.side:"pair",
    wear:initial.wear!==false,
  }));
  const [ready,enable]=useState(false);
  const [error,fail]=useState("");
  const canvas=useRef(null),preview=useRef(null),drag=useRef(null),latest=useRef(settings);
  const pending=useRef(null);
  function finishDrag(){
    if(pending.current){
      cancelAnimationFrame(pending.current.frame);
      change(pending.current.view);
      pending.current=null;
    }
    drag.current=null;
  }
  useEffect(()=>{
    let closed=false;
    import("./shoePreview.js").then(({shoePreview})=>{
      if(closed)return;
      const view=shoePreview(canvas.current,enable,fail,outfitCanvas.current);
      preview.current=view;
      view.update(latest.current);
      enable(true);
    }).catch(()=>{
      if(!closed)fail("Could not open 3D. Check WebGL support or use the illustration option.");
    });
    return ()=>{closed=true;cancelAnimationFrame(pending.current?.frame);preview.current?.dispose();preview.current=null;};
  },[]);
  useEffect(()=>{
    latest.current={...settings,outfit,placement:position};
    preview.current?.update(latest.current);
  },[settings,outfit,position]);
  function change(patch){set(old=>({...old,...patch}));}
  const range=heelRange[settings.id];
  function openOutfit(){
    if(outfit)return;
    try{
      const scene=getOutfit();
      const edge=Math.min(scene.width,scene.height)*.24;
      const fit=automatic || {x:(scene.width-edge)/2,y:scene.height-edge,width:edge,height:edge};
      const {x,y,width,height}=scene.existing || fit;
      setPosition({x,y,width,height});
      if(!editing)change({pose:automatic?.pose || null});
      setOutfit(scene);
    }catch{fail("Could not preview the canvas. You can still place shoes manually.");}
  }
  function move(x,y,edge){
    setPosition({x:clamp(x-edge/2,0,outfit.width-edge),y:clamp(y-edge/2,0,outfit.height-edge),width:edge,height:edge});
  }
  async function place(){
    setBusy(true);
    try{
      const file=await preview.current.capture();
      await onInsert(file,"",{...settings,footwear:true},settings.side==="pair"?.30:.25,outfit?position:null);
      onClose();
    }catch(err){fail(err.message);}
    finally{setBusy(false);}
  }
  return <>
    <header className="flex shrink-0 items-center justify-between border-b border-line p-2">
      <h2 className="font-semibold">3D shoe fitting</h2>
      <button type="button" disabled={busy} className={button} onClick={onClose}>Cancel</button>
    </header>
    <div className="min-h-0 overflow-y-auto overscroll-contain p-2">
      <div className="grid grid-cols-1 gap-3 min-[510px]:grid-cols-2">
        <div className="min-w-0 self-start bg-surface [@media(min-height:500px)]:sticky top-0 z-10 pb-1">
          {getOutfit && <div className="mb-2 grid grid-cols-2 gap-1">
            <button type="button" className={button} disabled={busy} aria-pressed={!outfit}
              onClick={()=>{setOutfit(null);if(!editing)change({pose:null});}}>3D fit</button>
            <button type="button" className={button} disabled={busy || !ready} aria-pressed={!!outfit}
              onClick={openOutfit}>Full outfit</button>
          </div>}
          <div className="relative rounded-xl bg-[#e8e3da]">
            <canvas ref={outfitCanvas} aria-label="Outfit preview" width={outfit?.image.width || 1} height={outfit?.image.height || 1}
              style={{background:outfit?.background || "#fff"}}
              className={outfit?"mx-auto block max-h-[33dvh] max-w-full cursor-crosshair":"hidden"}
              onClick={e=>{
                if(!outfit || editing || busy)return;
                const r=e.currentTarget.getBoundingClientRect();
                move((e.clientX-r.left)*outfit.width/r.width,(e.clientY-r.top)*outfit.height/r.height,position.width);
              }}/>
            <canvas ref={canvas} aria-label="3D shoe preview" className={outfit?"hidden":"mx-auto block aspect-square w-full max-w-[min(31dvh,300px)] touch-none cursor-grab active:cursor-grabbing"}
              onPointerDown={event=>{
                if(drag.current || busy)return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:settings.yaw,tilt:settings.tilt};
              }}
              onLostPointerCapture={finishDrag}
              onPointerMove={event=>{
                const start=drag.current;
                if(!start || start.id!==event.pointerId)return;
                const view={yaw:turn(Math.round(start.yaw+(start.x-event.clientX)*.9)),
                  tilt:clamp(Math.round(start.tilt+(event.clientY-start.y)*.5),-12,70)};
                if(pending.current)pending.current.view=view;
                else pending.current={view,frame:requestAnimationFrame(()=>{
                  change(pending.current.view);
                  pending.current=null;
                })};
              }}/>
            {!ready && !error && <p role="status" className="absolute inset-0 grid place-items-center text-sm text-black">Loading shoes…</p>}
          </div>
          {!outfit && <div className="mt-2 grid grid-cols-3 gap-1">{[["Front",0],["Side",90],["Rear",180]].map(([name,yaw])=>
            <button type="button" key={name} className={button} aria-pressed={settings.yaw===turn(yaw)}
              disabled={busy} onClick={()=>change({yaw:turn(yaw),tilt:8})}>{name}</button>)}</div>}
          <p className="mt-1 text-xs text-muted">{outfit ? editing ? "Changes keep the current placement." :
            settings.pose ? "Aligned to the figure. Tap to reposition." : "Tap the design to position the shoes." :
            settings.pose ? "Drag to inspect. Full outfit keeps the figure’s pose." :
            "Drag to rotate. Only the shoes are placed on the canvas."}</p>
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-2 text-xs">
          {outfit && !editing && <label className="block">Placement size
            <input type="range" className="block h-11 w-full" min={Math.min(outfit.width,outfit.height)*.06}
              max={Math.min(outfit.width,outfit.height)} step="any" value={position.width}
              onChange={e=>move(position.x+position.width/2,position.y+position.height/2,+e.target.value)}/>
          </label>}
          <label className="block">Shoe style
            <select className={field+" block w-full"} value={settings.id} onChange={e=>{
              const item=choices.find(a=>a.id===e.target.value);
              change({id:item.id,colour:item.colour,...fitSettings(item.id,{...settings,heelMm:undefined})});
            }}>{choices.map(item=><option key={item.id} value={item.id}>{item.name} · {item.kind}</option>)}</select>
          </label>
          <div className="grid grid-cols-3 gap-1">{["pair","left","right"].map(side=>
            <button type="button" key={side} aria-pressed={settings.side===side} className={button+" capitalize"}
              onClick={()=>change({side})}>{side}</button>)}</div>
          {!outfit && <label className="block">Fitting view
            <select className={field+" block w-full"} value={settings.wear?settings.sex:"off"}
              onChange={e=>change(e.target.value==="off"?{wear:false}:{wear:true,sex:e.target.value})}>
              <option value="female">Female mannequin</option><option value="male">Male mannequin</option>
              <option value="off">Shoes only</option>
            </select>
          </label>}
          <label className="block">Upper material
            <select className={field+" block w-full"} value={settings.finish} onChange={e=>change({finish:e.target.value})}>
              {Object.entries(finishes).map(([id,item])=><option key={id} value={id}>{item.label}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap justify-between gap-1">
            {[["colour","Upper"],["accent","Trim"]].map(([key,label])=>
              <label key={key} className="flex items-center gap-1">{label}
                <input type="color" className="h-11 w-12" value={settings[key]} onChange={e=>change({[key]:e.target.value})}/>
              </label>)}
          </div>
          {[["widthPct","Width",80,120,"%"],["lengthPct","Length",85,115,"%"],
            ...(range?[["heelMm","Heel rise",...range," mm"]]:[])].map(([key,label,min,max,unit])=>
            <label key={key} className="block">{label} {settings[key]}{unit}
              <input type="range" className="block h-11 w-full" min={min} max={max} value={settings[key]}
                onChange={e=>change({[key]:+e.target.value})}/>
            </label>)}
          <button type="button" className={button} onClick={()=>change(fitSettings(settings.id))}>Reset fit and material</button>
          {!settings.pose && <details><summary className="cursor-pointer py-3 font-semibold">Fine-tune angle</summary>
          <label className="block">Rotation {settings.yaw}°
            <input type="range" min="-180" max="180" className="block h-10 w-full" value={settings.yaw} onChange={e=>change({yaw:+e.target.value})}/>
          </label>
          <label className="block">Tilt {settings.tilt}°
            <input type="range" min="-12" max="70" className="block h-10 w-full" value={settings.tilt} onChange={e=>change({tilt:+e.target.value})}/>
          </label>
          </details>}
          <details className="text-muted"><summary className="cursor-pointer py-2">Mannequin credits</summary>
            Lower legs adapted from <a className="underline" href="https://sketchfab.com/3d-models/human-malefemale-basemesh-rigged-96fa14a5a3f0413e98b605e3f65e447c" target="_blank" rel="noreferrer">Niclas’s rigged basemesh</a> under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline">CC BY 4.0</a>.
          </details>
        </fieldset>
      </div>
    </div>
    {error && <p role="alert" className="px-3 text-xs text-red-500">{error}</p>}
    <div className="flex shrink-0 gap-2 border-t border-line p-2">
      {!editing && <button type="button" disabled={busy} className={button} onClick={onBack}>Back</button>}
      <button type="button" disabled={!ready || busy} className="min-h-11 flex-1 rounded-lg bg-action px-2 text-sm font-semibold text-on-action disabled:opacity-50" onClick={place}>
        {busy?"Preparing…":editing?"Apply changes":outfit?"Add to design":"Place on canvas"}
      </button>
    </div>
  </>;
}
