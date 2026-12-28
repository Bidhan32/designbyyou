import { fashionBrushes, paintFashion } from "../brushes/StampBrush";
import { trimFamily } from "../brushes/TrimStyles";
import {useEffect,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import ShoeFitting from "./ShoeFitting";
import {imageFile} from "./imageFabric";

import {accessoryKinds,accessories,accessoryById,paintAccessory} from "./IllustrationAccessories";

const kinds=["Button","Stud","Zipper","Chain","Lacing","Stitch",...accessoryKinds];
const symbols={
  Shoes:<path d="M3 15c6 2 11-5 15-11l3 4-1 12h-2l-1-7-6 6H3Z"/>,
  Jewellery:<path d="M2 3q1 10 10 11Q21 13 22 3M12 14l4 4-4 4-4-4Z"/>,
  Decorations:<path d="M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z"/>,
  Button:<><circle cx="12" cy="12" r="9"/><path d="M9 9h.5m5 0h.5M9 15h.5m5 0h.5"/></>,
  Stud:<><path d="m12 3 9 9-9 9-9-9Z"/><path d="m12 8 4 4-4 4-4-4Z"/></>,
  Zipper:<path d="M7 2v20M17 2v20M7 12h5m0 3h5M7 18h5m0 3h5M10 3h4l1 6H9Z"/>,
  Chain:<path d="m10 8 4-4a4.25 4.25 0 0 1 6 6l-4 4M8 10l-4 4a4.25 4.25 0 0 0 6 6l4-4M8 16l8-8"/>,
  Lacing:<path d="M4 2v20M20 2v20M7 4l10 8-10 8M17 4 7 12l10 8"/>,
  Stitch:<path d="M2 9h4m4 0h4m4 0h4M6 15h4m4 0h4"/>,
};
const defaultCounts={Button:1,Stud:6,Zipper:12,Chain:14,Lacing:6,Stitch:8};
const styles = {
  Button: fashionBrushes.filter(item=>item.group==="Trims" && trimFamily(item.id)==="Buttons" && item.id!=="button"),
  Zipper: fashionBrushes.filter(item=>item.id.startsWith("zip-")),
  Stitch: fashionBrushes.filter(item=>item.group==="Trims" && trimFamily(item.id)==="Stitches"),
};

// Use the same geometry as the path brush for fixed rows and garment artwork.
function paintStyle(canvas,settings) {
  const {kind,style,colour,count,spacing,hardware,slider,weight,density}=settings;
  const buttons=kind==="Button";
  const length=buttons ? (count-1)*spacing : count*40;
  canvas.width=208;
  canvas.height=2*(length+112);
  const c=canvas.getContext("2d");
  c.scale(2,2);
  const options={id:style.id,color:colour,size:buttons?68:kind==="Stitch"?28:50,spacing:density,hardware,slider,weight};
  if(buttons) {
    for(let i=0;i<count;i++) paintFashion(c,[52,56+i*spacing],options);
  } else {
    paintFashion(c,[52,56,52,56+length],options);
  }
}

const control="min-h-11 rounded-md border border-line px-3 text-sm aria-pressed:bg-action aria-pressed:text-on-action";

function metal(ctx,colour){
  const g=ctx.createLinearGradient(-30,-16,30,18);
  g.addColorStop(0,colour);
  g.addColorStop(.32,"#ffffff");
  g.addColorStop(.56,colour);
  g.addColorStop(.86,"#00000085");
  g.addColorStop(1,colour);
  return g;
}
function ellipse(c,x,y,w,h,fill,stroke,width=1){
  c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
}
function line(c,a,b,colour,width){
  c.beginPath();c.moveTo(...a);c.lineTo(...b);
  c.strokeStyle=colour;c.lineWidth=width;c.stroke();
}
function paintTrim(canvas,{kind,colour,count,spacing,bend,holes}){
  const zipper=kind==="Zipper", chain=kind==="Chain", lace=kind==="Lacing";
  const n=zipper ? count*4 : count;
  const step=zipper ? 10 : chain ? 32 : spacing;
  const length=(n-1)*step;
  const curve=chain && n>1 ? Math.max(-count*7,Math.min(count*7,bend)) : 0;
  const width=(lace?146:96)+Math.abs(curve);
  canvas.width=width*2;canvas.height=(length+104)*2;
  const c=canvas.getContext("2d");
  c.scale(2,2);c.translate(width/2-curve/2,52);c.lineCap="round";
  if(zipper){
    c.fillStyle=colour;c.fillRect(-24,-17,48,length+34);
    c.fillStyle="#151515";c.fillRect(-9,-14,18,length+28);
    for(const x of [-18,18])line(c,[x,-16],[x,length+16],"#ffffff80",1.5);
  }
  for(let i=0;i<n;i++){
    c.save();
    const t=i/Math.max(n-1,1);
    c.translate(Math.sin(t*Math.PI)*curve,i*step);
    const finish=metal(c,colour);
    if(kind==="Button" || kind==="Stud"){
      const radius=kind==="Stud"?21:34;
      ellipse(c,0,2,radius,radius,"#191919");
      ellipse(c,0,0,radius,radius,finish,"#0005",2);
      if(kind==="Button"){
        ellipse(c,0,0,26,26,colour,"#0006",2);
        for(const x of [-7,7])for(const y of holes===2?[0]:[-7,7])
          ellipse(c,x,y,3.6,3.6,"#151515","#ffffff90",1.25);
      }
    }else if(chain){
      c.rotate(-Math.atan2(Math.cos(Math.PI*t)*curve*Math.PI,length));
      const w=i%2?6:15;
      ellipse(c,0,0,w,24,null,"#181818",9);
      ellipse(c,0,0,w,24,null,finish,6);
    }else if(lace){
      for(const x of [-48,48]){
        ellipse(c,x,0,10,10,"#222",metal(c,"#acacac"),4);
        if(i<n-1){
          line(c,[x,0],[-x,step],"#151515",9);
          line(c,[x,0],[-x,step],colour,6);
          line(c,[x,-1],[-x,step-1],"#ffffff65",1);
        }
      }
    }else{
      c.fillStyle=metal(c,"#aaaaaa");
      c.fillRect(-11,-4,13,5);c.fillRect(-2,1,13,5);
    }
    c.restore();
  }
  if(zipper){
    c.fillStyle=metal(c,"#919191");c.fillRect(-16,-21,32,33);
    ellipse(c,0,16,10,23,null,"#222",8);
    ellipse(c,0,16,10,23,null,metal(c,"#aaaaaa"),6);
  }
}

const defaultAccent="#d4a65a";
function Swatch({item}) {
  const ref=useRef(null);
  useEffect(()=>paintAccessory(ref.current,{...item,accent:defaultAccent},1),[item]);
  return <canvas ref={ref} aria-hidden="true" className="w-full h-14 object-contain rounded bg-[#ebe4da] p-1"/>;
}

export default function TrimsDialog({regions=[],canPin=true,onClose,onInsert,onBrushes,initial,figure,getOutfit}){
  const initialKind=Object.keys(styles).find(key=>styles[key].some(item=>item.id===initial?.id));
  const editing=accessoryById(initial?.accessory?.id);
  const [kind,setKind]=useState(editing?.kind || initialKind || "Button");
  const [item,setItem]=useState(editing || null);
  const [accent,setAccent]=useState(initial?.accessory?.accent || defaultAccent);
  const [fitting,setFitting]=useState(editing?.kind==="Shoes" && initial?.accessory?.footwear===true);
  const [mirror,setMirror]=useState(Boolean(initial?.accessory?.mirror));
  function choose(next){
    if(next && !canPin)setRegion("");
    setItem(next);
    if(next) {
      setColour(next.colour);
      setAccent(defaultAccent);
    }
  }
  const [style,setStyle]=useState(()=>initialKind ? styles[initialKind].find(item=>item.id===initial.id) : null);
  const [hardware,setHardware]=useState(initial?.hardware || "#c1c5cc");
  const [slider,setSlider]=useState(initial?.slider ?? (initial?.id==="zip-half" ? .5 : 0));
  const [weight,setWeight]=useState(initial?.weight ?? 1);
  const [density,setDensity]=useState(initialKind ? initial.spacing : 1);
  function selectStyle(next) {
    setStyle(next);
    setColour(next?.color || "#b38a51");
    setSlider(next?.id==="zip-half" ? .5 : 0);
    setWeight(1);
    setDensity(1);
  }
  const [colour,setColour]=useState(editing ? initial.accessory.colour : initialKind || initial?.id==="button" ? initial.color : "#b38a51");
  const [count,setCount]=useState(defaultCounts[kind]);
  const [spacing,setSpacing]=useState(96);
  const [bend,setBend]=useState(0);
  const [holes,setHoles]=useState(4);
  const [region,setRegion]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const canvas=useRef(null);
  const dialog=useModalFocus(true,onClose,!busy);
  useEffect(()=>{
    if(fitting)return;
    if(item) paintAccessory(canvas.current,{id:item.id,colour,accent,mirror});
    else if (style) paintStyle(canvas.current,{kind,style,colour,count,spacing,hardware,slider,weight,density});
    else paintTrim(canvas.current,{kind,colour,count,spacing,bend,holes});
  },[kind,style,colour,count,spacing,bend,holes,hardware,slider,weight,density,item,accent,mirror,fitting]);
  async function insert(){
    setBusy(true);setError("");
    try{
      const settings=item ? {id:item.id,colour,accent,mirror} : null;
      await onInsert(item && region ? null : await imageFile(canvas.current,item?.name || kind),region,settings,item?.size);
      onClose();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <div className="fixed inset-0 z-[200] grid grid-cols-1 place-items-center bg-black/60 px-[max(.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-[max(.5rem,env(safe-area-inset-top))] pb-[max(.5rem,env(safe-area-inset-bottom))] grid-rows-[minmax(0,1fr)]">
    <section role="dialog" aria-modal="true" aria-label="Accessories and trims" ref={dialog} tabIndex={-1} className="flex max-h-full w-full max-w-xl flex-col rounded-xl bg-surface text-ink">
      {fitting ? <ShoeFitting initial={editing ? initial.accessory : {id:item.id,colour,accent}}
        figure={figure} getOutfit={getOutfit}
        editing={!!editing} onBack={()=>setFitting(false)} onClose={onClose} onInsert={onInsert} busy={busy} setBusy={setBusy}/> : <>
      <header className="flex shrink-0 items-center justify-between border-b border-line p-2"><h2 className="font-semibold">Accessories &amp; trims</h2><button type="button" disabled={busy} className={control} onClick={onClose}>Cancel</button></header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-3">
        {!editing && <div data-guide="trim-types" role="group" aria-label="Accessory type" className="grid grid-cols-3 gap-1 min-[510px]:grid-cols-6">{kinds.map(label=><button type="button" disabled={busy} className={(accessoryKinds.includes(label)?"min-[510px]:col-span-2 ":"")+"flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border border-line text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action"} key={label} aria-pressed={label===kind} onClick={()=>{if(kind===label)return;setKind(label);selectStyle(label==="Stitch"?styles.Stitch[0]:null);setCount(defaultCounts[label]);choose(accessories.find(a=>a.kind===label));setMirror(false);}}>
            <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{symbols[label]}</svg>
            {label}
          </button>)}</div>}
        {kind==="Shoes" && !editing && <button type="button" disabled={busy}
          className={control+" mt-2 w-full bg-action font-semibold text-on-action"} onClick={()=>setFitting(true)}>
          Try on 3D shoes
        </button>}
        {item && !editing && <div role="group" aria-label={kind+" styles"} className="grid grid-cols-3 min-[420px]:grid-cols-5 gap-1 mt-3 max-h-[min(13rem,32dvh)] overflow-y-auto p-1">
          {accessories.filter(a=>a.kind===kind).map(a=><button type="button" key={a.id} disabled={busy}
            onClick={()=>{if(item!==a)choose(a);}} aria-pressed={item===a}
            className="rounded-lg border border-line p-1 text-xs aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
            <Swatch item={a}/>{a.name}
          </button>)}
        </div>}
        {!editing && (!item || canPin) && !!regions.length && <label className="mt-3 block text-sm">Place on<select aria-label="Place on" value={region} onChange={e=>setRegion(e.target.value)} className={control+" mt-1 w-full bg-surface"}>
          <option value="">Canvas · movable layer</option>
          {regions.map(panel=><option key={panel.id} value={panel.id}>{panel.label} · {item?"3D pin":"garment artwork"}</option>)}
        </select></label>}
        <p className="mt-2 text-xs text-muted">{editing ? "Editing "+item.name+" in place." : region && item?"Tap the selected panel in 3D to attach. Reopen 3D hardware to adjust it.":region?"Added as flat artwork. Adjust placement in garment controls.":item?"Tap to place. Use Select to move, resize, rotate or edit the accessory.":"Tap the canvas to place. Use Select to move, resize or rotate the group."}</p>
        <div className="mt-3 grid grid-cols-[36%_minmax(0,1fr)] gap-3">
          <div className="sticky top-0 grid min-w-0 min-h-36 self-start place-items-center rounded-md bg-subtle p-2" style={item?{backgroundColor:"#ebe4da"}:undefined}><canvas ref={canvas} className="h-auto max-h-[40dvh] w-full object-contain" aria-label="Trim preview"/></div>
          <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
            {styles[kind] && <label className="block">Style
              <select aria-label="Accessory style" className={control+" mt-1 w-full bg-surface"} value={style?.id || ""}
                onChange={e=>selectStyle(styles[kind].find(item=>item.id===e.target.value) || null)}>
                {kind!=="Stitch" && <option value="">Classic {kind.toLowerCase()}</option>}
                {styles[kind].map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>}
            <label className="flex items-center justify-between">Colour<input type="color" value={colour} className="h-10" onChange={e=>setColour(e.target.value)}/></label>
            {item && <>
              <label className="flex items-center justify-between">Accent<input type="color" className="h-10" value={accent} onChange={e=>setAccent(e.target.value)}/></label>
              <button type="button" aria-pressed={mirror} className={control+" w-full min-h-11 aria-pressed:bg-action aria-pressed:text-on-action"} onClick={()=>setMirror(!mirror)}>Mirror</button>
            </>}
            {style && kind==="Zipper" && <>
              <label className="flex items-center justify-between">Hardware colour<input type="color" className="h-10" value={hardware} onChange={e=>setHardware(e.target.value)}/></label>
              {style.id!=="zip-two" && <label className="block">{style.id==="zip-half"?"Opening":"Slider position"}
                <input type="range" className="block h-9 w-full" min="0" max="1" step=".01" value={slider} onChange={e=>setSlider(+e.target.value)}/>
              </label>}
            </>}
            {kind==="Stitch" && <label className="block">Thread weight
              <input type="range" className="block h-9 w-full" min=".5" max="2" step=".05" value={weight} onChange={e=>setWeight(+e.target.value)}/>
            </label>}
            {style && kind!=="Button" && !["zip-hidden","zip-sealed"].includes(style.id) && <label className="block">Spacing
              <input type="range" className="block h-9 w-full" min=".55" max="3" step=".05" value={density} onChange={e=>setDensity(+e.target.value)}/>
            </label>}
            {kind==="Button" && !style && <label className="flex justify-between">Holes<select className={control+" bg-surface"} value={holes} onChange={e=>setHoles(+e.target.value)}><option>2</option><option>4</option></select></label>}
            {!item && <><label className="block">{["Zipper","Stitch"].includes(kind)?"Length":"Count"} · {count}<input className="block h-9 w-full" type="range" min={["Lacing","Chain","Zipper"].includes(kind)?2:1} max={kind==="Chain"?32:14} value={count} onChange={e=>setCount(+e.target.value)}/></label>
            {kind==="Chain" ? <label className="block">Curve<input className="block h-9 w-full" type="range" min={-count*7} max={count*7} value={Math.max(-count*7,Math.min(count*7,bend))} onChange={e=>setBend(+e.target.value)}/></label> :
              count>1 && !["Zipper","Stitch"].includes(kind) && <label className="block">Spacing<input className="block h-9 w-full" type="range" min="72" max="144" value={spacing} onChange={e=>setSpacing(+e.target.value)}/></label>}
          </>}
          </fieldset>
        </div>
        {!item && onBrushes && <button type="button" disabled={busy} onClick={()=>onBrushes(style ? {
            ...style, color:colour, hardware, slider, weight, spacing:density,
          } : null)}
          className="mt-3 min-h-11 w-full rounded-lg bg-subtle text-sm font-semibold text-action">Draw along a path · Fashion brushes</button>}
      </div>
      {error && <p className="px-3 text-sm text-red-600" role="alert">{error}</p>}
      <button type="button" className={control+" m-2 shrink-0 bg-action text-on-action"} disabled={busy} data-guide="trim-place" onClick={insert}>{busy?"Preparing…":editing?"Apply changes":region && item?"Place in 3D":region?"Add to garment":"Place on canvas"}</button>
      </>}
    </section>
  </div>;
}
