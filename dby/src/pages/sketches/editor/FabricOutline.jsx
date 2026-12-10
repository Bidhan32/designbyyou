import { fabricColor } from "./garmentColors";
import { perimeterPoint, insideRegion, divideRegion, panelRegions } from "./panelRegions";
import FlatOutline from "./FlatOutline";
import { useThree } from "@react-three/fiber";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, BufferGeometry, DoubleSide, Float32BufferAttribute, TextureLoader, SRGBColorSpace, Mesh, Raycaster, Vector2, Vector3 } from "three";
import { Html, Line } from "@react-three/drei";
import { interpolatePin, outlinePins, panelPins, nearbyFaces, transformPanel, curveHandle, anchorPatch } from "./fabricPanel.js";
import { measuredEdges, panelUV } from "./panelDrafting";
import { pinAtHit, pinPosition } from "./mannequinSurface.js";

const viewportCenter = (_object, _camera, size) => [size.width / 2, size.height / 2];

export function FabricOutline({mesh,neutral,sample,seam,selected,editing,anchor,onPick,onDeletePoint,onClose,onSelect,onTransform,panelMove,paint,previewImage,flat,onInsert,dimensions,showHandles,regionTool,onRegionChange,fillColor,onHint,validateCuts,browsing,onEdge}) {
  const [draft,setDraft]=useState(null);
  const drag=useRef(null);
  const pickable=useRef(false);
  pickable.current=Boolean(browsing || regionTool || paint || (editing && (!selected || panelMove || anchor===null)));
  const panelRaycast=useMemo(()=>function(ray,hits){
    if(pickable.current)Mesh.prototype.raycast.call(this,ray,hits);
  },[]);
  const {camera,gl}=useThree();
  const raycaster=useMemo(()=>new Raycaster(),[]);
  const shown=draft?{...seam,...draft}:seam;
  const pins=useMemo(()=>outlinePins(neutral,shown),[neutral,shown.anchors,shown.closed,shown.tool,shown.segments,shown.bends,shown.handles]);
  const surface=useMemo(()=>shown.closed?panelPins(neutral,pins):[],[neutral,pins,shown.closed]);
  const clearance=(shown.clearance??1.5)/100;
  const path=useMemo(()=>pins.map(p=>sample(p,clearance)),[sample,pins,clearance]);
  const edges=useMemo(()=>measuredEdges(pins,path,shown.anchors),[pins,path,shown.anchors]);
  const layout=useMemo(()=>{
    const coords=panelUV(surface.map(pin=>pinPosition(neutral,pin,false)),pins.map(pin=>pinPosition(neutral,pin,false)));
    const offset=surface.length*2;
    const boundary=pins.slice(0,-1).map((_,i)=>coords.slice(offset+i*2,offset+i*2+2));
    return {uv:coords.slice(0,offset),boundary};
  },[neutral,surface,pins]);
  const uv=layout.uv;
  const regions=useMemo(()=>surface.length?panelRegions(layout.boundary,shown.cuts):new Map(),[surface,layout,shown.cuts]);
  useLayoutEffect(()=>{
    if(!selected || !validateCuts)return;
    validateCuts.current=cuts=>panelRegions(layout.boundary,cuts).size===cuts.length+1;
    return ()=>{validateCuts.current=null;};
  },[layout,selected,validateCuts]);
  const [start,setStart]=useState(null),[hover,setHover]=useState(null);
  useEffect(()=>{setStart(null);setHover(null);},[regionTool,selected,shown.cuts,shown.anchors]);
  const regionMap=useMemo(()=>{
    if(!surface.length || (!shown.cuts?.length && !shown.fills && !regionTool))return null;
    const canvas=document.createElement("canvas");canvas.width=canvas.height=1024;
    const ctx=canvas.getContext("2d");ctx.scale(1024,1024);ctx.translate(0,1);ctx.scale(1,-1);
    ctx.fillStyle=shown.color;ctx.fillRect(0,0,1,1);
    for(const [name,poly] of regions){

      ctx.beginPath();poly.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();
      ctx.fillStyle=fabricColor(shown,name);ctx.fill();
      if(regionTool){ctx.strokeStyle="#385250";ctx.lineWidth=.002;ctx.stroke();}
      if(hover===name && regionTool==="fill"){ctx.fillStyle=fillColor;ctx.globalAlpha=.55;ctx.fill();ctx.globalAlpha=1;}
    }
    if(start){ctx.beginPath();ctx.arc(...start.point,.012,0,Math.PI*2);ctx.fillStyle="#ffc452";ctx.fill();}
    const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;return map;
  },[surface,shown.cuts,shown.fills,shown.color,regions,regionTool,hover,fillColor,start]);
  useEffect(()=>()=>regionMap?.dispose(),[regionMap]);
  function pickRegion(e){
    if(!e.uv || e.button!==0 || e.delta>5)return;
    e.stopPropagation();
    const point=e.uv.toArray();
    const entry=[...regions].find(([,poly])=>insideRegion(poly,point));
    if(regionTool==="fill"){
      if(entry){
        onSelect(entry[0]);
        onRegionChange({fills:{...shown.fills,[entry[0]]:fillColor}},"Fill fabric region");
      }
      return;
    }
    const choices=start?[[start.region,regions.get(start.region)]]:entry?[entry]:[...regions];
    const picks=choices.filter(([,poly])=>poly).map(([region,poly])=>({region,...perimeterPoint(poly,point,true)})).sort((a,b)=>a.delta-b.delta);
    const pick=picks[0];
    if(!pick || pick.delta>.055){onHint("Tap near the edge of the region to snap the divider to it.");return;}
    if(!start){setStart(pick);onHint("Tap another edge of the same region to finish the split.");return;}
    const cut={region:start.region,from:start.fraction,to:pick.fraction,bend:0};
    if(!divideRegion(regions.get(start.region),cut)){onHint("Choose an endpoint that takes the divider through the fabric.");return;}
    onRegionChange({cuts:[...(shown.cuts||[]),cut]},"Split fabric panel");setStart(null);
  }
  const [texture,setTexture]=useState(null);
  const invalidate=useThree(state=>state.invalidate);
  const image=previewImage || seam.artwork;
  useEffect(()=>{
    setTexture(null);
    if(!image)return;
    let live=true;
    const map=new TextureLoader().load(image,()=>{
      if(live){map.colorSpace=SRGBColorSpace;setTexture(map);invalidate();}
    });
    return ()=>{live=false;map.dispose();};
  },[image,invalidate]);
  const geometry=useMemo(()=>{
    if(!surface.length)return null;
    const g=new BufferGeometry();
    const positions=new Float32Array(surface.length*3), normals=new Float32Array(positions.length);
    const normal=new Vector3();
    surface.forEach((pin,i)=>{
      sample(pin,clearance,normal).toArray(positions,i*3);
      normal.toArray(normals,i*3);
    });
    g.setAttribute("position",new Float32BufferAttribute(positions,3));
    g.setAttribute("normal",new Float32BufferAttribute(normals,3));
    g.setAttribute("uv",new Float32BufferAttribute(uv,2));
    return g;
  },[surface,clearance,sample,uv]);
  useEffect(()=>()=>geometry?.dispose(),[geometry]);
  function move(event){
    const d=drag.current;
    if(!d || event.pointerId!==d.pointer)return;

    const rect=gl.domElement.getBoundingClientRect();
    const pointer=new Vector2(d.origin.x+2*(event.clientX-d.x)/rect.width,d.origin.y-2*(event.clientY-d.y)/rect.height);
    raycaster.setFromCamera(pointer,camera);
    const near=nearbyFaces(neutral,d.pin[0],10);
    const hit=raycaster.intersectObject(mesh,false).find(h=>near.has(h.faceIndex));
    if(!hit)return;
    const pin=pinAtHit(mesh,hit.faceIndex,hit.point);
    if(!pin || Math.hypot(event.clientX-d.x,event.clientY-d.y)<2)return;
    d.pin=pin;d.moved=true;
    if(d.panel){
      const displacement=pinPosition(neutral,pin,false).sub(pinPosition(neutral,d.start,false));
      d.patch=transformPanel(neutral,seam,d.start,displacement);
      setDraft(d.patch);
      return;
    }
    setDraft(anchorPatch(neutral,seam,d.i,pin,d.tangent));
  }
  useEffect(()=>()=>drag.current?.cleanup?.(),[]);
  function startDrag(e,i,pin,tangent,panel=false){
    if(e.button!==0 || drag.current)return;
    e.stopPropagation();
    if(!editing){
      if(i===0 && !seam.closed && seam.anchors.length>=3)onClose();
      return;
    }
    if(onDeletePoint && !tangent && !panel){onDeletePoint(i);return;}
    const target=gl.domElement, pointer=e.pointerId;
    const d={pointer,i,pin,tangent,panel,start:pin,origin:sample(pin,0).project(camera),x:e.clientX,y:e.clientY,moved:false};
    function finish(event){
      if(event.pointerId!==pointer)return;
      if(event.type==="pointerup"){
        move(event);
        if(d.panel && d.patch)onTransform(d.patch);
        else if(d.moved)onTransform(anchorPatch(neutral,seam,i,d.pin,tangent));
      }
      d.cleanup();
      drag.current=null;
      setDraft(null);
    }
    d.cleanup=()=>{
      window.removeEventListener("pointermove",move,true);
      for(const type of ["pointerup","pointercancel"])window.removeEventListener(type,finish,true);
      if(target.hasPointerCapture(pointer))target.releasePointerCapture(pointer);
    };
    drag.current=d;
    target.setPointerCapture(pointer);
    window.addEventListener("pointermove",move,true);
    for(const type of ["pointerup","pointercancel"])window.addEventListener(type,finish,true);
    if(!panel)onPick(i);
  }
  const painting=useRef(null);
  useEffect(()=>()=>painting.current?.(),[]);
  function startPainting(event){
    if(!event.uv || event.button!==0 || painting.current)return;
    event.stopPropagation();
    const panel=event.object, pointer=event.pointerId, canvas=gl.domElement;
    const last=event.uv.clone(), position=new Vector2();
    function track(input){
      if(input.pointerId!==pointer)return;
      const rect=canvas.getBoundingClientRect();
      position.set(2*(input.clientX-rect.left)/rect.width-1,1-2*(input.clientY-rect.top)/rect.height);
      raycaster.setFromCamera(position,camera);
      const hit=raycaster.intersectObject(panel,false)[0];
      if(hit?.uv)last.copy(hit.uv);
      if(hit || input.type!=="pointermove")paint(input.type,last,input);
      if(input.type!=="pointermove")finish();
    }
    function finish(){
      for(const type of ["pointermove","pointerup","pointercancel"])canvas.removeEventListener(type,track);
      if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
      painting.current=null;
    }
    painting.current=finish;
    canvas.setPointerCapture(pointer);
    for(const type of ["pointermove","pointerup","pointercancel"])canvas.addEventListener(type,track);
    paint("pointerdown",last,event.nativeEvent);
  }
  const tangent=editing && anchor!=null && anchor<shown.anchors.length && curveHandle(neutral,shown,anchor);
  const controls=shown.anchors.map((pin,i)=>({pin,i,tangent:false}));
  if(tangent)controls.push({pin:tangent,i:anchor,tangent:true});
  return <>
    {flat && editing && selected && <Html fullscreen calculatePosition={viewportCenter} style={{pointerEvents:"none"}} zIndexRange={[6,5]}><div className="absolute bottom-2 right-2">
      <FlatOutline path={path} edges={edges} seam={shown} mesh={mesh} neutral={neutral} sample={sample} anchor={anchor} onPick={onPick} handle={tangent} onMove={(i,p,t)=>onTransform(anchorPatch(neutral,seam,i,p,t))}
        onPreview={(i,pin,tangent)=>setDraft(i===null?null:anchorPatch(neutral,seam,i,pin,tangent))}/>
    </div></Html>}
    {shown.closed && selected && showHandles && !geometry && <Html center position={path[0]}><span role="status" className="block w-48 rounded bg-surface p-2 text-xs text-ink">Adjust crossing edges or split this outline into front and back panels to fill it.</span></Html>}
    {geometry && <mesh geometry={geometry} raycast={panelRaycast} onPointerDown={e=>{
      if(regionTool){e.stopPropagation();return;}
      if(paint){startPainting(e);return;}
      if(!editing || !selected || !panelMove || !surface[e.faceIndex*3])return;
      startDrag(e,null,surface[e.faceIndex*3],false,true);
    }} onPointerOut={()=>setHover(null)} onPointerMove={e=>{if(regionTool==="fill" && e.uv)setHover([...regions].find(([,poly])=>insideRegion(poly,e.uv.toArray()))?.[0]??null);}} onClick={e=>{if(regionTool){pickRegion(e);return;}if(e.button===0 && (!e.delta || e.delta<5)){e.stopPropagation();const target=e.uv && [...regions].find(([,poly])=>insideRegion(poly,e.uv.toArray()));onSelect(target?.[0]);}}}><meshStandardMaterial map={regionMap} color={regionMap?"#ffffff":seam.color||"#508498"} side={DoubleSide} roughness={.85}/>{texture && <mesh geometry={geometry} raycast={()=>null}><meshStandardMaterial map={texture} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} side={DoubleSide}/></mesh>}</mesh>}
    {path.length>1 && <Line points={path} color={seam.closed?seam.color||"#508498":"#ad3766"} lineWidth={2} raycast={()=>null}/>}
    {selected && showHandles && path.length>1 && <group userData={{sketchGuide:true}}><Line points={path} color="#f3ab35" lineWidth={2.5} raycast={()=>null}/></group>}
    {selected && showHandles && dimensions && edges.map(({midpoint,cm},i)=><Html key={i} center position={midpoint} style={{pointerEvents:"none"}} occlude zIndexRange={[4,0]}>
      <span className="whitespace-nowrap rounded bg-surface/90 px-1 text-[10px] tabular-nums text-ink">{cm.toFixed(2)} cm</span></Html>)}
    {(browsing || (editing && !paint && !onDeletePoint && !panelMove) || regionTool==="split") && path.length>1 &&
      <Line points={path} lineWidth={12} transparent opacity={0} depthWrite={false}
        onClick={e=>{
          if(e.button!==0 || e.delta>4)return;
          e.stopPropagation();

          const k=e.faceIndex;
          const i=edges.findIndex(edge=>k>=edge.start && k<edge.end);
          if(i<0 || !e.pointOnLine)return;
          const distance=path[k].distanceTo(path[k+1]);
          if(!distance)return;
          const fraction=Math.min(1,path[k].distanceTo(e.pointOnLine)/distance);
          if(regionTool==="split"){
            const p=layout.boundary[k],q=layout.boundary[(k+1)%layout.boundary.length];
            pickRegion({...e,uv:new Vector2(...p).lerp(new Vector2(...q),fraction)});
            return;
          }
          const pin=interpolatePin(neutral,pins[k],pins[k+1],fraction);
          if(browsing || !selected){onEdge(i,pin);return;}
          onInsert(i,pin);
        }}/>}
    {selected && showHandles && !paint && <group userData={{sketchGuide:true}}>{tangent && <Line points={[sample(shown.anchors[anchor],clearance),sample(tangent,clearance)]} color="#d49718" lineWidth={2} raycast={()=>null}/>}
      {controls.map(({pin,i,tangent})=><mesh key={(tangent?"handle":"anchor")+i} position={sample(pin,clearance)}
      onPointerDown={e=>startDrag(e,i,pin,tangent)} onClick={e=>e.stopPropagation()}>
      <sphereGeometry args={[.009,10,8]}/><meshBasicMaterial color={tangent?"#e3ae36":i===0?"#00796a":"#e44e82"}/>
    </mesh>)}</group>}
  </>;
}

export function CaptureView({captureRef}) {
  const {gl,scene,camera}=useThree();
  useLayoutEffect(()=>{
    if(!captureRef)return;
    captureRef.current=(maxSide,options={})=>{
      const guides=[];
      scene.traverse(obj=>{if(obj.visible && (obj.userData.sketchGuide || (options.garmentOnly && obj.userData.sketchMannequin))){guides.push(obj);obj.visible=false;}});
      try{
        gl.render(scene,camera);
        const src=gl.domElement;
        const ratio=Math.min(1,(maxSide||Infinity)/Math.max(src.width,src.height));
        const canvas=document.createElement("canvas");
        canvas.width=Math.max(1,Math.round(src.width*ratio));canvas.height=Math.max(1,Math.round(src.height*ratio));
        canvas.getContext("2d").drawImage(src,0,0,canvas.width,canvas.height);
        return canvas.toDataURL("image/png");
      }finally{guides.forEach(obj=>{obj.visible=true;});gl.render(scene,camera);}
    };
    return ()=>{captureRef.current=null;};
  },[captureRef,gl,scene,camera]);
  return null;
}

