import { useState } from "react";
import API from "../api/axios";

export default function SavedMobile({ onUse, disabled }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  async function load() {
    setLoading(true);
    setMessage("");
    try {
      const { data } = await API.get("/users/me/registration-phone");
      if (!data?.phone) {
        setMessage("No mobile number saved at signup. Enter a WhatsApp number instead.");
        return;
      }
      onUse(data.phone);
      setMessage("Number copied. Review your sharing preference before saving.");
    } catch {
      setMessage("Could not load your number. Enter it manually or try again.");
    } finally {
      setLoading(false);
    }
  }
  return <div className="text-sm">
    <button type="button" className="min-h-11 text-action underline disabled:opacity-50"
      onClick={load} disabled={disabled || loading}>
      {loading ? "Checking…" : "Use my signup mobile number"}
    </button>
    <p role="status" className="text-xs text-muted">{message}</p>
  </div>;
}
