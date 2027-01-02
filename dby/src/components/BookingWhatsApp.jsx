import { useState } from "react";
import API from "../api/axios";
import { useAuth } from "../context/AuthContext.helpers.js";
import SavedMobile from "./SavedMobile";

export default function BookingWhatsApp({ disabled }) {
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [number, setNumber] = useState("");
  const [share, setShare] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  if (!user) return null;
  const enabled = user.whatsapp_contact_enabled === true && Boolean(user.whatsapp_number);
  const busy = saving || disabled;

  function change(value) {
    setNumber(value.replace(/\s/g, ""));
    setShare(false);
    setMessage("");
  }

  async function save() {
    if (busy) return;
    if ((number || share) && !/^\+[1-9][0-9]{7,14}$/.test(number)) {
      setMessage("Include the country code, for example +9779812345678.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const { data } = await API.put("/users/profile", {
        whatsapp_number: number, whatsapp_contact_enabled: share,
      });
      const saved = data?.data;
      if (saved?.id !== user.id || saved.whatsapp_contact_enabled !== share ||
          (saved.whatsapp_number || "") !== number) throw new Error("Unconfirmed preference");
      setUser(previous => previous?.id === user.id ? {
        ...previous, whatsapp_number: saved.whatsapp_number, whatsapp_contact_enabled: share,
      } : previous);
      setEditing(false);
      setMessage(share ? "Sharing enabled for eligible bookings." : "Saved. Sharing is off.");
    } catch {
      setMessage("Could not confirm your settings. You can continue and check Settings later.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="my-3 rounded-md border border-line p-3 text-sm text-ink">
    <button type="button" aria-expanded={editing} disabled={busy}
      className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 text-left"
      onClick={() => {
        setNumber(user.whatsapp_number || "");
        setShare(enabled);
        setMessage("");
        setEditing(!editing);
      }}>
      <strong>WhatsApp (optional)</strong>
      <span className="text-action underline">{editing ? "Discard changes" : enabled ? "Sharing on · Edit" : "Set up"}</span>
    </button>
    {editing && <fieldset disabled={busy} className="min-w-0 space-y-2">
      <label className="block">Your WhatsApp number with country code
        <input type="tel" autoComplete="off" value={number} maxLength={24}
          onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
          className="mt-1 block min-h-11 w-full rounded-md border border-line bg-canvas px-3 text-base"
          placeholder="+9779812345678" onChange={e => change(e.target.value)} />
      </label>
      <SavedMobile onUse={change} disabled={busy} />
      <label className="flex items-start gap-2 leading-5">
        <input type="checkbox" className="mt-1 shrink-0" disabled={!number}
          checked={share} onChange={e => setShare(e.target.checked)} />
        Share my WhatsApp number with all my booking partners after acceptance, including completed bookings.
      </label>
      <p className="text-xs text-muted">Save separately before continuing. You can skip this step or change it later in Settings.</p>
      <button type="button" onClick={save} className="min-h-11 rounded-md bg-action px-4 font-semibold text-on-action">
        {saving ? "Saving…" : "Save WhatsApp settings"}
      </button>
    </fieldset>}
    <p role="status" className="text-xs text-muted">{message}</p>
  </section>;
}
