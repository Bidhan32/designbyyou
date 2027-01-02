import RuffleControls,{useRuffleTile} from "./RuffleControls.jsx";
import {ruffleFamilies,ruffleById,ruffleOptions,rufflePath} from "../brushes/Ruffles.js";
import { paintFashion } from "../brushes/StampBrush";
import {eyeletRows,waistBand} from "../brushes/GarmentLaces.js";
import {createFrameQueue} from "./touchViewport";
import OutfitPreview,{trimBounds} from "./OutfitPreview";
import {trimRecipe} from "./trimRecipe.js";
import {catalog,findAccessories,readChoices,styles} from "./accessoryCatalog.js";
import {paintStudRow,studFamilies,studFinishes,studs,studBrushes} from "./decorativeStuds.js";
import {edgeStroke,garmentEdges} from "./garmentEdges.js";
import {memo,useEffect,useMemo,useRef,useState} from "react";
import {Star} from "lucide-react";
import useModalFocus from "../../../components/useModalFocus";
import ShoeFitting from "./ShoeFitting";
import {shoeFamilies,shoeStyle,shoeStyles} from "./shoeStyles.js";
import {imageFile} from "./imageFabric";

import {accessoryKinds,accessoryById,paintAccessory} from "./IllustrationAccessories";

const kinds=["Button","Stud","Zipper","Chain","Lacing","Stitch","Ruffle",...accessoryKinds];
const symbols={
  Ruffle:<path d="M5 5h14l3 12q-3 4-6 0-4 5-8 0-3 4-6 0L5 5Zm4 0L8 17m7-12 1 12"/> ,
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
const defaultCounts={Ruffle:7,Button:1,Stud:6,Zipper:12,Chain:14,Lacing:6,Stitch:8};

// Use the same geometry as the path brush for fixed rows and garment artwork.
export function quickTrimFile(r){
  const canvas=document.createElement("canvas");
  const common={colour:r.color,count:r.count,spacing:r.gap,diameter:r.diameter,colors:r.colors};
  if(r.ruffle&&!r.ruffle.fabricId){
    paintStyle(canvas,{...common,kind:"Ruffle",style:ruffleById(r.id),folds:r.ruffle,
      ruffleSize:r.size,density:r.spacing,ruffleReverse:r.reverse,maxEdge:3840});
  }else if(r.id==="button"){
    paintTrim(canvas,{...common,kind:"Button",bend:0,holes:r.holes,thread:r.thread,rim:r.rim,metallic:r.metal});
  }else{
    const style=styles.Button.find(s=>s.id===r.id);
    if(!style)throw Error("Open Edit to adjust this accessory.");
    paintStyle(canvas,{...common,kind:"Button",style,density:1,buttonDetail:{thread:r.thread,rim:r.rim,metal:r.metal}});
  }
  return imageFile(canvas,"trim");
}

function paintStyle(canvas,settings) {
  const {kind,style,colour,count,spacing,hardware,slider,weight,density}=settings;
  const buttons=kind==="Button";
  const length=buttons ? (count-1)*spacing : count*40;
  if(kind==="Ruffle"){
    const size=settings.ruffleSize??style.size, opts=ruffleOptions(style.id,settings.folds,true);
    const points=opts.path==="freehand"
      ?Array.from({length:33},(_,i)=>[length*i/32,Math.sin(i*Math.PI/16)*length*.1]).flat()
      :rufflePath([0,0,length,0],opts);
    const ys=points.filter((_,i)=>i%2), minY=Math.min(...ys);
    const margin=Math.ceil(Math.max(size, size*style.pitch*density*.5-length/2))+4;
    const w=length+2*margin,h=Math.max(...ys)-minY+size*2+8;
    const scale=Math.min(3,(settings.maxEdge||1600)/Math.max(w,h));
    canvas.width=Math.ceil(w*scale);
    canvas.height=Math.ceil(h*scale);
    const ctx=canvas.getContext("2d");
    ctx.scale(scale,scale);
    ctx.translate(margin,size+4-minY);
    paintFashion(ctx,points,{id:style.id,size,color:colour,spacing:density,tile:settings.tile,ruffle:opts,reverse:settings.ruffleReverse});
    return;
  }
  if(kind==="Lacing"){
    const curve=(settings.laceBend||0)*Math.min(length*.32,80);
    const belt=waistBand(style.id);
    const pad=belt?Math.max(46,style.size*weight*.94):70,mid=pad+Math.max(0,-curve);
    const ratio=Math.min(2,(settings.maxEdge||3840)/(length+2*pad));
    canvas.width=Math.ceil(ratio*(2*pad+Math.abs(curve)));
    canvas.height=Math.ceil(ratio*(length+2*pad));
    if(belt){
      const w=canvas.width;
      canvas.width=canvas.height;canvas.height=w;
    }
    const ctx=canvas.getContext("2d");
    if(belt){ctx.translate(0,canvas.height);ctx.rotate(-Math.PI/2);}
    ctx.scale(ratio,ratio);
    const path=[];
    for(let i=0;i<=48;i++){
      const t=i/48;
      path.push(mid+4*curve*t*(1-t),pad+length*t);
    }
    paintFashion(ctx,path,{...style,color:colour,spacing:density,hardware,weight});
    return;
  }
  canvas.width=208;
  canvas.height=2*(length+112);
  const c=canvas.getContext("2d");
  c.scale(2,2);
  const options={id:style.id,color:colour,size:buttons?(settings.diameter||68):kind==="Stitch"?28:50,spacing:density,hardware,slider,weight};
  if(buttons) {
    for(let i=0;i<count;i++) paintFashion(c,[52,56+i*spacing],{...options,color:settings.colors?.[i]||colour,buttonDetail:settings.buttonDetail});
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
function paintTrim(canvas,{kind,colour,count,spacing,bend,holes,diameter=68,thread,rim,metallic,colors}){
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
    if(kind==="Button"){
      c.scale(diameter/68,diameter/68);
      const radius=34;
      ellipse(c,0,2,radius,radius,"#191919");
      ellipse(c,0,0,radius,radius,metallic?metal(c,rim):rim,"#0005",2);
      ellipse(c,0,0,26,26,colors?.[i]||colour,"#0006",2);
      for(const x of [-7,7])for(const y of holes===2?[0]:[-7,7])
        ellipse(c,x,y,3.6,3.6,"#151515","#ffffff90",1.25);
      for(const y of holes===2?[0]:[-7,7])line(c,[-7,y],[7,y],thread,2.5);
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
const studAccent=id=>id==="tinted"?"#df8bb2":id==="gem"?"#21865e":"#9bd3ef";
const studDefaults=stud=>studFinishes[stud.id==="engraved"?3:0];
const Swatch=memo(function Swatch({entry}) {
  const ref=useRef(null);
  useEffect(()=>{
    const {kind,item,style}=entry;
    if(entry.stud){
      const [finish,colour]=studDefaults(entry.stud);
      return paintStudRow(ref.current,{stud:entry.stud,finish,colour,accent:studAccent(entry.stud.id),size:58,count:1,spacing:96});
    }
    if(item)return paintAccessory(ref.current,{...item,accent:defaultAccent},1);
    const settings={kind,style,colour:style?.color||"#b38a51",count:kind==="Button"?1:3,spacing:88,
      bend:0,holes:4,hardware:"#c1c5cc",slider:style?.id==="zip-half" ? .5 : 0,weight:1,density:1};
    if(style)paintStyle(ref.current,{...settings,maxEdge:200});
    else paintTrim(ref.current,settings);
  },[entry]);
  return <canvas ref={ref} aria-hidden="true" className="w-full h-20 object-contain rounded bg-[#ebe4da] p-1"/>;
});

function pathPreview(canvas,brush,points){
  canvas.width=360;
  canvas.height=400;
  const ctx=canvas.getContext("2d");
  const xs=points.filter((_,i)=>i%2===0),ys=points.filter((_,i)=>i%2);
  const x=Math.min(...xs),y=Math.min(...ys);
  const w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const pad=brush.size*(brush.ruffle?4:2);
  const scale=Math.min(360/(w+pad),400/(h+pad));
  ctx.translate(180,200);
  ctx.scale(scale,scale);
  ctx.translate(-x-w/2,-y-h/2);
  if(brush.ruffle){
    ctx.save();
    ctx.strokeStyle="#938572";ctx.lineWidth=1.5/scale;
    ctx.beginPath();ctx.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
    ctx.stroke();ctx.restore();
    points=rufflePath(points,brush.ruffle,brush.size);
  }
  paintFashion(ctx,points,brush);
}

// Early button rows are raster images. Tint the original instead of guessing
// the number of buttons or replacing an older design with a new preset.
function ButtonTint({initial,onClose,onTint}){
  const target=initial.target,dialog=useModalFocus(true,onClose),canvas=useRef(null);
  const [colour,setColour]=useState(target.metadata.buttonTint||"#bf843d");
  const [error,setError]=useState(""),[image,setImage]=useState(null);
  const source=target.metadata.originalButtons||target.src;
  useEffect(()=>{
    let live=true;
    if(!/^data:image\/(png|jpeg|webp);base64,/i.test(source)){setError("This button image cannot be opened.");return;}
    const img=new Image();
    img.src=source;
    img.decode().then(()=>{
      if(!live)return;
      if(!img.width||!img.height||img.width*img.height>4000000)return setError("This image is too large to tint.");
      setImage(img);
    }).catch(()=>{if(live)setError("The original buttons could not be opened.");});
    return ()=>{live=false;};
  },[source]);
  useEffect(()=>{
    if(!image)return;
    const c=canvas.current;c.width=image.width;c.height=image.height;
    const g=c.getContext("2d");
    g.drawImage(image,0,0);
    g.globalCompositeOperation="source-atop";
    g.fillStyle=colour;g.globalAlpha=.7;g.fillRect(0,0,c.width,c.height);
  },[colour,image]);
  function apply(reset){
    try{onTint(reset?source:canvas.current.toDataURL(),reset?null:colour,source);}
    catch(e){setError(e.message);}
  }
  return <div className="fixed inset-0 z-[215] grid place-items-center bg-black/60 p-3">
    <section ref={dialog} role="dialog" aria-modal="true" aria-label="Edit button colour" tabIndex={-1}
      className="max-h-[95dvh] w-full max-w-sm space-y-3 overflow-auto rounded-xl border border-line bg-surface p-4 text-ink">
      <h2 className="font-semibold">Edit button colour</h2>
      <p className="text-xs">This older placement is a single image. Tint the whole row or restore its original colours.</p>
      <canvas ref={canvas} className="mx-auto max-h-[35dvh] max-w-full"/>
      <label className="flex items-center justify-between">Tint<input type="color" className="size-11" value={colour} onChange={e=>setColour(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={control} onClick={onClose}>Cancel</button>
        <button type="button" className={control} disabled={!image} onClick={()=>apply(true)}>Restore</button>
        <button type="button" className={control+" bg-action text-on-action"} disabled={!image} onClick={()=>apply(false)}>Apply changes</button>
      </div>
    </section>
  </div>;
}
export default function TrimsDialog(props){
  return props.initial?.tintButtons?<ButtonTint {...props}/>:<TrimControls {...props}/>;
}
function TrimControls({fabrics=[],onAddFabric,regions=[],canPin=true,onClose,onInsert,onBrushes,onStudPath,onEditPanel,template,garment,initial,figure,getOutfit,owner,onReset}){
  const placed=useMemo(()=>regions.flatMap(region=>{
    const logos=garment?.metadata?.clothingArtworkLayers?.[region.id]?.logos;
    return Array.isArray(logos)?logos.slice(0,24).flatMap(logo=>{
      const recipe=trimRecipe(logo?.trimRecipe);
      if(!recipe||!logo.id)return [];
      const name=recipe.id.startsWith("stud-")?studs.find(s=>"stud-"+s.id===recipe.id).name:
        (recipe.id==="button"?"Classic button":styles.Button.find(s=>s.id===recipe.id)?.name) || ruffleById(recipe.id)?.name || styles.Lacing.find(s=>s.id===recipe.id)?.name;
      return [{region,logo,name}];
    }):[];
  }),[garment,regions]);
  const saved=useMemo(()=>trimRecipe(initial?.recipe||initial?.preset),[initial?.recipe,initial?.preset]);
  const reuse=!!initial?.preset;
  if(saved)initial=saved;
  const initialKind=Object.keys(styles).find(key=>styles[key].some(item=>item.id===initial?.id));
  const editing=accessoryById(initial?.accessory?.id);
  const initialStud=studs.find(s=>"stud-"+s.id===initial?.id);
  const [kind,setKind]=useState(initialStud?"Stud":editing?.kind || initialKind || "Button");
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
  const [density,setDensity]=useState(initialKind ? initial.spacing??1 : 1);
  const [folds,setFolds]=useState(()=>initialKind==="Ruffle"?ruffleOptions(initial.id,initial.ruffle,initial.straight??true):null);
  const [ruffleSize,setRuffleSize]=useState(initialKind==="Ruffle"?initial.size??style.size:56);
  const [ruffleReverse,setRuffleReverse]=useState(initialKind==="Ruffle"&&!!initial.reverse);
  const ruffle=kind==="Ruffle";
  const print=useRuffleTile(fabrics,ruffle&&folds?.fabricId);
  const edgeRuffle=ruffle&&folds?.path==="edge"&&!saved;
  const drawRuffle=ruffle && (folds?.path==="freehand"||edgeRuffle) && !!onStudPath && !saved;
  function selectStyle(next) {
    if(next?.ruffleFamily){
      if(ruffle&&folds){
        setFolds(ruffleOptions(next.id,{...folds,tiers:undefined},true));
        setStyle(next);
        return;
      }
      setFolds(ruffleOptions(next.id,{flow:40,variation:32,relief:38},true));
      setRuffleSize(next.size);
      setRuffleReverse(false);
    }
    setStyle(next);
    setColour(next?.color || "#b38a51");
    setSlider(next?.id==="zip-half" ? .5 : 0);
    setWeight(1);
    setDensity(1);
  }
  const [colour,setColour]=useState(editing ? initial.accessory.colour : initialKind || initial?.id==="button" ? initial.color : "#b38a51");
  const [count,setCount]=useState(saved?.count??defaultCounts[kind]);
  const [spacing,setSpacing]=useState(saved?.gap??96);
  const [bend,setBend]=useState(0);
  const [laceBend,setLaceBend]=useState(saved?.laceBend??0);
  const lacing=kind==="Lacing"&&!!style;
  const belt=lacing&&waistBand(style.id);
  const [stud,setStud]=useState(initialStud||studs[0]);
  const [family,setFamily]=useState("");
  const [finish,setFinish]=useState(studFinishes.find(([name])=>name===initial?.studFinish)||null);
  const [customMetal,setCustomMetal]=useState(initialStud?initial.color:"#b38a51");
  const [stone,setStone]=useState(initial?.studAccent||null);
  const [mode,setMode]=useState(saved?.mode??(initialStud&&onStudPath&&!initial.straight?"freehand":"straight"));
  const [sweep,setSweep]=useState(saved?.sweep??120);
  const [align,setAlign]=useState(initial?.align??true);
  const [edgeIndex,setEdgeIndex]=useState(0);
  const [pathSize,setPathSize]=useState(initialStud?initial.size:22);
  const [pathSpacing,setPathSpacing]=useState(initialStud?initial.spacing:1);
  const pathMode=kind==="Stud"&&(mode==="freehand"||mode==="outline");
  const edges=useMemo(()=>(edgeRuffle||pathMode&&mode==="outline")&&template?garmentEdges(template):[],[template,mode,pathMode,edgeRuffle]);
  const edge=edges[edgeIndex];
  const outline=useMemo(()=>{
    if(!edge||!garment)return null;
    try{return {points:edgeStroke(garment,edge,{fashion:{}}).flatPoints};}
    catch(e){return {error:e.message};}
  },[edge,garment]);
  const [studSize,setStudSize]=useState(saved?.studSize??42);
  const [finishName,metalColour]=finish||studDefaults(stud);
  const surface=finishName==="Custom"?customMetal:metalColour;
  const inset=stone||studAccent(stud.id);
  const brush=useMemo(()=>({...studBrushes.find(b=>b.id==="stud-"+stud.id),color:surface,size:pathSize,
    opacity:initialStud?(initial.opacity??1):1,reverse:initialStud?!!initial.reverse:false,
    spacing:pathSpacing,studFinish:finishName,studAccent:inset,align,straight:false}),
    [stud,surface,pathSize,pathSpacing,finishName,inset,align,initialStud,initial]);
  const circle=mode==="circle";
  const fixedCount=kind==="Stud"?(mode==="single"?1:Math.max(circle||mode==="curve"?3:1,count)):count;
  const sweepLimit=Math.floor(360*(fixedCount-1)/fixedCount);
  const arc=Math.max(-sweepLimit,Math.min(sweepLimit,sweep));
  const [holes,setHoles]=useState(saved?.holes??4);
  const [colors,setColors]=useState(saved?.colors||[]);
  const [which,setWhich]=useState(0);
  const individual=kind==="Button"&&which>0&&which<=count;
  const [thread,setThread]=useState(saved?.thread??"#ece1cc");
  const [rim,setRim]=useState(saved?.rim??null);
  const [diameter,setDiameter]=useState(saved?.diameter??68);
  const [metallic,setMetallic]=useState(saved?.metal!==false);
  const [region,setRegion]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [query,setQuery]=useState("");
  const [shoeGroup,setShoeGroup]=useState("");
  const [visibleCount,setVisibleCount]=useState(24);
  const [list,setList]=useState("");
  const storageKey=owner?"dby:accessories:v1:"+owner:null;
  const [choices,setChoices]=useState(()=>readChoices(storageKey));
  const [temporary,setTemporary]=useState(false);
  const current=catalog.find(e=>e.kind===kind&&(e.stud?e.stud===stud:item?e.item===item:(e.style||null)===style));
  const starred=choices.stars.includes(current.key);
  const searching=!!query.trim()||!!list;
  const results=searching?findAccessories(query,choices[list]):catalog.filter(e=>{
    if(e.kind!==kind)return false;
    if(kind==="Ruffle")return e.style.ruffleFamily===style.ruffleFamily;
    if(kind==="Shoes"){
      const {base,id}=shoeStyle(e.item.id);
      return shoeGroup?base===shoeGroup:base===id;
    }
    return (!saved||e.style||e.stud)&&(!e.stud||!family||family===e.stud.family);
  });
  const ready=(!edgeRuffle||!!outline?.points)&&!print.blocked&&(!searching||results.includes(current))&&(!pathMode||mode==="freehand"||!!outline?.points);
  function remember(field,key,remove=false){
    const keys=choices[field].filter(id=>id!==key);
    if(!remove)keys.unshift(key);
    const next={...choices,[field]:field==="recent"?keys.slice(0,12):keys};
    setChoices(next);
    if(storageKey)try{window.localStorage.setItem(storageKey,JSON.stringify(next));}catch{setTemporary(true);}
  }
  function pick(entry){
    if(entry.kind==="Shoes"){
      const {base,id}=shoeStyle(entry.item.id);
      setShoeGroup(base!==id || shoeGroup===base?base:"");
    }
    setQuery("");setList("");setError("");
    if(entry.stud){
      setStud(entry.stud);
      if(searching||kind!=="Stud")setFamily("");
    }
    if(current===entry)return;
    if(kind!==entry.kind){setCount(defaultCounts[entry.kind]);setEdgeIndex(0);}
    setKind(entry.kind);
    selectStyle(entry.style||null);
    choose(entry.item||null);
    setMirror(false);
  }
  useEffect(()=>{
    if((!initial?.quickKey&&!initial?.quickKind)||editing||saved)return;
    const entry=catalog.find(e=>initial.quickKey?e.key===initial.quickKey:e.kind===initial.quickKind);
    if(entry)pick(entry);
  },[initial?.quickKey,initial?.quickKind]);
  function category(label){
    pick(label===kind?current:catalog.find(e=>e.kind===label));
  }
  async function placeShoe(...args){
    await onInsert(...args);
    remember("recent","art/"+args[2].id);
  }
  const canvas=useRef(null);
  const refresh=useRef(null);
  const swatches=useMemo(()=>createFrameQueue(paint=>paint()),[]);
  useEffect(()=>()=>swatches.cancel(),[swatches]);
  const controls=useRef(null);
  const pending=useRef(false);
  function drawFixed(target,maxEdge){
    if(kind==="Stud")paintStudRow(target,{stud,finish:finishName,colour:surface,accent:inset,count:pathMode?1:fixedCount,
      spacing,size:studSize,mode,sweep:arc,align,maxEdge});
    else paintStyle(target,{kind,style,colour,count,spacing,hardware,slider,weight,density,laceBend,folds,ruffleSize,ruffleReverse,tile:print.tile,maxEdge});
  }
  async function exportArtwork(){
    if(kind!=="Stud"&&!lacing&&!ruffle)return imageFile(canvas.current,current.name);
    // Never resize an encoding canvas when the preview changes.
    const output=document.createElement("canvas");
    try{
      drawFixed(output,3840);
      return await imageFile(output,current.name);
    }finally{output.width=output.height=0;}
  }
  const drag=useRef(null);
  const canBend=lacing||kind==="Stud"&&mode==="curve";
  function dragCurve(event){
    const start=drag.current;
    if(!start||start.pointer!==event.pointerId||busy)return;
    const delta=belt?start.y-event.clientY:event.clientX-start.x;
    const next=Math.max(-1,Math.min(1,start.value+delta/start.scale));
    if(lacing)setLaceBend(Math.round(next*100)/100);
    else setSweep(Math.round(next*sweepLimit));
  }
  const dialog=useModalFocus(true,onClose,!busy);
  useEffect(()=>{
    if(fitting||!ruffle)swatches.cancel();
    if(fitting)return;
    if(item) paintAccessory(canvas.current,{id:item.id,colour,accent,mirror});
    else if(pathMode&&mode==="freehand")pathPreview(canvas.current,brush,[20,10,65,25,96,53,105,86,95,120,58,147,26,180,20,211,31,238,65,258,110,260]);
    else if(pathMode&&outline?.points)pathPreview(canvas.current,brush,outline.points);
    else if(ruffle){
      const preview=()=>{
        if(!canvas.current)return;
        if(!edgeRuffle)drawFixed(canvas.current,600);
        else if(outline?.points)pathPreview(canvas.current,{id:style.id,size:ruffleSize,color:colour,
          spacing:density,reverse:ruffleReverse,ruffle:folds,tile:print.tile},outline.points);
        else canvas.current.width=360;
        refresh.current?.();
      };
      if(typeof requestAnimationFrame==="undefined")preview();
      else swatches.schedule(preview);
      return;
    }
    else if(kind==="Stud"||lacing)drawFixed(canvas.current,600);
    else if (style) paintStyle(canvas.current,{kind,style,colour,count,spacing,hardware,slider,weight,density,laceBend,diameter,colors,buttonDetail:kind==="Button"?{thread,rim:rim||colour,metal:metallic}:null});
    else paintTrim(canvas.current,{kind,colour,count,spacing,bend,holes,thread,rim:rim||colour,diameter,metallic,colors});
    refresh.current?.();
  },[swatches,kind,style,colour,count,spacing,bend,holes,colors,thread,rim,diameter,metallic,hardware,slider,weight,density,item,accent,mirror,fitting,stud,finishName,surface,inset,studSize,mode,arc,align,fixedCount,pathMode,outline,brush,laceBend,folds,ruffleSize,ruffleReverse,ruffle,print.tile,edgeRuffle]);
  const [scene,setScene]=useState(null);
  const [point,setPoint]=useState({x:.5,y:.5,size:20});
  const previewable=getOutfit&&!region&&!editing&&(!saved||reuse)&&!pathMode&&!drawRuffle&&!fitting&&!initial?.objectId;
  const placing=previewable&&scene;
  useEffect(()=>{
    if(initial?.boundary){
      try{setScene(getOutfit());}catch(e){setError(e.message);}
    }
  },[initial?.boundary]);
  async function insert(){
    if(!ready||busy||pending.current)return;
    pending.current=true;
    setBusy(true);setError("");
    try{
      if(drawRuffle||pathMode){
        if(drawRuffle)await onStudPath({...style,ruffle:folds,straight:false,reverse:ruffleReverse,color:colour,
          size:ruffleSize,spacing:density,opacity:initialKind==="Ruffle"?initial.opacity??1:1},edgeRuffle?edge:null);
        else await onStudPath(brush,mode==="outline"?edge:null);
        remember("recent",current.key);
        onClose();
        return;
      }
      swatches.flush();
      const settings=item ? {id:item.id,colour,accent,mirror} : null;
      const recipe=kind==="Stud"?trimRecipe({version:1,id:brush.id,color:surface,studFinish:finishName,
        studAccent:inset,mode,sweep:arc,align,count:fixedCount,gap:spacing,studSize})
        :ruffle?trimRecipe({version:1,id:style.id,ruffle:folds,size:ruffleSize,reverse:ruffleReverse,color:colour,spacing:density,count})
        :kind==="Button"?trimRecipe({version:1,id:style?.id||"button",color:colour,count,gap:spacing,holes,colors:colors.slice(0,count),diameter,thread,rim:rim||colour,metal:metallic})
        :lacing?trimRecipe({version:1,id:style.id,color:colour,hardware,spacing:density,weight,laceBend,count}):null;
      await onInsert(item && region ? null : await exportArtwork(),region,settings,item?.size,placing?trimBounds(scene,canvas.current,point):null,item?null:current.key,recipe);
      remember("recent",current.key);
      onClose();
    }catch(err){setError(err.message);}
    finally{pending.current=false;setBusy(false);}
  }
  return <div className="fixed inset-0 z-[200] grid grid-cols-1 place-items-center bg-black/60 px-[max(.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-[max(.5rem,env(safe-area-inset-top))] pb-[max(.5rem,env(safe-area-inset-bottom))] grid-rows-[minmax(0,1fr)]">
    <section role="dialog" aria-modal="true" aria-label="Accessories and trims" ref={dialog} tabIndex={-1} className="flex max-h-full w-full max-w-xl flex-col rounded-xl bg-surface text-ink">
      {fitting ? <ShoeFitting initial={editing ? initial.accessory : {id:item.id,colour,accent}}
        figure={figure} getOutfit={getOutfit}
        editing={!!editing} onBack={()=>setFitting(false)} onClose={onClose} onInsert={placeShoe} busy={busy} setBusy={setBusy}/> : <>
      <header className="flex shrink-0 items-center justify-between border-b border-line p-2"><h2 className="font-semibold">Accessories &amp; trims</h2>
        {onReset&&<button type="button" className={control} disabled={busy} onClick={onReset}>Reset</button>}<button type="button" disabled={busy} className={control} onClick={onClose}>Cancel</button></header>
      {placing&&<OutfitPreview refresh={refresh} scene={scene} canvas={canvas} point={point} change={setPoint}/>}
      <div className="min-h-0 overflow-y-auto overscroll-contain p-3">
        {reuse&&<p className="mb-2 text-sm">Placing a new copy of your saved accessory.</p>}
        {saved&&!reuse&&<p className="mb-2 text-sm">Editing this trim in place. Cancel to keep the original.</p>}
        {!saved&&!editing&&onEditPanel&&placed.length>0&&<details className="mb-2 text-sm">
          <summary className="cursor-pointer py-3">Edit garment trims ({placed.length})</summary>
          {placed.map(({region,logo,name},i)=><button type="button" key={region.id+logo.id}
            className={control+" mb-1 w-full text-left"} disabled={busy} onClick={()=>onEditPanel(region.id,logo)}>
            {i+1}. {region.label} / {name}
          </button>)}
        </details>}
        {!editing&&!saved&&<div className="mb-2 space-y-2">
          <input type="search" disabled={busy} value={query} aria-label="Search accessories"
            placeholder="Search by name or type" maxLength={64} onChange={e=>{setVisibleCount(24);setQuery(e.target.value);}}
            className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base"/>
          <div className="flex gap-1" role="group" aria-label="Accessory collections">
            {[["","Browse"],["stars","Favourites"],["recent","Recent"]].map(([key,title])=>
              <button type="button" key={key} className="min-h-11 flex-1 rounded-lg bg-subtle text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action"
                disabled={busy} aria-pressed={list===key} onClick={()=>{setList(key);if(!key)setQuery("");}}>{title}</button>)}
          </div>
        </div>}
        {!editing && !saved && !searching && <div data-guide="trim-types" role="group" aria-label="Accessory type" className="grid grid-cols-3 gap-1 min-[510px]:grid-cols-6">{kinds.map(label=><button type="button" disabled={busy} className={(accessoryKinds.includes(label)?"min-[510px]:col-span-2 ":"")+"flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border border-line text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action"} key={label} data-guide={label==="Ruffle"?"ruffles":undefined} aria-pressed={label===kind} onClick={()=>category(label)}>
            <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{symbols[label]}</svg>
            {label==="Stud"?<span className="leading-tight">Decorative Studs</span>:label==="Lacing"?"Lacing & belts":label==="Ruffle"?"Ruffles":label}
          </button>)}</div>}
        {kind==="Ruffle"&&!searching&&<label className="mt-3 flex items-center gap-2 text-xs font-semibold">
          Ruffle family
          <select className={control+" min-w-0 flex-1 bg-surface"} disabled={busy} value={style.ruffleFamily}
            onChange={e=>selectStyle(styles.Ruffle.find(item=>item.ruffleFamily===e.target.value))}>
            {ruffleFamilies.map(label=><option key={label}>{label}</option>)}
          </select>
        </label>}
        {kind==="Stud"&&!searching&&<label className="mt-3 flex items-center gap-2 text-xs font-semibold">Stud family
          <select className={control+" min-w-0 flex-1 bg-surface"} disabled={busy} value={family}
            onChange={event=>{
              const group=event.target.value;
              setFamily(group);
              if(group&&stud.family!==group)setStud(studs.find(s=>s.family===group));
            }}>
            <option value="">All styles ({studs.length})</option>
            {studFamilies.map(name=><option key={name}>{name}</option>)}
          </select>
        </label>}
        {kind==="Shoes" && !editing && !searching && <label className="flex items-center gap-2 mt-2 text-xs font-semibold">
          Footwear ({shoeStyles.length})
          <select aria-label="Footwear family" className={control+" min-w-0 flex-1 bg-surface"} disabled={busy}
            value={shoeGroup} onChange={e=>{
              const base=e.target.value;
              pick(catalog.find(entry=>entry.item?.id===(base||shoeStyle(item.id).base)));
              setShoeGroup(base);
            }}>
            <option value="">Original styles</option>
            {shoeFamilies.map(({base,name})=><option key={base} value={base}>{name} (18)</option>)}
          </select>
        </label>}
        {kind==="Shoes" && !editing && !searching && <button type="button" disabled={busy}
          className={control+" mt-2 w-full bg-action font-semibold text-on-action"} onClick={()=>setFitting(true)}>
          Try on 3D shoes
        </button>}
        {(results.length>1||searching) && !editing && <div key={list+kind+(style?.ruffleFamily||"")} role="group" aria-label={searching?"Accessory results":kind+" styles"} className="grid grid-cols-2 min-[510px]:grid-cols-3 gap-2 mt-2 max-h-[min(19rem,42dvh)] overflow-y-auto p-1">
          {results.slice(0,searching?visibleCount:results.length).map(entry=><button type="button" key={entry.key} disabled={busy}
            onClick={()=>pick(entry)} aria-pressed={entry===current}
            className="min-w-0 rounded-lg border border-line p-1 text-left aria-pressed:border-action aria-pressed:ring-1 aria-pressed:ring-action">
            <Swatch entry={entry}/>
            <span className="mt-1 flex items-center justify-between gap-1 text-xs leading-tight">
              <strong className="min-w-0 break-words">{entry.name}</strong>
              <span className="shrink-0 text-[10px] text-muted">{entry.kind}</span>
            </span>
          </button>)}
          {searching && results.length>visibleCount && <button type="button" className={control+" col-span-full"} onClick={()=>setVisibleCount(n=>n+24)}>Show more ({results.length-visibleCount} remaining)</button>}
          {!results.length&&<p role="status" className="col-span-full py-4 text-center text-sm">{query.trim()?"No matching accessories.":list==="stars"?"Star an accessory to find it here.":"Used accessories will appear here."}</p>}
        </div>}
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-subtle px-2 text-sm">
          <strong aria-live="polite" className="min-w-0 flex-1 break-words">{current.name}</strong>
          <span className="text-xs text-muted">{kind}</span>
          <button type="button" aria-label={starred?"Remove from favourites":"Add to favourites"} disabled={busy}
            aria-pressed={starred} className="grid size-11 shrink-0 place-items-center text-action"
            onClick={()=>remember("stars",current.key,starred)}><Star size={20} fill={starred?"currentColor":"none"}/></button>
        </div>
        {(temporary||!storageKey)&&<p className="mt-1 text-xs text-muted">Favourites and recent items last until you close this picker.</p>}
        {searching&&!ready&&<p className="mt-1 text-xs">Choose a result or return to Browse to place the current selection.</p>}
        {(kind==="Stud"||kind==="Lacing")&&<button type="button" className={control+" mt-2 w-full min-[510px]:hidden"}
          onClick={()=>controls.current?.scrollIntoView({block:"start"})}>Adjust {current.name}</button>}
        <div ref={controls}/>
        {kind==="Stud"&&<fieldset disabled={busy} className="mt-3 min-w-0 text-xs">
          <legend className="font-semibold">Stud placement</legend>
          <div className="mt-1 grid grid-cols-3 gap-1">
            {["Single","Straight","Curved","Circular",...(onStudPath&&!saved?["Freehand","Outline"]:[])].map((label,i)=>{
              const key=["single","straight","curve","circle","freehand","outline"][i];
              return <button key={key} type="button" className={control+" min-w-0 px-1 text-xs"}
                aria-pressed={mode===key} onClick={()=>{setMode(key);setError("");}}>{label}</button>;
            })}
          </div>
          {mode==="curve"&&<label className="mt-2 block">Bend · {arc}°
            <input aria-label="Bend" type="range" className="block h-11 w-full" min={-sweepLimit} max={sweepLimit}
              value={arc} onChange={e=>setSweep(Number(e.target.value))}/>
          </label>}
          {mode==="curve"&&<div role="group" aria-label="Bend direction" className="grid grid-cols-3 gap-1">
            {["Left","Flat","Right"].map((label,i)=><button key={label} type="button"
              className={control+" min-w-0"} aria-pressed={Math.sign(arc)===i-1}
              onClick={()=>setSweep((i-1)*(Math.abs(arc)||120))}>{label}</button>)}
          </div>}
          {circle&&<p className="mt-2">Increase count or spacing to enlarge the ring.</p>}
          {mode==="outline"&&edges.length>0&&<label className="mt-2 block">Garment outline
            <select aria-label="Garment outline" className={control+" mt-1 w-full bg-surface"} value={edgeIndex} onChange={e=>setEdgeIndex(Number(e.target.value))}>
              {edges.map((entry,i)=><option value={i} key={i}>{entry.label}</option>)}
            </select>
          </label>}
          {!["single","straight"].includes(mode)&&<label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={align} onChange={e=>setAlign(e.target.checked)}/>Align studs to path
          </label>}
        </fieldset>}
        {!saved&&!pathMode&&!drawRuffle && !editing && (!item || canPin) && !!regions.length && <label className="mt-3 block text-sm">Place on<select aria-label="Place on" value={region} onChange={e=>setRegion(e.target.value)} className={control+" mt-1 w-full bg-surface"}>
          <option value="">Canvas · movable layer</option>
          {regions.map(panel=><option key={panel.id} value={panel.id}>{panel.label} · {item?"3D pin":"garment artwork"}</option>)}
        </select></label>}
        <p className="mt-2 text-xs text-muted">{reuse?"Adjust this copy before placing it.":saved?"Changes preserve placement and rotation.":edgeRuffle?"Select an edge and adjust the section below.":drawRuffle?"Choose Use ruffle brush, then draw on the canvas.":pathMode?(mode==="freehand"?"Choose Use stud brush, then draw directly on the canvas. Spacing follows your stroke.":outline?.points?"Follow the selected edge as a separate stroke on the garment layer.":outline?.error||"Select an unlocked garment with a supported outline first, or use Freehand for photos."):editing ? "Editing "+item.name+" in place." : region && item?"Tap the selected panel in 3D to attach. Reopen 3D hardware to adjust it.":region?"Added as flat artwork. Adjust placement in garment controls.":item?"Tap to place. Use Select to move, resize, rotate or edit the accessory.":"Tap the canvas to place. Use Select to move, resize or rotate the group."}</p>
        <div className={"mt-3 grid gap-3 "+(lacing||kind==="Stud"||kind==="Ruffle"?"grid-cols-1 min-[510px]:grid-cols-[36%_minmax(0,1fr)]":"grid-cols-[36%_minmax(0,1fr)]")}>
          <div className={"sticky top-0 z-10 grid min-w-0 self-start place-items-center rounded-md bg-subtle p-2 "+
            (kind==="Ruffle"?"min-h-16 max-[509px]:[&_canvas]:max-h-[16dvh] max-[509px]:max-h-[20dvh]":lacing||kind==="Stud"?"max-[509px]:grid-cols-[minmax(0,1fr)_auto] max-[509px]:gap-2 max-[509px]:[&_canvas]:h-[min(24dvh,144px)] max-[509px]:[&_label]:w-24":"min-h-36")} style={item?{backgroundColor:"#ebe4da"}:undefined}><canvas ref={canvas} className="h-auto max-h-[40dvh] w-full object-contain" aria-label="Trim preview"
              style={canBend?{touchAction:"none",cursor:belt?"ns-resize":"ew-resize"}:undefined}
              onPointerDown={event=>{
                if(!canBend||busy||event.button!==0||!event.isPrimary)return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current={pointer:event.pointerId,x:event.clientX,y:event.clientY,
                  scale:Math.max(44,(belt?event.currentTarget.clientHeight:event.currentTarget.clientWidth)/2),
                  value:lacing?laceBend:arc/sweepLimit};
              }}
              onPointerMove={dragCurve} onPointerCancel={event=>{
                const start=drag.current;
                if(start?.pointer===event.pointerId){
                  if(lacing)setLaceBend(start.value);
                  else setSweep(Math.round(start.value*sweepLimit));
                  drag.current=null;
                }
              }} onLostPointerCapture={()=>{drag.current=null;}}/>
            {canBend&&<label className="w-full min-w-0 text-center text-xs">
              {belt?"Drag up or down":"Drag left or right"}
              <input type="range" aria-label="Curve handle" disabled={busy} className="block h-11 w-full min-w-0 touch-pan-y accent-action"
                min={lacing?-100:-sweepLimit} max={lacing?100:sweepLimit} value={lacing?Math.round(laceBend*100):arc}
                onChange={e=>lacing?setLaceBend(+e.target.value/100):setSweep(+e.target.value)}/>
            </label>}
          </div>
          <fieldset disabled={busy} className="min-w-0 space-y-3 text-sm">
            {ruffle&&<>
              <label className="block">Width - {ruffleSize} px
                <input aria-label="Width" className="block h-11 w-full" type="range" min="3" max="100" value={ruffleSize} onChange={e=>setRuffleSize(+e.target.value)}/>
              </label>
              <label className="block">Density - {Math.round(100/density)}%
                <input aria-label="Density" className="block h-11 w-full" type="range" min="34" max="180" value={Math.round(100/density)} onChange={e=>setDensity(100/+e.target.value)}/>
              </label>
              <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={ruffleReverse} onChange={e=>setRuffleReverse(e.target.checked)}/>Reverse direction</label>
              {edgeRuffle&&edges.length>0&&<label className="block">Garment edge
                <select aria-label="Garment edge" className={control+" mt-1 min-h-11 w-full max-w-full bg-surface"} value={edgeIndex} onChange={e=>setEdgeIndex(Number(e.target.value))}>
                  {edges.map((item,i)=><option key={i} value={i}>{item.label}</option>)}
                </select>
              </label>}
              {edgeRuffle&&!outline?.points&&<p role="status">{outline?.error||"Select an unlocked garment template with an outline first. For photos, choose Freehand."}</p>}
              <RuffleControls allowEdge={!!onStudPath&&!saved} key={style.id} fabrics={fabrics} onAddFabric={onAddFabric} setBusy={setBusy} setError={setError} message={print.message} id={style.id} options={folds} straight onChange={setFolds} freehand={!!onStudPath&&!saved}/>
            </>}
            {kind!=="Ruffle" && styles[kind] && <label className="block">Style
              <select aria-label="Accessory style" className={control+" mt-1 w-full bg-surface"} value={style?.id || ""}
                onChange={e=>selectStyle(styles[kind].find(item=>item.id===e.target.value) || null)}>
                {kind!=="Stitch" && (!saved||kind==="Button") && <option value="">Classic {kind.toLowerCase()}</option>}
                {styles[kind].map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>}
            {kind==="Stud"?<>
              <label className="block">Metal finish
                <select aria-label="Metal finish" className={control+" mt-1 w-full bg-surface"} value={finishName}
                  onChange={e=>setFinish(studFinishes.find(([name])=>name===e.target.value))}>
                  {studFinishes.map(([name])=><option key={name}>{name}</option>)}
                </select>
              </label>
              <label className="flex items-center justify-between gap-1">Metal colour
                <input type="color" value={surface} className="size-11 shrink-0" onChange={e=>{
                  setCustomMetal(e.target.value);
                  setFinish(studFinishes.find(([name])=>name==="Custom"));
                }}/>
              </label>
              {(stud.family==="Crystal"||["tinted","framed","halo"].includes(stud.id))&&
                <label className="flex items-center justify-between gap-1">{stud.id==="tinted"?"Pearl":"Stone"} colour
                  <input type="color" className="size-11 shrink-0" value={inset} onChange={e=>setStone(e.target.value)}/>
                </label>}
              {pathMode?<><label className="block">Stud size · {pathSize} px
                <input aria-label="Stud size" type="range" min="3" max="100" value={pathSize} className="block h-11 w-full" onChange={e=>setPathSize(+e.target.value)}/>
              </label>
              <label className="block">Spacing · {Math.round(pathSpacing*100)}%
                <input aria-label="Stud spacing" type="range" min=".55" max="3" step=".05" value={pathSpacing} className="block h-11 w-full" onChange={e=>setPathSpacing(+e.target.value)}/>
              </label></>:<label className="block">Stud size · {Math.round(studSize/42*100)}%
                <input aria-label="Stud size" type="range" className="block h-11 w-full" min="18" max="54" value={studSize} onChange={e=>setStudSize(+e.target.value)}/>
              </label>}
            </>:<label className="flex items-center justify-between">Colour<input type="color" value={individual?colors[which-1]||colour:colour} className="h-11" onChange={e=>{const value=e.target.value;if(individual)setColors(Array.from({length:count},(_,i)=>i===which-1?value:colors[i]||null));else {setColour(value);if(kind==="Button")setColors([]);}}}/></label>}
            {item && <>
              <label className="flex items-center justify-between">Accent<input type="color" className="h-10" value={accent} onChange={e=>setAccent(e.target.value)}/></label>
              <button type="button" aria-pressed={mirror} className={control+" w-full min-h-11 aria-pressed:bg-action aria-pressed:text-on-action"} onClick={()=>setMirror(!mirror)}>Mirror</button>
            </>}
            {lacing&&<>
              <label className="flex items-center justify-between gap-1">Hardware colour
                <input type="color" className="size-11 shrink-0" value={hardware} onChange={e=>setHardware(e.target.value)}/>
              </label>
              {[
                ["Length",count,setCount,2,14,1],
                [belt?"Belt width":"Cord thickness",weight,setWeight,.5,2,.05],
                [belt?"Detail spacing":eyeletRows(style.id)?"Eyelet spacing":"Cord separation",density,setDensity,.55,3,.05],
                ["Bend",laceBend,setLaceBend,-1,1,.05],
              ].map(([title,value,set,min,max,step])=><label key={title} className="block">
                {title} · {step===1?value:Math.round(value*100)+"%"}
                <input type="range" aria-label={title} min={min} max={max} step={step} value={value}
                  className="block h-11 w-full touch-pan-y" onChange={e=>set(+e.target.value)}/>
              </label>)}
              <button type="button" className={control+" w-full"} onClick={()=>setLaceBend(0)}>Straighten</button>
              {!saved&&<p className="text-xs text-muted">{belt?"Place across the waist or draw from one side to the other.":"Draw along a path from the first eyelets to the ends."}</p>}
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
            {style && !lacing && !ruffle && kind!=="Button" && !["zip-hidden","zip-sealed"].includes(style.id) && <label className="block">Spacing
              <input type="range" className="block h-9 w-full" min=".55" max="3" step=".05" value={density} onChange={e=>setDensity(+e.target.value)}/>
            </label>}
            {kind==="Button"&&!item&&<>
              <label className="block">Button size {diameter}<input type="range" className="block h-11 w-full" min="30" max="76" value={diameter} onChange={e=>setDiameter(+e.target.value)}/></label>
              {(!style||["btn-wood","btn-heart","btn-square","btn-oval","btn-flower","btn-toggle"].includes(style.id))&&
                <label className="flex items-center justify-between">Thread colour<input className="size-11" type="color" value={thread} onChange={e=>setThread(e.target.value)}/></label>}
              {(!style||style.id.startsWith("btn-")&&!["btn-pearl","btn-cloth"].includes(style.id))&&<>
                <label className="flex items-center justify-between">Border colour<input className="size-11" type="color" value={rim||colour} onChange={e=>setRim(e.target.value)}/></label>
                <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={metallic} onChange={e=>setMetallic(e.target.checked)}/>Metallic border</label>
              </>}
              {count>1&&<label className="block">Apply colour to<select aria-label="Button colour target" className={control+" block w-full bg-surface"} value={individual?which:0} onChange={e=>setWhich(+e.target.value)}>
                <option value="0">Entire row</option>{Array.from({length:count},(_,i)=><option key={i} value={i+1}>Button {i+1}</option>)}
              </select></label>}
            </>}
            {kind==="Button" && !style && <label className="flex justify-between">Holes<select className={control+" bg-surface"} value={holes} onChange={e=>setHoles(+e.target.value)}><option>2</option><option>4</option></select></label>}
            {!item && !lacing && !drawRuffle && !pathMode && !(kind==="Stud"&&mode==="single") && <><label className="block">{["Zipper","Stitch","Ruffle"].includes(kind)?"Length":"Count"} · {fixedCount}<input className="block h-11 w-full" type="range" min={kind==="Stud"&&(circle||mode==="curve")?3:["Lacing","Chain","Zipper"].includes(kind)?2:1} max={kind==="Chain"?32:14} value={fixedCount} onChange={e=>setCount(+e.target.value)}/></label>
            {kind==="Chain" ? <label className="block">Curve<input className="block h-9 w-full" type="range" min={-count*7} max={count*7} value={Math.max(-count*7,Math.min(count*7,bend))} onChange={e=>setBend(+e.target.value)}/></label> :
              fixedCount>1 && !["Zipper","Stitch","Ruffle"].includes(kind) && <label className="block">Spacing {kind==="Stud"&&spacing}<input aria-label={kind==="Stud"?"Stud spacing":"Spacing"} className="block h-11 w-full" type="range" min="72" max="144" value={spacing} onChange={e=>setSpacing(+e.target.value)}/></label>}
          </>}
          </fieldset>
        </div>
        {!saved&&kind==="Stud"&&onBrushes&&<button type="button" disabled={busy} className={control+" mt-3 w-full bg-subtle"}
          onClick={()=>onBrushes(pathMode?brush:{...brush,size:Math.round(studSize*22/42),
            spacing:Math.max(.55,Math.min(3,Math.round(spacing/studSize/brush.pitch*20)/20)),straight:mode==="straight"})}>Open Fashion brushes</button>}
        {!saved&&!item && !edgeRuffle && kind!=="Stud" && onBrushes && <button type="button" disabled={busy} onClick={()=>onBrushes(style ? {
            ...style, color:colour, hardware, slider, weight, spacing:density,
            ...(ruffle&&{size:ruffleSize,reverse:ruffleReverse,straight:folds.path==="straight",ruffle:folds,opacity:initialKind==="Ruffle"?initial.opacity??1:1}),
            ...(lacing&&initial?.id===style.id&&{size:initial.size,opacity:initial.opacity,reverse:initial.reverse,straight:initial.straight}),
          } : null)}
          className="mt-3 min-h-11 w-full rounded-lg bg-subtle text-sm font-semibold text-action">Draw along a path · Fashion brushes</button>}
      </div>
      {error && <p className="px-3 text-sm text-red-600" role="alert">{error}</p>}
      {initial?.boundary&&!placing&&<p className="px-3 text-xs">Choose a fixed canvas placement to clip this accessory.</p>}
      {previewable&&!initial?.boundary&&<button type="button" className={control+" shrink-0"} disabled={busy} onClick={()=>{
        try{setScene(scene?null:getOutfit());}catch(e){setError(e.message);}
      }}>{placing?"Exit preview":"Preview on design"}</button>}
      <button type="button" className={control+" m-2 shrink-0 bg-action text-on-action"} disabled={busy||!ready||!!initial?.boundary&&!placing} data-guide="trim-place" onClick={insert}>{busy?"Preparing…":placing?"Apply placement":edgeRuffle?"Apply along edge":drawRuffle?"Use ruffle brush":pathMode?(mode==="freehand"?"Use stud brush":"Apply along outline"):editing||saved&&!reuse?"Apply changes":region && item?"Place in 3D":region?"Add to garment":"Place on canvas"}</button>
      </>}
    </section>
  </div>;
}
