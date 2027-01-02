import React,{useEffect,useRef,useState} from "react";
import {useFashionEditorStore as store} from "../useFashionEditorStore";

export function pickTargets(stage,point,touch,state){
  const layers=new Set(state.layers.filter(l=>!l.locked&&l.visible!==false).map(l=>l.id));
  const clipped=new Set(state.layers.filter(l=>l.clipTo).map(l=>l.id));
  const direct=stage.getIntersection(point);
  const hits=[],near=[];
  for(const node of stage.find(n=>Object.hasOwn(state.objects,n.id())).reverse()){
    const item=state.objects[node.id()];
    if(!item||item.locked||item.visible===false||!layers.has(item.layerId)||!node.isVisible())continue;
    const exact=node===direct||Boolean(direct&&node.isAncestorOf?.(direct));
    if(!exact&&clipped.has(item.layerId))continue;
    const r=node.getClientRect();
    const dx=Math.abs(point.x-r.x-r.width/2),dy=Math.abs(point.y-r.y-r.height/2);
    if(dx<=r.width/2&&dy<=r.height/2){
      if(exact||item.type==="image"||item.type==="text"||
        node.getAllIntersections?.(point).length)hits.push(item);
    }else if(["image","shape","text"].includes(item.type)&&dx<=Math.max(r.width/2,touch?22:9)&&dy<=Math.max(r.height/2,touch?22:9)){
      near.push(item);
    }
  }
  return [...near,...hits];
}

function choose(item){
  const state=store.getState();
  if(state.objects[item.id]!==item||!state.layers.some(l=>l.id===item.layerId&&!l.locked&&l.visible!==false))return;
  if(state.activeLayerId!==item.layerId)state.setActiveLayer(item.layerId);
  state.selectObjects([item.id]);
}

export default function CanvasPicking({stageRef,snap,edit}){
  const [choices,setChoices]=useState(null);
  const latest=useRef(edit);
  latest.current=edit;
  const lines=useRef(null);
  useEffect(()=>{
    const stage=stageRef.current;
    if(!stage?.container)return;
    const host=stage.container();
    let press,last,timer,frame;
    const clear=()=>{clearTimeout(timer);press=null;};
    function down(e){
      setChoices(null);
      clear();
      cancelAnimationFrame(frame);
      if(!e.isPrimary||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
      const rect=host.querySelector(".konvajs-content")?.getBoundingClientRect();
      if(!rect?.width||!rect.height)return;
      const point={x:(e.clientX-rect.left)*stage.width()/rect.width,y:(e.clientY-rect.top)*stage.height()/rect.height};
      const hit=stage.getIntersection(point);
      if(hit?.findAncestor("Transformer",true))return;
      press={point,x:e.clientX,y:e.clientY,id:e.pointerId,touch:e.pointerType!=="mouse"};
      timer=setTimeout(()=>{
        const list=pickTargets(stage,point,press.touch,store.getState());
        if(list.length>1){setChoices(list);clear();last=null;}
      },500);
    }
    function move(e){
      if(press&&(press.id!==e.pointerId||Math.hypot(press.x-e.clientX,press.y-e.clientY)>7))clear();

    }
    function up(e){
      move(e);
      if(!press)return;
      const tap=press;
      clear();
      const state=store.getState();
      const list=pickTargets(stage,tap.point,tap.touch,state);
      if(!list.length||state.selectedObjectIds.length>1){last=null;return;}
      const now=Date.now();
      const repeat=last&&now-last.time<850&&Math.hypot(last.x-tap.x,last.y-tap.y)<12;
      const index=repeat?(list.findIndex(o=>o.id===last.id)+1)%list.length:0;
      const id=list[index].id;
      const open=repeat&&now-last.time<340&&last.id===id&&list[index].type!=="text";
      last=open?null:{...tap,time:now,id};
      frame=requestAnimationFrame(()=>{
        const live=store.getState();
        if(live.objects[id]!==list[index]||live.selectedObjectIds.length>1)return;
        if(live.selectedObjectIds[0]!==id)choose(list[index]);
        else if(open)latest.current();
      });
    }
    const hide=()=>{if(lines.current)lines.current.hidden=true;};
    function drag({target,evt}){
      clear();hide();
      const state=store.getState();
      if(!snap||evt?.altKey||state.selectedObjectIds.length!==1||target.id()!==state.selectedObjectIds[0])return;
      const art=stage.findOne(".fashion-editor-artwork-group");
      if(!art||!lines.current)return;
      const p=art.getAbsoluteTransform().point({x:state.document.width/2,y:state.document.height/2});
      const rect=target.getClientRect();
      const pos=target.absolutePosition();
      let aligned=false;
      for(const axis of ["x","y"]){
        const d=p[axis]-rect[axis]-rect[axis==="x"?"width":"height"]/2;
        const line=lines.current.children[axis==="x"?0:1];
        line.hidden=Math.abs(d)>5;
        if(!line.hidden){
          aligned=true;
          pos[axis]+=d;
          line.style[axis==="x"?"left":"top"]=p[axis]+"px";
        }
      }
      if(aligned){target.absolutePosition(pos);lines.current.hidden=false;}
    }
    stage.on("dragmove.smartPick",drag);
    stage.on("dragend.smartPick",hide);
    host.addEventListener("pointerdown",down,true);
    window.addEventListener("pointermove",move,true);
    window.addEventListener("pointerup",up,true);
    window.addEventListener("pointercancel",clear,true);
    return ()=>{
      clear();cancelAnimationFrame(frame);stage.off(".smartPick");
      host.removeEventListener("pointerdown",down,true);
      window.removeEventListener("pointermove",move,true);
      window.removeEventListener("pointerup",up,true);
      window.removeEventListener("pointercancel",clear,true);
    };
  },[stageRef,snap,choices]);
  return <>
    <div ref={lines} hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <i className="absolute inset-y-0 border-l border-action"/><i className="absolute inset-x-0 border-t border-action"/>
    </div>
    {choices&&<div className="absolute inset-0 z-30 grid place-items-center" onClick={()=>setChoices(null)} onKeyDown={e=>{if(e.key==="Escape")setChoices(null);}}>
      <div className="max-h-[80%] max-w-[90%] overflow-y-auto rounded-xl border border-line bg-surface p-3 text-ink shadow-lg">
        <button type="button" autoFocus className="min-h-11 font-semibold">Choose an item &times;</button>
        {choices.map((o,i)=><button type="button" key={o.id} className="block min-h-11 w-full border-t border-line px-2 text-left hover:bg-subtle"
          onClick={()=>choose(o)}>{i+1}. {o.name||o.type}</button>)}
      </div>
    </div>}
  </>;
}
