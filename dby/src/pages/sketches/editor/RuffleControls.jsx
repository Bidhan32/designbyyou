import {useRef,useEffect} from "react";
import {importFabric} from "../brushes/CustomFabric.js";
import {useCachedImage} from "../objects/ImageObject";
import {ruffleOptions,ruffleFinishes} from "../brushes/Ruffles.js";

const control="min-h-11 rounded-md border border-line px-2 text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action";

export function useRuffleTile(fabrics,fabricId){
  const src=fabricId&&fabrics.find(item=>item.id===fabricId)?.src;
  const resource=useCachedImage(src||"");
  const tile=src&&resource.source===src?resource.image:null;
  return {tile,blocked:!!fabricId&&!tile,message:!fabricId||tile?"":!src||resource.error?
    "Print unavailable. Select a fabric or choose Solid colour.":"Loading print..."};
}

export default function RuffleControls({id,options,straight,onChange,allowEdge=false,edgeOnly=false,freehand=true,fabrics=[],onAddFabric,setBusy,setError,message}){
  const latest=useRef();
  useEffect(()=>{
    latest.current=change;
    return ()=>{latest.current=null;};
  });
  async function upload(event){
    const file=event.target.files?.[0];
    event.target.value="";
    if(!file)return;
    if(file.size>20*1024*1024)return setError("Choose a fabric image under 20 MB.");
    setBusy(true);
    setError("");
    try{
      const fabric=await importFabric(file);
      if(latest.current)latest.current({fabricId:onAddFabric(fabric)});
    }catch(err){
      setError(err.message||"Choose a readable image with visible fabric.");
    }finally{setBusy(false);}
  }
  const value=ruffleOptions(id,options,straight);
  function change(patch){onChange(ruffleOptions(id,{...value,...patch}));}
  function slider(key,label,min,max,unit="%"){
    return <label className="block min-w-0">
      <span className="flex justify-between gap-1">{label}<output>{value[key]}{unit}</output></span>
      <input aria-label={label} className="block h-11 w-full" type="range" min={min} max={max}
        value={value[key]} onChange={event=>change({[key]:+event.target.value})}/>
    </label>;
  }
  function adjust(e){
    const rect=e.currentTarget.getBoundingClientRect();
    change({bias:Math.round(120*(e.clientX-rect.left)/rect.width-10),
      bend:Math.round(150*((e.clientY-rect.top)/rect.height-.5))});
  }
  return <div data-guide="ruffle-settings" className="min-w-0 space-y-2 text-xs">
    <div className="flex flex-wrap gap-1" role="group" aria-label="Ruffle drape">
      {[["Natural",40,32,38,100],["Flowing",90,58,48,128],["Crisp",12,8,70,88],["Soft sheer",64,42,22,112]].map(([name,flow,variation,relief,fullness])=>
        <button type="button" key={name} className={control} onClick={()=>change({flow,variation,relief,fullness})}>{name}</button>)}
    </div>
    {!edgeOnly&&<div className="grid grid-cols-2 gap-1" role="group" aria-label="Ruffle placement">
      {[["straight","Straight"],["curve","Curved"],...(freehand?[["freehand","Freehand"]]:[]),...(allowEdge?[["edge","Follow edge"]]:[])].map(([key,name])=>
        <button type="button" key={key} className={control+" flex-1"} aria-pressed={value.path===key} onClick={()=>change({path:key})}>{name}</button>)}
    </div>}
    {value.path==="edge"&&<>
      {slider("from","Edge start",0,value.to-1)}
      {slider("to","Edge end",value.from+1,100)}
      {slider("offset","Seam offset",-100,100)}
      <p className="text-muted">Adjust the portion of the edge and shift the folds to either side. The stroke stays separate from the garment.</p>
    </>}
    {value.path==="curve"&&<>
      <p>Drag the handle to shape the curve between the two ends.</p>
      <svg viewBox="-10 -75 120 150" preserveAspectRatio="none" aria-label="Ruffle curve handle"
        className="block h-28 w-full touch-none rounded-lg bg-subtle text-action"
        onPointerDown={e=>{if(e.button!==0||!e.isPrimary)return;e.currentTarget.setPointerCapture(e.pointerId);adjust(e);}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))adjust(e);}}>
        <path d={"M0 0 L"+value.bias+" "+value.bend+" L100 0"} stroke="currentColor" strokeDasharray="3 3" fill="none" opacity=".6"/>
        <path d={"M0 0 Q"+value.bias+" "+value.bend+" 100 0"} stroke="currentColor" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke"/>
        <ellipse cx={value.bias} cy={value.bend} rx="4" ry="9" fill="currentColor"/>
      </svg>
      {slider("bend","Bend",-65,65)}
      {slider("bias","Curve position",10,90)}
      <button type="button" className={control} onClick={()=>change({bend:-value.bend})}>Flip bend</button>
    </>}
    <div className="space-y-2 rounded-lg border border-line p-2">
      <label className="block font-semibold">Fabric finish
        <select aria-label="Fabric finish" className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface px-2"
          value={value.finish} onChange={e=>change({finish:e.target.value})}>
          {Object.entries(ruffleFinishes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="block font-semibold">Ruffle fabric
        <select aria-label="Ruffle fabric" className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface px-2"
          value={value.fabricId||""} onChange={e=>change({fabricId:e.target.value||null})}>
          <option value="">Solid colour</option>
          {value.fabricId&&!fabrics.some(f=>f.id===value.fabricId)&&<option value={value.fabricId}>Missing print</option>}
          {fabrics.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      {onAddFabric&&<label className={control+" relative flex cursor-pointer items-center justify-center focus-within:ring-2"}>
        Upload fabric to project
        <input type="file" className="absolute inset-0 w-full cursor-pointer opacity-0" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" onChange={upload}/>
      </label>}
      {message&&<p role="status">{message}</p>}
      {value.fabricId&&<>
        {slider("scale","Print scale",20,300)}
        {slider("angle","Print rotation",-180,180," degrees")}
        {slider("mix","Print strength",0,100)}
      </>}
    </div>
    <div className="grid grid-cols-2 gap-x-3">
      {slider("flow","Drape",0,100)}
      {slider("variation","Fold variation",0,100)}
      {slider("relief","Highlight and shadow",0,100)}
      {slider("depth","Fold depth",0,150)}
      {slider("fullness","Fullness",40,150)}
      {slider("wave","Wave amplitude",0,100)}
      {slider("tiers","Tier count",1,5,"")}
      {slider("start","Start width",0,100)}
      {slider("end","End width",0,100)}
    </div>
    <button type="button" className={control} onClick={()=>onChange(ruffleOptions(id,{path:value.path==="edge"?"edge":undefined,finish:value.finish,fabricId:value.fabricId,scale:value.scale,angle:value.angle,mix:value.mix},straight??!freehand))}>Reset path and folds</button>
  </div>;
}
