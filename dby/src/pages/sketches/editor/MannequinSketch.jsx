import PanelList from "./PanelList";
import { starterNames, panelNames, garmentPanels, fabricColor, replaceFabricColor } from "./garmentColors";
import OutlinePreview from "./OutlinePreview";
import starterOutlines from "./starterOutlines.json";
import { Layers, Shirt, Hand, Orbit, Minus, PenTool, MousePointer2, PersonStanding, Ruler, SlidersHorizontal, Undo2, Redo2, Ellipsis, ArrowLeft, X } from "lucide-react";
import "./MannequinStudio.css";
import React, { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls, useGLTF } from "@react-three/drei";
import { Box3, MOUSE, TOUCH, Mesh, Quaternion, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { useFashionEditorStore } from "../useFashionEditorStore";
import { pinAtHit, pinPosition, seamSamples } from "./mannequinSurface";

import { FabricOutline, CaptureView } from "./FabricOutline";
import { shiftHemPin, reflectPin, fabricSampler, nearbyFaces, outlinePins, transformPanel } from "./fabricPanel";
import { SkirtPreview } from "./SkirtPreview";
import MeasurementControls from "./MeasurementControls";
import { calibrate, fitGeometry, posedRing } from "./mannequinMeasurements";

const empty = { arms: [0,0], seams: [] };
const link = "https://sketchfab.com/3d-models/human-malefemale-basemesh-rigged-96fa14a5a3f0413e98b605e3f65e447c";
const button = "rounded-md border border-line px-2 py-1 text-sm disabled:opacity-40 aria-pressed:bg-action aria-pressed:text-on-action";

function Seam({mesh, neutral, seam, selected, edit, onPick, pose}) {
  const pins=useMemo(()=>seamSamples(neutral,seam.anchors),[neutral,seam.anchors]);
  const points=useMemo(()=>pins.map(pin=>pinPosition(mesh,pin,true,0.0015)),[mesh,pins,pose]);
  const handles=useMemo(()=>seam.anchors.map(pin=>pinPosition(mesh,pin)),[mesh,seam.anchors,pose]);
  return <>
    {points.length>1 && <Line points={points} color={selected?"#b32654":"#51406b"} lineWidth={3} raycast={()=>null}
      polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />}
    {selected && handles.map((position,i)=><mesh key={i} position={position}
      onClick={edit ? e=>{e.stopPropagation();onPick(i);} : undefined} raycast={edit ? Mesh.prototype.raycast : ()=>null}>
      <sphereGeometry args={[0.009,12,8]}/><meshBasicMaterial color="#e44e82"/>
    </mesh>)}
  </>;
}

function Figure({sex, data, mode, selected, onHit, onPick, onDeletePoint, field, onMeasured, hidden, anchor, onClose, penMode, onStroke, onInsert, onSelect, dimensions, guides, panelMove, onTransform, rotateRef, paint, previewImage, flat, neutralRef, composition}) {
  const {scene}=useGLTF("/models/mannequins/"+sex+".glb");
  const {invalidate}=useThree();
  const rig=useMemo(()=>{
    const root=clone(scene);
    root.userData={...root.userData,sketchMannequin:true};
    root.updateMatrixWorld(true);
    let mesh;
    root.traverse(node=>{if(node.isSkinnedMesh && node.material.name==="grey") mesh=node;});
    const bounds=new Box3().setFromObject(mesh,true), center=bounds.getCenter(new Vector3());
    root.position.sub(new Vector3(center.x,bounds.min.y,center.z));
    root.updateMatrixWorld(true);
    const arms=["L","R"].map(side=>{
      const bone=mesh.skeleton.bones.find(b=>b.name.startsWith("DEF-upper_arm"+side+"_"));
      return {bone,neutral:bone.quaternion.clone(),axis:new Vector3(0,0,1).applyQuaternion(bone.parent.getWorldQuaternion(new Quaternion()).invert())};
    });
    const shoulderX=arms.map(({bone})=>mesh.worldToLocal(bone.getWorldPosition(new Vector3())).x);
    mesh.geometry.computeBoundingBox();
    const neutral={geometry:mesh.geometry,leftSign:Math.sign(shoulderX[0]-shoulderX[1]),midX:mesh.geometry.boundingBox.getCenter(new Vector3()).x};
    mesh.geometry=mesh.geometry.clone();
    const calibration=calibrate(mesh.geometry,sex);
    return {root,mesh,arms,neutral,calibration,groundOffset:root.position.y};
  },[scene,sex]);
  useEffect(()=>()=>{rig.mesh.geometry.dispose(); rig.root.traverse(o=>{if(o.isSkinnedMesh)o.skeleton.dispose();});},[rig]);
  useLayoutEffect(()=>{neutralRef.current=rig.neutral;return ()=>{neutralRef.current=null;};},[rig,neutralRef]);
  const [pose,setPose]=useState(0);
  const [guide,setGuide]=useState([]);
  useLayoutEffect(()=>{
    const {heightScale,values}=fitGeometry(rig.mesh.geometry,rig.calibration,data.measurements);
    rig.root.scale.y=heightScale;
    rig.root.position.y=rig.groundOffset*heightScale;
    const base={height:rig.calibration.height};
    for(const level of rig.calibration.levels)base[level.key]=level.base;
    onMeasured({sex,base,values});
  },[rig,data.measurements,sex,onMeasured]);
  const measuring=mode==="Measure";
  useLayoutEffect(()=>{
    rig.arms.forEach(({bone,neutral,axis},i)=>{
      bone.quaternion.setFromAxisAngle(axis,(i===0?1:-1)*(measuring?0:data.arms[i])*Math.PI/180).multiply(neutral);
    });
    rig.root.updateMatrixWorld(true);
    rig.mesh.computeBoundingSphere();
    if(measuring){
      if(field==="height"){
        const bounds=new Box3().setFromObject(rig.mesh,true);
        const x=bounds.max.x+.035;
        setGuide([new Vector3(x-.03,bounds.min.y,0),new Vector3(x,bounds.min.y,0),new Vector3(x,bounds.max.y,0),new Vector3(x-.03,bounds.max.y,0)]);
      }else{
        const points=posedRing(rig.mesh,rig.calibration.levels.find(l=>l.key===field).ring);
        setGuide([...points,points[0]]);
      }
    }else setGuide([]);
    setPose(n=>n+1);
    invalidate();
  },[rig,data.arms,data.measurements,measuring,field,invalidate]);
  useLayoutEffect(()=>{
    const seam=data.seams.find(s=>s.id===selected);
    if(!seam?.closed){rotateRef.current=null;return;}
    rotateRef.current=angle=>onTransform(transformPanel(rig.neutral,seam,seam.anchors[anchor??0],new Vector3(),angle));
    return ()=>{rotateRef.current=null;};
  },[rig,data.seams,selected,anchor,onTransform,rotateRef]);
  const hasFabric=data.seams.some(s=>s.tool);
  const sample=useMemo(()=>hasFabric?fabricSampler(rig.mesh):null,[rig,pose,hasFabric]);
  const [hover,setHover]=useState(null);
  const penStart=useRef(null);
  const current=data.seams.find(seam=>seam.id===selected);
  const drawing=["Line","Pen"].includes(mode) && !hidden;
  const [trace,setTrace]=useState(null);
  const preview=useMemo(()=>{
    if(!drawing || !hover || !current?.tool || current.closed)return [];
    const tail=current.anchors.slice(-2);
    const anchors=[...tail,hover];
    const segments=tail.map((_,i)=>i===tail.length-1?mode.toLowerCase():current.segments?.[current.anchors.length-tail.length+i]??current.tool);
    const pins=outlinePins(rig.neutral,{...current,anchors,segments,handles:current.handles?.slice(-2),bends:current.bends?.slice(-2)});
    return pins.slice(pins.lastIndexOf(current.anchors.at(-1))).map(pin=>sample(pin,current.clearance/100));
  },[drawing,hover,current,rig,sample,mode]);
  const rings=useMemo(()=>guides?rig.calibration.levels.map(level=>{
    const ring=posedRing(rig.mesh,level.ring);
    return [...ring,ring[0]];
  }):[],[guides,rig,pose]);
  function snapped(pin){
    const site=pinPosition(rig.neutral,pin,false);
    const near=nearbyFaces(rig.neutral,pin[0],3);
    if(current?.tool && !current.closed){
      for(const other of [current.anchors[0],current.anchors.at(-1)])
        if(near.has(other[0]) && pinPosition(rig.neutral,other,false).distanceTo(site)<.009)return other;
    }
    for(const seam of data.seams)if(seam.joinGroup===current?.joinGroup && !seam.hidden && seam.id!==selected && seam.tool)
      for(const other of seam.anchors)if(near.has(other[0]) && pinPosition(rig.neutral,other,false).distanceTo(site)<.009)return other;
    return pin;
  }
  return <>
    {drawing && rings.map((ring,i)=><Line key={i} userData={{sketchGuide:true}} points={ring} dashed dashSize={.006} gapSize={.005} color="#746d70" lineWidth={1} raycast={()=>null}/>)}
    {trace?.length>1 && <Line userData={{sketchGuide:true}} points={trace.map(pin=>pinPosition(rig.mesh,pin,true,.015))} color="#bb7731" lineWidth={2} raycast={()=>null}/>}
    {dimensions && preview.length>1 && <Html position={preview[Math.floor(preview.length/2)]} center style={{pointerEvents:"none"}} zIndexRange={[4,0]}><span className="rounded bg-surface px-1 text-xs text-ink">{(100*preview.reduce((n,p,i)=>i?n+p.distanceTo(preview[i-1]):0,0)).toFixed(2)} cm</span></Html>}
    {preview.length>1 && <group userData={{sketchGuide:true}}><Line points={preview} color="#ae7187" lineWidth={1} raycast={()=>null}/></group>}
    <primitive object={rig.root}
      onPointerOut={()=>setHover(null)}
      onPointerCancel={()=>{penStart.current=null;setTrace(null);}}
      onPointerMove={e=>{
        const stroke=penStart.current;
        if(stroke && stroke.free && e.buttons===1 && e.object===rig.mesh && e.pointerId===stroke.pointer){
          const pin=pinAtHit(rig.mesh,e.faceIndex,e.point);
          if(pin && stroke.pins.length<256 && e.point.distanceTo(stroke.last)>.008){
            stroke.pins.push(pin);stroke.last.copy(e.point);setTrace([...stroke.pins]);
          }
        }
        if(drawing && current && !current.closed && e.object===rig.mesh && !e.buttons)setHover(pinAtHit(rig.mesh,e.faceIndex,e.point));}}
      onPointerDown={e=>{if(drawing && e.button===0 && e.object===rig.mesh){
        const pin=pinAtHit(rig.mesh,e.faceIndex,e.point);
        penStart.current=pin && {pin,x:e.clientX,y:e.clientY,pointer:e.pointerId,pins:[pin],last:e.point.clone(),free:mode==="Pen" && penMode==="freeform"};
      }}}
      onPointerUp={e=>{
        const start=penStart.current;penStart.current=null;setTrace(null);
        if(!drawing || !start?.pin || e.object!==rig.mesh || Math.hypot(e.clientX-start.x,e.clientY-start.y)<=5)return;
        const handle=pinAtHit(rig.mesh,e.faceIndex,e.point);
        if(handle){
          if(start.free)onStroke([snapped(start.pin),...start.pins.slice(1),snapped(handle)],"pen");
          else if(mode==="Line")onStroke([snapped(start.pin),snapped(handle)],"line");
          else onHit(snapped(start.pin),handle);
          setHover(null);
        }
      }} visible={!hidden} onClick={e=>{
      if(e.button!==0 || hidden || e.object!==rig.mesh || !["Line","Pen","Edit"].includes(mode) || e.delta>5) return;
      e.stopPropagation();
      const pin=pinAtHit(rig.mesh,e.faceIndex,e.point);
      if(pin){onHit(drawing?snapped(pin):pin);setHover(null);}
    }}/>
    {data.skirt && pose>0 && ["Garment","Rotate","Pose"].includes(mode) && <SkirtPreview rig={rig} settings={data.skirt} revision={pose}/>}
    {measuring && guide.length>1 && <Line userData={{sketchGuide:true}} points={guide} color="#00897b" lineWidth={3} depthTest={false} renderOrder={5} raycast={()=>null}/>}
    {data.seams.filter(seam=>!seam.hidden).map(seam=>seam.tool ? <FabricOutline key={seam.id} seam={seam} mesh={rig.mesh} neutral={rig.neutral} sample={sample}
      regionTool={!seam.locked && (selected===seam.id || composition.tool==="fill")?composition.tool:null} onHint={composition.hint} fillColor={composition.color} onRegionChange={(patch,label)=>composition.change(patch,label,seam)} validateCuts={composition.validate} browsing={!seam.locked && mode==="Rotate" && !hidden} onEdge={(i,pin)=>composition.edge(seam.id,i,pin)}
      anchor={anchor} selected={!seam.locked && selected===seam.id} editing={!seam.locked && mode==="Edit"} showHandles={!hidden && ["Line","Pen","Edit"].includes(mode)} onPick={onPick} onDeletePoint={onDeletePoint} flat={flat} paint={!seam.locked && selected===seam.id?paint:null} previewImage={selected===seam.id?previewImage:null} onClose={onClose} dimensions={dimensions} onInsert={onInsert} onTransform={onTransform} panelMove={panelMove} onSelect={region=>onSelect(seam.id,region)}/> : <Seam key={seam.id} mesh={rig.mesh} neutral={rig.neutral} seam={seam} selected={!seam.locked && selected===seam.id}
      pose={pose} edit={!seam.locked && mode==="Edit"} onPick={onPick}/>)}
  </>;
}

class ViewBoundary extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){return this.state.failed?<p role="alert" className="p-4">The 3D mannequin could not load. Reopen 3D Sketch to retry.</p>:this.props.children;}
}

