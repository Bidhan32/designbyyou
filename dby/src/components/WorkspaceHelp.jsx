import {lazy,Suspense,useState} from "react";
import {useLocation} from "react-router-dom";
import {CircleHelp} from "lucide-react";
import GuideTip from "./GuideTip";
import {GuideContext} from "./guideContext";
import {useGuidePreferences} from "./guidePreferences";

const WorkspaceGuides=lazy(()=>import("./WorkspaceGuides"));
const introductions={
  showcase:"New to My Runway? Learn how to add your photo and choose a garment.",
  explore:"Explore featured looks and find designs in the gallery.",
  projects:"See where your saved designs and uploaded work live.",
  tools:"Find the right tool for your first design."
};

export default function WorkspaceHelp({role,userId,children}) {
  const [active,setActive]=useState(null);
  const [dismissed,hide]=useState(null);
  const {pathname,key}=useLocation();
  const page=pathname.slice(("/"+role+"/").length);
  const prefs=useGuidePreferences(role,userId,"workspace");
  const open=active!==null;
  const context={prefs,page,open,start:setActive,dismissed:dismissed===key,dismiss:()=>hide(key)};
  return <GuideContext.Provider value={context}>
    {!open && userId && Object.hasOwn(introductions,page) &&
      <GuideTip welcome prefs={prefs} id={page} onStart={setActive}>{introductions[page]}</GuideTip>}
    {children}
    <button type="button" aria-expanded={open} aria-label="Help and walkthroughs"
      title="Help and walkthroughs" hidden={open} onClick={()=>{if(Object.hasOwn(introductions,page))prefs.dismiss("welcome");setActive("");}}
      className="fixed z-30 right-3 bottom-[max(12px,env(safe-area-inset-bottom))] rounded-full border border-line bg-surface text-ink shadow-lg hover:bg-subtle focus-visible:outline-2 focus-visible:outline-action">
      <span className="flex min-h-11 min-w-11 items-center justify-center gap-2 sm:px-4">
        <CircleHelp size={20} className="text-action"/><span className="hidden text-sm font-semibold sm:inline">Help</span>
      </span>
    </button>
    {open && <Suspense fallback={null}>
      <WorkspaceGuides key={userId} role={role} userId={userId} pathname={pathname}
        initialGuide={active} prefs={prefs} onClose={()=>setActive(null)}/>
    </Suspense>}
  </GuideContext.Provider>;
}
