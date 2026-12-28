import {useState} from "react";
import {recentReferences,removeBookingReference} from "./bookingDrafts";

export default function BookingDraftList({owner}){
  const [items,setItems]=useState(()=>recentReferences(owner));
  if(!items.length)return null;
  return <details className="my-3 rounded-lg border border-line p-3 text-sm">
    <summary className="cursor-pointer py-2 font-semibold">Resume a reference in this tab ({items.length})</summary>
    <p className="text-muted">These references have not been sent to a designer. Opening one replaces the current form.</p>
    {items.map(({id,href,tool,title,created})=><div key={id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
      <a className="min-w-0 flex-1 break-words py-3 underline" href={href}>{title||tool} - {new Date(created).toLocaleString()}</a>
      <button type="button" className="min-h-11 px-2" onClick={()=>{
        if(!window.confirm("Remove this unsent reference and its booking details from this tab?"))return;
        removeBookingReference(owner,id);
        setItems(recentReferences(owner));
      }}>Remove</button>
    </div>)}
  </details>;
}