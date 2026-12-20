"use strict";

// Execute within a transaction. Refund must be fetched from PayPal or returned
// by a refund request for captureId; it must never come from a browser body.
async function reconcilePayPalRefund(client, bookingId, captureId, refund) {
  const { rows: [booking] } = await client.query("SELECT * FROM bookings WHERE id = $1 FOR UPDATE", [bookingId]);
  const { rows: [payment] } = await client.query("SELECT * FROM booking_paypal_payments WHERE booking_id = $1 FOR UPDATE", [bookingId]);
  if (!booking || !payment || booking.payment_provider !== "paypal" || booking.stripe_payment_intent_id ||
      booking.provider_payment_id !== payment.order_id || payment.currency !== "USD" ||
      booking.dispute_hold || !captureId || payment.capture_id !== captureId ||
      !refund?.id || (payment.refund_id && payment.refund_id !== refund.id)) {
    throw new Error("PayPal refund does not match this booking.");
  }
  const amount = Number(payment.amount_cents);
  const base = Math.round(Number(booking.agreed_price) * 100);
  const discount = booking.membership_terms?.discount_cents;
  const fee = booking.membership_terms?.fee_cents;
  const access = booking.membership_terms?.access_cents ?? 0;
  if (![amount, base, discount, fee, access].every(Number.isSafeInteger) || base <= 0 ||
      discount < 0 || discount > base || fee < 0 || access < 0 ||
      amount !== base - discount + fee + access || refund.amount?.currency_code !== "USD" ||
      refund.amount?.value !== (amount / 100).toFixed(2)) {
    throw new Error("PayPal refund amount does not match this booking.");
  }
  if (payment.status === "refunded" && payment.refund_id === refund.id && booking.status === "cancelled") {
    return { idempotent: true, status: "refunded" };
  }
  if (booking.status === "completed" || !booking.escrow_locked ||
      !["captured", "refund_pending", "refund_failed"].includes(payment.status)) {
    throw new Error("PayPal refund requires financial review.");
  }
  if (refund.status === "PENDING") {
    await client.query("UPDATE booking_paypal_payments SET status = 'refund_pending', refund_id = $1, updated_at = now() WHERE booking_id = $2", [refund.id, bookingId]);
    await client.query("UPDATE bookings SET status = 'refund_pending', refund_status = 'pending', refund_requested_at = COALESCE(refund_requested_at, now()), updated_at = now() WHERE id = $1", [bookingId]);
    return { status: "pending" };
  }
  if (refund.status === "FAILED" || refund.status === "CANCELLED") {
    await client.query("UPDATE booking_paypal_payments SET status = 'refund_failed', refund_id = $1, updated_at = now() WHERE booking_id = $2", [refund.id, bookingId]);
    await client.query("UPDATE bookings SET status = 'refund_failed', refund_status = 'failed', updated_at = now() WHERE id = $1", [bookingId]);
    return { status: "failed" };
  }
  if (refund.status !== "COMPLETED") throw new Error("PayPal refund status is not supported.");
  const service = base - discount;
  const wallet = await client.query("UPDATE designer_wallets SET pending_escrow_balance = pending_escrow_balance - $1 WHERE user_id = $2 AND pending_escrow_balance >= $1 RETURNING user_id", [service / 100, booking.designer_id]);
  if (!wallet.rows.length) throw new Error("Designer escrow balance requires financial review.");
  await client.query("UPDATE booking_paypal_payments SET status = 'refunded', refund_id = $1, updated_at = now() WHERE booking_id = $2", [refund.id, bookingId]);
  await client.query("UPDATE bookings SET status = 'cancelled', escrow_locked = false, provider_refund_id = $1, refund_status = 'succeeded', refund_requested_at = COALESCE(refund_requested_at, now()), refunded_at = now(), cancelled_at = COALESCE(cancelled_at, now()), updated_at = now() WHERE id = $2", [refund.id, bookingId]);
  await client.query(`INSERT INTO transactions (id, sender_id, receiver_id, reference_id, gross_amount,
    platform_fee_deducted, net_amount, transaction_type, payment_provider, provider_payment_id, currency, created_at)
    VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, 'refund', 'paypal', $7, 'usd', now())`,
  [booking.designer_id, booking.creator_id, bookingId, amount / 100, (fee + access) / 100, service / 100, refund.id]);
  return { status: "refunded", idempotent: false };
}

module.exports = { reconcilePayPalRefund };
