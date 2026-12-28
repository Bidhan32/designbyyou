// Store each pre-checkout reference independently. A server draft takes over after creation.
const prefix=owner=>"booking-tool:"+owner+":";
const path="/creator/bookings/new";
export const scheduleStorageKey=(owner,entry)=>"booking-schedule:"+owner+":"+entry;

export function saveBookingReference(owner,reference,url=path){
  if(!owner)throw Error("Sign in before preparing a booking.");
  const destination=new URL(url||path,window.location.origin);
  if(destination.pathname!==path)throw Error("Invalid booking destination.");
  const id=crypto.randomUUID();
  destination.searchParams.delete("booking_id");
  destination.searchParams.set("tool_draft",id);
  const href=path+destination.search;
  sessionStorage.setItem(prefix(owner)+id,JSON.stringify({id,href,reference,created:Date.now()}));
  return href;
}

export function readBookingReference(owner,id){
  if(!owner||!id)return null;
  try{
    const raw=sessionStorage.getItem(prefix(owner)+id)??sessionStorage.getItem("booking-tool:"+owner);
    const draft=JSON.parse(raw);
    return draft?.id===id && Array.isArray(draft.reference?.images)?draft.reference:null;
  }catch{return null;}
}

export function removeBookingReference(owner,id){
  if(!owner||!id)return;
  try{
    sessionStorage.removeItem(prefix(owner)+id);
    sessionStorage.removeItem(scheduleStorageKey(owner,"tool:"+id));
    const legacy="booking-tool:"+owner;
    if(JSON.parse(sessionStorage.getItem(legacy))?.id===id)sessionStorage.removeItem(legacy);
  }catch{/* A storage failure must never interrupt payment handoff. */}
}

export function recentReferences(owner){
  if(!owner)return [];
  const list=[];
  try{
    for(let i=0;i<sessionStorage.length;i++){
      const key=sessionStorage.key(i);
      if(!key?.startsWith(prefix(owner)))continue;
      try{
        const {id,href,reference,created}=JSON.parse(sessionStorage.getItem(key));
        if(key!==prefix(owner)+id||!href.startsWith(path+"?")||typeof reference?.tool!=="string")continue;
        const query=new URL(href,window.location.origin).searchParams;
        if(query.get("tool_draft")===id&&!query.has("booking_id"))
          list.push({id,href,tool:reference.tool,created,title:query.get("design_title")});
      }catch{/* Skip an unreadable entry without affecting other drafts. */}
    }
  }catch{return [];}
  return list.sort((a,b)=>b.created-a.created);
}
