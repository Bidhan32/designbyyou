"use strict";

const { createPayPalSandbox, createMerchantClient } = require("./paypalSandbox");
const { sandboxConfig, processingConfig, checkoutConfig } = require("./paypalEnvironment");
const { settlePayPalBooking } = require("./paypalBookingSettlement");
const { reconcilePayPalRefund } = require("./paypalBookingRefund");
const { createHash } = require("node:crypto");

function conflict(message) {
  return Object.assign(new Error(message), { checkoutMessage: message });
}

async function validateCheckout(client, booking, validateDraft, total, expectedTotal) {
  if (total !== expectedTotal) throw conflict("The payment total changed. Reopen checkout to review it.");
  const issue = await validateDraft(client, booking);
  if (issue) throw conflict(issue.message);
}

function paymentClient(config) {
  return config.mode === "live" ? createMerchantClient(config) : createPayPalSandbox(config);
}

// The row lock serializes switching, expiry, cancellation and settlement.
async function preparePayPalOrder({ db, stripe, bookingId, creatorId, paypal, validateDraft, expectedTotal, checkoutVersion }) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rows: [booking] } = await client.query("SELECT * FROM bookings WHERE id = $1 FOR UPDATE", [bookingId]);
    if (!booking || booking.creator_id !== creatorId) throw new Error("Booking not found.");
    if (booking.dispute_hold || booking.escrow_locked || !["pending", "awaiting_payment"].includes(booking.status)) throw new Error("This booking cannot accept another payment.");
    const version = booking.payment_provider === "paypal" ? booking.provider_payment_id : booking.stripe_payment_intent_id;
    if (!version || checkoutVersion !== version) throw conflict("Checkout changed. Reopen it from My Bookings.");
    const terms = booking.membership_terms;
    const base = Math.round(Number(booking.agreed_price) * 100);
    const values = [base, terms?.discount_cents, terms?.fee_cents, terms?.access_cents ?? 0];
    if (!values.every(Number.isSafeInteger) || base <= 0 || values[1] < 0 || values[1] > base || values[2] < 0 || values[3] < 0) throw new Error("Invalid stored booking quote.");
    const total = base - values[1] + values[2] + values[3];
    if (!Number.isSafeInteger(total) || total <= 0) throw new Error("Invalid stored booking total.");
    await validateCheckout(client, booking, validateDraft, total, expectedTotal);
    const { rows: [existing] } = await client.query("SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [bookingId]);
    if (existing) {
      if (booking.stripe_payment_intent_id || existing.status !== "created" || booking.payment_provider !== "paypal" ||
          booking.provider_payment_id !== existing.order_id || Number(existing.amount_cents) !== total) {
        throw conflict("Check your existing PayPal payment before trying again.");
      }
      await client.query("COMMIT");
      return { orderId: existing.order_id };
    }
    if ((booking.payment_provider && booking.payment_provider !== "stripe") || !booking.stripe_payment_intent_id) throw new Error("The original booking payment is missing.");
    const intent = await stripe.paymentIntents.retrieve(booking.stripe_payment_intent_id);
    if (intent.id !== booking.stripe_payment_intent_id || intent.amount_received > 0 ||
        intent.metadata?.booking_id !== bookingId || intent.metadata?.creator_id !== creatorId ||
        intent.metadata?.designer_id !== booking.designer_id || intent.amount !== total || intent.currency !== "usd") {
      throw new Error("Stripe payment ownership or amount mismatch.");
    }
    if (!["requires_payment_method", "requires_confirmation", "canceled"].includes(intent.status)) {
      throw conflict("Check your card payment before switching.");
    }
    // Preparing an order does not capture it. Keep the card usable on API failure.
    const requestId = createHash("sha256").update(bookingId + ":" + intent.id).digest("hex").slice(0,36);
    const order = await paypal.createOrder({ bookingId, amountCents: total, requestId });
    if (!order?.id || !/^[A-Za-z0-9_-]{1,127}$/.test(order.id)) throw new Error("PayPal order could not be created.");
    if (paypal.mode === "live") {
      const unit = order.purchase_units?.[0];
      if (unit?.custom_id !== bookingId || unit.reference_id !== bookingId ||
          unit.amount?.currency_code !== "USD" || unit.amount.value !== (total / 100).toFixed(2)) {
        throw new Error("PayPal order does not match this booking.");
      }
    }
    if (intent.status !== "canceled") {
      const cancelled = await stripe.paymentIntents.cancel(intent.id, {}, { idempotencyKey: `p2p:${intent.id}:paypal-switch` });
      if (cancelled.id !== intent.id || cancelled.status !== "canceled") throw new Error("Card payment could not be cancelled.");
    }
    await client.query("INSERT INTO public.booking_paypal_payments (booking_id, order_id, currency, amount_cents) VALUES ($1, $2, 'USD', $3)", [bookingId, order.id, total]);
    await client.query("UPDATE bookings SET stripe_payment_intent_id = NULL, payment_provider = 'paypal', provider_payment_id = $1, payment_currency = 'usd', updated_at = now() WHERE id = $2", [order.id, bookingId]);
    await client.query("COMMIT");
    return { orderId: order.id };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

async function capturePayPalOrder({ db, bookingId, creatorId, paypal, orderId, validateDraft, expectedTotal }) {
  const client = await db.connect();
  let captureOrderId = null;
  try {
    await client.query("BEGIN");
    const { rows: [booking] } = await client.query("SELECT * FROM bookings WHERE id = $1 FOR UPDATE", [bookingId]);
    if (!booking || booking.creator_id !== creatorId) throw new Error("Booking not found.");
    const { rows: [payment] } = await client.query("SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [bookingId]);
    if (!payment || !["created", "capture_pending", "captured"].includes(payment.status)) throw new Error("This booking cannot accept payment.");
    if (booking.payment_provider !== "paypal" || booking.stripe_payment_intent_id ||
        payment.order_id !== orderId || booking.provider_payment_id !== orderId) {
      throw conflict("The payment method changed. Reopen checkout.");
    }
    if (booking.dispute_hold) throw conflict("This booking requires review.");
    if (!booking.escrow_locked && !["pending", "awaiting_payment"].includes(booking.status)) throw new Error("Booking cannot be paid in its current state.");
    const terms = booking.membership_terms;
    const base = Math.round(Number(booking.agreed_price) * 100);
    const quote = [base, terms?.discount_cents, terms?.fee_cents, terms?.access_cents ?? 0];
    if (!quote.every(Number.isSafeInteger) || base <= 0 || quote[1] < 0 || quote[1] > base || quote[2] < 0 || quote[3] < 0 ||
        payment.currency !== "USD" || Number(payment.amount_cents) !== base - quote[1] + quote[2] + quote[3]) {
      throw new Error("Payment quote does not match the booking.");
    }
    const order = await paypal.getOrder(payment.order_id);
    if (order.status === "APPROVED") {
      if (booking.escrow_locked || payment.status === "captured") throw new Error("Already paid.");
      // Another request can arrive while the first capture is outside the
      // transaction. Allow an immediate read of COMPLETED, never a second POST.
      if (payment.status === "capture_pending" && Date.now() - new Date(payment.updated_at).getTime() < 60000) {
        throw conflict("PayPal is still confirming this payment. Check again in a minute.");
      }
      await validateCheckout(client, booking, validateDraft, Number(payment.amount_cents), expectedTotal);
      const unit = Array.isArray(order.purchase_units) && order.purchase_units.length === 1 ? order.purchase_units[0] : null;
      if (order.id !== payment.order_id || unit?.reference_id !== bookingId || unit?.custom_id !== bookingId ||
          unit?.amount?.currency_code !== "USD" || unit?.amount?.value !== (Number(payment.amount_cents) / 100).toFixed(2)) {
        throw new Error("PayPal order does not match the stored booking quote.");
      }
      // Persist the in-flight capture before the provider call. A timeout can
      // mean PayPal succeeded; expiry/cancellation must not assume otherwise.
      await client.query("UPDATE booking_paypal_payments SET status = 'capture_pending', updated_at = now() WHERE booking_id = $1", [bookingId]);
      captureOrderId = payment.order_id;
      await client.query("COMMIT");
    } else if (order.status === "COMPLETED") {
      const result = await settlePayPalBooking(client, bookingId, order);
      await client.query("COMMIT");
      return result;
    } else {
      throw conflict("PayPal has not approved this order. Continue with PayPal or switch to card.");
    }
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
  await paypal.captureOrder(captureOrderId, `c-${captureOrderId}`);
  // Capture responses may be minimal. Retrieve the authoritative full order
  // before verifying the reference, amount, currency and completed capture.
  const order = await paypal.getOrder(captureOrderId);
  const finalClient = await db.connect();
  try {
    await finalClient.query("BEGIN");
    const result = await settlePayPalBooking(finalClient, bookingId, order);
    await finalClient.query("COMMIT");
    return result;
  } catch (error) {
    await finalClient.query("ROLLBACK");
    throw error;
  } finally { finalClient.release(); }
}

// Runs with the caller's transaction and booking lock. Never infer that a
// missing local capture means PayPal did not capture: check the order first.
async function cancelPayPalBooking({ client, booking, paypal, reason, userId }) {
  const bookingId = booking.id;
  const { rows: [payment] } = await client.query("SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [bookingId]);
  if (!payment || booking.payment_provider !== "paypal" || booking.stripe_payment_intent_id ||
      booking.provider_payment_id !== payment.order_id || booking.dispute_hold) throw new Error("PayPal payment requires review.");
  if (payment.status === "cancelled" && booking.status === "cancelled") return { status: "cancelled", idempotent: true };
  if (["created", "capture_pending"].includes(payment.status)) {
    const order = await paypal.getOrder(payment.order_id);
    if (order.id !== payment.order_id) throw new Error("PayPal order does not match the booking.");
    if (order.status === "COMPLETED") {
      await settlePayPalBooking(client, bookingId, order);
      const { rows: [updated] } = await client.query("SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [bookingId]);
      payment.capture_id = updated.capture_id;
      payment.status = updated.status;
    } else if (payment.status === "created" && ["CREATED", "APPROVED", "PAYER_ACTION_REQUIRED", "VOIDED"].includes(order.status)) {
      await client.query("UPDATE booking_paypal_payments SET status = 'cancelled', updated_at = now() WHERE booking_id = $1", [bookingId]);
      await client.query("UPDATE bookings SET status = 'cancelled', cancellation_reason = $1, cancellation_requested_by = $2, cancelled_at = now(), updated_at = now() WHERE id = $3", [reason, userId, bookingId]);
      return { status: "cancelled", idempotent: false };
    } else throw new Error("PayPal order needs review before cancellation.");
  }
  if (!["captured", "refund_pending"].includes(payment.status) || !payment.capture_id) throw new Error("PayPal refund needs review.");
  if (paypal.mode === "live") {
    const original = await paypal.getOrder(payment.order_id);
    const unit = original.purchase_units[0];
    if (original.id !== payment.order_id || unit.custom_id !== bookingId || unit.reference_id !== bookingId ||
        unit.payments?.captures?.length !== 1 || unit.payments.captures[0].id !== payment.capture_id) {
      throw new Error("PayPal capture does not match this booking.");
    }
  }
  const refund = payment.refund_id ? await paypal.getRefund(payment.refund_id) :
    await paypal.refundCapture(payment.capture_id, `r-${bookingId}`);
  await client.query("UPDATE bookings SET cancellation_reason = $1, cancellation_requested_by = $2, updated_at = now() WHERE id = $3", [reason, userId, bookingId]);
  return reconcilePayPalRefund(client, bookingId, payment.capture_id, refund);
}

// Only retire an order that has never entered capture. A timeout is not
// evidence of failure, even if PayPal still reports APPROVED.
async function releaseUnpaidOrder(client, booking, paypal) {
  const { rows:[payment] } = await client.query(
    "SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [booking.id]);
  if (!payment || booking.dispute_hold || booking.payment_provider !== "paypal" || payment.status !== "created" || payment.capture_id ||
      payment.order_id !== booking.provider_payment_id || booking.stripe_payment_intent_id) return false;
  const order = await paypal.getOrder(payment.order_id);
  if (order.id !== payment.order_id || !["CREATED","APPROVED","PAYER_ACTION_REQUIRED","VOIDED"].includes(order.status)) return false;
  await client.query("UPDATE booking_paypal_payments SET status='cancelled',updated_at=now() WHERE booking_id=$1", [booking.id]);
  return true;
}

async function restoreCard({ db, stripe, paypal, bookingId, creatorId, orderId }) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const {rows:[booking]} = await client.query("SELECT * FROM bookings WHERE id=$1 FOR UPDATE", [bookingId]);
    if (!booking || booking.creator_id !== creatorId || booking.dispute_hold || booking.escrow_locked ||
        !["pending","awaiting_payment"].includes(booking.status)) throw new Error("Unavailable draft.");
    let previous;
    if (booking.payment_provider === "paypal") {
      previous = booking.provider_payment_id;
      if (orderId !== previous || !await releaseUnpaidOrder(client, booking, paypal)) {
        throw conflict("Check your PayPal payment before switching to card.");
      }
      // This single-order table only needs the active order. Retired, unpaid
      // order IDs cannot pass capture validation, even from a stale popup.
      await client.query("DELETE FROM booking_paypal_payments WHERE booking_id=$1 AND status='cancelled' AND capture_id IS NULL", [bookingId]);
    } else {
      // Recover from an interrupted switch after Stripe cancelled the intent.
      previous = booking.stripe_payment_intent_id;
      const intent = await stripe.paymentIntents.retrieve(previous);
      if (intent.metadata?.booking_id !== bookingId || intent.metadata.creator_id !== creatorId ||
          intent.status !== "canceled" || intent.amount_received > 0) throw new Error("Card status changed.");
    }
    const terms = booking.membership_terms;
    const base = Math.round(Number(booking.agreed_price)*100);
    const access = terms.access_cents ?? 0;
    const fee = require("./bookingMembership").appointmentFee(booking.scheduled_at);
    const amount = base - terms.discount_cents + fee + access;
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Invalid booking total.");
    const intent = await stripe.paymentIntents.create({
      amount, currency:"usd", automatic_payment_methods:{enabled:true},
      description:"DesignByYou booking "+bookingId,
      metadata:{booking_id:bookingId,creator_id:creatorId,designer_id:booking.designer_id,
        client_request_id:booking.client_request_id,booking_type:booking.booking_type,
        base_price_cents:String(base),discount_cents:String(terms.discount_cents),
        connection_fee_cents:String(fee),access_cents:String(access),total_charge_cents:String(amount),
        transaction_purpose:"p2p_escrow_deposit"},
    }, {idempotencyKey:"p2p:restore:"+bookingId+":"+previous});
    if (!intent.id || intent.status !== "requires_payment_method" || intent.amount !== amount ||
        intent.currency !== "usd" || intent.metadata?.booking_id !== bookingId) throw new Error("Card not ready.");
    await client.query(`UPDATE bookings SET payment_provider='stripe',stripe_payment_intent_id=$2,
      provider_payment_id=$2,membership_terms=$3,updated_at=now() WHERE id=$1`,
      [bookingId,intent.id,{...terms,fee_cents:fee}]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

module.exports = { sandboxConfig, processingConfig, checkoutConfig, paymentClient, preparePayPalOrder, capturePayPalOrder, cancelPayPalBooking, releaseUnpaidOrder, restoreCard };
