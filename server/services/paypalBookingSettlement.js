"use strict";

const { verifyCapturedOrder } = require("./paypalSandbox");
const availability = require("./bookingAvailability");

// Caller supplies an order retrieved from PayPal's API, never a browser body.
// The caller owns the database transaction and must roll it back on failure.
async function settlePayPalBooking(client, bookingId, order) {
  const { rows: [booking] } = await client.query(
    "SELECT * FROM bookings WHERE id = $1 FOR UPDATE", [bookingId],
  );
  if (!booking) throw new Error("Booking not found.");
  const { rows: [payment] } = await client.query(
    "SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [bookingId],
  );
  if (!payment || booking.payment_provider !== "paypal" || booking.stripe_payment_intent_id ||
      booking.provider_payment_id !== payment.order_id || booking.dispute_hold) {
    throw new Error("Booking is not eligible for PayPal settlement; review required.");
  }
  const terms = booking.membership_terms;
  const base = Math.round(Number(booking.agreed_price) * 100);
  const discount = terms?.discount_cents;
  const fee = terms?.fee_cents;
  const access = terms?.access_cents ?? 0;
  if (![base, discount, fee, access].every(Number.isSafeInteger) || base <= 0 ||
      discount < 0 || discount > base || fee < 0 || access < 0) {
    throw new Error("Booking payment terms are invalid.");
  }
  const service = base - discount;
  const total = service + fee + access;
  if (!Number.isSafeInteger(total) || Number(payment.amount_cents) !== total || payment.currency !== "USD") {
    throw new Error("PayPal amount differs from the booking quote.");
  }
  const captured = verifyCapturedOrder(order, { bookingId, orderId: payment.order_id, amountCents: total });
  if (!captured) throw new Error("PayPal capture could not be verified.");
  if (booking.escrow_locked) {
    if (payment.status === "captured" && payment.capture_id === captured.captureId) {
      return { idempotent: true, needsAppointment: Boolean(booking.needs_appointment) };
    }
    throw new Error("Booking is already funded by a different payment.");
  }
  if (booking.stripe_payment_intent_id || !["pending", "awaiting_payment", "accepted"].includes(booking.status) ||
      !["created", "capture_pending"].includes(payment.status)) {
    throw new Error("Booking is not eligible for PayPal settlement; review required.");
  }
  const nextStatus = booking.request_sent_at && ["awaiting_payment", "accepted"].includes(booking.status) ? "progress" : "funded";
  const needsAppointment = await availability.checkSettlementSlot(client, booking, availability.ACTIVE_SCHEDULE_STATUSES);
  await client.query("UPDATE booking_paypal_payments SET status = 'captured', capture_id = $1, updated_at = now() WHERE booking_id = $2", [captured.captureId, bookingId]);
  await client.query("UPDATE bookings SET escrow_locked = true, status = $1, updated_at = now() WHERE id = $2", [nextStatus, bookingId]);
  await client.query(`INSERT INTO designer_wallets (user_id, available_balance, pending_escrow_balance)
    VALUES ($1, 0, $2) ON CONFLICT (user_id) DO UPDATE SET pending_escrow_balance =
    designer_wallets.pending_escrow_balance + EXCLUDED.pending_escrow_balance`, [booking.designer_id, service / 100]);
  await client.query(`INSERT INTO transactions (id, sender_id, receiver_id, reference_id, gross_amount,
    platform_fee_deducted, net_amount, transaction_type, payment_provider, provider_payment_id, currency, created_at)
    VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'escrow_lock', 'paypal', $7, 'usd', now())`,
  [booking.creator_id, booking.designer_id, bookingId, total / 100, (fee + access) / 100, service / 100, captured.captureId]);
  return { idempotent: false, status: nextStatus, needsAppointment };
}

module.exports = { settlePayPalBooking };
