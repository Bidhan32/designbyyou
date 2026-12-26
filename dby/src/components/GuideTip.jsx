import {useContext} from "react";
import {Lightbulb,X} from "lucide-react";
import {GuideContext} from "./guideContext";

export default function GuideTip({prefs,id,onStart,onDismiss,children,welcome=false}){
  if(!prefs.allowed(id) || (welcome && (prefs.completed.length || !prefs.allowed("welcome"))))return null;
  function dismiss(permanent){
    if(welcome || permanent)prefs.dismiss(welcome?"welcome":id);
    onDismiss?.();
  }
  return <aside aria-label={welcome?"Getting started":"Suggested guide"}
      className="flex shrink-0 flex-wrap items-center gap-x-2 border-y border-line bg-subtle px-3 py-1 text-left text-xs text-ink">
    <div className="flex min-w-0 flex-[1_1_185px] items-center gap-2 py-1">
      <Lightbulb aria-hidden="true" className="shrink-0 text-action" size={16}/>
      <span>{children}</span>
    </div>
    <div className="ml-auto flex items-center gap-2">
      <button type="button" className="min-h-11 px-1 font-semibold text-action"
        onClick={()=>{dismiss(false);onStart(id);}}>{welcome?"Start tour":"Show me how"}</button>
      <button type="button" className="min-h-11 px-1 text-muted underline" onClick={()=>dismiss(true)}>Don't show again</button>
      <button type="button" aria-label="Dismiss suggestion" className="grid min-h-11 min-w-11 place-items-center"
        onClick={()=>dismiss(false)}><X size={16}/></button>
    </div>
  </aside>;
}

export function WorkspaceTip({id,children}){
  const context=useContext(GuideContext);
  if(!context || context.open || context.dismissed || context.page!==id)return null;
  return <GuideTip prefs={context.prefs} id={id} onStart={context.start}
    onDismiss={context.dismiss}>{children}</GuideTip>;
}
