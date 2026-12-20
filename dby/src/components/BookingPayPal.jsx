import { useEffect, useRef, useState } from "react";
import API from "../api/axios";
import PayPalSandboxButton from "./PayPalSandboxButton";

export default function BookingPayPal({
  bookingId, total, order, prepared, blocked, busy, onBusy, onPrepared, onPaid, reload,
}) {
  const [provider, setProvider] = useState(null);
  const clientId = provider?.clientId;
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const expectedTotal = Math.round(Number(total) * 100);
  const base = "/p2p-bookings/" + encodeURIComponent(bookingId) + "/paypal";

  useEffect(() => {
    const controller = new AbortController();
    API.get("/p2p-bookings/paypal/config", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted && data?.enabled) setProvider({ clientId:data.clientId, sandbox:data.mode !== "live" });
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  async function run(action, orderId) {
    if (busy || lock.current || (action === "capture" && (!orderId || (order && orderId !== order)))) return;
    lock.current = true;
    onBusy(true);
    setMessage("");
    try {
      if (action === "card") {
        await API.post(base + "/card", { orderId });
        await reload();
      } else {
        const { data } = await API.post(base + "/capture", { orderId, expected_total_cents: expectedTotal });
        if (!["funded", "progress", "success"].includes(data?.status)) throw new Error("Payment pending");
        onPaid(data);
      }
    } catch (error) {
      setMessage(error.response?.data?.message || "Payment status is unclear. Check My Bookings before trying again.");
      // A lost response can follow a successful capture or card switch.
      await reload().catch(() => {});
    } finally {
      lock.current = false;
      onBusy(false);
    }
  }

  if (!Number.isSafeInteger(expectedTotal) || expectedTotal <= 0) return null;
  return (
    <div className="min-w-0 max-w-full">
      {clientId && !blocked && (
        <div className="relative isolate mt-4 min-w-0 border-t border-line pt-4" inert={busy}>
          <p className="mb-3 text-sm font-semibold">{provider.sandbox ? "PayPal sandbox test" : "Pay with PayPal"}</p>
          <PayPalSandboxButton bookingId={bookingId} clientId={clientId} expectedTotal={expectedTotal}
            onBusy={onBusy} onPrepared={id => { setMessage(""); onPrepared(id); }}
            onFailure={async error => {
              setMessage(error.response?.data?.message || "Could not open PayPal. Check your draft before retrying.");
              await reload().catch(() => {});
            }}
            onApprove={id => run("capture", id)} />
        </div>
      )}
      {order && <button type="button" className="mt-2 min-h-11 w-full text-sm text-action underline"
        disabled={busy} onClick={() => run("capture", order)}>Retry PayPal payment confirmation</button>}
      {prepared && <button type="button" disabled={busy} className="mt-2 min-h-11 w-full rounded-md border border-line px-2 py-3 text-sm"
        onClick={() => run("card", order)}>Switch to card or change appointment</button>}
      {message && <p role="alert" className="mt-2 text-sm text-action">{message}</p>}
    </div>
  );
}
