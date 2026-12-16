import { useRef, useState } from "react";
import API from "../api/axios";

// An empty selection is an incomplete local edit. Only a time or Project Only
// may replace the saved preference on the existing private draft.
export default function useDraftAppointment(booking, setBooking) {
  const [edit, setEdit] = useState(null);
  const lock = useRef(false);
  const id = booking?.id;
  const current = id && edit?.id === id ? edit : null;
  const saved = booking?.scheduled_at || "none";
  const value = current ? current.value : saved;
  const invalid = value !== "none" && (!value || Date.parse(value) <= Date.now() ||
    Date.parse(value) + 1800000 > Date.parse(booking?.deadline));
  async function change(next) {
    if (lock.current || !id) return;
    if (!next) {
      setEdit({ id, value: "" });
      return;
    }
    const scheduled_at = next === "none" ? null : new Date(next).toISOString();
    lock.current = true;
    setEdit({ id, value: next, saving: true });
    try {
      await API.post("/p2p-bookings/" + encodeURIComponent(id) + "/appointment", { scheduled_at, draft_only: true });
      setBooking(previous => previous?.id === id ? { ...previous, scheduled_at } : previous);
      setEdit(null);
    } catch (error) {
      setEdit({ id, value: "", error: error.response?.data?.message || "Could not confirm the change. Select a time or Project Only again." });
    } finally {
      lock.current = false;
    }
  }
  return {
    saving: Boolean(current?.saving),
    blocked: Boolean(current || invalid),
    picker: {
      value, onChange: change, designerId: booking?.designer_id, deadline: booking?.deadline,
      revision: current?.error, saving: current?.saving, saveError: current?.error,
    },
  };
}
