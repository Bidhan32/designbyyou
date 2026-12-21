import { useEffect, useRef, useState } from "react";
import API from "../api/axios";
import PayPalSandboxButton from "./PayPalSandboxButton";

export default function BookingPayPal({
  checkoutVersion, selected, onSelect, bookingId, total, order, prepared, blocked, busy, onBusy, onPrepared, onPaid, reload,
}) {
  const [provider, setProvider] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const clientId = provider?.clientId;
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const expectedTotal = Math.round(Number(total) * 100);
  const base = "/p2p-bookings/" + encodeURIComponent(bookingId) + "/paypal";

  useEffect(() => {
    const controller = new AbortController();
    API.get("/p2p-bookings/paypal/config", { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted && data?.enabled) setProvider({ clientId:data.clientId, sandbox:data.mode !== "live" });
    }).catch(() => {}).finally(() => { if (!controller.signal.aborted) setLoaded(true); });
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
        onSelect(false);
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
  const paypal = prepared || selected;
  return (
    <div className="min-w-0 max-w-full">
      {(clientId || paypal) && (
        <fieldset disabled={busy} className="mb-3 min-w-0">
          <legend className="mb-2 text-sm font-semibold">Payment method</legend>
          <div className="grid grid-cols-2 gap-2">
            {["Credit / debit card", "PayPal"].map((label, index) => {
              const active = paypal === Boolean(index);
              return <button type="button" key={label} aria-pressed={active} disabled={Boolean(index && loaded && !clientId)}
                className="flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl border border-line px-2 py-2 text-sm font-semibold transition-colors hover:bg-subtle aria-pressed:border-action aria-pressed:bg-subtle disabled:opacity-60"
                onClick={() => {
                  if (active) return;
                  if (prepared) return run("card", order);
                  setMessage("");
                  onSelect(Boolean(index));
                }}>
                <span aria-hidden="true" className={`grid size-4 shrink-0 place-items-center rounded-full border ${active ? "border-action" : "border-line"}`}>
                  {active && <span className="size-2 rounded-full bg-action" />}
                </span>
                {label}
              </button>;
            })}
          </div>
        </fieldset>
      )}
      {paypal && blocked && <p role="status" className="text-sm text-muted">Confirm your booking type and time to continue.</p>}
      {paypal && !clientId && <p role="status" className="text-sm text-muted">{loaded ? "PayPal is unavailable. Switch to card or try again later." : "Loading PayPal…"}</p>}
      {paypal && clientId && !blocked && (
        <div className="relative isolate min-w-0" inert={busy}>
          {provider.sandbox && <p className="mb-2 text-sm font-semibold">PayPal sandbox test</p>}
          <PayPalSandboxButton checkoutVersion={order || checkoutVersion} bookingId={bookingId} clientId={clientId} expectedTotal={expectedTotal}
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
