import {useEffect,useState} from "react";
import {partMask,photoParts} from "./detectPhotoParts";

const button="min-h-11 rounded-md border border-line px-2 text-xs font-semibold hover:bg-subtle disabled:opacity-50";

export default function SmartParts({image,stack,createLayer,onSelect,disabled}){
  const [result,setResult]=useState();
  const [error,setError]=useState("");
  useEffect(()=>{
    let live=true;
    const task=setTimeout(()=>{
      photoParts(image).then(parts=>{if(live)setResult(parts);})
        .catch(()=>{if(live)setResult(null);});
    },100);
    return ()=>{live=false;clearTimeout(task);};
  },[image]);

  if(result===undefined)return <p role="status" className="text-xs text-muted">Finding garment regions on this device. You can draw while you wait.</p>;
  if(!result)return <p role="status" className="text-xs text-muted">No clear garment found. Use Outline or Brush to select the fabric.</p>;
  const existing=part=>stack.layers.findIndex(layer=>layer.marks.some(mark=>mark.region===part.name));
  const missing=result.parts.filter(part=>existing(part)<0);
  function choose(parts){
    setError("");
    if(!parts.length)return;
    const found=existing(parts[0]);
    if(found>=0){
      stack.select(found);
      onSelect();
      return;
    }
    try{
      const additions=parts.map(({id,name})=>{
        const layer=createLayer();
        layer.settings.unpainted=true;
        layer.marks=[{type:"auto",region:name,mask:partMask(result,id)}];
        return layer;
      });
      // Keep a fabric chosen before the user disambiguated multiple outfits.
      if(parts.length===1&&!stack.active.marks.length&&!stack.active.hidden&&
        (stack.active.settings.tile||stack.active.settings.weave)){
        stack.change({marks:additions[0].marks});
        onSelect();
        return;
      }
      const pristine=stack.layers.length===1 && !stack.active.marks.length && !stack.active.hidden &&
        JSON.stringify(stack.active.settings)===JSON.stringify(createLayer().settings);
      const base=pristine ? [] : stack.layers;
      stack.setLayers([...base,...additions]);
      stack.select(base.length);
      onSelect();
    }catch{setError("Could not prepare these regions. Try adding one at a time.");}
  }
  return <section aria-label="Suggested garment regions" className="space-y-2 rounded-lg border border-line p-2">
    <h3 className="font-semibold">Smart regions</h3>
    <p className="text-xs text-muted">{result.photo?"Clothing detected.":"Using the image outline."} Check the suggested edges. Pick a part to edit its layer.</p>
    <img src={result.thumbnail} className="mx-auto max-h-36 w-full rounded-md bg-white object-contain" alt="Suggested parts in the colours listed below"/>
    <div className="flex flex-wrap gap-1">
      {result.parts.map(part=><button type="button" key={part.id} className={button+" aria-pressed:ring-2"}
        aria-pressed={existing(part)===stack.index} disabled={disabled} onClick={()=>choose([part])}>
        <span className="mr-1 inline-block h-3 w-3 rounded-full" style={{backgroundColor:part.colour}}/>{part.name}
      </button>)}
    </div>
    {missing.length>0 && result.parts.length>1 && <button type="button" className={button+" w-full bg-action text-on-action hover:text-ink"}
      disabled={disabled} onClick={()=>choose(missing)}>{missing.length===result.parts.length?"Create all region layers":"Add remaining regions"}</button>}
    {error && <p role="alert" className="text-xs">{error}</p>}
  </section>;
}