export default function MannequinSketch({onExit,onProjects,captureRef,onSave,onDownload,onBook,busy,artworkOpen,onArtworkToggle,captureArtwork,drawOnPanel,artTools=[],onArtTool}) {
  const sketch=useFashionEditorStore(s=>s.document.mannequinSketch);
  const save=useFashionEditorStore(s=>s.setMannequinSketch);
  const undo=useFashionEditorStore(s=>s.undo), redo=useFashionEditorStore(s=>s.redo);
  const sex=sketch?.sex || "female", data=sketch?.[sex] || empty;
  const [mode,setMode]=useState("Rotate"), [id,setId]=useState(null), [anchor,setAnchor]=useState(null);
  const [posePreview,setPosePreview]=useState(null);
  const [field,setField]=useState("waist"), [report,setReport]=useState(null);
  const multiTouch=useRef(false);
  const [editAction,setEditAction]=useState("move");
  const rotateRef=useRef(null);
  const [flat,setFlat]=useState(false);
  const [deleteByTap,setDeleteByTap]=useState(false);
  const [panelMove,setPanelMove]=useState(false);
  const [penMode,setPenMode]=useState("curvature");
  const [dimensions,setDimensions]=useState(true), [guides,setGuides]=useState(true);
  const revision=useFashionEditorStore(s=>s.revision);
  const activeTool=useFashionEditorStore(s=>s.activeTool);
  const [previewImage,setPreviewImage]=useState(null);
  const [artError,setArtError]=useState("");
  const [hidden,setHidden]=useState(false);
  const shownArms=posePreview || data.arms;
  const active=data.seams.find(s=>s.id===id && !s.hidden && !s.locked);
  const [panelsOpen,setPanelsOpen]=useState(false);
  function changePanel(panelId,patch,label){
    const source=data.seams.find(panel=>panel.id===panelId);
    if(!source)return;
    const family=source.versionOf || source.id;
    const seams=data.seams.map(panel=>{
      if(panel.id===panelId)return {...panel,...patch};
      if(patch.hidden===false && (panel.versionOf || panel.id)===family && !panel.hidden)return {...panel,hidden:true};
      return panel;
    });
    if(!write({seams},label))return;
    const selected=seams.find(panel=>panel.id===id);
    if(selected && (selected.hidden || selected.locked)){
      compose(null);
      selectFabric(patch.hidden===false && !source.locked?source.id:null,null);
    }
  }
  const neutralRef=useRef(null);
  const [regionTool,setRegionTool]=useState(null),[regionColor,setRegionColor]=useState("#dcb690"),[regionHint,setRegionHint]=useState("");
  const [starterOpen,setStarterOpen]=useState(false);
  const [starter,setStarter]=useState("bodice");
  function addStarter(){
    const garmentId=crypto.randomUUID();
    const panels=starterOutlines[sex][starter].map((points,i)=>({
      id:crypto.randomUUID(),garmentId,...(starter==="bodice"?{hemWeights:[0,0,0,.5,1,1,1,.5],hemCm:0}:{}),name:starterNames[starter]+" · "+panelNames[i],
      anchors:points.map(pin=>[...pin]),closed:true,tool:"line",color:"#508498",clearance:1.5
    }));
    write({seams:[...data.seams,...panels]},"Add "+starterNames[starter]);
    if(artworkOpen)onArtworkToggle();
    chooseMode("Edit");setId(panels[0].id);setSettingsOpen(false);setStarterOpen(false);setDivider(0);
  }
  const [pickedEdge,setPickedEdge]=useState(null),[pickedRegion,setPickedRegion]=useState(null);
  const [recent,setRecent]=useState([]);
  const swatches=[...new Set([...recent,"#1d304a","#f1e5ce","#28282b","#ab5164","#508498"])].slice(0,7);
  function selectFabric(value,region){
    if(mode==="Rotate")chooseMode("Edit");
    setId(value);setAnchor(null);setPickedEdge(null);setPickedRegion(region || null);
  }
  const group=garmentPanels(data.seams,active);
  const garmentClearances=new Set(group.map(panel=>panel.clearance??1.5));
  function changeGarmentClearance(clearance){
    const members=new Set(group.map(panel=>panel.id));
    for(const panel of group)if(panel.peer)members.add(panel.peer);
    const seams=data.seams.map(panel=>members.has(panel.id) && (panel.clearance??1.5)!==clearance
      ? {...panel,clearance} : panel);
    write({seams},"Change garment clearance");
  }
  const [scope,setScope]=useState("selection");
  function applySwatch(color){
    setRecent(old=>[color,...old.filter(c=>c!==color)].slice(0,4));
    if(regionTool==="fill"){setRegionColor(color);return;}
    if(mode==="Edit" && scope==="garment" && group.length){
      const from=fabricColor(active,pickedRegion);
      if(from.toLowerCase()===color.toLowerCase())return;
      const members=new Set(group);
      write({seams:data.seams.map(s=>members.has(s) && !s.locked && !data.seams.some(peer=>peer.id===s.peer && peer.locked)?replaceFabricColor(s,from,color):s)},"Replace matching garment colors");
      return;
    }
    if(pickedRegion && (active.cuts?.length || active.fills))updateActive({fills:{...active.fills,[pickedRegion]:color}},"Color selected region");
    else updateActive({color,...(active.fills?.r?{fills:{...active.fills,r:color}}:{})},"Color selected fabric");
  }
  function inheritRegionColor(){
    if(!pickedRegion || !active?.fills?.[pickedRegion])return;
    const fills={...active.fills};
    delete fills[pickedRegion];
    updateActive({fills},"Restore inherited region color");
  }
  const bodiceGroup=active?.name?.startsWith(starterNames.bodice+" · ")?group:[];
  const [neckSide,setNeckSide]=useState("both");
  const side=bodiceGroup.some(panel=>panel.peer)?"both":neckSide;
  const left=active?.neckLeftCm??0, right=active?.neckRightCm??0;
  const neckValues=side==="both"?[left,right]:[side==="left"?left:right];
  function adjustBodice(step,edge){
    const mesh=neutralRef.current;
    if(!mesh || !bodiceGroup.length)return;
    const garmentId=active.garmentId || crypto.randomUUID();
    const hem=edge==="hem";
    const settings=hem?{hemCm:(active.hemCm||0)+step}:{
      neckLeftCm:left+(side==="right"?0:step),neckRightCm:right+(side==="left"?0:step)
    };
    const scale=(data.measurements?.height || report?.base.height)/report?.base.height || 1;
    const moved=new Map();
    const panels=bodiceGroup.map(s=>{
      const ys=s.anchors.map(pin=>pinPosition(mesh,pin,false).y);
      const max=Math.max(...ys),min=Math.min(...ys);
      const weights=s.hemWeights || ys.map(y=>(max-y)/(max-min||1));
      const displacements=s.anchors.map((pin,i)=>{
        if(hem)return -step*weights[i];
        const x=(pinPosition(mesh,pin,false).x-mesh.midX)*mesh.leftSign;
        // Blend across the centre seam over eight centimetres.
        const leftShare=Math.max(0,Math.min(1,.5+x/.08));
        const share=side==="both"?1:side==="left"?leftShare:1-leftShare;
        return step*(1-weights[i])*share;
      });
      const shift=(pin,i)=>shiftHemPin(mesh,pin,displacements[i]/(100*scale));
      const anchors=s.anchors.map((p,i)=>{
        const key=p.join(",");
        if(!moved.has(key))moved.set(key,shift(p,i));
        return moved.get(key);
      });
      return {...s,anchors,handles:s.handles?.map(shift),garmentId,...settings,hemWeights:weights};
    });
    const replacements=new Map(panels.map(s=>[s.id,s]));
    write({seams:data.seams.map(s=>replacements.get(s.id) || (s.joinGroup ? s : {...s,anchors:s.anchors.map(p=>moved.get(p.join(",")) || p)}))},hem?"Adjust bodice hem":"Adjust bodice neckline");
    setPickedEdge(null);
  }
  const [divider,setDivider]=useState(0);
  const validateCuts=useRef(null);
  function bendDivider(value){
    const index=Math.min(divider,active.cuts.length-1);
    const cuts=active.cuts.map((cut,i)=>i===index?{...cut,bend:value}:cut);
    if(!validateCuts.current?.(cuts)){setRegionHint("The divider must stay inside the fabric.");return;}
    setRegionHint("");updateActive({cuts},"Curve panel divider");
  }
  function compose(tool){
    setRegionHint("");setRegionTool(tool);setFlat(false);setDeleteByTap(false);setPanelMove(false);setAnchor(null);setSettingsOpen(false);
  }
  function mirrored(seam){
    const pin=p=>reflectPin(neutralRef.current,p);
    return {...seam,anchors:seam.anchors.map(pin),handles:seam.handles?.map(pin)};
  }
  function toggleMirror(){
    if(!active || !neutralRef.current)return;
    if(active.peer){
      write({seams:data.seams.map(s=>s.id===active.id || s.id===active.peer?{...s,peer:undefined}:s)},"Unlink mirrored panels");
    }else{
      const other={...mirrored(active),id:crypto.randomUUID(),peer:active.id,versionOf:undefined};
      write({seams:[...data.seams.map(s=>s===active?{...s,peer:other.id}:s),other]},"Mirror fabric panel");
    }
  }
  useEffect(()=>{
    setPreviewImage(null);
    if(!artworkOpen || !active?.closed || !captureArtwork)return;
    const timer=setTimeout(()=>{
      try{setPreviewImage({id:active.id,url:captureArtwork()});}catch{setArtError("Artwork preview unavailable.");}
    },150);
    return ()=>clearTimeout(timer);
  },[artworkOpen,active?.id,active?.closed,revision,captureArtwork]);
  const [lockNotice,setLockNotice]=useState("");
  function write(patch,label){
    if(patch.seams){
      const next=new Map(patch.seams.map(panel=>[panel.id,panel]));
      for(const panel of data.seams){
        if(!panel.locked)continue;
        const changed=next.get(panel.id);
        if(panel===changed)continue;
        if(!changed || Object.keys({...panel,...changed}).some(key=>
          !["locked","hidden"].includes(key) && JSON.stringify(panel[key])!==JSON.stringify(changed[key]))){
          setLockNotice("Unlock "+(panel.displayName || panel.name || "the panel")+" in Panels to make this change.");
          return false;
        }
      }
    }
    setLockNotice("");
    save({...sketch,sex,[sex]:{...data,...patch}},label);
    return true;
  }
  function duplicatePanel(source,name){
    const copy=structuredClone(source);
    for(const key of ["peer","garmentId","hemWeights","hemCm","neckLeftCm","neckRightCm","hidden","locked","name"])delete copy[key];
    copy.id=crypto.randomUUID();
    copy.joinGroup=copy.id;
    copy.versionOf=source.versionOf || source.id;
    const names=new Set(data.seams.map(panel=>panel.displayName || panel.name));
    let index=1;
    do{
      const suffix=index===1?" copy":" copy "+index;
      copy.displayName=name.slice(0,100-suffix.length)+suffix;
      index++;
    }while(names.has(copy.displayName));
    const seams=data.seams.map(panel=>(panel.versionOf || panel.id)===copy.versionOf && !panel.hidden?{...panel,hidden:true}:panel);
    if(write({seams:[...seams,copy]},"Duplicate panel")){
      chooseMode("Edit");
      selectFabric(copy.id,null);
      setDivider(0);
      setScope("selection");
    }
  }
  function updateActive(patch,label){
    if(!active)return;
    const moved=new Map();
    if(patch.anchors?.length===active.anchors.length){
      patch.anchors.forEach((pin,i)=>{
        if(pin!==active.anchors[i])moved.set(active.anchors[i].join(","),pin);
      });
    }
    write({seams:data.seams.map(seam=>{
      if(seam.id===active.id)return {...seam,...patch};
      if(seam.id===active.peer && neutralRef.current){
        const next=mirrored({...active,...patch});
        return {...seam,anchors:next.anchors,hemWeights:next.hemWeights,handles:next.handles,segments:next.segments,bends:next.bends,closed:next.closed,cuts:next.cuts,fills:next.fills,color:next.color,clearance:next.clearance};
      }
      if(seam.joinGroup!==active.joinGroup || !moved.size || !seam.anchors.some(pin=>moved.has(pin.join(","))))return seam;
      return {...seam,anchors:seam.anchors.map(pin=>moved.get(pin.join(","))??pin)};
    })},label);
  }
  function insertPoint(i,pin){
    if(!active)return;
    const insert=(values,value)=>[...values.slice(0,i+1),value,...values.slice(i+1)];
    updateActive({...(active.hemWeights && {hemWeights:insert(active.hemWeights,(active.hemWeights[i]+active.hemWeights[(i+1)%active.hemWeights.length])/2)}),anchors:insert(active.anchors,pin),handles:insert(active.anchors.map((_,k)=>active.handles?.[k]??null),null),
      segments:insert(active.anchors.map((_,k)=>active.segments?.[k]??active.tool),active.segments?.[i]??active.tool),
      bends:insert(active.anchors.map((_,k)=>active.bends?.[k]??1),1)},"Add anchor point");setAnchor(i+1);
  }
  function stroke(anchors,tool){
    if(multiTouch.current || anchors.length<2)return;
    if(active?.tool && !active.closed){
      const distinct=anchors.filter((p,i)=>i || p!==active.anchors.at(-1));
      const segments=active.anchors.slice(1).map((_,i)=>active.segments?.[i]??active.tool);
      const closed=distinct.at(-1)===active.anchors[0] && active.anchors.length+distinct.length>=4;
      updateActive({closed,anchors:[...active.anchors,...(closed?distinct.slice(0,-1):distinct)],segments:[...segments,...distinct.map(()=>tool)]},"Extend outline");
    }else{
      const next={id:crypto.randomUUID(),tool,anchors,closed:false,color:"#508498",clearance:1.5};
      write({seams:[...data.seams,next]},"Draw outline");setId(next.id);
    }
  }
  function closePanel(){
    if(active?.anchors.length>=3)updateActive({closed:true,segments:active.anchors.map((_,i)=>i===active.anchors.length-1?mode.toLowerCase():active.segments?.[i]??active.tool)},"Close fabric panel");
  }
  function hit(pin,handle=null){
    if(multiTouch.current)return;
    if(mode==="Edit" && (!active || anchor===null))return;
    if(!active || (mode!=="Edit" && (active.closed || !active.tool))){
      const next={id:crypto.randomUUID(),anchors:[pin],tool:mode.toLowerCase(),clearance:1.5,color:"#508498",...(handle?{handles:[handle]}:{})};
      write({seams:[...data.seams,next]},"Start mannequin seam");setId(next.id);return;
    }
    const anchors=[...active.anchors];
    if(mode==="Edit"){
      if(anchor >= anchors.length)return;
      if(editAction==="handle"){
        updateActive({handles:anchors.map((_,i)=>i===anchor?pin:active.handles?.[i]??null)},"Adjust curve handle");
        setEditAction("move");return;
      }
      if(editAction==="insert"){
        insertPoint(anchor,pin);setEditAction("move");return;
      }
      anchors[anchor]=pin;setAnchor(null);
    }else {
      if(pin===anchors[0] && anchors.length>=3){closePanel();return;}
      if(pin===anchors.at(-1))return;
      anchors.push(pin);
    }
    const handles=handle?[...active.anchors.map((_,i)=>active.handles?.[i]??null),handle]:active.handles;
    const segments=mode==="Edit"?active.segments:[...active.anchors.slice(1).map((_,i)=>active.segments?.[i]??active.tool),mode.toLowerCase()];
    updateActive({anchors,handles,segments},"Edit mannequin seam");
  }
  function remove(at=anchor){
    if(!active)return;
    const anchors=active.anchors.filter((_,i)=>i!==at);
    const seams=at===null || !anchors.length ? data.seams.filter(s=>s!==active).map(s=>s.peer===active.id?{...s,peer:undefined}:s) : data.seams.map(s=>s===active?{...s,anchors,hemWeights:s.hemWeights?.filter((_,i)=>i!==at),closed:s.closed && anchors.length>=3,segments:s.segments?.filter((_,i)=>i!==at),handles:s.handles?.filter((_,i)=>i!==at),bends:s.bends?.filter((_,i)=>i!==at)}:s);
    if(at!==null && anchors.length && active.peer){const next=seams.find(s=>s.id===active.id);updateActive(next,"Delete mirrored anchor");}else write({seams},"Delete mannequin seam anchor or line");setAnchor(null);
  }
  function chooseMode(value){setLockNotice("");setPanelsOpen(false);setPickedRegion(null);setPickedEdge(null);setRegionTool(null);setRegionHint("");setDeleteByTap(false);setEditAction("move");if(!["Rotate","Pan"].includes(value))setHidden(false);setMode(value);setAnchor(null);setPosePreview(null);if(value==="Edit" && !active)setId(data.seams.filter(s=>!s.hidden && !s.locked).at(-1)?.id);}
  const cameraControls=useRef(null);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [actionsOpen,setActionsOpen]=useState(false);
  const tools={Rotate:Orbit,Pan:Hand,Line:Minus,Pen:PenTool,Edit:MousePointer2,Pose:PersonStanding,Measure:Ruler};
  const nativeKeys={h:"Pan",v:"Edit",l:"Line",n:"Pen"};
  const [spacePan,setSpacePan]=useState(false);
  const stageRef=useRef(null);
  function selectArtTool(tool){
    if(tool.id==="fill" && active?.closed && !artworkOpen){chooseMode("Edit");compose("fill");return;}
    if(!artworkOpen){chooseMode("Edit");onArtworkToggle?.();}
    onArtTool?.(tool.id);
    setSettingsOpen(false);
  }
  function resetView(){
    const c=cameraControls.current;
    if(c){c.target.set(0,.89,0);c.object.position.set(0,1.02,2.7);c.update();}
  }
  useEffect(()=>{
    function down(e){
      if(panelsOpen){if(e.key==="Escape" && e.target.tagName!=="INPUT"){e.preventDefault();e.stopImmediatePropagation();setPanelsOpen(false);}return;}
      if(starterOpen){if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();setStarterOpen(false);}return;}
      if(e.defaultPrevented || e.target.closest?.('input,textarea,select,[contenteditable=true]') ||
        document.querySelector('[aria-modal=true],dialog[open]'))return;
      if(artworkOpen && !stageRef.current?.contains(document.activeElement)){
        const tool=artTools.find(t=>t.enabled && t.shortcut.toLowerCase()===e.key.toLowerCase());
        if(tool && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement?.closest(".ms-studio")){
          onArtTool?.(tool.id);e.preventDefault();e.stopImmediatePropagation();
        }
        return;
      }
      const key=e.key.toLowerCase(), cmd=e.ctrlKey || e.metaKey;
      const art=artTools.find(t=>t.enabled && t.shortcut.toLowerCase()===key);
      if(!cmd && !e.altKey && e.code==="Space" && e.target.tagName!=="BUTTON")setSpacePan(true);
      else if(cmd && (key==="z" || key==="y")){(key==="y" || e.shiftKey?redo:undo)();setAnchor(null);}
      else if(cmd && key==="s"){if(!busy)onSave?.();}
      else if(cmd || e.altKey)return;
      else if(key==="a" && !artworkOpen){chooseMode("Edit");}
      else if(nativeKeys[key]){if(artworkOpen)onArtworkToggle();chooseMode(nativeKeys[key]);}
      else if(art)selectArtTool(art);
      else if(key==="enter" && ["Pen","Line"].includes(mode) && !active?.closed && active?.anchors.length>=3)closePanel();
      else if(key==="escape"){compose(null);setId(null);setAnchor(null);setSettingsOpen(false);}
      else if((key==="delete" || key==="backspace") && mode==="Edit" && active)remove();
      else if(key==="0")resetView();
      else if(["+","=","-","_"].includes(key)){
        const c=cameraControls.current;
        if(c){const offset=c.object.position.clone().sub(c.target);
          offset.setLength(Math.max(c.minDistance,Math.min(c.maxDistance,offset.length()*(key==="-" || key==="_"?1.15:1/1.15))));
          c.object.position.copy(c.target).add(offset);c.update();}
      }else return;
      e.preventDefault();e.stopImmediatePropagation();
    }
    function release(e){if(e.type==="blur" || e.code==="Space")setSpacePan(false);}
    window.addEventListener("keydown",down,true);
    window.addEventListener("keyup",release,true);window.addEventListener("blur",release);
    return ()=>{window.removeEventListener("keydown",down,true);window.removeEventListener("keyup",release,true);window.removeEventListener("blur",release);};
  });
  const panning=spacePan || mode==="Pan";
  function viewFrom(x,z){
    const controls=cameraControls.current;
    if(!controls)return;
    const distance=controls.object.position.distanceTo(controls.target);
    controls.object.position.copy(controls.target).add(new Vector3(x,0,z).multiplyScalar(distance));
    controls.update();
  }
  return <section className="ms-studio absolute inset-0 z-20 bg-surface text-ink" aria-label="3D Sketch">
    <header className="ms-header">
      <button title="Back to 2D" aria-label="Back to 2D" onClick={onExit}><ArrowLeft size={17}/></button>
      <strong>3D Sketch</strong>
      <select aria-label="Mannequin" value={sex} onChange={e=>{
        compose(null);save({...sketch,sex:e.target.value},"Change mannequin");setId(null);setAnchor(null);setPosePreview(null);
      }}><option value="female">Female mannequin</option><option value="male">Male mannequin</option></select>
      <button title="Undo" aria-label="Undo" onClick={()=>{undo();setAnchor(null);}}><Undo2 size={16}/></button>
      <button title="Redo" aria-label="Redo" onClick={()=>{redo();setAnchor(null);}}><Redo2 size={16}/></button>
      <button title="Project actions" aria-label="Project actions" aria-expanded={actionsOpen} onClick={()=>setActionsOpen(!actionsOpen)}><Ellipsis size={18}/></button>
      {actionsOpen && <div className="ms-actions bg-surface" onKeyDown={e=>{if(e.key==="Escape")setActionsOpen(false);}} onClick={()=>setActionsOpen(false)}>
        {onSave && <button disabled={busy} onClick={onSave}>Save project</button>}
        {onDownload && <button onClick={onDownload}>Download PNG</button>}
        {onBook && <button disabled={busy || !data.seams.length} onClick={onBook}>Book a designer</button>}
      </div>}
    </header>
    <nav className="ms-rail" aria-label="Mannequin tools">
      <button aria-expanded={starterOpen} onClick={()=>{setPanelsOpen(false);setStarterOpen(v=>!v);}} title="Choose a garment outline"><Shirt size={18}/>Outlines</button>
      {data.seams.length>0 && <button aria-expanded={panelsOpen} onClick={()=>{setStarterOpen(false);setPanelsOpen(v=>!v);}}><Layers size={18}/>Panels</button>}
      {Object.entries(tools).map(([name,Icon])=><button key={name} aria-pressed={mode===name} title={name+(Object.values(nativeKeys).includes(name)?" ("+Object.keys(nativeKeys).find(k=>nativeKeys[k]===name).toUpperCase()+")":"")} onClick={()=>{if(artworkOpen)onArtworkToggle();chooseMode(name);}}><Icon size={19}/><span>{name}</span></button>)}
      <button className="ms-settings" aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(!settingsOpen)}><SlidersHorizontal size={18}/>Options</button>
      {!artworkOpen && artTools.filter(t=>t.enabled && !nativeKeys[t.shortcut.toLowerCase()]).map(tool=><button key={tool.id} title={tool.label+" ("+tool.shortcut+")"} onClick={()=>selectArtTool(tool)}><tool.icon size={17}/><span>{tool.label}</span></button>)}
    </nav>
    <aside className="ms-inspector bg-surface" data-open={settingsOpen}>
      <div className="ms-inspector-title"><strong>{mode} options</strong><button className="ms-settings" aria-label="Close options" onClick={()=>setSettingsOpen(false)}><X size={16}/></button></div>
      {onArtworkToggle && <button className={button} aria-pressed={artworkOpen} onClick={()=>{if(!artworkOpen)chooseMode("Edit");onArtworkToggle();setArtError("");setSettingsOpen(false);}}>Panel artwork</button>}
      <button className={button} onClick={()=>{setMode("Rotate");setHidden(!hidden);}}>{hidden?"Show mannequin":"Hide mannequin"}</button>
      {artworkOpen && <>
        <button className={button} disabled={!active?.closed} onClick={()=>{try{
          const artwork=captureArtwork();updateActive({artwork},"Apply panel artwork");setArtError("");
        }catch{setArtError("The artwork could not be captured. Try a smaller image.");}}}>Apply artwork to panel</button>
        {active?.artwork && <button className={button} onClick={()=>updateActive({artwork:undefined},"Remove panel artwork")}>Remove artwork</button>}
        <span role="status">{artError || (active?.closed?"Draw on this panel or the canvas, then apply your artwork.":"Select a filled panel in Edit.")}</span></>}
      {mode==="Pen" && <select className={button} aria-label="3D pen mode" value={penMode} onChange={e=>setPenMode(e.target.value)}><option value="curvature">Curvature Pen</option><option value="freeform">Freeform Pen</option></select>}
      {["Line","Pen","Edit"].includes(mode) && <>
        <label><input type="checkbox" checked={dimensions} onChange={e=>setDimensions(e.target.checked)}/> Edge lengths</label>
        <label><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)}/> Body guides</label></>}
      {mode==="Measure" && <MeasurementControls key={sex} report={report?.sex===sex?report:null} field={field} setField={setField}
        hasEdits={Object.keys(data.measurements || {}).length>0} onApply={value=>write({measurements:{...data.measurements,[field]:value}},"Fit mannequin measurement")}
        onReset={()=>write({measurements:{}},"Reset mannequin measurements")}/>}
      {["Line","Pen"].includes(mode) && <>{mode==="Pen"?(penMode==="freeform"?"Drag on the body to trace a seam.":"Tap for anchors or drag to set a curve handle."):"Tap endpoints or drag a line."} Tap the first anchor to close. Hold Space and drag to pan.
        <button className={button} disabled={!active?.tool || active.closed || active.anchors.length<3} onClick={closePanel}>Close and fill</button>
        <button className={button} disabled={!active} onClick={()=>{setId(null);setAnchor(null);}}>New outline</button>
        {active?.anchors.length>1 && <button className={button} title="Add anchor (A)" onClick={()=>{chooseMode("Edit");setSettingsOpen(false);}}>Add anchor on edge</button>}</>}
      {mode==="Edit" && (data.seams.length ? <>
        <select aria-label="Seam to edit" className="bg-surface" value={active?.id || ""} onChange={e=>{selectFabric(e.target.value,null);compose(null);setDivider(0);}}>
          <option value="" disabled>Select seam</option>{data.seams.map((s,i)=><option key={s.id} value={s.id} disabled={s.hidden || s.locked}>{s.displayName || s.name || ("Seam "+(i+1))}</option>)}</select>
        {bodiceGroup.length>0 && <fieldset className="ms-neckline">
          <legend>Neckline height</legend>
          <select aria-label="Neckline side" value={side} disabled={bodiceGroup.some(s=>s.peer)} title="Side of the mannequin" onChange={e=>setNeckSide(e.target.value)}>
            <option value="both">Both sides</option><option value="left">Left side</option><option value="right">Right side</option>
          </select>
          <div><button className={button} aria-label="Lower neckline" disabled={Math.min(...neckValues)<=-3} onClick={()=>adjustBodice(-1,"neck")}>−</button>
            <output>{side==="both" && left!==right?"L "+left+" / R "+right:neckValues[0]} cm</output>
            <button className={button} aria-label="Raise neckline" disabled={Math.max(...neckValues)>=3} onClick={()=>adjustBodice(1,"neck")}>+</button></div>
          {bodiceGroup.some(s=>s.peer) && <small>Unlink mirrored panels to adjust one side.</small>}
        </fieldset>}
        {active?.tool && <button className={button} aria-pressed={deleteByTap} onClick={()=>setDeleteByTap(v=>!v)}>Delete point tool</button>}
        {active?.tool && <button className={button} aria-pressed={flat} onClick={()=>setFlat(v=>!v)}>Flat outline</button>}
        {active?.closed && <>
          <button className={button} onClick={toggleMirror}>{active.peer?"Unlink mirror":"Mirror panel"}</button>
          <button className={button} aria-pressed={regionTool==="split"} onClick={()=>compose(regionTool==="split"?null:"split")}>Split panel</button>
          <button className={button} aria-pressed={regionTool==="fill"} onClick={()=>compose(regionTool==="fill"?null:"fill")}>Fill region</button>
          {regionTool==="fill" && <label>Fill color <input type="color" value={regionColor} onChange={e=>setRegionColor(e.target.value)}/></label>}
          {active.cuts?.length>0 && <><label>Divider <select value={Math.min(divider,active.cuts.length-1)} onChange={e=>setDivider(Number(e.target.value))}>{active.cuts.map((_,i)=><option key={i} value={i}>{i+1}</option>)}</select></label>
            <label>Divider curve <input type="range" min="-.35" max=".35" step=".01" value={active.cuts[Math.min(divider,active.cuts.length-1)].bend} onChange={e=>bendDivider(Number(e.target.value))}/></label></>}

          <button className={button} aria-pressed={panelMove} onClick={()=>setPanelMove(v=>!v)}>Move panel</button>
          <button className={button} onClick={()=>rotateRef.current?.(-Math.PI/36)}>Rotate −5°</button>
          <button className={button} onClick={()=>rotateRef.current?.(Math.PI/36)}>Rotate +5°</button></>}
        <span>{anchor===null?"Select an anchor to edit it.":editAction==="handle"?"Tap the body to place the curve handle.":editAction==="insert"?"Tap to insert the next anchor.":"Drag the anchor or tap the body to reposition it."}</span>
        {active?.tool && anchor!==null && <button className={button} onClick={()=>setEditAction("insert")}>Insert anchor after</button>}
        {active?.tool && anchor!==null && <button className={button} onClick={()=>setEditAction("handle")}>Set curve handle</button>}
        {active?.tool && anchor!==null && (active.closed || anchor<active.anchors.length-1) && <label>Next edge <select value={active.segments?.[anchor]??active.tool} onChange={e=>updateActive({segments:active.anchors.map((_,i)=>i===anchor?e.target.value:active.segments?.[i]??active.tool)},"Change edge type")}><option value="line">Straight</option><option value="pen">Curved</option></select></label>}
        <button className={button} disabled={!active} onClick={()=>remove()}>{anchor===null?"Delete seam":"Delete anchor"}</button></>:"Draw a seam to edit its anchors.")}
      {active?.tool && ["Line","Pen","Edit"].includes(mode) && <>
        {!regionTool && <label>{scope==="garment" && group.length && mode==="Edit" ? "Matching garment color" : pickedRegion && pickedRegion!=="r" ? "Selected region color" : "Fabric color"}
          <input aria-label="Selected fabric color" type="color" value={fabricColor(active,pickedRegion)} onChange={e=>applySwatch(e.target.value)}/>
        </label>}
        {!regionTool && pickedRegion && pickedRegion!=="r" && active.fills?.[pickedRegion] &&
          <button className={button} onClick={inheritRegionColor}>Use inherited color</button>}
        <label>Panel clearance <select value={active.clearance??1.5} onChange={e=>updateActive({clearance:Number(e.target.value)},"Change fabric clearance")}><option value={1.5}>1.5 cm</option><option value={2}>2 cm</option></select></label>
        {mode==="Edit" && group.length>1 && <label>Garment clearance
          <select aria-label="Garment clearance" value={garmentClearances.size===1?(active.clearance??1.5):""} onChange={e=>changeGarmentClearance(Number(e.target.value))}>
            {garmentClearances.size>1 && <option value="" disabled>Mixed</option>}
            <option value={1.5}>1.5 cm</option><option value={2}>2 cm</option>
          </select></label>}
        {mode==="Edit" && anchor!==null && active.tool && <label>Anchor curve <select value={active.bends?.[anchor]??1} onChange={e=>updateActive({handles:active.handles?.map((h,i)=>i===anchor?null:h),bends:active.anchors.map((_,i)=>i===anchor?Number(e.target.value):active.bends?.[i]??1)},"Shape curve")}><option value={0}>Corner</option><option value={.5}>Gentle</option><option value={1}>Smooth</option><option value={1.5}>Wide</option></select></label>}
      </>}
      {mode==="Pose" && <>{["Left","Right"].map((side,i)=><label key={side}>{side} shoulder
        <input className="mx-1 w-20 align-middle" type="range" min="-40" max="75" value={shownArms[i]}
          onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setPosePreview([...data.arms]);}}
          onPointerCancel={()=>setPosePreview(null)}
          onPointerUp={e=>{
            const arms=[...data.arms];arms[i]=Number(e.currentTarget.value);
            if(arms[i]!==data.arms[i])write({arms},"Pose mannequin");
            setPosePreview(null);
          }}
          onChange={e=>{
            const arms=[...data.arms];arms[i]=Number(e.target.value);
            if(posePreview)setPosePreview(arms);else write({arms},"Pose mannequin");
          }}/>{shownArms[i]}°</label>)}<button className={button} onClick={()=>write({arms:[0,0]},"Reset mannequin pose")}>Neutral pose</button></>}
      {mode==="Edit" && active?.tool && <span>Tap anywhere along the selected edge to add an anchor.</span>}
      {mode==="Pan" && "Drag to reposition the mannequin. Scroll or pinch to zoom."}
      {mode==="Rotate" && "Drag to rotate. Hold Space and drag to pan. Scroll or pinch to zoom."}
    </aside>
    <div ref={stageRef} tabIndex={-1} data-pan={panning} className="ms-stage relative min-h-0" style={{touchAction:"none"}}
      onPointerDownCapture={e=>{if(e.target.tagName==="CANVAS")stageRef.current?.focus({preventScroll:true});if(e.pointerType!=="touch" || e.isPrimary)multiTouch.current=false;else multiTouch.current=true;}}>
      <ViewBoundary key={sex}><Canvas frameloop="demand" dpr={[1,1.5]} camera={{position:[0,1.02,2.7],fov:42,near:.02,far:40}}>
        <hemisphereLight intensity={2.3}/><directionalLight position={[2,4,3]} intensity={2}/>
        <Suspense fallback={<Html center><span role="status" className="whitespace-nowrap text-sm">Loading mannequin…</span></Html>}><Figure sex={sex} data={posePreview ? {...data,arms:posePreview} : data} neutralRef={neutralRef} composition={{edge:(seamId,i,pin)=>{selectFabric(seamId,null);setPickedEdge({seamId,i,pin});},validate:validateCuts,tool:mode==="Edit" && !panning && !artworkOpen?regionTool:null,color:regionColor,hint:setRegionHint,change:(patch,label,seam)=>{if(seam.id===id)updateActive(patch,label);else{write({seams:data.seams.map(s=>s.id===seam.id || s.id===seam.peer?{...s,...patch}:s)},label);setId(seam.id);setAnchor(null);}if(patch.cuts){setDivider(patch.cuts.length-1);compose("fill");}}}} mode={panning?"Pan":regionTool && !artworkOpen?"Region":mode} selected={id} onHit={hit} onDeletePoint={mode==="Edit" && deleteByTap ? remove : null} onPick={setAnchor} field={field} onMeasured={setReport} anchor={anchor} hidden={hidden} penMode={penMode} dimensions={dimensions} guides={guides} paint={!panning && artworkOpen && ["pencil","brush","pen","line","shape","eraser","fill","eyedropper"].includes(activeTool)?drawOnPanel:null} previewImage={artworkOpen && previewImage?.id===id?previewImage.url:null} flat={flat && !artworkOpen} rotateRef={rotateRef} panelMove={panelMove} onTransform={patch=>updateActive(patch,"Transform fabric panel")} onStroke={stroke} onInsert={insertPoint} onSelect={selectFabric} onClose={closePanel}/><CaptureView captureRef={captureRef}/></Suspense>
        <OrbitControls ref={cameraControls} makeDefault enabled={panning || (mode!=="Pose" && !artworkOpen)}
          mouseButtons={{LEFT:panning?MOUSE.PAN:["Rotate","Measure"].includes(mode)?MOUSE.ROTATE:-1,MIDDLE:MOUSE.DOLLY,RIGHT:MOUSE.ROTATE}}
          touches={{ONE:panning?TOUCH.PAN:["Rotate","Measure"].includes(mode)?TOUCH.ROTATE:-1,TWO:TOUCH.DOLLY_PAN}} enablePan target={[0,.89,0]} minDistance={.32} maxDistance={5}/>
      </Canvas></ViewBoundary>
      {lockNotice && <div role="status" className="ms-region-hint" style={{zIndex:7}}>{lockNotice}<button onClick={()=>setLockNotice("")}>Dismiss</button></div>}
      {(regionTool || regionHint) && active?.closed && <div role="status" className="ms-region-hint">{regionHint || (regionTool==="split"?"Tap the first edge of the panel.":"Tap the region to color.")}{regionTool==="fill" && <input aria-label="Fill color" type="color" value={regionColor} onChange={e=>setRegionColor(e.target.value)}/>}<button onClick={()=>compose(null)}>Done</button></div>}
      {mode==="Edit" && active?.closed && !starterOpen && !artworkOpen && !flat && !regionTool && !panelMove &&
        <div className="ms-fabric-bar bg-surface text-ink" aria-label="Selected fabric">
          <strong>{active.displayName || active.name || "Selected panel"}</strong>
          {pickedEdge?.seamId===id && <button onClick={()=>{insertPoint(pickedEdge.i,pickedEdge.pin);setPickedEdge(null);}}>Add anchor</button>}
          {group.length>0 && <select aria-label="Apply swatch to" className="ms-color-scope" value={scope} onChange={e=>setScope(e.target.value)}>
            <option value="selection">Selection only</option><option value="garment">Matching colors in garment</option>
          </select>}
          <div className="ms-swatches">{swatches.map(c=><button key={c} aria-label={"Apply "+c} title={c} style={{backgroundColor:c}} onClick={()=>applySwatch(c)}/>)}
            <input aria-label="Custom fabric swatch" type="color" value={fabricColor(active,pickedRegion)} onChange={e=>applySwatch(e.target.value)}/></div>
          <button onClick={()=>compose("split")}>Split</button><button onClick={toggleMirror}>{active.peer?"Unlink":"Mirror"}</button>
          {bodiceGroup.length>0 && <div className="ms-hem" aria-label="Hem length"><span>Hem {active.hemCm>0?"+":""}{active.hemCm||0} cm</span><button aria-label="Shorten hem" disabled={(active.hemCm||0)<=-5} onClick={()=>adjustBodice(-1,"hem")}>−</button><button aria-label="Lengthen hem" disabled={(active.hemCm||0)>=5} onClick={()=>adjustBodice(1,"hem")}>+</button></div>}
        </div>}
      {!starterOpen && mode==="Rotate" && !data.seams.length && !data.skirt && !artworkOpen &&
        <nav className="ms-start-actions bg-surface text-ink" aria-label="Start designing">
          <button onClick={()=>setStarterOpen(true)}>Choose an outline</button>
          <button onClick={()=>chooseMode("Pen")}>Blank sketch</button>
          <button disabled={busy} onClick={onProjects}>Open a project</button>
        </nav>}
      {panelsOpen && data.seams.length>0 && <PanelList key={sex} seams={data.seams} selected={active?.id} onClose={()=>setPanelsOpen(false)} onChange={changePanel} onDuplicate={duplicatePanel} onSelect={value=>{chooseMode("Edit");selectFabric(value,null);setDivider(0);}}/>}
      {starterOpen && <form className="ms-starters bg-surface text-ink" aria-label="Starter outlines" onSubmit={e=>{e.preventDefault();addStarter();}} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();setStarterOpen(false);}}}>
        <div><strong>Start with an outline</strong><button type="button" aria-label="Close starter outlines" onClick={()=>setStarterOpen(false)}><X size={16}/></button></div>
        <fieldset className="ms-outline-choices">
          <legend>Front and back views</legend>
          {Object.entries(starterNames).map(([value,label])=><label key={value}>
            <input type="radio" name="starter-outline" autoFocus={value===starter} value={value} checked={value===starter} onChange={()=>setStarter(value)}/>
            <span>{label}</span>
            <OutlinePreview mesh={report?.sex===sex?neutralRef.current:null} panels={starterOutlines[sex][value]}/>
          </label>)}
        </fieldset>
        <button className={button} type="submit">Add outline</button>
      </form>}
      <div className="ms-views" aria-label="Camera views">{[["Front",0,1],["Side",1,0],["Back",0,-1]].map(([name,x,z])=><button key={name} onClick={()=>viewFrom(x,z)}>{name}</button>)}<button onClick={resetView} title="Reset camera (0)">Reset</button></div>
    </div>
    <small className="ms-credit text-muted">Mannequins by <a className="underline" href={link} target="_blank" rel="noreferrer">Niclas</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></small>
  </section>;
}
