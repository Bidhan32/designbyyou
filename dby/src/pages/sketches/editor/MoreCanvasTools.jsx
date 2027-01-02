import {WorkspaceTools} from "./WorkspaceTools";
import {findTools} from "./toolFinder";
import {memo,useLayoutEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Grid2X2,SlidersHorizontal,Star,X,Clock,LayoutGrid,RotateCcw} from "lucide-react";
import useModalFocus from "../../../components/useModalFocus";
import {catalog,readChoices} from "./accessoryCatalog";
import {fashionBrushes} from "../brushes/StampBrush";

const item="flex min-h-11 min-w-0 items-center justify-center gap-1 rounded-lg border border-line px-2 text-xs font-semibold hover:bg-subtle disabled:opacity-40 aria-pressed:bg-action aria-pressed:text-on-action";
const guide={"open-trims":"accessories","open-brushes":"brushes","open-clone":"clone","open-library":"library","open-inspiration":"inspiration","open-layers":"layers"};
function Tool({tool,activeTool,onChoose,compact,disabled,primary}){
  const {id,label,icon:Icon,shortcut}=tool;
  return <button type="button" className={item+" w-full !justify-start text-left "+(compact?"!min-h-9 border-transparent":"")}
    data-tool={primary?id:undefined} data-guide={primary?guide[id]:undefined}
    title={shortcut?label+" ("+shortcut+")":label} disabled={disabled||!tool.enabled}
    aria-pressed={id===activeTool} onClick={()=>onChoose(id)}>
    <Icon size={16} className="shrink-0" aria-hidden="true"/><span className="min-w-0 break-words">{label}</span>
  </button>;
}

function Quick({shortcuts,tools,onChoose,activeTool,disabled,resume,small=false,vertical=false}){
  const {favourites,recent,showQuick}=shortcuts.value;
  if(small&&!showQuick)return null;
  const entries=[...new Set([...favourites,...recent])].map(id=>tools.find(t=>t.id===id)).filter(Boolean);
  if(!entries.length&&!resume)return null;
  const visible=small?entries.slice(0,resume?2:3):entries;
  return <div role="group" aria-label="Quick access" className={vertical?"w-full border-b border-line pb-1":small?
    "mx-auto flex max-w-3xl items-center justify-center gap-1 px-1 [@media(max-height:500px)]:hidden":
    "mb-3 grid grid-cols-2 gap-1 sm:grid-cols-3"}>
    {!small&&<h3 className="col-span-full text-xs font-bold text-muted">Pinned and recent</h3>}
    {resume&&<button type="button" aria-label={"Resume "+resume.name} disabled={disabled} className={item+" flex-1 "+(vertical?"w-full !min-h-9":"")}
      title={"Resume "+resume.name} onClick={resume.run}><RotateCcw size={15} className="shrink-0"/><span className="truncate">{small?"Resume":"Resume "+resume.name}</span></button>}
    {visible.map(t=>{
      const pinned=favourites.includes(t.id),Icon=pinned?Star:Clock;
      return <button key={t.id} type="button" disabled={disabled} title={(pinned?"Pinned - ":"Recent - ")+t.label}
        className={item+" flex-1 "+(vertical?"w-full !min-h-9 !justify-start":"")}
        aria-pressed={t.id===activeTool} onClick={()=>onChoose(t.id)}>
        <Icon size={14} className="shrink-0" fill={pinned?"currentColor":"none"}/><span className="truncate">{t.label}</span>
      </button>;
    })}
  </div>;
}

export function MobileQuick(props){return <Quick {...props} small/>}

const basics=new Set(["open-cutout","open-glitter","select","pencil","brush","open-brushes","eraser","fill","text","image","clothing","open-fabrics","pattern-mask","open-trims","open-layers","open-projects","save-project","export-png"]);
export function essentialGroups(groups){
  return groups.map(group=>({...group,tools:group.tools.filter(t=>basics.has(t.id))})).filter(group=>group.tools.length);
}

