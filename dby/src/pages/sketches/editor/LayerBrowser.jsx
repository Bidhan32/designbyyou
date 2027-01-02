import React,{useState,useRef,useEffect} from "react";
import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen, CornerDownRight } from "lucide-react";
import {LayerNameField} from "./EditorControls";
import LayerItems,{describe,Thumbnail} from "./LayerItems";
import {useFashionEditorStore as store} from "../useFashionEditorStore";

const btn="min-h-11 rounded-lg border border-line px-2 text-xs hover:bg-subtle disabled:opacity-40";

export default function LayerBrowser({layers,displayedLayers,stageRef,objects,notify,activeLayerId,selectedObjectIds,
    onSelect:selectLayerItem,onDelete:removeItems,onDeleteLayer:handleDeleteActiveLayer,
    moveUp:handleMoveLayerUp,moveDown:handleMoveLayerDown}){
  const {setActiveLayer,toggleLayerVisibility,toggleLayerLock,renameLayer,duplicateLayer}=store.getState();
  const indexById=React.useMemo(()=>new Map(layers.map((l,i)=>[l.id,i])),[layers]);
  return <LayerList layers={displayedLayers} stageRef={stageRef} objects={objects} notify={notify}>{(layer,filterIds) => {
    const actualIndex=indexById.get(layer.id);

    const active = layer.id === activeLayerId;
    const base=layer.clipTo && layers[indexById.get(layer.clipTo)];

    return (
      <div
        key={layer.id}
        data-layer-id={layer.id}
        onClick={() => {
          setActiveLayer(layer.id);
        }}
        className={[
          "cursor-pointer rounded-md border p-2 transition",
          active
            ? "border-action bg-subtle"
            : "border-line bg-surface hover:border-line",
        ].join(" ")}
      >
        {base && <div className="flex items-center gap-1 text-xs text-action">
          <CornerDownRight size={14}/><span className="min-w-0 break-words">
            Clipped to {layer.clipObjectId ? objects[layer.clipObjectId]?.name || "object" : base.name}
            {(!base.visible || !base.opacity || (layer.clipObjectId && !objects[layer.clipObjectId]?.visible)) && " (hidden)"}
          </span></div>}
        <div className="flex items-center gap-1 [&_button]:size-11">
          <button
            type="button"
            title={layer.visible ? "Hide layer" : "Show layer"}
            aria-label={(layer.visible ? "Hide " : "Show ")+layer.name}
            onClick={(event) => {
              event.stopPropagation();

              toggleLayerVisibility(layer.id);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-xs text-muted hover:bg-subtle"
          >
            {layer.visible ? <Eye size={17}/> : <EyeOff size={17}/>}
          </button>

          <LayerNameField
            layer={layer}
            renameLayer={renameLayer}
          />

          <button
            type="button"
            title={layer.locked ? "Unlock layer" : "Lock layer"}
            aria-label={(layer.locked ? "Unlock " : "Lock ")+layer.name}
            onClick={(event) => {
              event.stopPropagation();

              toggleLayerLock(layer.id);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-xs text-muted hover:bg-subtle"
          >
            {layer.locked ? <LockKeyhole size={17}/> : <LockKeyholeOpen size={17}/>}
          </button>
        </div>

        <LayerItems filterIds={filterIds} layer={layer} objects={objects} selected={selectedObjectIds}
          onSelect={selectLayerItem} onDelete={removeItems}/>

        {active && (
          <div className="mt-3 grid grid-cols-4 gap-1.5 [&_button]:min-h-11 [&_button]:text-xs">
            <button
              type="button"
              disabled={actualIndex >= layers.length - 1}
              onClick={(event) => {
                event.stopPropagation();

                handleMoveLayerUp(layer.id);
              }}
              className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-muted hover:bg-subtle disabled:opacity-30"
            >
              Up
            </button>

            <button
              type="button"
              disabled={actualIndex <= 0}
              onClick={(event) => {
                event.stopPropagation();

                handleMoveLayerDown(layer.id);
              }}
              className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-muted hover:bg-subtle disabled:opacity-30"
            >
              Down
            </button>

            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();

                duplicateLayer(layer.id);
              }}
              className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-muted hover:bg-subtle"
            >
              Copy
            </button>

            <button
              type="button"
              disabled={layer.locked||(layers.length===1&&!layer.objectIds.length)}
              onClick={(event) => {
                event.stopPropagation();

                handleDeleteActiveLayer();
              }}
              className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-action hover:bg-surface disabled:opacity-30"
            >
              {layers.length===1?"Clear":"Delete"}
            </button>
          </div>
        )}
      </div>
    );
  }}</LayerList>;
}

function LayerList({layers,objects,stageRef,notify,children}){
  const [query,search]=useState(""),[marked,mark]=useState([]),[name,rename]=useState("");
  const dragged=useRef(null),outline=useRef(null);
  const term=query.trim().toLowerCase();
  const checked=layers.filter(l=>!l.locked&&marked.includes(l.id)).map(l=>l.id);
  const groups=[...new Set(layers.map(l=>l.folder).filter(Boolean))];
  function group(label){
    if(store.getState().groupLayers(checked,label)){mark([]);rename("");}
  }
  function clear(){outline.current?.remove();outline.current=null;}
  useEffect(()=>clear,[]);
  function highlight(e,layer){
    if(e.pointerType==="touch")return;
    const id=e.target.closest("[data-object-id]")?.dataset.objectId||layer.id;
    if(outline.current?.dataset.target===id)return;
    clear();
    const stage=stageRef.current,host=stage?.container?.().closest('[data-guide="canvas"]');
    if(!host||!layer.visible)return;
    const node=stage.findOne(n=>n.id()===id);
    if(!node?.isVisible())return;
    const r=node.getClientRect(),box=host.getBoundingClientRect(),origin=stage.container().getBoundingClientRect();
    if(!r.width||!r.height)return;
    const el=document.createElement("div");
    el.className="pointer-events-none absolute z-10 rounded border-2 border-action";
    Object.assign(el.style,{left:r.x+origin.left-box.left+"px",top:r.y+origin.top-box.top+"px",width:r.width+"px",height:r.height+"px"});
    el.dataset.target=id;
    host.appendChild(el);outline.current=el;
  }
  const rows=layers.map((layer,index)=>{
    const match=[layer.name,layer.folder].some(v=>v?.toLowerCase().includes(term));
    const ids=term&&!match?layer.objectIds.filter(id=>{
      if(!objects[id])return false;
      const {name,type}=describe(objects[id]);
      return (name+" "+type).toLowerCase().includes(term);
    }):null;
    if(ids&&!ids.length)return null;
    const item=objects[(ids||layer.objectIds).at(-1)];
    return <div key={layer.id} onPointerOver={e=>highlight(e,layer)} onPointerLeave={clear}
      onDragOver={e=>{if(dragged.current)e.preventDefault();}} onDrop={e=>{
        e.preventDefault();
        const id=dragged.current;dragged.current=null;
        if(!id||id===layer.id)return;
        if(!store.getState().moveLayer(id,layers.length-1-index))notify("Keep clipped paint above its base layer.","info");
      }}>
      <div className="flex min-h-11 items-center gap-1 text-xs">
        <label className="grid size-11 shrink-0 place-items-center">
          <input type="checkbox" aria-label={"Group "+layer.name} disabled={layer.locked} checked={checked.includes(layer.id)}
            onChange={e=>mark(e.target.checked?[...checked,layer.id]:checked.filter(id=>id!==layer.id))}/>
        </label>
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" draggable={!layer.locked&&!term}
          title="Drag to reorder or select to use Up and Down" onDragStart={e=>{
            dragged.current=layer.id;e.dataTransfer.setData("text/plain",layer.name);clear();
          }} onDragEnd={()=>{dragged.current=null;}} onClick={()=>store.getState().setActiveLayer(layer.id)}>
          <span aria-hidden="true" className="cursor-grab">&#8942;&#8942;</span>
          {item&&<Thumbnail item={item}/>}
          <span className="truncate">{layer.folder&&<small className="block truncate text-action">{layer.folder}</small>}
            {item?describe(item).name:"Empty layer"}</span>
        </button>
      </div>
      {children(layer,ids)}
    </div>;
  });
  return <>
    <input type="search" value={query} onChange={e=>search(e.target.value)} aria-label="Search layers and objects"
      placeholder="Search layers, groups or objects" className="min-h-11 w-full rounded-lg border border-line bg-surface px-2 text-base"/>
    {groups.length>0&&<div className="flex flex-wrap gap-1">{groups.map(g=>
      <button type="button" key={g} className={btn+" max-w-full truncate"} onClick={()=>{
        const members=layers.filter(l=>l.folder===g&&!l.locked);
        mark(members.map(l=>l.id));rename(g);
        store.getState().selectObjects(members.filter(l=>l.visible).flatMap(l=>l.objectIds.filter(id=>objects[id]?.visible&&!objects[id].locked)));
      }}>{g}</button>)}</div>}
    {checked.length>0&&<div className="flex flex-wrap gap-1">
      <input value={name} maxLength={48} onChange={e=>rename(e.target.value)} aria-label="Group name" placeholder="Group name"
        className="min-h-11 w-full rounded border border-line bg-surface px-2"/>
      <button type="button" className={btn} disabled={!name.trim()} onClick={()=>group(name)}>Group ({checked.length})</button>
      <button type="button" className={btn} onClick={()=>group("")}>Ungroup</button>
      <button type="button" className={btn} onClick={()=>{mark([]);rename("");}}>Clear</button>
    </div>}
    {rows.some(Boolean)?rows:<p role="status">No matching layers or objects.</p>}
  </>;
}
