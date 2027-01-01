import {useEffect,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {blendName,blendOptions,captureBlend} from "./blendPreview.js";

const groups=["All",...new Set(blendOptions.map(item=>item.group))];
const button="min-h-11 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold disabled:opacity-40 aria-pressed:bg-action aria-pressed:text-on-action";

function paint(canvas,{image,background}){
  canvas.width=image.width;
  canvas.height=image.height;
  canvas.style.background=background||"#fff";
  canvas.getContext("2d").drawImage(image,0,0);
}

export default function LayerBlendDialog({session,onClose,onApply}){
  const {layer,node,capture,hasBase}=session;
  const panel=useModalFocus(true,onClose);
  const main=useRef(null),tiles=useRef(new Map());
  const [mode,setMode]=useState(layer.blendMode);
  const [opacity,setOpacity]=useState(layer.opacity);
  const [strength,setStrength]=useState(layer.blendStrength??1);
  const [samples,setSamples]=useState({opacity,strength});
  const [before,setBefore]=useState(false);
  const [group,setGroup]=useState("All");
  const [error,setError]=useState("");
  const [rendered,setRendered]=useState(null);
  const selected=blendOptions.find(item=>item.id===mode)||blendOptions[0];
  const displayed=before?layer.blendMode:mode;
  const alpha=before?layer.opacity:opacity;
  const amount=before?(layer.blendStrength??1):strength;
  const ready=rendered?.mode===displayed && rendered.opacity===alpha && rendered.strength===amount;

  useEffect(()=>{
    // Render only the latest slider position per frame.
    const frame=requestAnimationFrame(()=>{
      try{
        paint(main.current,captureBlend(node,capture,displayed,alpha,window.innerWidth<600?640:900,amount));
        setRendered({mode:displayed,opacity:alpha,strength:amount});
        setError("");
      }catch{
        setRendered(null);
        setError("Preview unavailable. Close and reopen after your artwork loads.");
      }
    });
    return ()=>cancelAnimationFrame(frame);
  },[node,capture,displayed,alpha,amount]);

  useEffect(()=>{
    // Keep the main preview live while a drag settles before rebuilding thumbnails.
    if(samples.opacity===opacity && samples.strength===strength)return;
    const timer=setTimeout(()=>setSamples({opacity,strength}),150);
    return ()=>clearTimeout(timer);
  },[opacity,strength,samples]);

  useEffect(()=>{
    // Repaint visible samples with the same settings as the main preview.
    for(const tile of tiles.current.values()){delete tile.dataset.ready;tile.hidden=false;}
    // Yield between renders so a long document doesn't block touch input.
    let frame,disposed=false;
    const pending=new Set();
    const modes=blendOptions.filter(item=>group==="All"||item.group===group);
    function queue(item){
      if(disposed || !item || tiles.current.get(item.id)?.dataset.ready)return;
      pending.add(item);
      if(frame==null)frame=requestAnimationFrame(next);
    }
    function next(){
      frame=null;
      const [item]=pending;
      if(!item)return;
      pending.delete(item);
      const tile=tiles.current.get(item.id);
      if(tile && !tile.dataset.ready){
        try{
          paint(tile,captureBlend(node,capture,item.id,samples.opacity,144,samples.strength));
          tile.dataset.ready="true";
        }catch{ tile.hidden=true; }
      }
      if(pending.size)frame=requestAnimationFrame(next);
    }
    // Only sample rows near the viewport. Hidden modes can be costly on large designs.
    let observer;
    if(typeof IntersectionObserver==="function"){
      const lookup=new Map(modes.map(item=>[tiles.current.get(item.id),item]));
      observer=new IntersectionObserver(entries=>{
        for(const entry of entries){
          const item=lookup.get(entry.target);
          if(entry.isIntersecting)queue(item);
          else pending.delete(item);
        }
      },{root:tiles.current.get(modes[0].id)?.parentElement.parentElement,rootMargin:"80px"});
      for(const tile of lookup.keys())if(tile)observer.observe(tile);
    }else modes.forEach(queue);
    return ()=>{disposed=true;observer?.disconnect();cancelAnimationFrame(frame);};
  },[node,capture,group,samples]);

  function apply(){
    if(!onApply(mode,opacity,strength))setError("The layer changed. Close and reopen blending to try again.");
  }
  return <div className="fixed inset-0 z-[210] grid place-items-center bg-black/70 sm:p-3">
    <section role="dialog" aria-modal="true" aria-label="Layer blending" tabIndex={-1} ref={panel}
      className="flex h-[100dvh] max-h-full w-full max-w-5xl flex-col overflow-hidden bg-surface text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:max-h-[92dvh] sm:rounded-xl">
      <header className="flex items-center gap-2 border-b border-line p-2 pt-[max(.5rem,env(safe-area-inset-top))]">
        <button type="button" className={button} onClick={onClose}>Cancel</button>
        <div className="min-w-0 flex-1 text-center">
          <h2 className="font-semibold">Layer blending</h2>
          <p className="truncate text-xs text-muted">{layer.name}</p>
        </div>
        <button type="button" className={button+" bg-action text-on-action"} disabled={!ready||!!error||before} onClick={apply}>Apply</button>
      </header>
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,42%)] md:grid-cols-[minmax(0,1fr)_22rem] md:grid-rows-1 [@media(max-height:480px)]:grid-cols-2 [@media(max-height:480px)]:grid-rows-1">
        <div className="flex min-h-0 min-w-0 flex-col gap-1 p-2">
          <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 place-items-center overflow-hidden rounded-lg bg-subtle">
            <canvas ref={main} aria-label="Design preview" className="max-h-full max-w-full object-contain"/>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 [&_button]:px-2 [&_button]:text-xs">
            <strong aria-live="polite" className="text-sm">{blendName(displayed)} · {Math.round(alpha*100)}%</strong>
            <div className="flex gap-1">
              <button type="button" className={button} aria-pressed={before} onClick={()=>setBefore(!before)}>{before?"Show preview":"Compare original"}</button>
              <button type="button" className={button} onClick={()=>{setBefore(false);setMode(layer.blendMode);setOpacity(layer.opacity);setStrength(layer.blendStrength??1);}}>Reset</button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
          <label className="min-w-0">Blend strength {Math.round(strength*100)}%
            <input aria-label="Layer blend strength" type="range" min="0" max="100" value={Math.round(strength*100)}
              disabled={mode==="source-over"} className="block h-11 w-full min-w-0 accent-current"
              onChange={e=>{setBefore(false);setStrength(+e.target.value/100);}}/>
          </label>
          <label className="min-w-0">Opacity {Math.round(opacity*100)}%
            <input type="range" min="0" max="100" value={Math.round(opacity*100)}
              className="block h-11 w-full min-w-0 accent-current"
              onChange={e=>{setBefore(false);setOpacity(+e.target.value/100);}}/>
          </label>
          </div>
          {error?<p role="alert" className="text-sm text-red-500">{error}</p>:
            <p className="min-h-8 text-xs text-muted [@media(max-height:650px)]:hidden">
              {before?"Showing the original layer settings.":!hasBase?"Place this layer above visible artwork to see the blend effect.":selected.hint}
            </p>}
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] md:border-l md:border-t-0">
          <label className="flex items-center gap-2 text-xs font-semibold">Blend group
            <select className={button+" min-w-0 flex-1 bg-surface"} value={group} onChange={e=>setGroup(e.target.value)}>
              {groups.map(name=><option key={name}>{name}</option>)}
            </select>
          </label>
          <p className="text-xs text-muted">Samples at {Math.round(opacity*100)}% opacity and {Math.round(strength*100)}% strength</p>
          <div data-guide="blend-options" role="group" aria-label="Blend modes" className="grid min-h-0 grid-cols-3 auto-rows-max gap-2 overflow-y-auto overscroll-contain">
            {blendOptions.filter(item=>group==="All"||item.group===group).map(item=>
              <button key={item.id} type="button" className="flex min-w-0 flex-col items-center gap-1 rounded-lg border border-line bg-subtle p-1 text-xs font-semibold [overflow-wrap:anywhere] aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-on-action"
                aria-pressed={mode===item.id} onClick={()=>{setMode(item.id);setBefore(false);}}>
                <canvas aria-hidden="true" className="h-16 w-full rounded object-contain md:h-24"
                  ref={el=>{if(el)tiles.current.set(item.id,el);else tiles.current.delete(item.id);}}/>
                {item.name}
              </button>)}
          </div>
        </div>
      </div>
    </section>
  </div>;
}
