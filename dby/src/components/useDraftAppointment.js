import { useRef, useState } from "react";
import API from "../api/axios";

export async function refreshProjectFee(data, signal) {
  if (!data?.refreshProjectFee) return data;
  const response = await API.post("/p2p-bookings/"+encodeURIComponent(data.booking.id)+"/appointment",
    {scheduled_at:null,draft_only:true,refresh_only:true,previous_slot:null,checkout_version:data.payment?.checkoutVersion},{signal});
  if (!response.data.payment) throw new Error("Missing payment summary");
  return {...data, clientSecret:response.data.clientSecret, payment:response.data.payment, booking:{...data.booking,
    membership_terms:{...data.booking.membership_terms,fee_cents:0}}};
}

// An empty selection is an incomplete local edit. Only a time or Project Only
// may replace the saved preference on the existing private draft.
export default function useDraftAppointment(booking, setBooking, setPayment, setClientSecret, checkoutVersion) {
  const [edit, setEdit] = useState(null);
  const lock = useRef(false);
  const id = booking?.id;
  const current = id && edit?.id === id ? edit : null;
  const saved = booking?.scheduled_at || "none";
  const value = current ? current.value : saved;
  const invalid = value !== "none" && (!value || Date.parse(value) <= Date.now() ||
    Date.parse(value) + 1800000 > Date.parse(booking?.deadline));
  async function change(next, extension) {
    if (lock.current || !id) return;
    if (!next) {
      setEdit({ id, value: "" });
      return;
    }
    const scheduled_at = next === "none" ? null : new Date(next).toISOString();
    lock.current = true;
    setEdit({ id, value: next, saving: true });
    try {
      const {data} = await API.post("/p2p-bookings/" + encodeURIComponent(id) + "/appointment", {
        scheduled_at, draft_only: true, previous_slot:booking.scheduled_at || null, checkout_version:checkoutVersion, ...(extension ? {extend_deadline:extension} : {}),
      });
      if (setPayment && (!data.payment?.checkoutVersion || !data.clientSecret)) throw new Error("Missing payment summary");
      setClientSecret?.(data.clientSecret);
      setPayment?.(data.payment);
      setBooking(previous => previous?.id === id ? { ...previous, scheduled_at,
        deadline:data.deadline || previous.deadline,
        membership_terms:previous.membership_terms && data.payment
          ? {...previous.membership_terms,fee_cents:Math.round(data.payment.connectionFee*100)} : previous.membership_terms,
      } : previous);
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
      onExtend: booking?.escrow_locked ? undefined : (slot,day) => change(slot,new Date(day+"T23:59:59.999").toISOString()),
      revision: current?.error, saving: current?.saving, saveError: current?.error,
    },
  };
}
