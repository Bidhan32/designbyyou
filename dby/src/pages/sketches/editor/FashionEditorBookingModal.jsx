import { useTheme } from "../../../context/ThemeContext.helpers.js";
import BookingPayPal from "../../../components/BookingPayPal";
import { CheckoutSummary } from "../../../components/BookingPriceLines";
import useDraftAppointment, { refreshProjectFee } from "../../../components/useDraftAppointment";
import AppointmentPicker from "../../../components/AppointmentPicker";
/*
 * DesignByYou — Phase 5.1B: Fashion Editor -> Private Commission Booking
 * This component does NOT publish a design to Showcase.
 * Requires Phase 5.1A backend & booking_design_snapshots migration.
 * Uses Stripe.js from https://js.stripe.com/v3/ (no npm dependency).
 */
import OriginalComparison from "../../../components/OriginalComparison";
import BookingReferenceGallery from "../../../components/BookingReferenceGallery";
import BookingDesignAttachment from "../../../components/BookingDesignAttachment";
import BookingReferenceInput from "../../../components/BookingReferenceInput";
import { attachBookingImage } from "../../../components/bookingReference";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { bookingRewardEstimate } from "../../Creator/bookingRewards";
import {BookingMeasurements,CheckoutMeasurements} from "../../Creator/MyMeasurements";
import DesignerAccess from "../../Creator/DesignerAccess";
import API from "/src/api/axios";
import { Link } from "react-router-dom";

const BASE = "/p2p-bookings";
const PUBLISHABLE_KEY = String(
  import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_STRIPE_PUBLIC_KEY || "",
).trim();

const INPUT = "w-full rounded-md border border-line bg-surface px-3 py-2.5 text-sm text-ink outline-none focus:border-line disabled:opacity-50";
const LABEL = "mb-1.5 block text-xs font-semibold text-muted";
const BUTTON = "min-h-11 rounded-md px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40";

function apiMessage(error, fallback) {
  return error?.response?.data?.message || error?.response?.data?.error || error?.message || fallback;
}

let stripeJsPromise = null;
function loadStripeJs() {
  if (typeof window === "undefined") return Promise.reject(new Error("Stripe requires a browser."));
  if (typeof window.Stripe === "function") return Promise.resolve(window.Stripe);
  if (!stripeJsPromise) {
    stripeJsPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="https://js.stripe.com/v3/"]');
      const script = existing || document.createElement("script");
      script.src = "https://js.stripe.com/v3/";
      script.async = true;
      const finished = () => {
        if (typeof window.Stripe !== "function") reject(new Error("Stripe.js could not initialize."));
        else resolve(window.Stripe);
      };
      script.addEventListener("load", finished, { once: true });
      script.addEventListener("error", () => reject(new Error("Stripe.js could not be loaded. Check the network or content security policy.")), { once: true });
      if (!existing) document.head.appendChild(script);
    }).catch((error) => { stripeJsPromise = null; throw error; });
  }
  return stripeJsPromise;
}

function formatDollars(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `$${number.toFixed(2)}` : "$0.00";
}

function localDeadlineAsIso(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return null;
  const date = new Date(`${dateString}T23:59:59.999`);
  return Number.isNaN(date.getTime()) || date.getTime() <= Date.now() ? null : date.toISOString();
}