// Keep the tool list stable during drawing, while actions use the latest layer and selection.
const RailGroups=memo(function RailGroups(props){
  return <>
    {props.groups.map(({name,icon:Icon,tools})=><details key={name} open={props.simple||props.guideOpen||name==="Draw"||tools.some(t=>t.id===props.activeTool)} className="group w-full shrink-0 border-b border-line pb-1">
      <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 px-1 text-xs font-semibold hover:bg-subtle"><Icon size={15}/>{name}<span className="ml-auto text-muted group-open:rotate-45" aria-hidden="true">+</span></summary>
      {tools.map(t=><Tool key={t.id} tool={t} {...props} compact primary/>)}
    </details>)}
  </>;
});

export function ToolRail(props){
  const latest=useRef(props.onChoose);
  useLayoutEffect(()=>{latest.current=props.onChoose;},[props.onChoose]);
  const choose=useMemo(()=>(...args)=>latest.current(...args),[]);
  return <>
    <MoreCanvasTools desktop {...props}/>
    {!props.simple&&<Quick {...props} small vertical/>}
    <RailGroups groups={props.groups} activeTool={props.activeTool} disabled={props.disabled}
      simple={props.simple} guideOpen={props.guideOpen} onChoose={choose}/>
  </>;
}

function MaterialShortcuts({owner,choose}){
  const entries=useMemo(()=>{
    if(!owner)return [];
    const accessories=readChoices("dby:accessories:v1:"+owner);
    const list=[];
    for(const key of [...new Set([...accessories.stars,...accessories.recent])].slice(0,6)){
      const entry=catalog.find(e=>e.key===key);
      if(entry)list.push({key,label:entry.name,kind:entry.kind,pinned:accessories.stars.includes(key)});
    }
    try{
      const saved=JSON.parse(localStorage.getItem("dby:fabrics:v1:"+owner));
      const stars=Array.isArray(saved?.stars)?saved.stars:[];
      const recent=Array.isArray(saved?.recent)?saved.recent:[];
      for(const id of [...new Set([...stars,...recent])].slice(0,6)){
        const fabric=typeof id==="string"&&fashionBrushes.find(item=>item.id===id);
        if(fabric?.group==="Fabrics"&&fabric.id===id)list.push({key:id,label:fabric.name,kind:"Fabric",pinned:stars.includes(id)});
      }
    }catch{/* Storage can be disabled. */}
    return list;
  },[owner]);
  if(!entries.length)return null;
  return <section className="mb-3"><h3 className="mb-1 text-xs font-bold text-muted">Favourite and recent materials</h3>
    <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">{entries.map(e=>
      <button type="button" className={item} key={e.key} onClick={()=>choose(e.kind==="Fabric"?"open-fabrics":"open-trims",e.key)}>
        {e.pinned?<Star size={14}/>:<Clock size={14}/>}<span className="text-left">{e.label}<small className="block text-muted">{e.kind}</small></span>
      </button>)}</div></section>;
}

