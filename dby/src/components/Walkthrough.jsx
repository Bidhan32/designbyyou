import {guidePlacement} from "./guidePlacement";
import HelpChat from "./HelpChat";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {ArrowDown,ArrowUp,ArrowLeft,ArrowRight,Check,ChevronRight,ChevronLeft,Minus,X} from "lucide-react";
import "./Walkthrough.css";

const visible=element=>element.getClientRects().length && !element.closest('[hidden],[inert],[aria-hidden="true"]') && getComputedStyle(element).visibility!=="hidden";
const find=selector=>Array.from(document.querySelectorAll(selector)).find(visible);
function viewport(){
  const v=window.visualViewport;
  return {x:v?.offsetLeft??0,y:v?.offsetTop??0,w:v?.width??innerWidth,h:v?.height??innerHeight,layoutHeight:innerHeight};
}
function useViewport(){
  const [view,setView]=useState(viewport);
  useLayoutEffect(()=>{
    const v=window.visualViewport;
    const update=()=>setView(viewport());
    window.addEventListener("resize",update);
    v?.addEventListener("resize",update);
    v?.addEventListener("scroll",update);
    return ()=>{
      window.removeEventListener("resize",update);
      v?.removeEventListener("resize",update);
      v?.removeEventListener("scroll",update);
    };
  },[]);
  return view;
}

// Track the actual control across responsive toolbars, scrolling drawers and lazy dialogs.
function useTarget(step,advance) {
  const [box,setBox]=useState(null);
  useLayoutEffect(()=>{
    if(!step)return;
    let frame,target,previous;
    const visual=window.visualViewport;
    const observer=new ResizeObserver(schedule);
    function measure(){
      frame=0;
      const next=target?.isConnected && target.matches(step.target) && visible(target)?target:find(step.target);
      if(target!==next){
        observer.disconnect();
        target=next;
        if(target){
          target.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
          observer.observe(target);
        }
      }
      const r=target?.getBoundingClientRect();
      const {x,y,w,h}=viewport();
      let left=r && Math.max(x,r.left),top=r && Math.max(y,r.top);
      let right=r && Math.min(x+w,r.right),bottom=r && Math.min(y+h,r.bottom);
      // A drawer or scrollable catalogue may clip part of a large canvas.
      for(let node=target?.parentElement;node && node!==document.body;node=node.parentElement){
        const style=getComputedStyle(node);
        if(style.display==="contents")continue;
        const bounds=node.getBoundingClientRect();
        if(style.overflowX && style.overflowX!=="visible"){
          left=Math.max(left,bounds.left);
          right=Math.min(right,bounds.right);
        }
        if(style.overflowY && style.overflowY!=="visible"){
          top=Math.max(top,bounds.top);
          bottom=Math.min(bottom,bounds.bottom);
        }
      }
      const coords=[left,top,right,bottom,innerWidth,innerHeight].join(",");
      if(coords===previous)return;
      previous=coords;
      setBox(r && right>left && bottom>top ? {step,left,top,right,bottom} : null);
    }
    function schedule(){
      if(!frame)frame=requestAnimationFrame(measure);
    }
    function click(event){
      if(event.target.closest?.(".dby-help") || !step.click || !target || event.target.closest?.(step.target)!==target || target.matches(':disabled,[aria-disabled="true"]'))return;
      // Let the editor run its own handlers. No synthetic clicks or document mutations.
      advance();
    }
    const changes=new MutationObserver(records=>{
      if(records.some(record=>!record.target.closest?.(".dby-help")))schedule();
    });
    changes.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","open","class","aria-expanded"]});
    const scroll=e=>{if(!e.target.closest?.(".dby-help"))schedule();};
    window.addEventListener("scroll",scroll,true);
    window.addEventListener("resize",schedule);
    visual?.addEventListener("resize",schedule);
    visual?.addEventListener("scroll",schedule);
    document.addEventListener("transitionend",schedule,true);
    document.addEventListener("click",click,true);
    measure();
    return ()=>{
      changes.disconnect();
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll",scroll,true);
      window.removeEventListener("resize",schedule);
      visual?.removeEventListener("resize",schedule);
      visual?.removeEventListener("scroll",schedule);
      document.removeEventListener("transitionend",schedule,true);
      document.removeEventListener("click",click,true);
    };
  },[step,advance]);
  return box?.step===step?box:null;
}

