import React, {useEffect,useRef,useState} from "react";
import API from "../api/axios";
import {optimizeImage} from "./optimizeImage.js";

const statusNames={verified:"Verified",pending:"Awaiting review",rejected:"Declined",not_submitted:"Not submitted"};
const control="block w-full min-w-0 rounded-lg border border-line bg-canvas p-2 text-base text-ink";

export default function AccountVerification({user,challenge}) {
  const path=challenge?"/auth/application":"/auth/verification";
  const [info,setInfo]=useState(null);
  const [link,setLink]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [revision,refresh]=useState(0);
  const file=useRef(null);
  const headers=challenge?{Authorization:"Application "+challenge}:{};
  useEffect(()=>{
    const controller=new AbortController();
    setMessage("");
    API.get(path,{signal:controller.signal,headers:challenge?{Authorization:"Application "+challenge}:{}})
      .then(({data})=>{
        if(controller.signal.aborted)return;
        setInfo(data.data);
        setLink(data.data.portfolio_url || "");
      }).catch(err=>{
        if(!controller.signal.aborted)setMessage(err.response?.data?.message || "Could not load verification. Try refreshing.");
      });
    return ()=>controller.abort();
  },[challenge,path,revision,user?.id]);

  const canUpload=["not_submitted","rejected"].includes(info?.status);
  async function save(event){
    event.preventDefault();
    if(busy)return;
    const upload=file.current?.files?.[0];
    const payload=new FormData();
    if(challenge && link.trim() && link.trim()!==info.portfolio_url)payload.append("portfolio_url",link.trim());
    if(!upload && !payload.has("portfolio_url"))return setMessage("Choose a document or add a new portfolio link.");
    setBusy(true);
    setMessage("");
    try {
      if(upload){
        const prepared=await optimizeImage(upload,5*1024*1024,{allowWebP:false});
        if(!prepared.size || prepared.size>5*1024*1024)return setMessage("Choose a non-empty document up to 5 MB.");
        payload.append("identityDocument",prepared);
      }
      const {data}=await API.post(path,payload,{headers});
      setInfo(data.data);
      setLink(data.data.portfolio_url || "");
      setMessage(upload?"ID submitted for private review.":"Portfolio saved.");
    } catch(err){
      setMessage(err.response?.data?.message || "Could not save. Check your file and try again.");
    } finally {setBusy(false);}
  }

  const fields=user && [
    ["name",user.full_name],["email",user.is_email_verified],
    ["profile photo",user.profile_image_url || user.profile_image],
    ...(user.role==="designer"?[["portfolio",user.portfolio_url],["bio",user.bio]]:[["design interests",user.preferred_category]])
  ];
  const missing=fields?.filter(([,value])=>!value).map(([label])=>label);
  const percent=fields?Math.round(100*(fields.length-missing.length)/fields.length):0;
  return <section className="my-4 min-w-0 space-y-3 rounded-xl border border-line bg-surface p-4 text-sm text-ink">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">{challenge?"Update your designer application":"Profile and verification"}</h2>
      <button type="button" className="min-h-11 underline" disabled={busy} onClick={()=>refresh(n=>n+1)}>Refresh status</button>
    </div>
    {fields && <div>
      <p>Profile {percent}% complete</p>
      <progress className="w-full accent-current" value={percent} max="100"/>
      {missing.length>0 && <p className="text-muted">Complete your profile by adding your {missing.join(", ")}.</p>}
    </div>}
    {challenge && <p>Admin approval is still pending. You have 10 minutes to add optional details before signing in again.</p>}
    {info && <p>ID status <strong>{statusNames[info.status]}</strong></p>}
    {info?.status==="rejected" && <p>Upload a clearer copy with the entire document visible.</p>}
    {info && (canUpload || challenge) && <form onSubmit={save} className="space-y-3">
      {challenge && <label className="block">Portfolio link (optional)
        <input className={control} type="url" placeholder="https://" maxLength={2048} value={link} disabled={busy} onChange={e=>setLink(e.target.value)}/>
      </label>}
      {canUpload && <label className="block">Identity document (optional)
        <input className={control} ref={file} type="file" accept="image/jpeg,image/png,application/pdf" disabled={busy}/>
        <span className="text-xs text-muted">JPG, PNG or PDF up to 5 MB. Reviewed privately by an admin. {user?.role==="creator" && "Referral rewards require ID approval."}</span>
      </label>}
      <button className="min-h-11 rounded-lg bg-action px-4 font-semibold text-on-action disabled:opacity-50" disabled={busy}>
        {busy?"Saving...":challenge?"Update application":info.status==="rejected"?"Resubmit ID":"Submit ID"}
      </button>
    </form>}
    <p role="status">{message}</p>
  </section>;
}
