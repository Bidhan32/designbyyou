import { useEffect, useState } from "react";
import { MessageCircle, RefreshCw, Video } from "lucide-react";
import API from "../api/axios";

const eligible = new Set(["progress", "review_prototype", "final_production", "review_final", "completed"]);

function chatLink(value) {
  try {
    const url = new URL(value);
    if (url.origin === "https://wa.me" && !url.username && !url.password &&
        /^\/[1-9]\d{7,14}$/.test(url.pathname)) return url.href;
  } catch {
    // Never render a malformed link.
  }
  return null;
}

export default function BookingContactCard({ booking, role, routeId, userId, name, avatar }) {
  const status = String(booking?.status || "").trim().toLowerCase();
  if (!eligible.has(status) || !booking.id || booking.id !== routeId || !userId ||
      booking.refunded_at || booking.refund_status === "succeeded" || booking.dispute_hold ||
      !["creator", "designer"].includes(role) || booking[role + "_id"] !== userId) return null;
  const partner = role === "creator" ? "designer" : "creator";
  return <Contact key={[booking.id, userId, status, booking[partner + "_id"]].join(":")}
    id={booking.id} partner={partner} name={name} avatar={avatar} />;
}

function Contact({ id, partner, name, avatar }) {
  const [contact, setContact] = useState(null);
  const [broken, setBroken] = useState(null);
  const [revision, setRevision] = useState(0);
  function refresh() {
    setContact(null);
    setRevision(value => value + 1);
  }
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    API.get("/p2p-bookings/" + encodeURIComponent(id) + "/whatsapp-contact", { signal })
      .then(({ data }) => {
        if (signal.aborted) return;
        const result = data?.data;
        if (result?.available === false) return setContact({ unavailable: true });
        const url = chatLink(result?.message_url);
        if (!url || result?.available !== true || result.participant?.role !== partner) {
          setContact({ error: true });
          return;
        }
        const chat = new URL(url);
        const video = chatLink(result.video_call_url);
        const videoUrl = video && new URL(video).pathname === chat.pathname ? video : url;
        setContact({ url, videoUrl, draft: chat.searchParams.get("text"),
          videoDraft: new URL(videoUrl).searchParams.get("text"), name: result.participant.display_name });
      })
      .catch(error => {
        if (!signal.aborted) setContact([403, 404, 409].includes(error.response?.status)
          ? { unavailable: true } : { error: true });
      });
    function recheck() {
      if (!document.hidden) refresh();
    }
    const timer = window.setInterval(recheck, 60000);
    window.addEventListener("focus", recheck);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
    };
  }, [id, partner, revision]);

  const display = contact?.name || name || partner;
  const label = partner === "designer" ? "Designer" : "Creator";
  return <section aria-label="Booking contact" className="my-4 min-w-0 rounded-md border border-line bg-surface p-4 text-ink">
    <div className="flex items-center gap-3">
      {avatar && broken !== avatar
        ? <img src={avatar} alt="" onError={() => setBroken(avatar)} className="h-11 w-11 shrink-0 rounded-full object-cover" />
        : <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-subtle font-semibold">{display.charAt(0).toUpperCase()}</span>}
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">{label} · Booking #{id.slice(0,8).toUpperCase()}</p>
        <h3 className="break-words font-semibold">{display}</h3>
      </div>
      <button type="button" aria-label="Refresh WhatsApp contact" onClick={refresh} disabled={!contact}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted hover:bg-subtle">
        <RefreshCw size={16} className={!contact ? "motion-safe:animate-spin" : ""} />
      </button>
    </div>
    {contact?.url ? <>
      {contact.draft && <details className="mt-3 text-sm [overflow-wrap:anywhere]">
        <summary className="cursor-pointer py-2 text-action">Preview WhatsApp messages</summary>
        <p className="break-words"><strong>Chat</strong> · {contact.draft}</p>
        {contact.videoDraft && contact.videoDraft !== contact.draft &&
          <p className="mt-2 break-words"><strong>Video call</strong> · {contact.videoDraft}</p>}
      </details>}
      <div className="mt-3 grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
        <a href={contact.url} target="_blank" rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-center gap-2 rounded-md bg-action px-3 py-2 text-center text-sm font-semibold text-on-action">
          <MessageCircle size={17} /> Chat with {label}
        </a>
        <a href={contact.videoUrl} target="_blank" rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-line px-3 py-2 text-center text-sm font-semibold hover:bg-subtle">
          <Video size={17} /> Request a video call
        </a>
      </div>
      <p className="mt-3 text-xs leading-5 text-muted">Edit the draft in WhatsApp before tapping Send. To call, tap the video icon in the chat. Keep payments and approvals in DesignByYou.</p>
    </> : <p role="status" className="mt-2 text-sm text-muted">
      {!contact ? "Checking WhatsApp availability…" : contact.error
        ? "Couldn’t load WhatsApp. Use refresh to try again."
        : "WhatsApp is unavailable for this booking. You can continue here."}
    </p>}
  </section>;
}
