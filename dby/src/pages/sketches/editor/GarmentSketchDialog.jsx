import {useEffect,useMemo,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {photoParts} from "./detectPhotoParts";
import {drawSelection} from "./imageFabric";
import {traceGarment,sketchPaths} from "./traceGarment";

async function decode(src){
  const image=new Image();
  image.crossOrigin="anonymous";
  image.src=src;
  await image.decode();
  return image;
}

async function selection(image,layer){
  if(!layer)return photoParts(image);
  const ratio=Math.min(1,768/Math.max(image.width,image.height));
  const w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio));
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");
  const marks=await Promise.all(layer.marks.map(async mark=>{
    if(mark.type!=="auto")return mark;
    if(!/^data:image\//i.test(mark.mask))throw new Error("Invalid region");
    return {...mark,mask:await decode(mark.mask)};
  }));
  drawSelection(ctx,marks,w,h);
  const data=ctx.getImageData(0,0,w,h).data,alpha=new Uint8Array(w*h);
  for(let i=0;i<alpha.length;i++)alpha[i]=data[4*i+3];
  return {w,h,labels:alpha,alpha,parts:[]};
}

const field="min-h-11 rounded-md border border-line bg-surface px-2 text-sm";
export default function GarmentSketchDialog({image,layers,onClose,onCreate}){
  const ref=useModalFocus(true,onClose,true);
  const previewPanel=useRef(null),settingsPanel=useRef(null);
  function jump(panel){
    panel.current?.scrollIntoView({block:"start"});
    panel.current?.focus({preventScroll:true});
  }
  const src=image.src || image.dataUrl || image.source || image.imageSource || image.asset?.dataUrl;
  const masks=image.metadata?.fabricMask?.layers;
  const canHide=layers.find(l=>l.id===image.layerId)?.objectIds.length===1 &&
    !layers.some(l=>l.clipTo===image.layerId);
  const [hide,setHide]=useState(canHide);
  const [mode,setMode]=useState("auto");
  const [part,setPart]=useState(0);
  const [detail,setDetail]=useState(2);
  const [width,setWidth]=useState(2);
  const [colour,setColour]=useState("#202020");
  const [overlay,setOverlay]=useState(true);
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const layer=masks?.[mode];
  useEffect(()=>{
    let live=true;
    decode(src).then(img=>live && selection(img,layer)).then(data=>{
      if(live)setResult({src,layer,data});
    }).catch(()=>{if(live)setError("Could not read the image or mask. Try another selection.");});
    return ()=>{live=false;};
  },[src,layer]);
  const ready=result?.src===src && result?.layer===layer;
  const data=ready && result.data;
  const paths=useMemo(()=>data?traceGarment(data,part,detail):[],[data,part,detail]);
  const w=image.width,h=image.height;
  function create(){
    if(!onCreate(sketchPaths(image,paths,{colour,width}),hide && canHide))
      setError("Check that the image and layer are visible and unlocked, then reopen the sketch.");
  }
  return <div className="fixed inset-0 z-[200] grid place-items-center bg-black/60 sm:p-4">
    <section role="dialog" aria-modal="true" aria-label="Convert to editable sketch" ref={ref} tabIndex={-1}
      className="flex max-h-dvh w-full max-w-3xl flex-col overflow-hidden bg-surface text-sm text-ink sm:max-h-[94dvh] sm:rounded-xl">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-line p-3 pt-[max(.75rem,env(safe-area-inset-top))]">
        <h2 className="font-semibold">Convert to editable sketch</h2>
        <button type="button" className={field} onClick={onClose}>Cancel</button>
      </header>
      <div className="grid min-h-0 gap-4 overflow-y-auto overscroll-contain p-3 md:grid-cols-[minmax(0,1fr)_17rem]">
        <div ref={previewPanel} tabIndex={-1} className="min-w-0 space-y-2">
          <svg viewBox={`0 0 ${w} ${h}`} className="h-[36dvh] w-full rounded-lg bg-white md:h-[52dvh]" role="img" aria-label="Sketch preview">
            {overlay && <image href={src} width={w} height={h} preserveAspectRatio="none" opacity=".45"/>}
            {paths.map((points,i)=><polyline key={i} points={points.map(p=>[p.x*w,p.y*h].join(",")).join(" ")}
              fill="none" stroke={colour} strokeWidth={width} strokeLinejoin="round"/>)}
          </svg>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={overlay} onChange={e=>setOverlay(e.target.checked)}/>Show photo in preview</label>
          <p role="status">{error || (!ready?"Finding outlines on this device...":paths.length?
            paths.reduce((n,p)=>n+p.length-1,0)+" editable anchors. Use Pen to adjust the sketch.":
            "No clear outline. Select an area in Pattern Mask, apply it and try that saved region.")}</p>
        </div>
        <div ref={settingsPanel} tabIndex={-1} className="flex min-w-0 flex-col gap-3">
          <label>Trace from
            <select className={field+" block w-full"} value={mode} onChange={e=>{setError("");setMode(e.target.value);setPart(0);}}>
              <option value="auto">Detect clothing</option>
              {masks?.map((m,i)=><option key={i} value={i}>Mask {i+1} - {m.marks[0]?.region || "Selection"}</option>)}
            </select>
          </label>
          {!!data?.parts?.length && <label>Garment region
            <select className={field+" block w-full"} value={part} onChange={e=>setPart(+e.target.value)}>
              <option value={0}>Whole garment</option>
              {data.parts.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>}
          <label>Outline detail
            <select className={field+" block w-full"} value={detail} onChange={e=>setDetail(+e.target.value)}>
              <option value={5}>Simple</option><option value={2}>Balanced</option><option value={1}>Fine</option>
            </select>
          </label>
          <label className="flex items-center justify-between">Line colour<input type="color" className="h-11 w-12" value={colour} onChange={e=>setColour(e.target.value)}/></label>
          <label>Line width {width} px<input className="block h-10 w-full" type="range" min=".5" max="12" step=".5" value={width} onChange={e=>setWidth(+e.target.value)}/></label>
          {canHide && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={hide} onChange={e=>setHide(e.target.checked)}/>Hide original layer</label>}
          <p className="text-xs text-muted">Creates a new Pen layer. The original stays in Layers. Fine prints and interior seams may need hand drawing.</p>
        </div>
      </div>
      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        <button type="button" className="min-h-11 px-1 font-semibold text-action md:hidden" onClick={()=>jump(previewPanel)}>Preview</button>
        <button type="button" className="min-h-11 px-1 font-semibold text-action md:hidden" onClick={()=>jump(settingsPanel)}>Settings</button>
        <button type="button" disabled={!paths.length} onClick={create}
          className="min-h-11 min-w-32 flex-1 rounded-md bg-action px-2 font-semibold text-on-action disabled:opacity-50">Create sketch layer</button>
      </footer>
    </section>
  </div>;
}
