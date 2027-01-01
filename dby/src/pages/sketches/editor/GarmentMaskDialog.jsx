import MaskViewport from "./MaskViewport";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import FabricPicker from "./FabricPicker";
import useModalFocus from "../../../components/useModalFocus";
import { createClothingTemplateSvg, createClothingTemplatePreview } from "../templates/ClothingTemplates";
import { fabricTile } from "./maskTile";
import { IMAGE_FILE_ACCEPT } from "../tools/ImageTool";
import MaskLayers, {useMaskLayers} from "./MaskLayers";
import {emptyMask,readMasks,maskPanels,replaceMasks} from "./garmentMaskLayers";

const button = "min-h-11 rounded-md border border-line px-1 text-xs sm:px-3 sm:text-sm font-medium hover:bg-subtle disabled:opacity-40 aria-pressed:bg-ink aria-pressed:text-surface";
const modes = [["custom", "Custom outline"], ["parts", "Select regions"], ["all", "Whole garment"]];

function panelPaths(template, regions) {
  const doc = new DOMParser().parseFromString(createClothingTemplateSvg(template), "image/svg+xml");
  const labels = new Map(regions.map(r => [r.id, r.label]));
  return [...doc.querySelectorAll("path[data-mask-panel]")].map(node => {
    const id = node.getAttribute("data-clothing-region");
    const group = node.closest("[data-clothing-view]");
    return { id, label: labels.get(id), d: node.getAttribute("d"),
      rule: node.getAttribute("fill-rule") || "nonzero", transform: group.getAttribute("transform") };
  }).filter(p => labels.has(p.id));
}

