import { memo, useLayoutEffect, useEffect, useRef, useState } from "react";
import useModalFocus from "../../../components/useModalFocus";
import { fashionBrushes, fashionPreset, paintFashion } from "../brushes/StampBrush";

const Sample = memo(function Sample({ settings, large = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const ctx = ref.current.getContext("2d");
    const w = large ? 280 : 120, h = large ? 86 : 42;
    ctx.setTransform(2,0,0,2,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.globalAlpha = settings.opacity ?? 1;
    const group = fashionPreset(settings.id).group;
    const size = large ? Math.sqrt(settings.size/(group==="Trims"?100:300))*(group==="Trims"?48:66)
      : Math.min(settings.size,group==="Trims"?18:34);
    if(group!=="Trims") {
      ctx.save();
      ctx.globalAlpha=1;
      ctx.fillStyle=group==="Shading" || settings.id==="lace" ? "#336458" : "#ddd5c9";
      ctx.fillRect(0,0,w,h);
      ctx.restore();
    }
    const edge = Math.max(12,size*.8);
    const points = [];
    for (let i=0;i<=80;i++) {
      const t = i/80;
      points.push(edge + (w-2*edge)*t,h/2 + (settings.straight ? 0 : Math.sin(2*Math.PI*t)*(large ? 13 : 5)));
    }
    if(group==="Fabrics") {
      paintFashion(ctx,[-1,h/2,w+1,h/2],{...settings,size:large ? size : h+1,spacing:settings.spacing*(large ? .8 : .5)});
    } else paintFashion(ctx, points, {...settings,size});
  }, [settings,large]);
  return <canvas aria-hidden="true" ref={ref} width={large?560:240} height={large?172:84}
    className="block max-h-[min(80px,12dvh)] w-full rounded-lg bg-gradient-to-br from-[#faf8f4] to-[#dedbd6]"/>;
});

