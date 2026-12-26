import { useEffect, useLayoutEffect, useRef, useState } from "react";
import API from "../api/axios";

export default function PayPalSandboxButton({ onCancelPack, preparePack, checkoutVersion, bookingId, clientId, expectedTotal, onPrepared, onApprove, onBusy, onFailure }) {
  const container = useRef(null);
  const callbacks = useRef(null);
  useLayoutEffect(() => {
    callbacks.current = { onCancelPack, preparePack, checkoutVersion, onPrepared, onApprove, onBusy, onFailure };
  });
  const [error, setError] = useState("");

  useEffect(() => {
    let disposed = false;
    let buttons;
    let preparing = false;
    const src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture`;
    const existing = document.querySelector('script[data-dby-paypal-sdk]');
    if (existing && existing.src !== src) {
      queueMicrotask(() => { if (!disposed) setError("PayPal checkout could not be loaded. Refresh the page."); });
      return () => { disposed = true; };
    }
    const script = existing || document.createElement("script");
    const load = () => {
      if (disposed || !container.current) return;
      if (!window.paypal?.Buttons) return fail();
      buttons = window.paypal.Buttons({
        fundingSource: window.paypal.FUNDING?.PAYPAL,
        style: { layout: "vertical", height: 44 },
        createOrder: async () => {
          if (disposed || preparing) throw new Error("Checkout is already in progress.");
          preparing = true;
          setError("");
          callbacks.current.onBusy(true);
          try {
            if(callbacks.current.preparePack){
              const order=await callbacks.current.preparePack();
              if(disposed || !order)throw Error("PayPal checkout unavailable");
              return order;
            }
            const response = await API.post(`/p2p-bookings/${encodeURIComponent(bookingId)}/paypal/prepare`,
              {expected_total_cents:expectedTotal, checkout_version:callbacks.current.checkoutVersion});
            if (disposed || !response.data?.orderId) throw new Error("PayPal order unavailable.");
            callbacks.current.onPrepared(response.data.orderId);
            return response.data.orderId;
          } catch (cause) {
            if (!disposed) await callbacks.current.onFailure(cause);
            throw cause;
          } finally { preparing = false; callbacks.current.onBusy(false); }
        },
        onApprove: ({orderID}) => !disposed && callbacks.current.onApprove(orderID),
        onCancel: () => { if(disposed)return; callbacks.current.onCancelPack?.(); setError(callbacks.current.preparePack?"PayPal closed. Check purchase history before retrying.":"PayPal closed. Your draft is saved. You can try again or switch to card."); },
        onError: () => { if (!disposed) setError(callbacks.current.preparePack?"PayPal interrupted. Check your purchases before retrying.":"PayPal checkout interrupted. Check the booking before trying again."); },
      });
      buttons.render(container.current).catch(fail);
    };
    const fail = () => {
      if (!window.paypal?.Buttons) script.remove();
      if (!disposed) setError("PayPal could not load. Reopen checkout to retry or use a card.");
    };
    if (window.paypal?.Buttons) load();
    else {
      script.addEventListener("load", load);
      script.addEventListener("error", fail);
      if (!existing) {
        const nonce = document.querySelector("script[nonce]")?.nonce;
        if (nonce) {
          script.nonce = nonce;
          script.dataset.cspNonce = nonce;
        }
        script.src = src; script.dataset.dbyPaypalSdk = "true"; document.head.appendChild(script); }
    }
    return () => { disposed = true; script.removeEventListener("load", load); script.removeEventListener("error", fail); buttons?.close?.(); };
  }, [bookingId, clientId, expectedTotal]);

  return <div className="min-w-0 max-w-full"><div className="w-full min-w-0" ref={container} />{error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}</div>;
}
