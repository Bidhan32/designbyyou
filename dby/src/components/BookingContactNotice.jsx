import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { MessageCircle, X } from "lucide-react";
import API from "../api/axios";

export default function BookingContactNotice({ userId, role }) {
  const { pathname } = useLocation();
  const base = "/" + role + "/bookings/";
  const key = "dby:booking-notices:" + userId;
  const [ids, setIds] = useState([]);
  const [seen, setSeen] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? saved.slice(0, 100) : [];
    } catch { return []; }
  });
  const active = Boolean(userId) && !/\/(fashion-editor|bookings\/new|checkout)(\/|$)/.test(pathname);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let pending = false;
    async function check() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const { data } = await API.get("/p2p-bookings/contact-notices", { signal: controller.signal });
        if (!controller.signal.aborted && Array.isArray(data?.data)) {
          setIds(data.data.filter(id => typeof id === "string" && /^[a-f0-9-]{36}$/i.test(id)));
        }
      } catch {
        if (!controller.signal.aborted) setIds([]);
      } finally { pending = false; }
    }
    check();
    const timer = window.setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active, userId]);

  const id = ids.find(item => !seen.includes(item) && pathname !== base + item);
  if (!active || !id) return null;
  function dismiss() {
    const next = [id, ...seen].slice(0, 100);
    setSeen(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep in memory. */ }
  }
  return <aside aria-label="Booking update" className="mx-auto my-3 flex max-w-3xl items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink">
    <MessageCircle className="shrink-0 text-action" size={18} aria-hidden="true" />
    <div className="min-w-0 flex-1">
      <p role="status" className="font-semibold">Booking #{id.slice(0,8).toUpperCase()} accepted</p>
      <Link className="inline-flex min-h-11 items-center text-action underline" to={base + id} onClick={dismiss}>
        View booking and contact options
      </Link>
    </div>
    <button type="button" aria-label="Dismiss booking update" onClick={dismiss}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-md hover:bg-subtle"><X size={18} /></button>
  </aside>;
}
