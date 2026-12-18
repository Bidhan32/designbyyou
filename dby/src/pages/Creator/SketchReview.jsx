import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import API from "../../api/axios";

// A conservative visual check for asymmetric dark panels. Never charge or regenerate on a heuristic.
async function darkerSide(url) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 80;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, 80, 80);
  const data = ctx.getImageData(0,0,80,80).data;
  let difference = 0;
  for (let y=30;y<58;y++) for (let x=20;x<36;x++) {
    const black = i => data[i]+data[i+1]+data[i+2]<300;
    difference += Number(black((80*y+x)*4))-Number(black((80*y+79-x)*4));
  }
  return Math.abs(difference)>112 ? Math.sign(difference) : 0;
}

export function SketchCompare({ original, output }) {
  const [split,setSplit] = useState(50);
  const [warning,setWarning] = useState(false);
  useEffect(()=>{
    let live=true;
    Promise.all([darkerSide(original),darkerSide(output)]).then(([a,b])=>{
      if(live && a && a!==b) setWarning(true);
    }).catch(()=>{}); // Cross-origin restrictions should not block viewing.
    return ()=>{live=false;};
  },[original,output]);
  return <div>
    {warning && <p role="status" className="mb-2 rounded-md border border-line p-3 text-sm">The dark panels may differ from your sketch. Check the colours and fastenings before using this design.</p>}
    <details>
      <summary className="cursor-pointer py-2 text-sm font-semibold">Compare with original sketch</summary>
      <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-white">
        <img src={output} alt="Rendered design" className="absolute inset-0 h-full w-full object-contain" />
        <img src={original} alt="Original sketch" className="absolute inset-0 h-full w-full bg-white object-contain" style={{clipPath:"inset(0 "+(100-split)+"% 0 0)"}}/>
        <div className="absolute inset-y-0 border-l-2 border-black" style={{left:split+"%"}}/>
      </div>
      <label className="block text-xs">Slide to compare the original (left) and render (right)
        <input type="range" min="0" max="100" value={split} onChange={event=>setSplit(Number(event.target.value))} className="h-11 w-full"/>
      </label>
    </details>
  </div>;
}

export function RunwayAdd({src}) {
  const [status,setStatus]=useState("");
  const [error,setError]=useState("");
  const locked=useRef(false);
  async function add(){
    if(locked.current)return;
    locked.current=true;
    setStatus("saving");setError("");
    try {
      const response=await fetch(src,{credentials:"omit",signal:AbortSignal.timeout(30000)});
      if(!response.ok)throw new Error();
      const blob=await response.blob();
      if(!/^image\/(png|jpeg|webp)$/.test(blob.type))throw new Error();
      const form=new FormData();
      form.append("garments",blob,"Sketch design."+blob.type.split("/")[1]);
      await API.post("/creators/runway/garments",form,{timeout:120000});
      setStatus("saved");
    }catch(err){
      locked.current=false;
      setError(err.response?.data?.message || "Could not add this design. Try again.");
      setStatus("");
    }
  }
  return <div className="mt-3">
    {status==="saved" ? <Link className="block py-3 text-center text-sm font-semibold underline" to="/creator/showcase">Saved · Open Runway uploads</Link> :
      <button type="button" onClick={add} disabled={!!status} className="min-h-11 w-full rounded-md bg-action px-3 text-sm font-semibold text-on-action">{status ? "Adding garment…" : "Add to Runway"}</button>}
    <p className="mt-1 text-center text-xs text-muted">Saving is free. A new fitting costs 10 AI credits.</p>
    {error && <p role="alert">{error}</p>}
  </div>;
}
