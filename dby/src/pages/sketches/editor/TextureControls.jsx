import {useRef} from "react";
import {fullFrame,validFrame} from "./textureProjection.js";
import {weaves} from "./textureGrain.js";
import {finishes} from "./fabricFinish.js";
import {blendOptions} from "./blendPreview.js";

const groups=[...new Set(blendOptions.map(item=>item.group))].map(group=>({
  group,options:blendOptions.filter(item=>item.group===group)
}));

const control="min-h-11 rounded-lg border border-line px-2 text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action disabled:opacity-40";
const corners=["Top left","Top right","Bottom right","Bottom left"];

export function TextureCorners({settings,change}){
  const drag=useRef(null);
  const points=validFrame(settings.frame)?settings.frame:fullFrame;
  function move(index,x,y){
    const clamp=n=>Math.max(0,Math.min(1,n));
    const next=points.map((p,i)=>i===index?[clamp(x),clamp(y)]:p);
    if(validFrame(next))change({frame:next});
  }
  return <div className="absolute inset-0 touch-none">
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
      <polygon points={points.map(([x,y])=>[100*x,100*y].join(",")).join(" ")} fill="none" stroke="white" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
      <polygon points={points.map(([x,y])=>[100*x,100*y].join(",")).join(" ")} fill="none" stroke="black" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/>
    </svg>
    {points.map(([x,y],i)=><button key={i} type="button" aria-label={corners[i]+" texture corner. Use arrow keys to move."}
      className="absolute grid h-11 w-11 touch-none place-items-center rounded-full"
      style={{left:"clamp(0px, calc("+x*100+"% - 22px), 100% - 44px)",top:"clamp(0px, calc("+y*100+"% - 22px), 100% - 44px)"}}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={x,y,px:e.clientX,py:e.clientY,id:e.pointerId,rect:e.currentTarget.parentElement.getBoundingClientRect()};
      }}
      onPointerMove={e=>{
        const start=drag.current;
        if(start?.id===e.pointerId)move(i,start.x+(e.clientX-start.px)/start.rect.width,start.y+(e.clientY-start.py)/start.rect.height);
      }}
      onLostPointerCapture={()=>{drag.current=null;}}
      onKeyDown={e=>{
        const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
        if(!delta)return;
        e.preventDefault();e.stopPropagation();
        move(i,x+delta[0]*.01,y+delta[1]*.01);
      }}>
      <span className="pointer-events-none rounded-full border-2 border-white bg-black px-2 text-xs font-bold text-white">{i+1}</span>
    </button>)}
  </div>;
}

export default function TextureControls({settings:s,change,edit,canEdit}){
  const slider=(key,label,min,max,fallback)=><label className="block text-xs">{label} · {s[key]??fallback}
    <input type="range" className="block h-11 w-full" aria-label={label} min={min} max={max}
      value={s[key]??fallback} onChange={e=>change({[key]:+e.target.value})}/>
  </label>;
  return <div data-guide="textures" className="space-y-2 border-y border-line py-3">
    <h3 className="font-semibold">Texture &amp; grain</h3>
    <p className="text-xs text-muted">Select an area first. Import a texture with Choose fabric or generate a weave here.</p>
    <div className="grid grid-cols-2 gap-1">
      {weaves.map(weave=><button key={weave} type="button" className={control} aria-pressed={s.weave===weave}
        onClick={()=>change({tile:null,fabric:null,weave,placement:"repeat"})}>{weave}</button>)}
    </div>
    {s.weave && <>
      <label className="flex items-center justify-between">Thread colour<input className="h-11 w-11" type="color" value={s.colour} onChange={e=>change({colour:e.target.value})}/></label>
      {slider("weaveDepth","Weave strength",0,100,60)}
    </>}
    {(s.tile||s.weave)&&<>
      <div className="grid grid-cols-2 gap-1">
        <button type="button" className={control} aria-pressed={s.placement!=="single"} onClick={()=>change({placement:"repeat"})}>Repeat</button>
        <button type="button" className={control} aria-pressed={s.placement==="single"} onClick={()=>change({placement:"single"})}>Single print</button>
      </div>
      <button type="button" className={control+" w-full"} disabled={!canEdit} onClick={edit}>Adjust perspective</button>
      {s.frame&&<button type="button" className={control} onClick={()=>change({frame:null})}>Reset corners</button>}
    </>}
    <button type="button" className={control+" w-full"} aria-pressed={!!s.originalGrain&&!!s.noise}
      onClick={()=>change({tile:null,fabric:null,originalGrain:true,noise:s.noise||25})}>Noise on existing artwork</button>
    {slider("noise","Noise amount",0,100,0)}
    {!!s.noise&&<>
      {slider("grainSize","Grain size",1,20,2)}
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!s.colourNoise} onChange={e=>change({colourNoise:e.target.checked})}/>Colour noise</label>
    </>}
    {(!!s.noise||s.weave||s.finishEffect==="Glitter")&&<button type="button" className={control} onClick={()=>change({seed:((s.seed??1)+7)%65536})}>New variation</button>}
    <h3 data-guide="finishes" className="border-t border-line pt-3 font-semibold">Premium fabric effects</h3>
    <button type="button" className={control+" w-full"} aria-pressed={!!s.originalGrain&&!s.noise}
      onClick={()=>change({tile:null,fabric:null,originalGrain:true,noise:0})}>Use existing artwork as base</button>
    <div className="grid grid-cols-2 gap-1">
      {["None",...finishes].map(name=><button key={name} type="button" className={control}
        aria-pressed={(s.finishEffect||"None")===name}
        onClick={()=>change({finishEffect:name==="None"?null:name,
          ...(s.unpainted && name!=="None"?{originalGrain:true,unpainted:false}:{})})}>{name}</button>)}
    </div>
    {s.finishEffect&&<>
      {slider("finishStrength","Effect strength",0,100,60)}
      {slider("finishAngle","Light direction (degrees)",-180,180,35)}
    </>}
    <label className="block text-xs">Blend with artwork
      <select className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-surface px-2"
        value={s.textureBlend||"source-over"} onChange={e=>change({textureBlend:e.target.value,...(s.unpainted?{originalGrain:true,unpainted:false}:{})})}>
        {groups.map(({group,options})=><optgroup key={group} label={group}>
          {options.map(({id,name})=><option key={id} value={id}>{name}</option>)}
        </optgroup>)}
      </select>
    </label>
    {s.textureBlend&&s.textureBlend!=="source-over"&&<label className="block text-xs">
      Blend strength {Math.round((s.blendStrength??1)*100)}%
      <input type="range" aria-label="Fabric blend strength" min="0" max="100" value={Math.round((s.blendStrength??1)*100)}
        className="block h-11 w-full accent-action" onChange={e=>change({blendStrength:+e.target.value/100})}/>
      0% keeps normal colours. Opacity controls how much fabric is visible.
    </label>}
    <p className="text-xs text-muted">{blendOptions.find(item=>item.id===s.textureBlend)?.hint}</p>
  </div>;
}