export default function FashionBrushDialog({ initial, editing, onApply, onClose, onTrims }) {
  const dialog = useModalFocus(true,onClose);
  const [value,setValue] = useState(() => ({
    ...fashionBrushes[0], spacing:1, opacity:1, straight:false, ...initial,
  }));
  const change = patch => setValue(old => ({...old,...patch}));
  const group = fashionPreset(value.id).group;
  const list = useRef(null);
  const remembered = useRef({});
  const items = fashionBrushes.filter(item=>item.group===group);
  function chooseCategory(category) {
    if (category===group) return;
    remembered.current[group]=value;
    change(remembered.current[category] || fashionBrushes.find(item=>item.group===category));
  }
  function step(delta) {
    const index=items.findIndex(item=>item.id===value.id);
    change(items[(index+delta+items.length)%items.length]);
  }
  useLayoutEffect(()=>{
    const panel=list.current;
    const active=panel.querySelector('[aria-pressed="true"]');
    if (!active) return;
    function reveal() {
      if(panel.scrollWidth>panel.clientWidth) {
        panel.scrollLeft=active.offsetLeft-(panel.clientWidth-active.offsetWidth)/2;
      } else if(active.offsetTop<panel.scrollTop || active.offsetTop+active.offsetHeight>panel.scrollTop+panel.clientHeight) {
        panel.scrollTop=active.offsetTop-4;
      }
    }
    reveal();
    if(typeof ResizeObserver==="undefined")return;
    const observer=new ResizeObserver(reveal);
    observer.observe(panel);
    return ()=>observer.disconnect();
  },[value.id]);
  const range = (key,label,min,max,step,unit) => (
    <label className="block text-xs font-medium">
      <span className="flex justify-between">{label}<span>{unit==="%" ? Math.round(value[key]*100) : value[key]}{unit}</span></span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value[key]}
        onChange={event=>change({[key]:Number(event.target.value)})} className="block h-10 w-full touch-pan-y accent-action" />
    </label>
  );
  return <div className="fixed inset-0 z-[210] grid grid-cols-1 place-items-center bg-black/60 sm:p-2">
    <section ref={dialog} role="dialog" aria-modal="true" aria-label="Fashion brushes" tabIndex={-1}
      className="flex max-h-dvh pt-[env(safe-area-inset-top)] sm:max-h-[95dvh] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] w-full max-w-3xl flex-col overflow-hidden sm:rounded-2xl border border-line bg-surface text-ink shadow-2xl">
      <header className="flex shrink-0 items-center justify-between border-b border-line px-4">
        <h2 className="font-semibold">{editing ? "Edit fashion stroke" : "Fashion brushes"}</h2>
        <button type="button" className="min-h-11 px-2 text-sm" onClick={onClose}>Cancel</button>
      </header>
      <div className="grid min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] overflow-hidden min-[520px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] min-[520px]:grid-rows-1">
        <div className="flex min-h-0 min-w-0 flex-col bg-subtle">
          <div className="flex gap-1 p-2" role="group" aria-label="Brush category">
            {["Trims","Fabrics","Shading"].map(label=><button key={label} type="button" aria-pressed={group===label}
              onClick={()=>chooseCategory(label)}
              className="min-h-11 flex-1 rounded-lg text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action">{label}</button>)}
          </div>
          <div ref={list} role="group" aria-label={group+" brushes"} className="relative flex min-h-0 snap-x gap-2 overflow-x-auto overscroll-contain p-2 pt-1 min-[520px]:grid min-[520px]:max-h-[55dvh] min-[520px]:grid-cols-2 sm:grid-cols-3 min-[520px]:content-start min-[520px]:overflow-y-auto">
          {items.map(item => <button type="button" key={item.id} aria-pressed={value.id===item.id}
            onClick={()=>change(item)}
            className="w-24 shrink-0 snap-center rounded-xl border border-line bg-surface p-1.5 min-[520px]:w-full text-xs font-medium aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
            <Sample settings={item}/><span className="mt-1 block">{item.name}</span>
          </button>)}
          </div>
        </div>
        <div className="min-h-0 min-w-0 space-y-1 overflow-y-auto overscroll-contain px-3 pb-3 sm:space-y-2 sm:px-4">
          <div className="flex items-center justify-between gap-1">
            <button type="button" aria-label="Previous brush" className="size-11 shrink-0 text-xl min-[520px]:hidden" onClick={()=>step(-1)}>‹</button>
            <strong aria-live="polite" className="text-sm">{fashionPreset(value.id).name}</strong>
            <button type="button" aria-label="Next brush" className="size-11 shrink-0 text-xl min-[520px]:hidden" onClick={()=>step(1)}>›</button>
            <label className="flex items-center gap-1 text-xs"><span className="sr-only min-[380px]:not-sr-only">Colour</span>
              <input type="color" className="h-11 w-12 rounded bg-transparent" value={value.color}
                onChange={event=>change({color:event.target.value})}/>
            </label>
          </div>
          <Sample large settings={value}/>
          <div className="flex gap-1 rounded-lg bg-subtle p-1">
            {["Freehand","Straight"].map((mode,i)=><button key={mode} type="button" aria-pressed={value.straight===Boolean(i)}
              className="min-h-11 flex-1 rounded-md text-xs font-semibold aria-pressed:bg-surface aria-pressed:shadow"
              onClick={()=>change({straight:Boolean(i)})}>{mode}</button>)}
          </div>
          {range("size","Size",3,group==="Trims"?100:300,1," px")}
          {range("spacing",group==="Fabrics"?"Repeat size":group==="Shading"?"Softness":"Spacing",group==="Trims" ? .55 : .25,3,.05,"%")}
          {range("opacity","Opacity",.01,1,.01,"%")}
          <p className="text-xs text-muted">{group==="Fabrics" ? "Brush directly on the canvas. For exact edges, choose this fabric in Pattern Mask." :
            group==="Shading" ? "Layer strokes for depth. Reverse your drawing direction to flip the light on folds and creases." :
            "Tap to place one detail or drag to repeat. Use Select to move, resize or edit a stroke."}</p>
        </div>
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-line p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
        {!editing && onTrims && <button type="button" onClick={onTrims} className="min-h-11 rounded-lg border border-line px-3 text-xs font-semibold">Accessories</button>}
        <button type="button" className="min-h-11 flex-1 rounded-lg bg-action text-sm font-semibold text-on-action"
          onClick={()=>onApply(value)}>{editing ? "Apply changes" : "Use brush"} &middot; {fashionPreset(value.id).name}</button>
      </footer>
    </section>
  </div>;
}