export default function MoreCanvasTools(props){
  const {groups,onChoose,onSettings,grid,toggleGrid,desktop,shortcuts,hasBefore,onCompare,onClear,compareOriginal,comparisonBusy,comparisonStatus,resume,owner}=props;
  const active=props.tools.find(t=>t.id===props.activeTool);
  const [expanded,setExpanded]=useState(false);
  const [open,setOpen]=useState(false);
  const [category,setCategory]=useState("");
  const [query,setQuery]=useState("");
  const input=useRef(null);
  const results=useMemo(()=>!open||!query.trim()?[]:findTools(query,[...props.tools,...props.finderActions||[]],catalog,
    [...fashionBrushes,...props.brushPresets||[]]),[open,props.tools,props.finderActions,props.brushPresets,query]);
  useLayoutEffect(()=>{
    function shortcut(e){
      if(!(e.ctrlKey||e.metaKey)||e.key?.toLowerCase()!=="k"||e.altKey||e.shiftKey||props.disabled||e.defaultPrevented)return;
      if(!open&&(e.target?.closest?.("input,textarea,[contenteditable=true]")||document.querySelector('[aria-modal=true]:not([hidden]):not(dialog),dialog[open]')))return;
      e.preventDefault();setOpen(true);
      requestAnimationFrame(()=>input.current?.focus());
    }
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[open,props.disabled]);
  const close=()=>{setQuery("");setOpen(false);setExpanded(false);setCategory("");};
  const dialog=useModalFocus(open,close);
  const {favourites,floating,showQuick}=shortcuts.value;
  const choose=(...args)=>{close();onChoose(...args);};
  const run=fn=>()=>{close();fn();};
  return <>
    <button type="button" data-guide="more-tools" aria-haspopup="dialog" aria-expanded={open}
      aria-label="All tools and favourites" title="Search tools (Ctrl+K) and workspace mode" onClick={()=>setOpen(true)}
      className={item+" w-full shrink-0 bg-subtle text-action "+(desktop?"sticky top-0 z-10":"flex-col")}>
      <LayoutGrid size={16}/>{props.simple?"Tools":"All tools"}
      {!desktop&&active&&!["select","pencil","clothing","pattern-mask"].includes(active.id)&&<span className="text-[10px] text-action">{active.label}</span>}
    </button>
    {open&&createPortal(<div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 sm:items-center"
      onClick={event=>{if(event.target===event.currentTarget)close();}}>
      <section role="dialog" aria-modal="true" aria-label="All tools" tabIndex={-1} ref={dialog}
        className={(expanded?"h-[94dvh] ":"h-[64dvh] ")+"sm:h-auto max-h-[94dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-2xl bg-surface px-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-left text-ink shadow-xl sm:rounded-2xl"}>
        <div className="sticky top-0 z-10 flex items-center justify-between bg-surface">
          <h2 className="text-xs font-bold sm:text-base">All tools</h2>
          <button type="button" className="min-h-11 px-1 text-xs text-action sm:hidden" aria-expanded={expanded}
            onClick={()=>setExpanded(v=>!v)}>{expanded?"Shrink":"Expand"}</button>
          <button type="button" className="min-h-11 px-2 text-xs text-action" onClick={()=>shortcuts.update({showQuick:!showQuick})}>{showQuick?"Hide shortcuts":"Show shortcuts"}</button>
          <button type="button" aria-label="Close tools" className="grid size-11 place-items-center" onClick={close}><X/></button>
        </div>
        <input type="search" ref={input} value={query} aria-label="Search all tools" placeholder="Search tools, fabrics and accessories"
          className="my-2 min-h-11 w-full rounded-lg border border-line bg-subtle px-3 text-base text-ink"
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
            if(e.key==="Enter"&&!e.nativeEvent.isComposing&&results.length){
              e.preventDefault();choose(results[0].id,results[0].key);
            }
          }}/>
        {query.trim()?<div role="group" aria-label="Tool results" className="grid gap-1">
          {!results.length&&<p role="status">No matches. Try fabric, button or crop.</p>}
          {results.map((r,i)=><button type="button" className={item+" justify-between"} disabled={props.disabled}
            key={r.id+"-"+r.key+i} onClick={()=>choose(r.id,r.key)}>
            {r.label}<span className="ml-auto text-muted">{r.group}</span></button>)}
        </div>:<>
        <div role="group" aria-label="Workspace mode" className="my-2 grid grid-cols-2 gap-1 rounded-lg bg-subtle p-1">
          {["Beginner","Advanced"].map((label,i)=><button key={label} type="button" className={item}
            aria-pressed={shortcuts.value.beginner===(i===0)}
            onClick={()=>{setCategory("");shortcuts.update({beginner:i===0});dialog.current?.scrollTo?.(0,0);}}>{label}</button>)}
        </div>
        {props.simple?<div className="mb-2 flex items-center gap-2 text-xs">
          <p className="flex-1">Start with a garment or image. Draw, then add fabric. Switch to Advanced for more tools.</p>
          <button type="button" className={item} onClick={run(props.onLearn)}>Guided steps</button>
        </div>:<p className="mb-2 text-xs text-muted">All tools and manual controls. Star a tool to pin it.</p>}
        {props.workspace&&<WorkspaceTools {...props.workspace} shortcuts={shortcuts} run={run}/>}
        <div aria-label="Tool categories" className="mb-2 flex snap-x gap-1 overflow-x-auto overscroll-x-contain sm:grid sm:grid-cols-4">{groups.map(({name,icon:Icon})=>
          <button type="button" key={name} className={item+" min-w-[23%] shrink-0 snap-start flex-col !px-0 !text-[10px] sm:!text-xs"} aria-pressed={category===name}
            onClick={()=>setCategory(category===name?"":name)}><Icon size={17}/>{name}</button>)}</div>
        <p className="mb-2 text-xs text-muted">Swipe for categories. Tap again to show all.</p>
        {!category&&<>
          <Quick {...props} tools={props.simple?groups.flatMap(g=>g.tools):props.tools} onChoose={choose} resume={resume&&{...resume,run:run(resume.run)}}/>
          {shortcuts.value.recentBrushes.length>0&&<div className="mb-3">
            <h3 className="mb-1 text-xs font-bold text-muted">Recent brushes</h3>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {shortcuts.value.recentBrushes.map(id=>{
                const brush=fashionBrushes.find(b=>b.id===id)||props.brushPresets.find(b=>b.id===id);
                return brush&&<button key={id} type="button" className={item} onClick={()=>choose("open-brushes",id)}>
                  <span className="size-3 shrink-0 rounded-full border border-line" style={{backgroundColor:brush.color}}/>{brush.name||brush.label||id}
                </button>;
              })}
            </div>
          </div>}
          <MaterialShortcuts owner={owner} choose={choose}/>
        </>}
        {groups.filter(g=>!category||category===g.name).map(({name,tools})=>
          <div key={name} role="group" aria-label={name} className="mb-3">
            <h3 className="mb-1 text-xs font-bold text-muted">{name}</h3>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {tools.map(tool=>{
                const pinned=favourites.includes(tool.id);
                return <div key={tool.id} className="flex min-w-0 rounded-lg border border-line">
                  <Tool {...props} primary tool={tool} onChoose={choose}/>
                  {!props.simple&&<button type="button" className="grid min-h-11 w-11 shrink-0 place-items-center rounded-lg text-muted aria-pressed:text-action"
                    aria-label={"Pin "+tool.label} aria-pressed={pinned}
                    onClick={()=>shortcuts.update({favourites:pinned?favourites.filter(id=>id!==tool.id):[tool.id,...favourites],...(!pinned&&{showQuick:true})})}>
                    <Star size={16} fill={pinned?"currentColor":"none"}/>
                  </button>}
                </div>;
              })}
            </div>
          </div>)}
        {!category&&<div className="mb-3 grid grid-cols-2 gap-1">
          <button type="button" className={item} aria-pressed={grid} onClick={toggleGrid}><Grid2X2/>Grid</button>
          <button type="button" className={item} onClick={run(onSettings)}><SlidersHorizontal/>Settings</button>
          {compareOriginal && <button type="button" disabled={comparisonBusy} className={item+" col-span-2"} onClick={run(compareOriginal)}>Compare with original</button>}
          <button type="button" data-guide="compare-view" disabled={comparisonBusy} className={item} onClick={run(onCompare)}>
            {hasBefore?"Compare changes":"Set before view"}</button>
          {hasBefore&&<button type="button" disabled={comparisonBusy} className={item} onClick={onClear}>Clear before view</button>}
          <button type="button" className={item} aria-pressed={shortcuts.value.coach} onClick={()=>shortcuts.update({coach:!shortcuts.value.coach})}>Assistant tips {shortcuts.value.coach?"on":"off"}</button>
          <button type="button" className={item} aria-pressed={floating} onClick={()=>shortcuts.update({floating:!floating})}>Floating undo {floating?"on":"off"}</button>
          <button type="button" className={item} aria-pressed={!shortcuts.value.skipStart} onClick={()=>shortcuts.update({skipStart:!shortcuts.value.skipStart})}>Start screen {shortcuts.value.skipStart?"off":"on"}</button>
          <button type="button" className={item} aria-pressed={shortcuts.value.snap} onClick={()=>shortcuts.update({snap:!shortcuts.value.snap})}>Snap to centre {shortcuts.value.snap?"on":"off"}</button>
          <p role="status" className="col-span-2 text-xs font-normal text-muted">{comparisonStatus}</p>
        </div>}
        </>}
      </section>
    </div>,document.body)}
  </>;
}
