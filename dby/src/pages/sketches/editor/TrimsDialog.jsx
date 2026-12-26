import { fashionBrushes, paintFashion } from "../brushes/StampBrush";
import { trimFamily } from "../brushes/TrimStyles";
import {useEffect,useRef,useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {imageFile} from "./imageFabric";

const kinds=["Button","Stud","Zipper","Chain","Lacing","Stitch"];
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

export default function TrimsDialog({regions,onClose,onInsert,onBrushes,initial}){
  const initialKind=Object.keys(styles).find(key=>styles[key].some(item=>item.id===initial?.id));
  const [kind,setKind]=useState(initialKind || "Button");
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
  const [colour,setColour]=useState(initialKind || initial?.id==="button" ? initial.color : "#b38a51");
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
    if (style) paintStyle(canvas.current,{kind,style,colour,count,spacing,hardware,slider,weight,density});
    else paintTrim(canvas.current,{kind,colour,count,spacing,bend,holes});
  },[kind,style,colour,count,spacing,bend,holes,hardware,slider,weight,density]);
  async function insert(){
    setBusy(true);setError("");
    try{
      await onInsert(await imageFile(canvas.current,kind),region);
      onClose();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <div className="fixed inset-0 z-[200] grid place-items-center bg-black/60 p-2">
    <section role="dialog" aria-modal="true" aria-label="Accessories and trims" ref={dialog} tabIndex={-1} className="flex max-h-[96dvh] w-full max-w-xl flex-col rounded-xl bg-surface text-ink">
      <header className="flex items-center justify-between border-b border-line p-2"><h2 className="font-semibold">Accessories &amp; trims</h2><button type="button" disabled={busy} className={control} onClick={onClose}>Cancel</button></header>
      <div className="min-h-0 overflow-y-auto p-3">
        {onBrushes && <button type="button" disabled={busy} onClick={()=>onBrushes(style ? {
            ...style, color:colour, hardware, slider, weight, spacing:density,
          } : null)}
          className="mb-3 min-h-11 w-full rounded-lg bg-subtle text-sm font-semibold text-action">Draw along a path · Fashion brushes</button>}
        <div data-guide="trim-types" className="flex flex-wrap gap-1">{kinds.map(label=><button type="button" className={control} key={label} aria-pressed={label===kind} onClick={()=>{if(kind===label)return;setKind(label);selectStyle(label==="Stitch"?styles.Stitch[0]:null);setCount(defaultCounts[label]);}}>{label}</button>)}</div>
        <div className="mt-3 grid grid-cols-[32%_minmax(0,1fr)] gap-3">
          <div className="sticky top-0 grid min-h-36 self-start place-items-center rounded-md bg-subtle p-2"><canvas ref={canvas} className="max-h-[40dvh] max-w-full" aria-label="Trim preview"/></div>
          <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
            {styles[kind] && <label className="block">Style
              <select className={control+" mt-1 w-full bg-surface"} value={style?.id || ""}
                onChange={e=>selectStyle(styles[kind].find(item=>item.id===e.target.value) || null)}>
                {kind!=="Stitch" && <option value="">Classic {kind.toLowerCase()}</option>}
                {styles[kind].map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>}
            <label className="flex items-center justify-between">Colour<input type="color" value={colour} className="h-10" onChange={e=>setColour(e.target.value)}/></label>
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
            <label className="block">{["Zipper","Stitch"].includes(kind)?"Length":"Count"} · {count}<input className="block h-9 w-full" type="range" min={["Lacing","Chain","Zipper"].includes(kind)?2:1} max={kind==="Chain"?32:14} value={count} onChange={e=>setCount(+e.target.value)}/></label>
            {kind==="Chain" ? <label className="block">Curve<input className="block h-9 w-full" type="range" min={-count*7} max={count*7} value={Math.max(-count*7,Math.min(count*7,bend))} onChange={e=>setBend(+e.target.value)}/></label> :
              count>1 && !["Zipper","Stitch"].includes(kind) && <label className="block">Spacing<input className="block h-9 w-full" type="range" min="72" max="144" value={spacing} onChange={e=>setSpacing(+e.target.value)}/></label>}
          </fieldset>
        </div>
        {!!regions.length && <label className="mt-3 block text-sm">Place on<select value={region} onChange={e=>setRegion(e.target.value)} className={control+" mt-1 w-full bg-surface"}>
          <option value="">Canvas · movable layer</option>
          {regions.map(item=><option key={item.id} value={item.id}>{item.label} · garment artwork</option>)}
        </select></label>}
        <p className="mt-2 text-xs text-muted">{region?"Adjust this surface artwork in garment controls.":"Tap the canvas to place. Use Select to move, resize or rotate the group."}</p>
      </div>
      {error && <p className="px-3 text-sm text-red-600" role="alert">{error}</p>}
      <button type="button" className={control+" m-2 bg-action text-on-action"} disabled={busy} data-guide="trim-place" onClick={insert}>{busy?"Preparing…":region?"Add to garment":"Place on canvas"}</button>
    </section>
  </div>;
}