export default function FashionEditorBookingModal({
  open,
  onClose,
  onSaveProject,
  documentTitle = "Fashion Design",
  previewDataUrl = "",
  original = null,
  onRetryPreview,
  onComplete,
}) {
  const theme = useTheme()?.theme ?? "light";
  const [designers, setDesigners] = useState([]);
  const [loadingDesigners, setLoadingDesigners] = useState(false);
  const [chosenDesigner, setDesignerId] = useState("");
  const designerId=original?.designerId || chosenDesigner;
  const [brief, setBrief] = useState("");
  const [measurements,setMeasurements] = useState(null);
  const [referenceFile, setReferenceFile] = useState(null);
  const [price, setPrice] = useState("");
  const [deadline, setDeadline] = useState("");
  const [availabilityRevision, refreshAvailability] = useState(0);
  const [scheduledAt, setScheduledAt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState(original ? "compare" : "details");
  const [cancelUnconfirmed, setCancelUnconfirmed] = useState(false);
  const cancelling = useRef(false);
  const [booking, setBooking] = useState(null);
  const [paymentSummary, setPaymentSummary] = useState(null);
  const [paypalOrder, setPaypalOrder] = useState("");
  const [paypalSelected, selectPaypal] = useState(false);
  const [paypalPrepared, setPaypalPrepared] = useState(false);
  const [clientSecret, setClientSecret] = useState("");
  const appointment = useDraftAppointment(booking, setBooking, setPaymentSummary, setClientSecret, paymentSummary?.checkoutVersion);
  useEffect(() => {
    if (!open || paypalPrepared) selectPaypal(false);
  }, [open, paypalPrepared]);
  const [stripeReady, setStripeReady] = useState(false);
  const [paymentReady, setPaymentReady] = useState(false);
  const [verifiedPayment, setVerifiedPayment] = useState(false);
  const [stripePaymentSucceeded, setStripePaymentSucceeded] = useState(false);
  const preparedRequestRef = useRef(null);
  const stripeRef = useRef(null);
  const elementsRef = useRef(null);
  const paymentElementRef = useRef(null);
  const paymentHostRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setLoadingDesigners(true);
    setError("");
    API.get(`${BASE}/designers`, { signal: controller.signal })
      .then(({ data }) => {
        if (Array.isArray(data?.data)) setDesigners(data.data);
        else throw new Error("Unexpected designer directory response.");
      })
      .catch((cause) => {
        if (cause?.name !== "CanceledError" && cause?.code !== "ERR_CANCELED") {
          setError(apiMessage(cause, "Could not load approved designers."));
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingDesigners(false); });
    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open) {
      setPhase("details");
      setCancelUnconfirmed(false);
      setBooking(null);
      setPaypalPrepared(false);
      setPaypalOrder("");
      setClientSecret("");
      setPaymentSummary(null);
      setDesignerId("");
      setBrief("");
      setReferenceFile(null);
      setMeasurements(null);
      setPrice("");
      setDeadline("");
      setScheduledAt("");
      setVerifiedPayment(false);
      setStripePaymentSucceeded(false);
      setError("");
      setPaymentReady(false);
      setStripeReady(false);
      preparedRequestRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open || phase !== "payment" || !clientSecret) return undefined;
    let cancelled = false;
    let paymentElement = null;
    setStripeReady(false);
    setPaymentReady(false);
    const mount = async () => {
      try {
        const Stripe = await loadStripeJs();
        if (cancelled) return;
        const stripe = Stripe(PUBLISHABLE_KEY);
        const elements = stripe.elements({
          clientSecret,
          appearance: { theme: theme === "dark" ? "night" : "stripe", variables: { colorPrimary: theme === "dark" ? "#d6b66d" : "#79591f" } },
        });
        paymentElement = elements.create("payment", { layout: "tabs" });
        paymentElement.on("ready", () => { if (!cancelled) setPaymentReady(true); });
        paymentElement.on("change", (event) => {
          if (!cancelled) setError(event.error?.message || "");
        });
        if (!paymentHostRef.current) return;
        paymentElement.mount(paymentHostRef.current);
        stripeRef.current = stripe;
        elementsRef.current = elements;
        paymentElementRef.current = paymentElement;
        setStripeReady(true);
      } catch (cause) {
        if (!cancelled) setError(cause.message || "Could not initialize Stripe checkout.");
      }
    };
    void mount();
    return () => {
      cancelled = true;
      try { paymentElement?.destroy(); } catch { /* may have already unmounted */ }
      stripeRef.current = null;
      elementsRef.current = null;
      paymentElementRef.current = null;
    };
  }, [open, phase, clientSecret, paymentSummary?.totalCharged]);

  useEffect(() => {
    if (!open) return undefined;
    const escape = (event) => {
      if (event.target.closest?.("dialog[open]") || event.key !== "Escape" || busy || appointment.saving) return;
      event.preventDefault();
      event.stopPropagation();
      if (phase === "payment" && !window.confirm("Payment is still pending. Close checkout and return to this booking later?")) return;
      onClose();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open, busy, onClose, phase, appointment.saving]);

  const finishPayment = useCallback(data => {
    if (data.needsAppointment) setBooking(current => ({ ...current, needs_appointment: true }));
    setVerifiedPayment(true);
    setPhase("success");
    onComplete?.({ type: "payment_verified", bookingId: booking.id });
  }, [booking, onComplete]);

  const applyCheckout = useCallback(data => {
    const prepared = ["paypal", "paypal_switch_pending"].includes(data?.paymentProvider);
    if (!data?.booking?.id || (!data.booking.escrow_locked && (!data.payment || (!prepared && !data.clientSecret)))) {
      throw new Error("Could not load checkout. Reopen the draft in My Bookings.");
    }
    setBooking(data.booking);
    setPaypalPrepared(prepared);
    setPaypalOrder(data.paypalOrderId || "");
    setStripePaymentSucceeded(["succeeded", "processing"].includes(data.paymentIntentStatus));
    setClientSecret(prepared ? "" : data.clientSecret || "");
    setPaymentSummary(data.payment);
    setVerifiedPayment(Boolean(data.booking.escrow_locked));
    setPhase(data.booking.escrow_locked ? "success" : "payment");
  }, []);

  async function reloadCheckout() {
    const response = await API.get(BASE + "/" + encodeURIComponent(booking.id) + "/payment");
    applyCheckout(await refreshProjectFee(response.data));
  }

  const createBooking = useCallback(async (event) => {
    event?.preventDefault?.();
    if (busy || !previewDataUrl) return;
    setError("");
    if (!/^pk_(test|live)_/.test(PUBLISHABLE_KEY)) {
      setError("Payments are temporarily unavailable. Please try again later.");
      return;
    }
    if (import.meta.env.DEV && !PUBLISHABLE_KEY.startsWith("pk_test_")) {
      setError("Local testing requires a Stripe test publishable key (pk_test_...).");
      return;
    }
    if (!preparedRequestRef.current) {
      if (!designerId || !designers.some((item) => item.id === designerId)) {
        setError("Select an eligible designer."); return;
      }
      if (measurements && (!measurements.share || measurements.designerId!==designerId)) {
        setError("Confirm or remove your measurements before checkout."); return;
      }
      if (brief.trim().length < 20) { setError("Your project brief needs at least 20 characters."); return; }
      const dollars = Number(price);
      if (!Number.isFinite(dollars) || dollars < 0.5 || Math.round(dollars * 100) < 50) {
        setError("Enter an agreed price of at least $0.50 (Stripe minimum for USD)."); return;
      }
      const deadlineIso = localDeadlineAsIso(deadline);
      if (!deadlineIso) { setError("Select a future project deadline."); return; }
      let scheduledIso = null;
      if (!scheduledAt) {setError("Choose an appointment or select project only."); return;}
      if (scheduledAt !== "none") {
        const appointment = new Date(scheduledAt);
        if (Number.isNaN(appointment.getTime()) || appointment.getTime() <= Date.now() || appointment.getTime()+1800000 > new Date(deadlineIso).getTime()) {
          setError("Choose a future appointment that finishes by the deadline."); return;
        }
        scheduledIso = appointment.toISOString();
      }
      if (!globalThis.crypto?.randomUUID) {
        setError("Your browser cannot generate a secure booking request ID."); return;
      }
      setBusy(true);
      try {
        // Always save the CURRENT canvas; never book an old cloud-project version.
        const saved = await onSaveProject(null, { silent: true, bookingPreview: previewDataUrl });
        const editorProjectId = String(saved?.id ?? "").trim();
        const version = Number(saved?.version);
        if (!/^[1-9]\d*$/.test(editorProjectId) || !Number.isInteger(version) || version < 1) {
          throw new Error("Could not save the current Fashion Editor project. No booking was created.");
        }
        // Prepared only ONCE: on a network retry, use the identical version and idempotency key.
        preparedRequestRef.current = {
          client_request_id: globalThis.crypto.randomUUID(),
          receiver_id: designerId,
          ...(original ? {original_design_id:original.designId} : {}),
          ...(measurements?.share ? {measurements} : {}),
          booking_type: "commission",
          editor_project_id: editorProjectId,
          editor_project_version: version,
          brief_text: brief.trim(),
          tool_reference: await attachBookingImage(null, referenceFile),
          agreed_price: Number(dollars.toFixed(2)),
          deadline: deadlineIso,
          creator_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          ...(scheduledIso ? { scheduled_at: scheduledIso } : {}),
        };
      } catch (cause) {
        setError(apiMessage(cause, "Could not save the design."));
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setBusy(true);
    try {
      const response = await API.post(`${BASE}/create`, preparedRequestRef.current);
      const data = await refreshProjectFee(response.data);
      applyCheckout(data);
      onComplete?.({ type: data.booking.escrow_locked ? "payment_verified" : "booking_created", bookingId: data.booking.id });
    } catch (cause) {
      if (cause.response?.data?.code === "SLOT_UNAVAILABLE") {
        preparedRequestRef.current=null; setScheduledAt(""); refreshAvailability(v=>v+1);
      }
      setError(apiMessage(cause, "Could not create a booking. Retry uses the same request ID."));
    } finally {
      setBusy(false);
    }
  }, [applyCheckout, busy, designerId, designers, brief, measurements, referenceFile, price, deadline, scheduledAt, onSaveProject, onComplete, previewDataUrl, original]);

  const confirmPayment = useCallback(async () => {
    if ((!stripePaymentSucceeded && appointment.blocked) || busy || !stripeRef.current || !elementsRef.current || !booking?.id || !paymentReady) return;
    setBusy(true);
    setError("");
    try {
      if (!stripePaymentSucceeded) {
        await API.post(`${BASE}/${encodeURIComponent(booking.id)}/check-payment`, {
          checkout_version:paymentSummary.checkoutVersion, expected_total_cents:Math.round(paymentSummary.totalCharged*100),
        });
        const returnUrl = new URL(window.location.href);
        returnUrl.searchParams.set("editor_booking_id", booking.id);
        const result = await stripeRef.current.confirmPayment({
          elements: elementsRef.current,
          confirmParams: { return_url: returnUrl.toString() },
          redirect: "if_required",
        });
        if (result.error) throw new Error(result.error.message || "Payment could not be completed.");
        if (result.paymentIntent?.status === "processing") {
          setStripePaymentSucceeded(true);
          setError("Stripe is processing your payment. Check the booking status before retrying.");
          return;
        }
        if (result.paymentIntent?.status !== "succeeded") {
          setError("Payment has not completed. Check the payment details and try again.");
          return;
        }
        // Never reconfirm Stripe on a server/API verification retry.
        setStripePaymentSucceeded(true);
      }
      const response = await API.post(`${BASE}/verify-escrow`, { bookingId: booking.id });
      if (response.data?.data?.needsAppointment) setBooking(current => ({ ...current, needs_appointment: true }));
      setVerifiedPayment(true);
      setPhase("success");
      onComplete?.({ type: "payment_verified", bookingId: booking.id });
    } catch (cause) {
      if (cause.response?.data?.code === "SLOT_UNAVAILABLE") appointment.picker.onChange("");
      // A payment may have succeeded before verification timed out. Don't start a second booking.
      setError(apiMessage(cause, "Could not verify payment. Check your booking before retrying."));
    } finally {
      setBusy(false);
    }
  }, [busy, booking, paymentReady, onComplete, stripePaymentSucceeded, appointment, paymentSummary]);

  if (!open) return null;
  async function cancelCheckout() {
    if (busy || cancelling.current || stripePaymentSucceeded || phase !== "payment") return;
    if (!window.confirm("Cancel this booking? Your design will stay saved. You’ll need a new booking if you change your mind.")) return;
    cancelling.current = true;
    setBusy(true);
    setError("");
    try {
      const { data } = await API.post(`${BASE}/${encodeURIComponent(booking.id)}/cancel-checkout`);
      if (data?.status !== "success") throw new Error("Cancellation could not be confirmed.");
      preparedRequestRef.current = null;
      setClientSecret("");
      setPhase("cancelled");
    } catch (cause) {
      setCancelUnconfirmed(true);
      setError(apiMessage(cause, "Cancellation could not be confirmed. Retry or check My Bookings."));
    } finally {
      cancelling.current = false;
      setBusy(false);
    }
  }
  const requestClose = () => {
    if (busy || appointment.saving) return;
    if (phase === "payment" && !window.confirm(
      `Your private draft is saved in My Bookings. Close checkout and return later?`,
    )) return;
    onClose();
  };
  const selectedDesigner = designers.find((item) => item.id === designerId);
  const card = "rounded-md border border-line bg-subtle p-3";

  return (
    <div className="fixed inset-0 z-[135] flex items-center justify-center bg-black/80 sm:p-4">
      <button type="button" aria-label="Close designer booking" disabled={busy} onClick={requestClose} className="absolute inset-0 cursor-default disabled:cursor-wait" />
      <section role="dialog" aria-modal="true" aria-labelledby="editor-booking-title" className="editor-booking-dialog relative z-10 flex max-h-dvh sm:max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-md border border-line bg-surface text-ink">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line p-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-action">Private commissioned design</p>
            <h2 id="editor-booking-title" className="mt-1 text-lg font-bold">{phase==="compare" ? "Original and customized design" : "Book a Designer"}</h2>
            <p className="mt-1 text-xs text-muted">A private copy of your design is attached to your booking. It will not be posted to Showcase.</p>
          </div>
          <button type="button" onClick={requestClose} disabled={busy} aria-label="Close designer booking" className="rounded-md border border-line min-h-11 min-w-11 px-3 py-1.5 text-lg hover:bg-subtle disabled:opacity-40">×</button>
        </header>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:p-4">
          {error && <div role="alert" className="mb-4 rounded-md border border-line bg-subtle p-3 text-xs text-action">{error}</div>}
          {phase==="compare" && (previewDataUrl ?
            <OriginalComparison original={original} preview={previewDataUrl}/> :
            <p role="alert">Could not capture this design. <button type="button" className="underline" onClick={onRetryPreview}>Retry preview</button></p>)}
          {phase === "details" && (
            <form id="editor-booking-form" onSubmit={createBooking} className="space-y-4">
              <div className={card}>
                <p className="mb-2 text-xs font-bold text-action">Design attached from Fashion Editor</p>
                <div className="min-w-0">
                  {original && previewDataUrl ? <OriginalComparison original={original} preview={previewDataUrl}/> : previewDataUrl ? <BookingReferenceGallery images={[{src:previewDataUrl,label:documentTitle || "Current design preview"}]}/> :
                    <p role="alert">Could not capture this design. <button type="button" className="underline" onClick={onRetryPreview}>Retry preview</button></p>}
                  <div className="min-w-0"><p className="break-words text-sm font-semibold">{documentTitle}</p><p className="mt-1 text-xs text-muted">A copy of this version will be attached to the booking.</p></div>
                </div>
              </div>
              <div>
                {original ? <div className="rounded-md border border-line p-3">
                  <p>Original designer &middot; <strong>{original.designerName}</strong></p>
                  {!loadingDesigners && !selectedDesigner && <p role="alert">This designer is unavailable. Reopen the project to try again.</p>}
                </div> : <>
                <label htmlFor="booking-designer" className={LABEL}>Choose an approved designer *</label>
                <select id="booking-designer" required value={designerId} onChange={(event) => {setMeasurements(null);setScheduledAt("");setDesignerId(event.target.value);}} disabled={loadingDesigners || busy || !!preparedRequestRef.current} className={INPUT}>
                  <option value="">{loadingDesigners ? "Loading designers…" : "Select a designer"}</option>
                  {designers.map((designer) => <option key={designer.id} value={designer.id}>{designer.full_name || "Designer"} {designer.tier ? `(${designer.tier})` : ""}</option>)}
                </select>
                {!loadingDesigners && designers.length === 0 && <p className="mt-1 text-xs text-action">No designers are available right now. Please try again later.</p>}
                </>}
              </div>
              <div>
                <label htmlFor="booking-brief" className={LABEL}>What should the designer do? *</label>
                <textarea id="booking-brief" required minLength={20} maxLength={20000} rows={4} value={brief} onChange={(event) => setBrief(event.target.value)} disabled={busy || !!preparedRequestRef.current} className={INPUT} placeholder="Describe required changes, fabric, fit, dimensions, references, and deliverables…" />
                <BookingReferenceInput file={referenceFile} onChange={setReferenceFile} disabled={busy || !!preparedRequestRef.current} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div><label htmlFor="booking-price" className={LABEL}>Agreed designer price (USD) *</label><input id="booking-price" required type="number" min="0.5" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} disabled={busy || !!preparedRequestRef.current} className={INPUT} placeholder="e.g. 100.00" /></div>
                <div><label htmlFor="booking-deadline" className={LABEL}>Project deadline *</label><input id="booking-deadline" required type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} disabled={busy || !!preparedRequestRef.current} className={INPUT} /></div>
              </div>
              <AppointmentPicker designerId={designerId} value={scheduledAt} onChange={setScheduledAt} deadline={deadline}
                onExtend={(slot,date)=>{setDeadline(date);setScheduledAt(slot);}}
                disabled={busy || !!preparedRequestRef.current} revision={availabilityRevision} />
              {Number(price) > 0 && <p className="text-sm text-muted">{bookingRewardEstimate(price)}</p>}
              {selectedDesigner && <BookingMeasurements key={designerId} designerId={designerId}
                name={selectedDesigner.full_name} value={measurements} change={setMeasurements}
                disabled={busy || !!preparedRequestRef.current} />}
              {selectedDesigner && <DesignerAccess id={designerId} projectOnly={scheduledAt==="none"} amount={price} choice={scheduledAt} />}
              {selectedDesigner && <p className="text-xs text-muted">Selected: <span className="font-semibold text-ink">{selectedDesigner.full_name}</span>. Your booking price and deadline must already be agreed.</p>}
              <p className="rounded-md border border-line bg-subtle p-3 text-xs leading-5 text-action">Your draft is private. An appointment is only reserved after payment.</p>
              {preparedRequestRef.current && <p className="text-xs text-action">Retrying the same booking request and saved design version. Do not open another booking for this request.</p>}
            </form>
          )}
          {phase === "payment" && (
            <div className="space-y-4">
              <BookingDesignAttachment previewOnly bookingId={booking.id}/>
              {!stripePaymentSucceeded && !cancelUnconfirmed && <>
                <AppointmentPicker {...appointment.picker} disabled={busy || paypalPrepared} />
                <CheckoutMeasurements value={measurements}/>
                {paymentSummary && <CheckoutSummary payment={paymentSummary} bookingId={booking.id} saving={appointment.saving} format={formatDollars} />}
                <BookingPayPal checkoutVersion={paymentSummary.checkoutVersion} selected={paypalSelected} onSelect={selectPaypal} bookingId={booking.id} total={paymentSummary.totalCharged}
                  order={paypalOrder} prepared={paypalPrepared} blocked={appointment.blocked}
                  busy={busy || appointment.saving} onBusy={setBusy} reload={reloadCheckout}
                  onPrepared={id => {
                    setError("");
                    setPaypalPrepared(true);
                    setPaypalOrder(id);
                    setPaymentReady(false);
                    setClientSecret("");
                  }}
                  onPaid={finishPayment} />
              </>}
              {!paypalPrepared && <div hidden={paypalSelected} className={card}>
                <p className="mb-3 text-sm font-semibold">Secure Stripe payment</p>
                <div ref={paymentHostRef} aria-label="Stripe payment details" />
                {!stripeReady && <p className="mt-2 text-xs text-muted">Loading secure payment options…</p>}
              </div>}
              {(stripePaymentSucceeded || cancelUnconfirmed) && paymentSummary && <CheckoutSummary payment={paymentSummary} bookingId={booking.id} format={formatDollars} />}
              <p className="text-xs text-muted">{bookingRewardEstimate(paymentSummary?.baseAmount)}</p>
              <p className="text-xs text-action">Your draft stays private until payment. Pay Later saves it in My Bookings without reserving an appointment.</p>
            </div>
          )}
          {phase === "cancelled" && <p role="status" className="py-6 text-center">Booking cancelled. Your design is still saved.</p>}
          {phase === "success" && (
            <div className="space-y-4 py-6 text-center">
              <div className="text-4xl" aria-hidden="true">✓</div>
              <h3 className="text-xl font-semibold text-action">{verifiedPayment ? "Payment secured" : "Booking created"}</h3>
              <p className="text-sm text-muted">{booking?.needs_appointment ? "Your original appointment was taken. Open the booking to choose a new time without paying again." : "Your design is attached privately. You and your designer can view it from the booking details."}</p>
              <p className="text-xs text-muted">Track acceptance, reviews, and delivery from your booking.</p>
            </div>
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line p-2 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:p-4 max-h-[40dvh] overflow-y-auto">
          <button type="button" onClick={phase === "payment" ? onClose : requestClose} disabled={busy || appointment.saving || (phase === "payment" && !stripePaymentSucceeded && !cancelUnconfirmed && appointment.blocked)} className={`${BUTTON} border border-line bg-surface text-muted hover:bg-subtle`}>{phase === "details" ? "Cancel" : phase === "payment" && !stripePaymentSucceeded && !cancelUnconfirmed ? "Pay Later" : "Close"}</button>
          {phase === "payment" && !stripePaymentSucceeded && <button type="button" onClick={cancelCheckout} disabled={busy || appointment.saving} className={`${BUTTON} text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950`}>{cancelUnconfirmed ? "Retry cancellation" : "Cancel Booking"}</button>}
          {(phase === "cancelled" || (cancelUnconfirmed && !busy)) && <Link to="/creator/bookings" className={`${BUTTON} text-action`}>My Bookings</Link>}
          {phase==="compare" && <button type="button" disabled={!previewDataUrl}
            onClick={()=>setPhase("details")} className={BUTTON+" bg-action text-on-action"}>
            Book original designer</button>}
          {phase === "details" && <button type="submit" form="editor-booking-form" disabled={busy || !previewDataUrl || loadingDesigners || !designers.length || (original && !selectedDesigner)} className={`${BUTTON} bg-action text-on-action hover:bg-action hover:text-on-action`}>{busy ? "Saving and creating…" : "Save design & continue to payment"}</button>}
          {phase === "payment" && !cancelUnconfirmed && !paypalPrepared && !paypalSelected && <button type="button" onClick={confirmPayment} disabled={busy || !paymentReady || (!stripePaymentSucceeded && appointment.blocked)} className={`${BUTTON} bg-action text-on-action hover:bg-action hover:text-on-action`}>{busy ? "Please wait…" : stripePaymentSucceeded ? "Retry payment verification" : `Pay ${formatDollars(paymentSummary?.totalCharged)}`}</button>}
          {phase === "success" && <Link to={`/creator/bookings/${booking.id}`} className={`${BUTTON} bg-action text-on-action hover:bg-action hover:text-on-action`}>View booking</Link>}
        </footer>
      </section>
    </div>
  );
}
