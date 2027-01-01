import {useEffect,useRef} from "react";
import {textileTile} from "../brushes/TextileBrush";

const presets=[
  ["silk","Silk","#c68387","Silk sheen",64,18,74,84,52,36,"soft-light",.22],
  ["velvet","Velvet","#722548","Velvet",70,23,94,48,68,19,"multiply",.18],
  ["denim","Denim","#466581",null,0,18,83,55,75,23,"overlay",.15],
  ["leather","Leather","#72462e","Silk sheen",31,26,89,72,58,14,"soft-light",.24],
  ["cotton","Cotton","#d4c9aa",null,0,15,80,56,40,24,"multiply",.08],
  ["lace","Lace","#ffeeda",null,0,32,70,65,35,20,"screen",.12],
  ["metallic","Metallic","#c7a254","Metallic foil",74,21,91,90,56,27,"overlay",.3]
].map(([id,name,color,finishEffect,finishStrength,scale,shadows,highlights,foldDetail,drape,textureBlend,blendStrength])=>({
  id,name,color,finishEffect,finishStrength,scale,shadows,highlights,foldDetail,drape,textureBlend,blendStrength
}));

function Preset({preset,selected,change,disabled}){
  const swatch=useRef(null);
  const {id,color,name,...appearance}=preset;
  useEffect(()=>{
    const ctx=swatch.current.getContext("2d");
    ctx.clearRect(0,0,100,44);
    ctx.drawImage(textileTile(id,color),0,0,100,100);
  },[id,color]);
  return <button type="button" aria-pressed={selected} disabled={disabled} aria-label={name+" preset"}
    className="min-h-14 overflow-hidden rounded-lg border border-line bg-subtle p-1 text-xs font-semibold aria-pressed:border-action aria-pressed:text-action disabled:opacity-50"
    onClick={()=>change({...appearance,colour:color,fabric:{id,color},tile:textileTile(id,color),
      lighting:"natural",shade:true,placement:"repeat",noise:0,finishAngle:35,colourNoise:false})}>
    <canvas ref={swatch} aria-hidden="true" width={100} height={44} className="mb-1 block h-7 w-full rounded object-cover"/>
    {name}
  </button>;
}

export default function FabricPresets({selected,change,disabled}){
  return <section aria-label="Fabric presets" className="space-y-2">
    <h3 className="font-semibold">Fabric presets</h3>
    <p className="text-xs text-muted">Replace the fabric and lighting on this layer. Your selection, angle and opacity stay in place.</p>
    <div className="grid grid-cols-3 gap-1">{presets.map(preset=>
      <Preset key={preset.id} preset={preset} selected={selected===preset.id} change={change} disabled={disabled}/>
    )}</div>
  </section>;
}
