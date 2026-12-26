import {creditStatus} from "../../components/creditStatus";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import API from "../../api/axios";

const base = "/superadmin/finance";
const button = "min-h-9 rounded-md border border-line px-3 text-sm hover:bg-subtle disabled:opacity-50";
const input = "min-h-9 w-full rounded-md border border-line bg-surface px-2";
const tabs = { credits:"AI credit sales", paypal: "PayPal checks", followups: "Booking follow-ups", disputes: "Disputes", banks: "Bank verification", payouts: "Payout requests", transactions: "Transactions" };
const endpoints = { credits:"credit-packs", paypal: "paypal-expiry", followups: "follow-ups", disputes: "disputes", banks: "bank-accounts", payouts: "manual-payouts", transactions: "transactions" };

function amount(value, currency) {
  return `${currency || ""} ${Number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function SensitiveDetails({ url, hide }) {
  const [details, setDetails] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const close = () => { if (document.hidden) hide(false); };
    const timeout = window.setTimeout(() => hide(false), 60000);
    document.addEventListener("visibilitychange", close);
    API.get(url, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setDetails(data.data.bank_details);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.response?.data?.message || "Unable to retrieve transfer details.");
    });
    return () => {
      controller.abort();
      clearTimeout(timeout);
      document.removeEventListener("visibilitychange", close);
    };
  }, [url, hide]);
  return <div className="space-y-2 rounded-md border border-line p-3">
    {error ? <p role="alert">{error}</p> : !details ? <p>Loading bank details…</p> :
      <dl className="grid gap-2 sm:grid-cols-2">{Object.entries(details).filter(([,v]) => v).map(([key,value]) =>
        <div key={key}><dt className="capitalize text-muted">{key.replaceAll("_"," ")}</dt><dd className="break-all font-mono">{value}</dd></div>)}</dl>}
    <button className={button} onClick={() => hide(false)}>Close bank details</button>
  </div>;
}

function Review({ row, banks, onSaved }) {
  const [reveal, setReveal] = useState(false);
  const [action, setAction] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = row.status === "pending";
  const processing = row.status === "processing";
  const actions = banks ? { verified: "Verify account", rejected: "Reject account" } : {
    ...(pending ? { processing: "Start processing" } : {}),
    ...(processing ? { complete: "Record completed transfer" } : {}),
    ...((pending || processing) && !row.provider_transaction_id ? { fail: "Record failed payout" } : {}),
  };
  function select(next) {
    setAction(next); setConfirmed(false); setNote(""); setError(""); setReveal(false);
  }
  async function submit(event) {
    event.preventDefault();
    if (busy || !confirmed) return;
    setBusy(true);
    setError("");
    try {
      if (banks) {
        await API.patch(`${base}/bank-accounts/${row.id}/verification`, { status: action, review_version: row.review_version, ...(action === "rejected" ? { reason: note.trim() } : {}) });
      } else {
        const payload = action === "complete" ? { transfer_reference: note.trim(), sent_before_hold: !!row.held_booking && confirmed }
          : action === "fail" ? { reason: note.trim(), funds_sent: false } : {};
        const { data } = await API.post(`${base}/manual-payouts/${row.id}/${action}`, payload);
        if (data.idempotent) return onSaved(data.message || "This payout was already updated.");
      }
      onSaved(banks ? `Bank account ${action}.` : "Payout updated.");
    } catch (err) {
      if (err.response?.status === 409) return onSaved(err.response.data?.message || "The record changed. The queue has been refreshed.");
      setError(err.response?.data?.message || "Unable to confirm the update. Refresh to check its status.");
    } finally { setBusy(false); }
  }
  if (!banks && row.held_booking && pending) return <p role="alert" className="mt-3 break-words font-semibold">On hold for disputed booking {row.held_booking}. Do not send funds. If already sent, reconcile the bank reference before taking further action.</p>;
  const url = banks ? `${base}/bank-accounts/${row.id}?version=${encodeURIComponent(row.review_version)}` : `${base}/manual-payouts/${row.id}`;
  return <div className="mt-3 space-y-3 border-t border-line pt-3">
    <p className="break-all font-mono text-xs">{row.id}</p>
    {processing && row.held_booking && <p role="alert">On hold. Do not send money. Only record a transfer already sent before the hold. Check your bank records first.</p>}
    {!banks && !row.held_booking && (pending || processing) && <p className="font-semibold">Amount to transfer for this withdrawal {amount(row.amount,row.currency)}. Refresh and check the verified bank details before sending. Recording the transfer does not send money.</p>}
    {row.failure_reason && <p>Reason: {row.failure_reason}</p>}
    {row.provider_transaction_id && <p>Transfer reference: {row.provider_transaction_id}</p>}
    {row.bank_account_snapshot_warning && <p role="alert">{row.bank_account_snapshot_warning}</p>}
    {!action && <div className="flex flex-wrap gap-2">
      {(banks || (processing && !row.held_booking && row.bank_account_snapshot_consistent)) && !reveal &&
        <button className={button} onClick={() => setReveal(true)}>View bank details</button>}
      {Object.entries(actions).map(([key,label]) => <button key={key} className={button} onClick={() => select(key)}>{label}</button>)}
    </div>}
    {reveal && <SensitiveDetails url={url} hide={setReveal} />}
    {action && <form className="max-w-lg space-y-3" onSubmit={submit}>
      <h3 className="font-semibold">{actions[action]}</h3>
      {action === "rejected" && <label className="block">Reason shown to designer
        <textarea className={input} required minLength={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>}
      {(action === "complete" || action === "fail") && <label className="block">{action === "complete" ? "Bank transfer reference" : "Reason for failure"}
        <input className={input} required minLength={3} maxLength={action === "complete" ? 160 : 1000} value={note} onChange={e => setNote(e.target.value)} /></label>}
      <label className="flex items-start gap-2"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
        {action === "complete" ? (row.held_booking ? "I verified this transfer was sent before the hold." : "I confirmed the external bank transfer was sent.") : action === "fail" ? "I confirmed no funds were sent. Restore the reserved amount to the designer’s wallet." :
          banks ? "I reviewed this account and confirm this decision." : "I am taking this payout for processing."}</label>
      <div className="flex gap-2"><button className={button} disabled={!confirmed || busy}>{busy ? "Saving…" : "Confirm"}</button>
        <button type="button" className={button} disabled={busy} onClick={() => select("")}>Cancel</button></div>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

function Dispute({row,onSaved}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const coverage=e.currentTarget.elements.coverage.value.trim();
    setBusy(true);
    try {
      await API.post(base+"/disputes/"+encodeURIComponent(row.id)+"/reconcile",
        {coverage,version:row.review_version,confirmed:true});
      onSaved();
    } catch(err) { setError(err.response?.data?.message || "Unable to record review. Refresh before retrying."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2 break-words">
    <strong>{row.full_name} &middot; {row.status} &middot; {row.amount ? amount(row.amount/100,row.currency) : "Amount unavailable"}</strong>
    <p>Booking {row.booking_id} &middot; {row.dispute_hold ? "Booking on hold" : "No booking hold"}</p>
    <p>Stripe dispute {row.id} &middot; Payment {row.stripe_payment_intent_id}</p>
    <details><summary>Last 10 recorded transfers for this designer across all bookings</summary>
      {row.transfers?.map(t=><p key={t.provider_transaction_id}>{amount(t.amount,t.currency)} &middot; {t.provider_transaction_id}</p>) || "None recorded."}
    </details>
    {row.reviewed_at ? <p>Reviewed by {row.reviewer} on {new Date(row.reviewed_at).toLocaleString()}. {row.coverage}</p>
      : row.closed && row.status==="lost" && row.amount && row.currency && <form className="space-y-2" onSubmit={submit}>
        <label>How was the loss covered? Include a reconciliation reference. Exclude bank details.
          <textarea required minLength={12} maxLength={1000} className={input} name="coverage"/></label>
        <label className="block"><input type="checkbox" required/> I verified that the loss is covered. This clears only this dispute's hold and does not send money or adjust balances.</label>
        <button className={button} disabled={busy}>Record review and clear this hold</button>
        {error && <p role="alert">{error}</p>}
      </form>}
  </div>;
}

function PayPalCheck({ row, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy || !confirmed || reason.trim().length < 12) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(base + "/paypal-expiry/" + encodeURIComponent(row.id) + "/resolve", {
        order_id: row.order_id, review_version: row.review_version, confirmed, reason: reason.trim(),
      });
      onSaved(data.message);
    } catch (err) {
      setError(err.response?.data?.message || "Could not confirm the result. Refresh PayPal checks.");
      setConfirmed(false);
      setBusy(false);
    }
  }
  return <div className="space-y-2 break-words">
    <div className="flex flex-wrap justify-between gap-2">
      <strong>{row.needs_review ? "Needs review" : "Retry scheduled"}</strong>
      {row.amount_cents != null && <strong>{amount(row.amount_cents / 100, row.currency)}</strong>}
    </div>
    <p>{row.reason === "paypal_http_404" ? "PayPal order unavailable. Payment verification required." : row.reason.replaceAll("_", " ")}</p>
    <p className="break-all">Booking {row.id} &middot; {row.status.replaceAll("_", " ")}</p>
    <p className="break-all">PayPal order {row.order_id || "unavailable"} &middot; {row.payment_status?.replaceAll("_"," ") || "No local payment record"}</p>
    <p>Created {new Date(row.created_at).toLocaleString()}</p>
    <p className="text-sm text-muted">Last checked {new Date(row.checked_at).toLocaleString()} &middot; Attempts {row.attempts}</p>
    <p className="text-sm text-muted">Next check {new Date(row.retry_at).toLocaleString()}</p>
    {row.needs_review && !row.can_resolve && <p>Check merchant activity. Manual cancellation is unavailable for this payment.</p>}
    {row.can_resolve && (!editing ? <button className={button} onClick={() => setEditing(true)}>Resolve as unpaid</button> :
      <form className="space-y-3 rounded-md border border-line p-3" onSubmit={submit}>
        <p>Check the correct PayPal business account from the booking date through today. Match the order, amount and currency. Leave this open if anything is uncertain.</p>
        <label className="block">Review reason
          <input className={input} required minLength={12} maxLength={400} disabled={busy}
            placeholder="Describe the checks without personal or bank details" value={reason} onChange={e => setReason(e.target.value)} />
        </label>
        <label className="flex items-start gap-2">
          <input className="mt-1 size-5 shrink-0" type="checkbox" required checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} />
          I checked the merchant report and found no payment, pending transaction or refund for this order.
        </label>
        <p className="text-sm">This rechecks PayPal before cancelling the draft. Your decision will be recorded in Activity. No charge or refund will be issued.</p>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button className={button} type="button" disabled={busy} onClick={() => {setEditing(false); setConfirmed(false); setReason(""); setError("");}}>Keep open</button>
          <button className={button} type="submit" disabled={busy || !confirmed || reason.trim().length < 12}>{busy ? "Checking PayPal..." : "Recheck and cancel draft"}</button>
        </div>
      </form>)}
  </div>;
}

function Queue({ tab }) {
  const [checking,setChecking]=useState(null);
  async function checkPayment(id){
    if(checking)return;
    setChecking(id);
    try{
      const {data}=await API.post(base+"/credit-packs/"+id+"/check",{},{timeout:65000});
      setMessage(data.state==="changed"?"Already checked or in progress. Refresh for the latest status.":"Payment check finished. See the updated status.");
      refresh();
    }catch{setMessage("Payment check unavailable. Refresh before retrying.");}
    finally{setChecking(null);}
  }
  const [status, setStatus] = useState("pending");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(null);
  function refresh() {
    setRows(null); setError(""); setOpen(null); setRevision(n => n+1);
  }
  useEffect(() => {
    const controller = new AbortController();
    API.get(`${base}/${endpoints[tab]}`, { params: { limit: 25, offset, ...(tab === "payouts" ? { status } : tab==="credits"?{review:status==="review"}:{}) }, signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data.data)) throw new Error("Unexpected queue response");
        if (!controller.signal.aborted) setRows(data.data);
      }).catch(err => {
        if (!controller.signal.aborted) setError(err.response?.data?.message || "Unable to load this list.");
      });
    return () => controller.abort();
  }, [tab, status, offset, revision]);
  return <section className="space-y-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {tab==="credits" && <label><input type="checkbox" checked={status==="review"} onChange={e=>{setStatus(e.target.checked?"review":"all");setOffset(0);refresh();}}/> Unresolved only</label>}
      {tab === "payouts" ? <label>Status <select className={button} value={status} onChange={e => { setStatus(e.target.value); setOffset(0); refresh(); }}>
        {["pending","processing","completed","failed","cancelled"].map(s => <option key={s}>{s}</option>)}</select></label> :
        <h2 className="font-semibold">{tab === "banks" ? "Awaiting verification" : tabs[tab]}</h2>}
      <button className={button} onClick={refresh}>Refresh</button>
    </div>
    {message && <p role="status">{message}</p>}
    {error ? <p role="alert">{error}</p> : rows === null ? <p role="status">Loading…</p> : !rows.length ? <p>No records on this page.</p> :
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">{rows.map(row =>
        <li className="p-3" key={row.id}>{tab === "credits" ? <div className="space-y-1 break-words text-sm">
          <strong>{row.credits} credits &middot; USD {(row.amount_cents/100).toFixed(2)} &middot; {row.provider}</strong>
          <p>{creditStatus(row)} &middot; {new Date(row.paid_at||row.created_at).toLocaleString()}</p>
          <p>Creator {row.creator_id}</p><p>Order {row.provider_order}</p>
          {row.capture_id && <p>Payment {row.capture_id}</p>}
          {row.last_checked_at && <p>Last checked {new Date(row.last_checked_at).toLocaleString()}</p>}
          {row.next_check_at && <p>Next check {new Date(row.next_check_at).toLocaleString()}</p>}
          {!row.paid_at && <button type="button" disabled={!!checking} className={button} onClick={()=>checkPayment(row.id)}>{checking===row.id?"Checking...":"Check with provider"}</button>}
          {!!row.refunded_cents && <p>Refunded USD {(row.refunded_cents/100).toFixed(2)}</p>}
        </div> : tab === "paypal" ? <PayPalCheck row={row} onSaved={msg => { setMessage(msg); refresh(); }} /> : tab === "followups" ? <div className="space-y-1 break-words">
          <strong>{row.status==="funded" ? "Designer response overdue" : row.status.startsWith("review") ? "Creator review overdue" : "Delivery overdue"}</strong>
          <p>{row.creator} &middot; {row.designer} &middot; {row.status.replaceAll("_"," ")}</p>
          <p>Booking {row.id} &middot; Due {new Date(row.due).toLocaleString()}</p>
          {row.dispute_hold && <Link className="underline" to="?tab=disputes">Payment on hold. Review dispute</Link>}
          <p>Contact {row.contact}</p>
        </div> : tab === "disputes" ? <Dispute row={row} onSaved={()=>{setMessage("Review recorded. Other holds remain in effect."); refresh();}}/> : tab === "transactions" ? <>
          <p className="font-medium">{row.transaction_type} · {amount(row.gross_amount,row.currency)}</p>
          <p className="break-all font-mono text-xs text-muted">{new Date(row.created_at).toLocaleString()} · {row.id}</p>
        </> : <>
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0">
            <p className="font-semibold">{row.full_name}</p><p className="break-all text-muted">{row.email}</p>
            {tab === "banks" ? <p>{row.account_holder_name} · {row.bank_name} · {row.country_code} · {row.currency} · ending {row.iban_last4 || row.account_number_last4 || "unavailable"}</p> :
              <p>{row.held_booking && ["pending","processing"].includes(row.status) && <strong>Payment on hold. </strong>}{amount(row.amount,row.currency)} · {row.destination_summary} · {row.status}</p>}
          </div><button className={button} aria-expanded={open === row.id} onClick={() => setOpen(open === row.id ? null : row.id)}>{open === row.id ? "Close" : "Review"}</button></div>
          {open === row.id && <Review row={row} banks={tab === "banks"} onSaved={msg => { setMessage(msg); refresh(); }} />}
        </>}</li>)}</ul>}
    {(offset > 0 || rows?.length === 25) && <div className="flex items-center gap-2">
      <button className={button} disabled={!offset} onClick={() => { setOffset(offset-25); refresh(); }}>Previous</button>
      <span>Page {offset/25+1}</span><button className={button} disabled={rows?.length !== 25} onClick={() => { setOffset(offset+25); refresh(); }}>Next</button>
    </div>}
  </section>;
}

export default function AdminFinance() {
  const [params] = useSearchParams();
  const tab = Object.hasOwn(tabs, params.get("tab")) ? params.get("tab") : "banks";
  return <main className="mx-auto max-w-5xl space-y-4 text-ink">
    <h1 className="text-xl font-semibold">Finance</h1>
    <nav aria-label="Finance" className="flex flex-wrap gap-2">{Object.entries(tabs).map(([key,label]) =>
      <Link key={key} to={`?tab=${key}`} aria-current={tab === key ? "page" : undefined} className={button + " inline-flex items-center " + (key === tab ? "bg-subtle font-semibold" : "")}>{label}</Link>)}</nav>
    <Queue key={tab} tab={tab} />
  </main>;
}
