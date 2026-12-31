import {useLayoutEffect,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {cloneSession} from "./cloneStampEngine.js";
import {cloneMask} from "./cloneMask.js";

const button="min-h-11 rounded-lg border border-line px-3 text-sm font-semibold disabled:opacity-40 aria-pressed:bg-action aria-pressed:text-on-action";

export default function CloneStamp({scene,onApply,onClose}){
  const dialog=useModalFocus(true,onClose);
  const base=useRef(),output=useRef(),preview=useRef(),source=useRef(),brush=useRef();
  const tool=useRef(),pointer=useRef(null),frame=useRef(null);
  const [mode,setMode]=useState("Pick source");
  const [size,setSize]=useState(4),[opacity,setOpacity]=useState(100),[zoom,setZoom]=useState(1);
  const [state,setState]=useState({}),[error,setError]=useState("");
  const [sample,setSample]=useState("image");
  const [clip,setClip]=useState(scene.maskData?"pattern":scene.patternShape?"selection":"none");
  const [mask,setMask]=useState(null);
  const [fixed,setFixed]=useState(false);
  const [flipX,setFlipX]=useState(false),[flipY,setFlipY]=useState(false);
  const [rotation,setRotation]=useState(0),[scale,setScale]=useState(100);
  const waiting=clip==="pattern"&&!mask;
  const settings={angle:rotation*Math.PI/180,scale:scale/100,flipX,flipY,fixed,
    input:scene[sample],mask:clip==="pattern"?mask:clip==="selection"?scene.selection:null};
  useLayoutEffect(()=>{
    if(!scene.maskData)return;
    let closed=false;
    cloneMask(scene).then(result=>{if(!closed)setMask(result);})
      .catch(()=>{if(!closed)setError("Could not load Pattern Mask. Choose another boundary in Brush settings.");});
    return ()=>{closed=true;};
  },[scene]);
  const {width,height}=scene.image;
  const diameter=Math.max(1,Math.min(width,height)*size/100);
  useLayoutEffect(()=>{
    const ctx=base.current.getContext("2d");
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(scene.image,0,0);
    try{tool.current=cloneSession(scene.image,output.current,preview.current);}
    catch(err){setError(err.message);}
    return ()=>cancelAnimationFrame(frame.current);
  },[scene,width,height]);

  function mark(ref,p){
    const el=ref.current;
    el.hidden=!p || !tool.current.inside(p);
    if(el.hidden)return;
    el.style.left=p.x/width*100+"%";
    el.style.top=p.y/height*100+"%";
  }
  function point(e){
    const r=preview.current.getBoundingClientRect();
    return {x:(e.clientX-r.left)*width/r.width,y:(e.clientY-r.top)*height/r.height};
  }
  function cursors(p){
    mark(brush,p);
    mark(source,tool.current.sample(p,settings));
  }
  function down(e){
    if(e.isPrimary===false || !tool.current || waiting || pointer.current!==null || e.button!==0 || mode==="Pan")return;
    setError("");
    const p=point(e);
    if(mode==="Pick source" || e.altKey){
      tool.current.select(p);
      mark(source,p);
      mark(brush,null);
      setMode("Paint");
      setState(tool.current.status());
      return;
    }
    try{
      tool.current.start(p,diameter,opacity/100,settings);
      e.currentTarget.setPointerCapture(e.pointerId);
      pointer.current=e.pointerId;
      cursors(p);
      tool.current.preview();
      setState(tool.current.status());
    }catch(err){tool.current.cancel();pointer.current=null;setError(err.message);}
  }
  function move(e){
    if(e.isPrimary===false || !tool.current || mode!=="Paint" || (pointer.current!==null && pointer.current!==e.pointerId))return;
    const p=point(e);
    cursors(p);
    if(pointer.current===null)return;
    try{
      tool.current.move(p);
      if(frame.current===null)frame.current=requestAnimationFrame(()=>{
        frame.current=null;
        tool.current.preview();
      });
    }catch(err){end(e,true);setError(err.message);}
  }
  function end(e,cancel=false){
    if(pointer.current!==e.pointerId)return;
    pointer.current=null;
    cancelAnimationFrame(frame.current);
    frame.current=null;
    try{
      if(cancel)tool.current.cancel();
      else{
        tool.current.move(point(e));
        tool.current.finish();
      }
    }catch(err){tool.current.cancel();setError(err.message);}
    setState(tool.current.status());
  }
  function history(action){
    if(!state[action] || state.painting)return;
    tool.current[action]();
    const next=tool.current.status();
    setState(next);setError("");setMode(next.origin?"Paint":"Pick source");
    mark(source,next.origin);mark(brush,null);
  }
  function apply(){
    try{onApply(tool.current.pieces(scene));}
    catch(err){setError(err.message);}
  }
  const marker="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-[0_0_0_1px_#161616] min-w-2 min-h-2";
  const circle={width:diameter/width*100+"%",height:diameter/height*100+"%"};
  return <div className="fixed inset-0 z-[210] grid place-items-center bg-black/70 sm:p-3">
    <section ref={dialog} role="dialog" aria-modal="true" tabIndex={-1} aria-label="Clone Stamp"
      onKeyDown={e=>{
        if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())){
          e.preventDefault();e.stopPropagation();
          history(e.shiftKey||e.key.toLowerCase()==="y"?"redo":"undo");
        }
      }}
      className="flex h-[100dvh] max-h-full w-full max-w-5xl flex-col gap-2 overflow-y-auto overscroll-contain bg-surface p-2 text-ink sm:rounded-xl sm:p-3 pt-[max(.5rem,env(safe-area-inset-top))] pl-[max(.5rem,env(safe-area-inset-left))] pr-[max(.5rem,env(safe-area-inset-right))]">
      <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-1 bg-surface">
        <button type="button" className={button} onClick={onClose}>Cancel</button>
        <h2 className="font-semibold">Clone Stamp</h2>
        <button type="button" className={button+" bg-action text-on-action"} data-guide="clone-apply" disabled={!state.undo||state.painting} onClick={apply}>Apply</button>
      </header>
      <div className="flex shrink-0 gap-1 overflow-x-auto whitespace-nowrap [&>button]:shrink-0 [&>button]:px-2 [&>button]:text-xs">
        {["Pick source","Paint","Pan"].map(item=><button type="button" className={button} key={item}
          aria-pressed={mode===item} disabled={state.painting||(item==="Paint"&&!state.origin)}
          onClick={()=>{setMode(item);setError("");mark(brush,null);}}>{item}</button>)}
        {["undo","redo"].map(item=><button type="button" key={item} disabled={state.painting||!state[item]}
          className={button+" capitalize"} onClick={()=>history(item)}>{item}</button>)}
      </div>
      <details className="text-xs">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">Brush settings · {fixed?"Fixed":"Aligned"} · {scale}% · {rotation}°{clip!=="none"?" · Masked":""}</summary>
        <fieldset disabled={state.painting} className="grid min-w-0 grid-cols-2 gap-2 py-1 [&>label]:min-w-0 [&_select]:min-w-0 [&_select]:px-1">
          <label>Sample from
            <select className={button+" block w-full bg-surface"} value={sample} onChange={e=>setSample(e.target.value)}>
              <option value="image">Visible artwork</option>
              {scene.layerSource && <option value="layerSource">Active layer</option>}
              {scene.selection && <option value="selection">Selected object</option>}
            </select>
          </label>
          <label>Paint inside
            <select className={button+" block w-full bg-surface"} value={clip} onChange={e=>{setClip(e.target.value);setError("");}}>
              <option value="none">Whole canvas</option>
              {scene.selection && <option value="selection">{scene.patternShape?"Pattern shape":"Selected object"}</option>}
              {scene.maskData && <option value="pattern">Pattern Mask</option>}
            </select>
          </label>
          <label>Scale {scale}%<input className="block h-11 w-full" type="range" min="25" max="400" step="5" value={scale} onChange={e=>setScale(+e.target.value)}/></label>
          <label>Rotation {rotation}°<input className="block h-11 w-full" type="range" min="-180" max="180" value={rotation} onChange={e=>setRotation(+e.target.value)}/></label>
          <button type="button" className={button} aria-pressed={flipX} onClick={()=>setFlipX(!flipX)}>Mirror horizontal</button>
          <button type="button" className={button} aria-pressed={flipY} onClick={()=>setFlipY(!flipY)}>Mirror vertical</button>
          <label className="flex items-center gap-2"><input type="checkbox" checked={fixed} onChange={e=>setFixed(e.target.checked)}/>Restart from source each stroke</label>
          <button type="button" className={button} onClick={()=>{setRotation(0);setScale(100);setFlipX(false);setFlipY(false);setFixed(false);}}>Reset transforms</button>
          <p className="col-span-2">Settings affect new strokes. Select a masked image or shape before opening Clone Stamp to use its boundary.</p>
        </fieldset>
      </details>
      <p className="text-xs text-muted" role="status">{error || (waiting?"Loading Pattern Mask…":mode==="Pick source"?
        "Tap the texture you want to copy. To use a photo, add it to the canvas first.":
        mode==="Pan"?"Drag to move around the zoomed artwork.":"Paint where you want the copy. The gold ring tracks the source. Pick again to change it.")}</p>
      <div className="min-h-40 shrink-0 flex-1 overflow-auto overscroll-contain rounded-lg bg-subtle [container-type:size]">
        <div className="grid place-items-center" style={{width:zoom*100+"%",height:zoom*100+"%"}}>
          <div className="relative overflow-hidden" style={{background:scene.background||"#fff",
            width:"min("+zoom*100+"cqw, "+zoom*100*width/height+"cqh)",aspectRatio:width+"/"+height}}>
            <canvas ref={base} width={width} height={height} className="absolute inset-0 size-full"/>
            <canvas ref={output} width={width} height={height} className="absolute inset-0 size-full"/>
            <canvas ref={preview} width={width} height={height} data-guide="clone-canvas" aria-label="Clone artwork"
              className="absolute inset-0 size-full" style={{touchAction:mode==="Pan"?"auto":"none",cursor:mode==="Pan"?"grab":"crosshair"}}
              onPointerDown={down} onPointerMove={move} onPointerUp={e=>end(e)}
              onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}
              onPointerLeave={()=>{if(pointer.current===null)mark(brush,null);}}/>
            <span hidden ref={source} className={marker+" border-amber-400"} style={circle}/>
            <span hidden ref={brush} className={marker+" border-white"} style={circle}/>
          </div>
        </div>
      </div>
      <fieldset disabled={state.painting} className="grid grid-cols-3 gap-3 pb-[env(safe-area-inset-bottom)] text-xs">
        {[["Size",size,.5,30,.5,setSize],["Opacity",opacity,1,100,1,setOpacity],["Zoom",zoom,1,5,.25,setZoom]].map(([label,value,min,max,step,set])=>
          <label className="min-w-0" key={label}>{label} {label==="Zoom"?value+"×":value+"%"}
            <input type="range" className="block h-11 w-full" min={min} max={max} step={step} value={value} onChange={e=>set(+e.target.value)}/>
          </label>)}
      </fieldset>
    </section>
  </div>;
}
