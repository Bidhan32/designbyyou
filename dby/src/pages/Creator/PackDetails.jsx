import {useId,useRef,useState} from "react";
import {Crosshair,Plus,Trash2} from "lucide-react";
import {limit} from "./useDetails";
import "./PackDetails.css";
const clamp=(v,min=0,max=100)=>Math.min(max,Math.max(min,v));
const pos=(x,y)=>({left:x+"%",top:y+"%"});
const name=(i)=>"Detail "+(i+1);
function pointer(e,box){
  const rect=box.getBoundingClientRect();
  return [clamp((e.clientX-rect.left)*100/rect.width),clamp((e.clientY-rect.top)*100/rect.height)];
}

function Crop({src,pin}){
  // Shift the enlarged original without introducing empty edges, even near corners.
  const shift=v=>clamp(50-v*pin.zoom,100-100*pin.zoom,0);
  const dx=shift(pin.x),dy=shift(pin.y);
  return <span className="pd-crop">
    <img alt="" src={src} style={{transform:"translate("+dx+"%,"+dy+"%) scale("+pin.zoom+")"}}/>
    <i style={pos(dx+pin.x*pin.zoom,dy+pin.y*pin.zoom)}/>
  </span>;
}

export function DetailFigure({src,page,editor}){
  const box=useRef(null);
  const marker=useId();
  const [drag,setDrag]=useState(null);
  const pins=page.pins||[];
  const active=editor?.active;
  function move(e){
    const [x,y]=pointer(e,box.current);
    return drag.badge?{bx:clamp(x,6,94),by:clamp(y,6,94)}:{x,y};
  }
  function handle(i,badge){
    return {
      onPointerDown(e){
        if(!e.isPrimary || e.button!==0 || editor.placing)return;
        e.stopPropagation();
        editor.select(i);
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({i,badge,id:e.pointerId,startX:e.clientX,startY:e.clientY});
      },
      onPointerMove(e){
        if(drag?.id===e.pointerId && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>3)
          setDrag({...drag,patch:move(e)});
      },
      onPointerUp(e){
        if(drag?.id!==e.pointerId)return;
        if(drag.patch)editor.patch(i,move(e));
        setDrag(null);
      },
      onLostPointerCapture(){setDrag(null);},
      onPointerCancel(){setDrag(null);},
      onClick(e){e.stopPropagation();editor.select(i);},
      onKeyDown(e){
        const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
        if(!delta)return;
        e.preventDefault();
        const p=pins[i], [x,y]=delta;
        editor.patch(i,badge?{bx:clamp(p.bx+x,6,94),by:clamp(p.by+y,6,94)}:{x:clamp(p.x+x),y:clamp(p.y+y)});
      }
    };
  }
  const display=pins.map((p,i)=>i===drag?.i?{...p,...drag.patch}:p);
  return <div className="pd-figure">
    <figure>
      <div className="pd-image" ref={box}>
        <img draggable={false} alt={page.view} src={src}/>
        {editor&&<button type="button" className="pd-surface" aria-label="Place detail on garment" onClick={e=>{
          const [x,y]=e.detail===0?[50,50]:pointer(e,box.current);
          if(editor.placing || !pins.length)editor.add(x,y);
          else editor.patch(active,{x,y});
        }}/>}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs><marker id={marker} markerUnits="userSpaceOnUse" markerWidth="4" markerHeight="4" refX="4" refY="2" orient="auto">
            <path d="M0 0 L4 2 L0 4 Z" fill="#035747" stroke="white" strokeWidth=".18"/>
          </marker></defs>
          {display.map(({x,y,bx,by},i)=><g key={i}>
            <line x1={bx} y1={by} x2={x} y2={y} stroke="white" strokeWidth="1.05"/>
            <line x1={bx} y1={by} x2={x} y2={y} stroke="#035747" strokeWidth=".52" markerEnd={"url(#"+marker+")"}/>
          </g>)}
        </svg>
        {display.map((p,i)=>editor?<div key={i}>
          <button type="button" className="pd-handle pd-badge" style={pos(p.bx,p.by)} aria-label={"Move number "+(i+1)}
            aria-pressed={active===i} {...handle(i,true)}><span>{i+1}</span></button>
          {active===i&&!editor.placing&&<button type="button" className="pd-handle pd-target" style={pos(p.x,p.y)} aria-label={"Move target "+(i+1)} {...handle(i,false)}><span/></button>}
        </div>:<span className="pd-number" style={pos(p.bx,p.by)} key={i}>{i+1}</span>)}
      </div>
      <figcaption>{page.view}</figcaption>
    </figure>
    {display.map((pin,i)=><div className="pd-card" key={i}>
      <Crop src={src} pin={pin}/>
      <div><strong>{i+1}. {pin.label.trim()||name(i)}</strong>
        <small>{pin.zoom}× enlargement</small>
        <p>{pin.note}</p></div>
    </div>)}
  </div>;
}

export function DetailControls({page,editor,src}){
  const pins=page.pins||[];
  const {active,select,patch,place,placing,remove}=editor;
  const pin=pins[active];
  return <div className="pd-tools space-y-3">
    <div className="flex flex-wrap gap-2">
      {pins.map((p,i)=><button key={i} type="button" aria-label={"Edit "+name(i)} aria-pressed={!placing&&active===i} onClick={()=>select(i)}>{i+1}</button>)}
      {pins.length>0&&pins.length<limit&&<button type="button" onClick={()=>place(!placing)}><Plus size={16}/>{placing?"Cancel":"Add marker"}</button>}
    </div>
    {(!pin||placing)?<p role="status">Tap the garment to mark a detail, or start in the centre.</p>:
      <><div className="pd-live"><Crop src={src} pin={pin}/></div>
      <label>Component<input placeholder="Zipper, cuff, seam..." maxLength={64} value={pin.label} onChange={e=>patch(active,{label:e.target.value})}/></label>
      <label>Construction instructions<textarea rows={4} maxLength={400} value={pin.note} placeholder="Material, finish, size and placement" onChange={e=>patch(active,{note:e.target.value})}/></label>
      <label>Magnification · {pin.zoom}×<input type="range" min="2" max="8" step=".5" value={pin.zoom} onChange={e=>patch(active,{zoom:Number(e.target.value)})}/></label>
      <button type="button" onClick={remove}><Trash2 size={16}/>Remove marker</button>
      {pins.length===limit&&<p>Add another detail page for more markers.</p>}</>}
    {(!pin||placing)&&<button type="button" onClick={()=>editor.add(50,50)}><Crosshair size={16}/>Place at centre</button>}
  </div>;
}
