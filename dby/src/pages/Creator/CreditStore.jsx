import {useEffect,useRef,useState} from "react";
import {creditStatus} from "../../components/creditStatus";
import {Link} from "react-router-dom";
import API from "../../api/axios";
import CreatorCreditBalance from "../../components/CreatorCreditBalance";
import PayPalButton from "../../components/PayPalSandboxButton";

const base="/creators/credit-packs";
const prices=["Starter","Standard","Pro","Premium"];
const usd=cents=>"$"+(cents/100).toFixed(2);
const failure="Payment not confirmed. Check your purchase history before trying again.";
export default function CreditStore(){
  const [data,setData]=useState(null);
  const [pack,select]=useState(100);
  const [paypal,setPaypal]=useState(null);
  const [revision,refresh]=useState(0);
  const [busy,setBusy]=useState(false);
  const [notice,notify]=useState(()=>new URLSearchParams(location.search).has("credit_cancelled")?"Card checkout cancelled.":"");
  const [offset,setOffset]=useState(0);
  const pending=useRef({});
  const orders=useRef(new Map());
  const confirming=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    async function load(){
      const id=new URLSearchParams(location.search).get("credit_purchase");
      if(id && /^[a-f0-9-]{36}$/i.test(id)){
        try{
          const response=await API.post(base+"/"+id+"/confirm",{},{signal});
          if(!signal.aborted){
            notify(response.data.credits+" credits confirmed. Your membership is unchanged.");
            window.history.replaceState(window.history.state,"",location.pathname);
          }
        }catch{if(!signal.aborted)notify(failure);}
      }
      const result=await API.get(base,{signal,params:{offset}});
      if(!signal.aborted)setData(result.data);
    }
    load().catch(()=>{if(!signal.aborted)notify("Credit packs are unavailable. Refresh to try again.");});
    API.get("/p2p-bookings/paypal/config",{signal}).then(({data})=>{
      if(!signal.aborted && data.enabled)setPaypal(data.clientId);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[revision,offset]);
  async function prepare(provider){
    const key=provider+pack;
    const id=pending.current[key] ||= crypto.randomUUID();
    try{
      const {data}=await API.post(base,{provider,credits:pack,id});
      if(provider==="paypal")orders.current.set(data.orderId,id);
      return data;
    }catch(error){
      if(error.response?.status===409 || error.response?.status===404){
        delete pending.current[key];
        refresh(n=>n+1);
      }
      throw error;
    }
  }
  function closePayPal(){
    const key="paypal"+pack;
    const id=pending.current[key];
    delete pending.current[key];
    if(id)API.post(base+"/"+id+"/close").catch(()=>{}).finally(()=>refresh(n=>n+1));
  }
  async function card(){
    if(busy)return;
    setBusy(true);notify("");
    try{
      const {url}=await prepare("stripe");
      if(new URL(url).origin!=="https://checkout.stripe.com")throw Error();
      window.location.assign(url);
    }catch{notify(failure);setBusy(false);}
  }
  async function confirm(id,orderId){
    if(confirming.current || !id)return;
    confirming.current=true;
    setBusy(true);
    try{
      const response=await API.post(base+"/"+id+"/confirm",{orderId},{timeout:65000});
      notify(response.data.credits+" credits confirmed. Your membership is unchanged.");
      pending.current={};
      setOffset(0);
    }catch(error){
      const state=error.response?.data?.state;
      if(state==="expired" || state==="closed")delete pending.current["paypal"+pack];
      notify(state==="expired"?"Checkout expired. Choose a pack to start a new checkout.":failure);
    }
    finally{confirming.current=false;setBusy(false);refresh(n=>n+1);}
  }
  return <div className="mx-auto max-w-5xl px-4 py-8 text-ink sm:py-12">
    <Link to="/creator/wallet" className="text-sm text-muted underline">← Wallet & billing</Link>
    <h1 className="mt-6 text-3xl font-semibold tracking-tight">Buy AI credits</h1>
    <p className="mt-2 max-w-2xl text-sm text-muted">One-time purchase. Monthly credits are used first. Purchased credits never expire and do not change your plan or referral points.</p>
    <CreatorCreditBalance store refreshKey={data}/>
    {notice && <p role="status" className="my-4 rounded-lg border border-line bg-subtle p-4">{notice}</p>}
    {!data ? <button type="button" className="my-4 underline" onClick={()=>refresh(n=>n+1)}>Refresh packs</button> : <>
      <p className="text-sm text-muted">Includes {data.purchased.toLocaleString()} unused purchased credits.</p>
      <fieldset disabled={busy} className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <legend className="mb-3 font-semibold">Select a pack</legend>
        {Object.entries(data.packs).map(([count,cents],i)=>
          <label key={count} className="cursor-pointer rounded-xl border-2 border-line bg-surface p-3 has-checked:border-action has-checked:bg-subtle sm:p-5">
            <span className="flex justify-between gap-2 text-sm">{prices[i]}<input type="radio" name="credits" checked={pack===Number(count)} onChange={()=>{select(Number(count));notify("");}}/></span>
            <strong className="mt-5 block text-2xl">{Number(count).toLocaleString()}</strong>
            <span className="text-sm text-muted">AI credits</span>
            <span className="mt-4 block font-semibold">{usd(cents)}</span>
          </label>)}
      </fieldset>
      <div className="my-6 flex flex-wrap items-start justify-between gap-5 rounded-xl border border-line p-5">
        <div><p className="text-sm text-muted">{pack.toLocaleString()} AI credits · One payment</p>
          <p className="mt-2 text-xl font-semibold">Total {usd(data.packs[pack])} USD</p>
        </div>
        <div className="grid w-full max-w-sm gap-3">
          {data.card && <button className="min-h-12 rounded-md bg-action px-4 font-semibold text-on-action disabled:opacity-60" type="button" disabled={busy} onClick={card}>Pay by card with Stripe</button>}
          {paypal && <PayPalButton key={pack} clientId={paypal} expectedTotal={data.packs[pack]} onBusy={setBusy}
            preparePack={async()=>{const result=await prepare("paypal");return result.orderId;}}
            onCancelPack={closePayPal} onApprove={order=>confirm(orders.current.get(order),order)} onFailure={()=>notify(failure)}/>}
          {!paypal && !data.card && <p>Checkout is currently unavailable.</p>}
        </div>
      </div>
      <div className="flex items-center justify-between"><h2 className="font-semibold">Purchase history</h2>
        <button type="button" disabled={busy} onClick={()=>refresh(n=>n+1)} className="min-h-11 text-sm underline">Refresh</button></div>
      {!data.history.length && <p className="text-sm text-muted">No purchases yet.</p>}
      {data.history.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-4 text-sm">
        <div><strong>{row.credits} credits · {usd(row.amount_cents)}</strong><p className="text-muted">{row.provider} · {new Date(row.created_at).toLocaleString()}</p></div>
        <span>{creditStatus(row)}{row.refunded_cents>0?" "+usd(row.refunded_cents):""}</span>
        {!row.paid_at && row.check_state!=="expired" && <button type="button" disabled={busy} className="min-h-11 underline" onClick={()=>confirm(row.id)}>Check payment</button>}
      </div>)}
      {(offset>0 || data.hasMore) && <nav aria-label="Purchase history" className="flex justify-between">
        <button disabled={!offset || busy} className="min-h-11 disabled:opacity-40" onClick={()=>setOffset(offset-12)}>Previous</button>
        <span className="py-3">Page {offset/12+1}</span>
        <button disabled={!data.hasMore || busy} className="min-h-11 disabled:opacity-40" onClick={()=>setOffset(offset+12)}>Next</button>
      </nav>}
    </>}
  </div>;
}
