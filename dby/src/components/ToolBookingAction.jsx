import SaveImage from "./SaveImage";
import ToolHandoffAction from "./ToolHandoffAction";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import API from "../api/axios";
import { useAuth } from "../context/AuthContext.helpers.js";

import { bookingPreview } from "./bookingReference";

export default function ToolBookingAction({ tool, generatedAt, src, views, bookingUrl, bookingId, onSaved, destinationSources, destinationModels, blockedDestinations }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [excluded, setExcluded] = useState([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const options = (views || [{ label: "Result", src }]).filter(view => view.src);
  if (!options.length || !user?.id) return null;
  const selected = options.filter(view => !excluded.includes(view.label));
  const personal = tool === "Virtual Try-On";
  async function attach() {
    setBusy(true);
    setMessage("");
    try {
      const images = await Promise.all(selected.map(async view => ({ label: view.label, src: await bookingPreview(view.src) })));
      const reference = { tool, images };
      if (bookingId) {
        await API.put(`/p2p-bookings/${encodeURIComponent(bookingId)}/try-on-reference`, { reference });
        onSaved?.();
        setMessage("Try-on reference saved to this booking.");
      } else {
        const id = crypto.randomUUID();
        sessionStorage.setItem("booking-tool:" + user.id, JSON.stringify({ id, reference }));
        const destination = new URL(bookingUrl || "/creator/bookings/new", window.location.origin);
        destination.searchParams.set("tool_draft", id);
        navigate(destination.pathname + destination.search);
      }
    } catch (err) {
      const fallback = err.name === "QuotaExceededError"
        ? "Your browser has run out of space to save this booking draft."
        : bookingId ? "Could not save the reference to this booking. Please try again."
          : "Could not prepare the image or save the booking draft in this browser. Please try again.";
      setMessage(err.response?.data?.message || fallback);
    } finally { setBusy(false); }
  }
  return <div className="my-3 space-y-2 text-sm">
    {user.role === "creator" && <ToolHandoffAction options={options} owner={user.id} currentTool={tool} renderSave={tool==="Uploaded design"||tool==="Sketch to Image"?null:selected=>
        <SaveImage tool={tool} src={selected.src} label={selected.label} generatedAt={generatedAt}
          all={options.filter(option=>option.original!==true)}/>} destinationSources={destinationSources} destinationModels={destinationModels} blockedDestinations={blockedDestinations} />}
    {views && <fieldset><legend className="text-xs font-semibold">Views to share with the designer</legend>
      <div className="flex flex-wrap gap-3">{options.map(({ label }) => <label key={label}>
        <input type="checkbox" checked={!excluded.includes(label)} onChange={e => setExcluded(e.target.checked ? excluded.filter(v => v !== label) : [...excluded, label])} /> {label}
      </label>)}</div></fieldset>}
    {personal && <label className="block"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> Share this generated try-on image with the designer</label>}
    <button type="button" disabled={busy || !selected.length || (personal && !consent)} onClick={attach}
      className="min-h-9 rounded-md bg-action px-4 py-2 text-sm font-semibold text-on-action disabled:opacity-50">
      {busy ? "Preparing reference…" : bookingId ? "Save as booking try-on reference" : "Book a designer"}
    </button>
    {message && <p role="status">{message}</p>}
  </div>;
}