export default function Walkthrough({title,topics,prefs,onClose,pathname,onVisit,role,scope,initialGuide}) {
  const [chat,setChat]=useState(false);
  const [topic,setTopic]=useState(()=>topics.find(t=>t.id===initialGuide) || null);
  const [index,setIndex]=useState(0);
  const [mini,minimize]=useState(false);
  const [query,search]=useState("");
  const done=prefs.completed;
  const panel=useRef(null);
  const launcher=useRef(document.activeElement);
  const [destination,requestVisit]=useState(null);
  const step=topic?.steps[index];
  // Return to the library if a user leaves the page during a tour.
  const [previousPath,setPreviousPath]=useState(pathname);
  if(previousPath!==pathname){
    setPreviousPath(pathname);
    requestVisit(null);
    if(topic?.path!==pathname){
      setTopic(null);
      setIndex(0);
      minimize(false);
    }
  }
  function start(t){
    if(t.path && t.path!==pathname && destination!==t){
      requestVisit(t);
      return;
    }
    if(t.path && t.path!==pathname){
      onVisit(t.path,t.editorGuide?{state:{editorGuide:t.editorGuide}}:undefined);
      // The editor owns its steps and resolves targets after its canvas mounts.
      if(t.editorGuide){onClose();return;}
    }
    requestVisit(null);
    setIndex(0);
    setTopic(t);
    search("");
  }
  const advance=useCallback(()=>{
    setIndex(i=>Math.min(i+1,(topic?.steps?.length || 1)-1));
    minimize(false);
  },[topic]);
  const box=useTarget(step,advance);
  const close=useCallback(()=>{
    onClose();
    if(launcher.current?.isConnected)launcher.current.focus({preventScroll:true});
  },[onClose]);
  useEffect(()=>{
    function escape(e){
      if(e.key==="Escape"){
        e.preventDefault();
        e.stopImmediatePropagation();
        close();
      }
    }
    window.addEventListener("keydown",escape,true);
    return ()=>window.removeEventListener("keydown",escape,true);
  },[close]);
  useLayoutEffect(()=>{
    if(panel.current)panel.current.scrollTop=0;
    if(!topic)panel.current?.focus({preventScroll:true});
  },[topic,index,destination]);
  function menu(){
    setChat(false);
    setTopic(null);
    setIndex(0);
    minimize(false);
  }
  function finish(){
    const updated=[...new Set([...done,topic.id])];
    prefs.update({completed:updated});
    menu();
  }
  const words=query.trim().toLowerCase().split(/\s+/);
  const matches=topics.filter(t=>{
    const keywords=[t.title,t.description,t.group,...t.steps.map(step=>step.text)].join(" ").toLowerCase();
    return words.every(word=>keywords.includes(word));
  });
  const view=useViewport();
  const {panel:position,arrow,below,side}=guidePlacement(box,view,mini,topic);
  const Arrow=side==="left"?ArrowRight:side==="right"?ArrowLeft:below?ArrowUp:ArrowDown;
  return createPortal(<div className="dby-help">
    {box && !mini && <>
      <div aria-hidden="true" className="dby-help-focus" style={{left:box.left,top:box.top,width:box.right-box.left,height:box.bottom-box.top}}/>
      {arrow && <Arrow aria-hidden="true" className={side?"dby-help-arrow horizontal":"dby-help-arrow"} size={26} strokeWidth={3}
        style={arrow}/>}
    </>}
    <section ref={panel} role="dialog" aria-label={title} tabIndex={-1} style={topic || window.visualViewport?position:undefined}
      className={"dby-help-panel bg-surface text-ink border-line "+(topic?"is-step":"is-menu")}
      onKeyDown={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()}>
      <div className="dby-help-row">
        {topic && <button type="button" onClick={menu} aria-label="All guides"><ChevronLeft size={18}/></button>}
        <strong className="min-w-0 flex-1 truncate">{topic?.title || title}</strong>
        {topic && <button type="button" aria-label={mini?"Expand guide":"Minimize guide"} onClick={()=>minimize(!mini)}>{mini?"+":<Minus size={16}/>}</button>}
        <button type="button" onClick={close} aria-label="Exit guide"><X size={18}/></button>
      </div>
      {!topic && !destination && <div className="dby-help-row mb-3 rounded-xl bg-subtle p-1">
        <button type="button" aria-pressed={!chat} className="flex-1 font-semibold aria-pressed:bg-surface" onClick={()=>setChat(false)}>Guides</button>
        <button type="button" aria-pressed={chat} className="flex-1 font-semibold aria-pressed:bg-surface" onClick={()=>setChat(true)}>Ask DBY</button>
      </div>}
      <div hidden={!chat || !!topic || !!destination}>
        <HelpChat key={JSON.stringify([prefs.key,scope,pathname])} prefs={prefs} role={role} scope={scope} topics={topics} current={pathname?topics.find(t=>t.path===pathname)?.id:null} onGuide={start}/>
      </div>
      {destination ? <>
        <strong>{destination.title}</strong>
        <p>This guide opens another page. Save any unfinished work before you leave.</p>
        <div className="dby-help-row">
          <button type="button" onClick={()=>requestVisit(null)}>Stay here</button>
          <button type="button" className="ml-auto bg-action text-on-action" onClick={()=>start(destination)}>Open page and guide</button>
        </div>
      </> : !topic && chat ? null : !topic ? <>
        <input className="w-full rounded-lg border border-line bg-subtle px-3 py-3 text-base" aria-label="Find a guide"
          type="search" value={query} onChange={event=>search(event.target.value)} placeholder="Search guides"/>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer py-3 font-semibold">Guide preferences</summary>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={!prefs.muted} onChange={e=>prefs.update({muted:!e.target.checked})}/>
            Show automatic tips
          </label>
          <p className="text-xs text-muted">Preferences and completed guides are remembered in this browser. You can always open Help.</p>
          <button type="button" className="underline" disabled={!prefs.hidden.length}
            onClick={()=>prefs.update({hidden:[]})}>Restore dismissed tips</button>
          <button type="button" className="underline" disabled={!done.length}
            onClick={()=>prefs.update({completed:[]})}>Reset completed guides</button>
        </details>
        {!matches.length && <p>No guide found. Try a tool name.</p>}
        {[...new Set(matches.map(t=>t.group))].map(group=><div key={group}>
          <h3 className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{group}</h3>
          {matches.filter(t=>t.group===group).map(t=><button key={t.id} type="button" className="dby-help-topic hover:bg-subtle"
            onClick={()=>start(t)}>
            <span className="flex-1"><strong>{t.title}</strong><small className="block text-muted">{t.description}</small></span>
            {done.includes(t.id)?<Check aria-label="Completed" className="text-action" size={17}/>:<ChevronRight size={17}/>}
          </button>)}
        </div>)}
      </> : !mini && step && <>
        <div aria-live="polite" aria-atomic="true">
          <small className="text-action font-semibold">Step {index+1} of {topic.steps.length}</small>
          <p>{step.text}</p>
          {!box && <small className="text-muted">{step.hint || "Open the previous control to continue, or skip this step."}</small>}
        </div>
        <div className="dby-help-row">
          <button type="button" disabled={!index} onClick={()=>setIndex(index-1)}>Back</button>
          <button type="button" onClick={menu}>Skip guide</button>
          <button type="button" className="ml-auto bg-action text-on-action" onClick={index===topic.steps.length-1?finish:advance}>
            {index===topic.steps.length-1?"Finish":"Next"}<ChevronRight size={15}/>
          </button>
        </div>
      </>}
    </section>
  </div>,document.body);
}
