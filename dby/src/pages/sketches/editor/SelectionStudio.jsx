import React,{useEffect,useMemo,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {readReference,extractPalette,settingsFor,cropReference} from "./inspiration";
import {selectArea,shape,refine,clip,trim,transform,surface} from "./selectionArt";
import {photoParts,partMask} from "./detectPhotoParts";
import {initial,presets,cuts,glitterLayer,drawJewels} from "./glitterArt";

const button="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-subtle aria-pressed:bg-action aria-pressed:text-on-action disabled:opacity-40";
const row="flex flex-wrap items-center gap-1.5";
const masks=["Lasso","Rectangle","Ellipse","Polygon","Wand","Smart"];
const methods=["Spray","Gradient","Freehand","Line","Curve","Fill","Outline","Edge fade"];
const sliders={size:[1,60],width:[2,180],density:[1,100],spacing:[2,80],scatter:[0,100],rows:[1,3],
  shine:[0,100],opacity:[1,100],variation:[0,100],angle:[-180,180],glow:[0,100],taper:[0,100]};
const defaults={flipX:false,flipY:false,bend:0,perspective:0};
const bounded=(n,a,b)=>Number.isFinite(n)?Math.max(a,Math.min(b,n)):a;
function validStroke(s){
  return methods.includes(s?.method)&&s.style&&Object.entries(sliders).every(([k,[a,b]])=>
    Number.isInteger(s.style[k])&&s.style[k]>=a&&s.style[k]<=b)&&s.points?.length>0&&
    Array.isArray(s.points)&&s.points.length<=1024&&s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=4096));
}
function Range({name,value,min,max,change}){
  return <label className="flex min-h-10 items-center gap-2 text-xs">
    <span className="w-24 capitalize">{name}</span>
    <input className="min-w-0 flex-1 accent-action" type="range" min={min} max={max} value={value} onChange={e=>change(+e.target.value)}/>
    <span className="w-8 text-right tabular-nums">{value}</span></label>;
}
function choices(items,value,choose){
  return <div className={row}>{items.map(t=><button key={t} className={button} aria-pressed={value===t} onClick={()=>choose(t)}>{t}</button>)}</div>;
}
function Preset({preset,choose,active}){
  const ref=useRef(null);
  useEffect(()=>{const ctx=ref.current.getContext("2d");ctx.clearRect(0,0,100,36);
    drawJewels(ctx,{points:[[12,18],[92,18]],method:"Line",style:{...initial,...preset,spacing:19,size:16},seed:4});
  },[preset]);
  return <button className={button+" !px-1 pb-1"} aria-pressed={active} onClick={choose}>
    <canvas ref={ref} width="100" height="36" className="w-full rounded bg-zinc-900"/>{preset.metal}</button>;
}
const empty={ops:[],strokes:[]};
export default function SelectionStudio({session,onClose,onPlace,onReset}){
  const {target,scene,recipe}=session;
  const dialog=useModalFocus(true,onClose),ref=useRef(null),drag=useRef(null),frame=useRef(0);
  const [regions,setRegions]=useState(null),[tap,setTap]=useState(false);
  const [source,setSource]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [tab,setTab]=useState(session.tab),[tool,setTool]=useState("Lasso"),[mode,setMode]=useState("Replace");
  const [history,setHistory]=useState([empty]),[at,setAt]=useState(0),[poly,setPoly]=useState([]);
  const [grow,setGrow]=useState(0),[soft,setSoft]=useState(0),[tol,setTol]=useState(35),[zoom,setZoom]=useState(1);
  const [fx,setFx]=useState(defaults),[style,setStyle]=useState(initial),[method,setMethod]=useState("Spray");
  const [stay,setStay]=useState(!!session.target),[bend,setBend]=useState(35),[preview,setPreview]=useState(false);
  const [original,setOriginal]=useState(true),[pan,setPan]=useState(false);
  const {ops,strokes}=history[at],spark=tab==="Glitter",last=ops.at(-1);
  const w=source?.width||1,h=source?.height||1;
  useEffect(()=>{
    let live=true;
    (async()=>{
      const image=recipe?.base||target?.src;
      const src=image?(await readReference(image)).canvas:scene;
      if(!live)return;
      if(recipe){
        const {strokes:list,ops:areas}=recipe;
        if(!Array.isArray(list)||list.length>64||!list.every(validStroke)||!Array.isArray(areas)||areas.length>64||
          !areas.every(o=>o?.tool==="Garment"?typeof o.png==="string"&&o.png.startsWith("data:image/png;base64,")&&o.png.length<4000000:[...masks,"Invert"].includes(o?.tool)&&Array.isArray(o.points)&&o.points.length<=1024&&
            o.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1280))&&
            (o.tool==="Invert"||o.points.length)))throw Error("Cannot reopen these settings. The rendered layer is preserved.");
        const restored=[];
        for(const op of areas){
          if(op.tool!=="Garment"){restored.push(op);continue;}
          const saved=(await readReference(op.png)).canvas;
          if(!live)return;
          restored.push({...op,saved});
        }
        setHistory([{ops:restored,strokes:list}]);setGrow(bounded(recipe.grow,-12,12)|0);setSoft(bounded(recipe.soft,0,12)|0);
        setStay(recipe.stay!==false);
        if(list.length){setStyle(list.at(-1).style);setMethod(list.at(-1).method);}
        setFx({flipX:!!recipe.fx?.flipX,flipY:!!recipe.fx?.flipY,bend:bounded(recipe.fx?.bend,-45,45),perspective:bounded(recipe.fx?.perspective,-80,80)});
      }
      setSource(src);
    })().catch(e=>{if(live)setError(e.message);});
    return ()=>{live=false;cancelAnimationFrame(frame.current);};
  },[session]);
  const autoDetect=useRef(false);
  useEffect(()=>{
    if(session.detectNow&&source&&!autoDetect.current&&!recipe){
      autoDetect.current=true;
      detect();
    }
  },[session.detectNow,source,recipe]);
  function useRegion(result,id){
    const saved=partMask(result,id);
    const op={tool:"Garment",mode:"Replace",saved,png:saved.toDataURL()};
    record({ops:[op],strokes});
    setMode("Add");setTap(false);setStay(true);setPan(false);setPreview(false);
  }
  async function detect(){
    setBusy(true);setError("");setTap(false);setPreview(false);
    try{
      const result=await photoParts(source);
      if(!result)throw Error("No clear garment found. Try Lasso or tap a colour with Wand.");
      setRegions(result);
      if(result.parts.some(p=>p.name.includes(" / "))){
        setTap(true);setPan(false);setError("Several outfits detected. Tap the desired section or select a region below.");
      }else useRegion(result);
    }catch(e){setError(e.message||"Detection unavailable. Try Lasso.");}
    finally{setBusy(false);}
  }
  function record(next){
    if(next.ops.length>64||next.strokes.length>64)return setError("Place this layer before adding more detail.");
    const updated=[...history.slice(0,at+1),next].slice(-70);
    setHistory(updated);setAt(updated.length-1);setError("");setPoly([]);setPreview(false);
  }
  // Reuse the preceding mask when adding or subtracting another region.
  const previousMask=useRef(null);
  const raw=useMemo(()=>{
    if(!source||!ops.length)return null;
    const cache=previousMask.current;
    const append=cache?.source===source&&cache.ops.length===ops.length-1&&cache.ops.every((v,i)=>v===ops[i]);
    return append?selectArea(source,ops.slice(-1),cache.mask):selectArea(source,ops);
  },[source,ops]);
  useEffect(()=>{previousMask.current=raw?{source,ops,mask:raw}:null;},[source,ops,raw]);
  const mask=useMemo(()=>raw&&refine(raw,grow,soft),[raw,grow,soft]);
  const jewels=useMemo(()=>source&&strokes.length?glitterLayer(source,mask,strokes,stay):null,[source,mask,strokes,stay]);
  const art=useMemo(()=>{
    if(!source)return null;
    const c=surface(w,h),ctx=c.getContext("2d");
    ctx.drawImage(source,0,0);if(jewels)ctx.drawImage(jewels,0,0);
    return c;
  },[source,jewels]);
  const piece=useMemo(()=>{
    if(!art||spark)return null;
    try{return transform(trim(mask?clip(art,mask):art).canvas,fx);}catch{return null;}
  },[art,mask,spark,fx]);
  const backdrop=useMemo(()=>{
    if(!art)return null;
    if(preview&&piece)return piece;
    const c=surface(w,h),g=c.getContext("2d");g.drawImage(art,0,0);
    if(mask&&!spark){
      g.fillStyle="rgba(0,0,0,.56)";g.fillRect(0,0,w,h);g.drawImage(clip(art,mask),0,0);
      const tint=surface(w,h),t=tint.getContext("2d");t.fillStyle="rgba(255,196,60,.25)";t.fillRect(0,0,w,h);
      g.drawImage(clip(tint,mask),0,0);
    }
    return c;
  },[art,mask,spark,preview,piece]);
  function paint(points=poly){
    if(!backdrop||!ref.current)return;
    const c=ref.current,g=c.getContext("2d");
    g.clearRect(0,0,c.width,c.height);g.drawImage(backdrop,0,0);
    if(preview)return;
    const unit=w/Math.max(1,c.clientWidth);
    g.strokeStyle="#ffca52";g.lineWidth=2*unit;
    if(points.length){
      if(spark){
        const s=stroke(points);
        drawJewels(g,{...s,seed:123},mask||source);
        g.beginPath();g.moveTo(...s.points[0]);for(const p of s.points)g.lineTo(...p);g.stroke();
      }else {shape(g,tool,points);g.stroke();}
    }
    if(!spark&&["Rectangle","Ellipse"].includes(last?.tool)){
      g.fillStyle="#ffca52";for(const [x,y] of last.points)g.fillRect(x-6*unit,y-6*unit,12*unit,12*unit);
    }
  }
  useEffect(()=>{paint();},[backdrop,poly,tool,zoom]);
  function stroke(points){
    if(["Curve","Line"].includes(method)){
      const [x,y]=points[0],[a,b]=points.at(-1);
      points=method==="Line"?[[x,y],[a,b]]:Array.from({length:49},(_,i)=>{
        const t=i/48,k=4*t*(1-t)*bend/100;return [x+(a-x)*t-(b-y)*k,y+(b-y)*t+(a-x)*k];
      });
    }
    return {points,style,method,seed:Math.floor(Math.random()*4294967296)};
  }
  function add(points,resize=false){
    if(spark)return record({ops,strokes:[...strokes,stroke(points)]});
    if(["Lasso","Polygon"].includes(tool)&&points.length<3)return setError("Trace an area using at least three points.");
    if(!resize&&mode==="Subtract"&&!ops.length)return setError("Select a starting area before subtracting.");
    const op={tool,mode,points,tolerance:tol};
    record({strokes,ops:resize?[...ops.slice(0,-1),{...last,points}]:mode==="Replace"?[op]:[...ops,op]});
  }
  function point(e){
    const r=ref.current.getBoundingClientRect();
    return [bounded((e.clientX-r.left)*w/r.width,0,w),bounded((e.clientY-r.top)*h/r.height,0,h)];
  }
  function down(e){
    if(busy||pan||preview||drag.current||e.button!==0||!source)return;
    const p=point(e);
    if(tap&&regions&&!spark){
      const x=Math.min(regions.w-1,Math.floor(p[0]*regions.w/w)),y=Math.min(regions.h-1,Math.floor(p[1]*regions.h/h));
      const id=regions.labels[y*regions.w+x];
      if(id)useRegion(regions,id);else setError("Tap inside a detected section or choose its name.");
      return;
    }
    if(!spark&&tool==="Polygon")return setPoly([...poly,p].slice(0,1024));
    if(!spark&&["Wand","Smart"].includes(tool))return add([p]);
    if(spark&&["Outline","Fill","Edge fade"].includes(method))return add([[0,0]]);
    e.currentTarget.setPointerCapture(e.pointerId);
    const box=!spark&&["Rectangle","Ellipse"].includes(tool);
    const handle=box&&last?.tool===tool?last.points.findIndex(([x,y])=>Math.hypot(x-p[0],y-p[1])<18*w/ref.current.clientWidth):-1;
    drag.current={id:e.pointerId,points:[handle>=0?last.points[1-handle]:p],box,resize:handle>=0};
  }
  function move(e,end=false){
    const d=drag.current;if(!d||d.id!==e.pointerId)return;
    const p=point(e),pts=d.points;
    if(d.box||spark&&["Line","Curve"].includes(method))pts[1]=p;
    else if(Math.hypot(pts.at(-1)[0]-p[0],pts.at(-1)[1]-p[1])>=1){
      if(pts.length>=1024)d.points=pts.filter((_,i)=>i%2===0);
      d.points.push(p);
    }
    cancelAnimationFrame(frame.current);
    if(end){drag.current=null;add(d.points,d.resize);}
    else frame.current=requestAnimationFrame(()=>paint(d.points));
  }
  async function upload(file){
    if(!file)return;
    setBusy(true);
    try{
      const item=await readReference(file);
      setRegions(null);setTap(false);setSource(item.canvas);setOriginal(false);setStay(true);setZoom(1);setPan(false);setHistory([empty]);setAt(0);setPoly([]);setFx(defaults);setPreview(false);setError("");
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  function place(cut=false,boundary=false){
    try{
      if(!spark&&!piece)throw Error("Select a visible piece first.");
      if(spark&&!jewels)throw Error("Draw a stroke or apply an effect first.");
      if(spark)trim(jewels);
      if(cut)trim(clip(source,mask,true));
      const composite=!!recipe?.composite||!original;
      if(boundary&&!mask)throw Error("Select a garment first.");
      const result=boundary?clip(art,mask):spark?(composite?art:jewels):piece;
      const base=recipe?.base||(original&&target?.src&&target.naturalWidth===w&&target.naturalHeight===h?target.src:source.toDataURL());
      const data={base,ops:ops.map(({saved,...op})=>op),strokes,grow,soft,stay,fx,tab,composite};
      const swatch=cropReference(result,[],180);
      onPlace({canvas:result,recipe:data,boundary,original,rest:cut?clip(source,mask,true):null,
        inspiration:spark||boundary?null:{base:result.toDataURL(),settings:settingsFor(),palette:extractPalette(swatch),swatch:swatch.toDataURL(),name:"Cutout"}});
    }catch(e){setError(e.message);}
  }
  const auto=["Fill","Outline","Edge fade"].includes(method);
  const canCut=!spark&&original&&target&&!recipe&&mask&&session.canCut;
  const setEffect=patch=>{setFx({...fx,...patch});setPreview(true);};

  return <div className="fixed inset-0 z-[220] grid place-items-center bg-black/75 sm:p-3">
    <section aria-busy={busy} ref={dialog} role="dialog" aria-modal="true" aria-label="Select and embellish" tabIndex={-1}
      className="flex h-[96dvh] max-h-[920px] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-line bg-surface text-sm text-ink">
      <header className={row+" justify-between border-b border-line p-2"}>
        {choices(["Select & Crop","Glitter"],tab,t=>{if(t==="Glitter"&&ops.length)setStay(true);setTab(t);setPreview(false);setPoly([]);})}
        {onReset&&<button className={button} disabled={busy} onClick={onReset}>Reset</button>}
        <button className={button} onClick={onClose}>Cancel</button>
      </header>
      <div inert={busy||undefined} className="grid min-h-0 flex-1 grid-rows-[45%_1fr] md:grid-cols-[1fr_340px] md:grid-rows-1">
        <div className="flex min-h-0 min-w-0 flex-col bg-black/10">
          <div className="min-h-0 flex-1 overflow-auto">
            <div className="grid place-items-center" style={{width:zoom*100+"%",height:zoom*100+"%",containerType:"size"}}>
              {backdrop&&<canvas ref={ref} width={backdrop.width} height={backdrop.height} aria-label="Selection and glitter preview"
                style={{width:"min(100cqw, "+100*backdrop.width/backdrop.height+"cqh)",touchAction:preview||pan?"auto":"none",
                  background:"repeating-conic-gradient(#888 0 25%,#aaa 0 50%) 0/20px 20px"}}
                onPointerDown={down} onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)}
                onPointerCancel={()=>{drag.current=null;cancelAnimationFrame(frame.current);paint();}}/>}
            </div>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto p-1">
            <button className={button} disabled={!at&&!poly.length} onClick={()=>poly.length?setPoly(poly.slice(0,-1)):setAt(at-1)}>Undo</button>
            <button className={button} disabled={at>=history.length-1} onClick={()=>setAt(at+1)}>Redo</button>
            <button className={button} onClick={()=>{if(zoom===2)setPan(false);setZoom(Math.max(1,zoom-1));}}>-</button>{zoom}x
            <button className={button} onClick={()=>setZoom(Math.min(6,zoom+1))}>+</button>
            {zoom>1&&<button className={button} aria-pressed={pan} onClick={()=>setPan(!pan)}>Pan</button>}
            {!spark&&<button className={button} aria-pressed={preview} onClick={()=>setPreview(!preview)}>{preview?"Trace":"Preview"}</button>}
          </div>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto p-3">
          {!recipe&&<label className="block text-xs font-semibold">Start over with a photo
            <input className="mt-1 block w-full text-xs" type="file" accept="image/jpeg,image/png,image/webp,image/avif"
              disabled={busy} onChange={e=>upload(e.target.files[0])}/></label>}
          {!spark?<>
            <button className={button+" w-full bg-action text-on-action"} disabled={!source||busy} onClick={detect}>Detect garment</button>
            {busy&&<p role="status">Preparing image and selection...</p>}
            {regions&&<div className={row}>
              <button className={button} onClick={()=>useRegion(regions)}>All clothing</button>
              <button className={button} aria-pressed={tap} onClick={()=>{setTap(!tap);setPan(false);setPreview(false);}}>Tap a section</button>
              {regions.parts.map(part=><button key={part.id} className={button} onClick={()=>useRegion(regions,part.id)}>{part.name}</button>)}
              <p className="text-xs">{tap?"Tap the area to keep.":"Use Add or Subtract to refine the selection."} {regions.photo?"":"Using a silhouette. Check the edges."}</p>
            </div>}

            <p className="text-xs">{preview?"Choose Trace to edit the selection.":tool==="Smart"||tool==="Wand"?"Tap a colour. Smart stops at abrupt edges. Adjust tolerance before tapping again.":tool==="Polygon"?"Tap each corner and finish the polygon.":"Drag to select. Adjust a rectangle or ellipse using its gold handles."}</p>
            {choices(masks,tool,t=>{setTap(false);setTool(t);setPoly([]);setPreview(false);})}
            {tool==="Polygon"&&<button className={button} disabled={poly.length<3} onClick={()=>add(poly)}>Finish polygon</button>}
            {["Wand","Smart"].includes(tool)&&<Range name="Tolerance" value={tol} min={1} max={150} change={setTol}/>}
            {choices(["Replace","Add","Subtract"],mode,setMode)}
            <div className={row}>
              <button className={button} onClick={()=>record({ops:[...ops,{tool:"Invert",points:[]}],strokes})}>Invert</button>
              <button className={button} onClick={()=>record({ops:[],strokes})}>Whole image</button>
            </div>
            <Range name="Shrink / grow" value={grow} min={-12} max={12} change={setGrow}/>
            <Range name="Feather" value={soft} min={0} max={12} change={setSoft}/>
            <div className={row}>
              <button className={button} aria-pressed={fx.flipX} onClick={()=>setEffect({flipX:!fx.flipX})}>Mirror</button>
              <button className={button} aria-pressed={fx.flipY} onClick={()=>setEffect({flipY:!fx.flipY})}>Flip vertical</button>
            </div>
            <Range name="Warp" min={-45} max={45} value={fx.bend} change={bend=>setEffect({bend})}/>
            <Range name="Perspective" min={-80} max={80} value={fx.perspective} change={perspective=>setEffect({perspective})}/>
            <p className="text-xs">Move, rotate or duplicate the piece on the canvas. Cut is available for uncropped plain image layers.</p>
          </>:<>
            <p className="text-xs">{auto?"Apply to the selection or the visible image.":"Draw on the preview. Line and Curve use the start and end of your stroke."} Switch to Select &amp; Crop to define a boundary.</p>
            {choices(methods,method,setMethod)}
            {method==="Curve"&&<Range name="Curve bend" value={bend} min={-100} max={100} change={setBend}/>}
            <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={stay} onChange={e=>setStay(e.target.checked)}/>Stay Inside {mask?"selection":"visible pixels"}</label>
            {auto&&<button className={button} onClick={()=>add([[0,0]])}>Apply {method}</button>}
            {choices(cuts,style.cut,cut=>setStyle({...style,cut}))}
            <div className="grid grid-cols-3 gap-1">{presets.filter(p=>p.cut===style.cut).map(p=>
              <Preset key={p.metal} preset={p} active={style.metal===p.metal} choose={()=>setStyle({...style,...p})}/>)}</div>
            <div className={row}>
              <input type="color" aria-label="Glitter colour" className="h-11" value={style.color} onChange={e=>setStyle({...style,color:e.target.value,metal:"Custom"})}/>
              <select aria-label="Blend between strokes" className={button+" bg-surface"} value={style.blend} onChange={e=>setStyle({...style,blend:e.target.value})}>
                <option value="source-over">Normal</option><option value="screen">Screen</option><option value="multiply">Multiply</option><option value="lighter">Add light</option>
              </select>
            </div>
            {Object.entries(sliders).map(([k,[min,max]])=><Range key={k} name={k} min={min} max={max} value={style[k]} change={v=>setStyle({...style,[k]:v})}/>)}
            {!!strokes.length&&<div className={row}>
              <button className={button} onClick={()=>record({ops,strokes:[...strokes.slice(0,-1),{...strokes.at(-1),style}]})}>Restyle last</button>
              <button className={button} onClick={()=>record({ops,strokes:strokes.slice(0,-1)})}>Remove last</button>
            </div>}
          </>}
        </div>
      </div>
      <footer className={row+" justify-end border-t border-line p-2"}>
        {error&&<span className="flex-1 text-xs" role="alert">{error}</span>}
        {!spark&&mask&&original&&!recipe&&<button className={button} disabled={busy||!piece}
          title="Keep the selected area aligned on a new layer for paint, accessories, glitter and fabric" onClick={()=>place(false,true)}>Keep boundary</button>}
        {canCut&&<button className={button} disabled={busy||!piece} onClick={()=>place(true)}>Cut &amp; Place</button>}
        <button className={button+" bg-action text-on-action"} disabled={busy||!source||(spark?!jewels:!piece)} onClick={()=>place()}>
          {recipe&&tab===recipe.tab?"Update layer":spark?"Place glitter":"Copy & Place"}</button>
      </footer>
    </section>
  </div>;
}