export default function GarmentMaskDialog({ uploads, owner, objectId, stacks, template, regions, colours, artwork, onApply, onClose }) {
  const parts = useMemo(() => panelPaths(template, regions), [template, regions]);
  const ids=useMemo(()=>[...new Set(parts.map(p=>p.id))],[parts]);
  const existing=useMemo(()=>readMasks(stacks,ids),[stacks,ids]);
  const stack=useMaskLayers(emptyMask,existing);
  const {mode,selected,points,source,fabric,scale,angle,opacity}=stack.active;
  const setPoints=points=>stack.change({points});
  const setSelected=selected=>stack.change({selected});
  const [base,setBase]=useState(()=>createClothingTemplatePreview(template,colours,artwork));
  useEffect(()=>{
    if(!existing.length)return;
    let live=true;
    async function prepare(){
      const {flattenRegionArtworkStack}=await import("./Garment3DTextures");
      const next={...artwork};
      for(const id of new Set(existing.flatMap(item=>item.selected))){
        if(!live)return;
        const result=await flattenRegionArtworkStack(template.id,id,replaceMasks(stacks[id],[]));
        if(result)next[id]=result;
        else delete next[id];
      }
      if(live)setBase(createClothingTemplatePreview(template,colours,next));
    }
    prepare().catch(()=>{if(live)setError("Could not prepare the garment preview. Reopen Pattern Mask.");});
    return ()=>{live=false;};
  },[existing,template,colours,artwork,stacks]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(null);
  const paths = useRef(new Map());
  const preview = useRef(null);
  const library = useRef(null);
  const [expanded,setExpanded]=useState(false);
  const [boxes, setBoxes] = useState({});
  useLayoutEffect(() => {
    const next = {};
    for (const { id } of parts) {
      const {x,y,width,height} = paths.current.get(id).getBBox();
      next[id] = {x,y,width,height};
    }
    setBoxes(next);
  }, [parts]);
  const drag = useRef(null);
  const frame = useRef(null);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function flushOutline() {
    frame.current = null;
    const stroke = drag.current;
    if (!stroke) return;
    const points = stroke.next.slice();
    stack.setLayers(old => old.map((layer, i) => i === stroke.layerIndex ? {...layer, points} : layer));
  }
  function finishOutline(event) {
    if (drag.current?.pointer !== event.pointerId) return;
    if (event.type === "pointerup") move(event);
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      flushOutline();
    }
    drag.current = null;
  }
  const dialog = useModalFocus(true, expanded ? ()=>setExpanded(false) : onClose, !busy);
  const custom = mode === "custom";
  const targets = mode === "all" ? [...new Set(parts.map(p => p.id))] : selected;
  const active = parts.find(p => p.id === selected[0]);

  const tile = source || null;
  function chooseFabric(source,fabric){
    stack.change(layer=>({
      source,fabric,
      ...(!layer.source&&!layer.selected.length&&!layer.points.length&&!layer.manualCoverage?{mode:"all"}:{})
    }));
    setError("");
  }
  const clearing=existing.length && stack.layers.every(l=>l.mode!=="all" && !l.source && !l.selected.length && !l.points.length);
  const nextStep = clearing ? "" : !targets.length ? (custom ? "Choose a panel to draw on." : "Select at least one region.")
    : custom && points.length < 3 ? "Draw an outline or tap at least three corners."
    : !tile ? "Choose a fabric to preview the design." : "";

  function select(id) {
    if (busy || mode === "all") return;
    setError("");
    setZoom(null);
    setPoints([]);
    setSelected(custom ? [id] : selected.includes(id) ? selected.filter(v => v !== id) : [...selected, id]);
  }

  function point(event, path) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(path.getScreenCTM().inverse());
  }

  function start(event, part, index = -1) {
    if (drag.current || stack.active.hidden || busy || !event.isPrimary || event.button !== 0 || mode === "all") return;
    event.preventDefault();
    if (!custom) return select(part.id);
    const path = paths.current.get(part.id);
    const p = point(event, path);
    if (index < 0 && !path.isPointInFill(p)) return;
    if (part.id !== selected[0]) {
      if (points.length) return;
      select(part.id);
    }
    const next = index < 0 ? [...points, [p.x, p.y]] : points;
    if (next.length > 512) return;
    drag.current = { pointer: event.pointerId, path, index, next: next.slice(), layerIndex: stack.index };
    event.currentTarget.ownerSVGElement.setPointerCapture(event.pointerId);
    setPoints(next);
    setError("");
  }

  function move(event) {
    const stroke = drag.current;
    if (!stroke || event.pointerId !== stroke.pointer) return;
    const { path, index, next } = stroke;
    const p = point(event, path);
    if (!path.isPointInFill(p)) return;
    if (index >= 0) {
      next[index] = [p.x, p.y];
    } else {
      const [x,y] = next.at(-1);
      const matrix=path.getScreenCTM();
      const dx=x-p.x,dy=y-p.y;
      if (next.length >= 512 || Math.hypot(matrix.a*dx+matrix.c*dy,matrix.b*dx+matrix.d*dy) < 3) return;
      next.push([p.x, p.y]);
    }
    if (frame.current === null) frame.current = requestAnimationFrame(flushOutline);
  }

  function focusPanel() {
    if (zoom) return setZoom(null);
    zoomToRegion(active.id);
  }

  function zoomToRegion(id) {
    const path = paths.current.get(id);
    if (!path) return;
    const b = path.getBBox();
    const matrix = path.ownerSVGElement.getScreenCTM().inverse().multiply(path.getScreenCTM());
    const origin = new DOMPoint(b.x,b.y).matrixTransform(matrix);
    setZoom([origin.x-15,origin.y-15,b.width*matrix.a+30,b.height*matrix.d+30].join(" "));
  }

  function chooseRegion(id) {
    if (custom && points.length && id !== selected[0]) {
      setError("Use Redraw to clear this outline before changing panels.");
      return;
    }
    if (!custom || id !== selected[0]) select(id);
    if (custom) {
      zoomToRegion(id);
      preview.current?.scrollIntoView({block: "center"});
    }
  }

  async function apply() {
    if (busy || nextStep) return;
    setBusy("Applying…");
    setError("");
    try {
      const panels=maskPanels(stack.layers,boxes,stacks);
      if (await onApply(Object.keys(panels),"pattern",{maskPanels:panels,objectId})) onClose();
      else setError("The fabric could not be applied. Check the selected garment and its layers.");
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  }

  return <div className="fixed inset-0 z-[200] grid grid-cols-1 place-items-center bg-black/60 md:p-3">
    <section style={expanded?{position:"fixed",inset:0,maxWidth:"none",height:"100dvh",maxHeight:"100dvh",borderRadius:0}:undefined} ref={dialog} role="dialog" aria-modal="true" aria-label="Garment pattern mask" tabIndex={-1}
      className="flex h-dvh pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] max-h-dvh w-full max-w-6xl flex-col overflow-hidden md:h-auto md:max-h-[95dvh] md:rounded-xl bg-surface text-ink shadow-2xl">
      <header className="flex shrink-0 items-center justify-between border-b border-line px-3 py-1 md:px-5 md:[@media(min-height:600px)]:py-3">
        <h2 className="text-lg font-semibold">Pattern Mask</h2>
        <button type="button" className={"min-h-11 px-1 text-xs font-semibold text-action"+(expanded?"":" md:hidden")}
          onClick={()=>library.current?.scrollIntoView({block:"start"})}>Layers</button>
        <button type="button" className={"min-h-11 px-2 text-xs font-semibold text-action"+(expanded?"":" md:hidden")}
          onClick={()=>preview.current?.closest("[data-mask-stage]")?.scrollIntoView({block:"center"})}>Preview</button>
        <button type="button" aria-label="Close pattern mask" disabled={!!busy} onClick={onClose} className="grid h-11 w-11 place-items-center"><X size={19}/></button>
      </header>
      <div style={expanded?{gridTemplateColumns:"minmax(0,1fr)"}:undefined} className="grid min-h-0 flex-1 overflow-y-auto overscroll-contain md:flex-auto md:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex flex-col min-w-0 justify-center gap-2 bg-subtle p-2 md:[@media(min-height:600px)]:gap-3 md:[@media(min-height:600px)]:p-5">
          <div data-guide="coverage" className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap sm:gap-2">{modes.map(([key,label]) =>
            <button key={key} type="button" disabled={!!busy} className={button} aria-pressed={mode === key}
              onClick={() => { if (key !== mode) { stack.change({mode:key,manualCoverage:true,selected:[],points:[]}); setZoom(null); setError(""); }else stack.change({manualCoverage:true}); }}>{label}</button>)}</div>
          <p className="text-sm text-muted md:[@media(max-height:480px)]:sr-only">{!tile&&!selected.length&&!stack.active.manualCoverage ? "Choose fabric to cover the whole garment, or select a panel first." : custom ? "Draw inside one panel or tap to add corners. The outline closes automatically. Drag a point to adjust it." :
            mode === "parts" ? "Tap each panel you want to cover. Tap again to deselect." : "Fabric will cover every editable panel on both sides."}</p>
          {stack.active.hidden && <p className="text-xs" role="status">Show layer {stack.index+1} to draw on it.</p>}
          <MaskViewport expanded={expanded} setExpanded={setExpanded} focus={zoom} onFit={()=>setZoom(null)}
            onRollback={()=>{
              cancelAnimationFrame(frame.current);
              frame.current=null;
              drag.current=null;
              stack.setLayers(stack.layers);
              setZoom(zoom);
            }}>
          <svg style={expanded?{height:"max(160px,calc(100dvh - 325px))"}:undefined} ref={preview} viewBox={zoom || "0 0 840 540"} aria-label="Garment fabric preview"
            className="block h-[clamp(13rem,44dvh,26rem)] w-full touch-none select-none rounded-lg bg-white md:h-[min(55dvh,max(110px,calc(100dvh-335px)))]"
            onPointerMove={move} onPointerUp={finishOutline} onPointerCancel={finishOutline} onLostPointerCapture={finishOutline}>
            <image href={base} width="840" height="540" pointerEvents="none"/>
            <defs>
              {parts.map(p=><clipPath key={p.id} id={"panel-"+p.id}><path d={p.d} clipRule={p.rule}/></clipPath>)}
            </defs>
            {stack.layers.map((item,i)=>item.hidden || !item.source ? null : parts.map(p=>{
              const b=boxes[p.id];
              if(!b || (item.mode!=="all" && !item.selected.includes(p.id)))return null;
              const key="tile-"+i+"-"+p.id;
              const size=84*item.scale;
              return <g key={key} transform={p.transform} pointerEvents="none" opacity={item.opacity}>
                <defs><pattern id={key} width={size} height={size} x={b.x} y={b.y} patternUnits="userSpaceOnUse"
                  patternTransform={`rotate(${item.angle} ${b.x+b.width/2} ${b.y+b.height/2})`}>
                  <image href={item.source} width={size} height={size} preserveAspectRatio="xMidYMid slice"/>
                </pattern></defs>
                {item.mode==="custom" ? <polygon points={item.points.map(v=>v.join(",")).join(" ")}
                  clipPath={`url(#panel-${p.id})`} fillRule="evenodd" fill={`url(#${key})`}/> :
                  <path d={p.d} fillRule={p.rule} fill={`url(#${key})`}/>}
              </g>;
            }))}
            {parts.map(p => {
              const picked = !stack.active.hidden && targets.includes(p.id);
              return <g key={p.id} transform={p.transform}>
                <path ref={node => { if (node) paths.current.set(p.id,node); }} d={p.d} fillRule={p.rule}
                  fill={picked && !custom && !tile ? "#14b8a64a" : "transparent"}
                  stroke={picked ? "#0d9488" : "transparent"} strokeWidth="2" vectorEffect="non-scaling-stroke"
                  className={custom ? "cursor-crosshair" : "cursor-pointer"} onPointerDown={e => start(e,p)}>
                  <title>{p.label}</title>
                </path>
              </g>;
            })}
            {!stack.active.hidden && custom && active && <g transform={active.transform}>
              <polygon points={points.map(p=>p.join(",")).join(" ")} clipPath={`url(#panel-${active.id})`} fillRule="evenodd"
                fill={tile ? "transparent" : "#14b8a666"} stroke="#0d9488" strokeWidth="2"
                vectorEffect="non-scaling-stroke" pointerEvents="none"/>
              {points.map(([x,y],i) => <circle key={i} cx={x} cy={y} r={zoom ? 2.4 : 6}
                fill="white" stroke="#0f766e" strokeWidth="2" vectorEffect="non-scaling-stroke" className="cursor-grab" onPointerDown={e=>start(e,active,i)}/>)}
            </g>}
          </svg>
          </MaskViewport>
          {custom && <div className="grid grid-cols-3 gap-1 sm:flex sm:flex-wrap sm:gap-2">
            <button type="button" className={button} disabled={!active || !!busy} onClick={focusPanel}>{zoom ? "Show both sides" : "Zoom to panel"}</button>
            <button type="button" className={button} disabled={!points.length || !!busy} onClick={()=>setPoints(points.slice(0,-1))}>Undo point</button>
            <button type="button" className={button} disabled={!points.length || !!busy} onClick={()=>{setPoints([]); setError("");}}>Redraw</button>
          </div>}
        </div>
        <fieldset style={expanded?{maxHeight:"none"}:undefined} disabled={!!busy} className="min-w-0 space-y-3 p-3 md:max-h-[min(74dvh,max(130px,calc(95dvh-150px)))] md:overflow-y-auto md:p-5">
          <div data-guide="mask-layers" ref={library}><MaskLayers stack={stack} onSwitch={()=>{drag.current=null;setZoom(null);setError("");}}
            label={item=>item.mode==="all" || item.selected.length===ids.length ? "Whole garment" :
              item.selected.length>1 ? item.selected.length+" regions" : parts.find(p=>p.id===item.selected[0])?.label || "New mask"}/></div>
          {mode !== "all" && <div>
            <p className="mb-2 text-sm font-semibold">{custom ? "Drawing region" : `Selected regions · ${selected.length}`}</p>
            <div className="max-h-44 space-y-1 overflow-auto">
              {parts.map(p => <button type="button" className={button+" w-full text-left"} aria-pressed={selected.includes(p.id)}
                key={p.id} onClick={()=>chooseRegion(p.id)}>{p.label}</button>)}
            </div>
          </div>}
          <div><FabricPicker uploads={uploads} owner={owner} selected={fabric} onChoose={(item,canvas,src)=>{
            chooseFabric(src||canvas.toDataURL("image/png"),item);
          }}/></div>
          <label className="block text-sm">Repeat size · {Math.round(scale*100)}%
            <input type="range" className="h-9 w-full" min=".1" max="3" step=".05" value={scale} onChange={e=>stack.change({scale:+e.target.value})}/>
          </label>
          <label className="block text-sm">Rotation · {angle}°
            <input type="range" className="h-9 w-full" min="-180" max="180" value={angle} onChange={e=>stack.change({angle:+e.target.value})}/>
          </label>
          <label className="block text-sm">Opacity · {Math.round(opacity*100)}%
            <input type="range" className="h-9 w-full" min="0" max="1" step=".01" value={opacity} onChange={e=>stack.change({opacity:+e.target.value})}/>
          </label>
          <p className="text-xs leading-5 text-muted">Masks sit beneath logos and text. Apply saves all layers together.</p>
        </fieldset>
      </div>
      <fieldset disabled={!!busy} className="grid shrink-0 grid-cols-2 gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))] md:flex md:justify-end md:[@media(min-height:600px)]:p-3">
          {error ? <p role="alert" className="col-span-2 self-center text-sm text-red-600">{error}</p>
            : nextStep && <p role="status" className="col-span-2 self-center text-center text-xs text-muted md:mr-auto">{nextStep}</p>}
          <label data-guide="fabric" className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line p-2 text-xs sm:p-3 sm:text-sm font-semibold focus-within:ring-2">
            {tile && <img src={tile} alt="Fabric" className="h-9 w-9 rounded object-cover"/>}
            {tile ? "Change fabric" : "Choose fabric or pattern"}
            <input className="sr-only" type="file" accept={IMAGE_FILE_ACCEPT} onChange={async e=>{
              const file = e.target.files?.[0]; e.target.value = ""; if (!file) return;
              setBusy("Loading…"); setError("");
              try { chooseFabric(await fabricTile(file),null); } catch (err) { setError(err.message); } finally { setBusy(""); }
            }}/>
          </label>
          <button type="button" data-guide="mask-apply" onClick={apply} disabled={Boolean(nextStep)}
            className="min-h-11 rounded-md md:w-56 bg-action p-3 text-sm font-semibold text-on-action disabled:opacity-40">{busy || "Apply fabric"}</button>
      </fieldset>
    </section>
  </div>;
}
