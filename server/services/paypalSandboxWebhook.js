"use strict";

const { settlePayPalBooking } = require("./paypalBookingSettlement");
const { reconcilePayPalRefund } = require("./paypalBookingRefund");
const { processingConfig, paymentClient } = require("./paypalBookingCheckout");

// A reversal or an unrecognized external refund must block release without
// guessing a debit. Lock in the same order as settlement and payout.
async function holdForReview(db, event, captureId) {
  if (typeof captureId !== "string" || !/^[A-Za-z0-9_-]{1,127}$/.test(captureId)) return false;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const {rows:[row]} = await client.query(`
      SELECT b.id,b.designer_id,p.status,p.refund_id FROM bookings b
      JOIN booking_paypal_payments p ON p.booking_id=b.id
      WHERE p.capture_id=$1 AND b.payment_provider='paypal'
        AND b.provider_payment_id=p.order_id AND b.stripe_payment_intent_id IS NULL
      FOR UPDATE OF b
    `,[captureId]);
    if (!row || (event.event_type === "PAYMENT.CAPTURE.REFUNDED" && row.refund_id === event.resource.id)) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query("SELECT pg_advisory_xact_lock(hashtext('designer-dispute'),hashtext($1))",[row.designer_id]);
    const reversal = event.event_type === "PAYMENT.CAPTURE.REVERSED";
    const disputeId = reversal ? "paypal:reversal:" + captureId : "paypal:refund:" + event.resource.id;
    const amount = event.resource?.amount;
    const cents = amount?.currency_code === "USD" && /^\d{1,10}\.\d{2}$/.test(amount.value)
      ? Math.round(Number(amount.value)*100) : null;
    await client.query(`INSERT INTO booking_disputes(dispute_id,booking_id,status,event_time,closed,amount,currency)
      VALUES($1,$2,$3,extract(epoch from now())::bigint,false,$4,$5)
      ON CONFLICT(dispute_id) DO NOTHING`,
      [disputeId,row.id,reversal ? "paypal_reversal" : "paypal_external_refund",cents,cents ? "usd" : null]);
    await client.query("UPDATE bookings SET dispute_hold=true,updated_at=now() WHERE id=$1 AND NOT dispute_hold",[row.id]);
    await client.query("UPDATE booking_paypal_payments SET status='review_required',updated_at=now() WHERE booking_id=$1 AND status<>'review_required'",[row.id]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

function createWebhookHandler({ db, env = process.env, makeClient = paymentClient }) {
  return async function paypalSandboxWebhook(req, res) {
    const config = processingConfig(env);
    if (!config?.webhookId) return res.sendStatus(503);
    if (!Buffer.isBuffer(req.body)) return res.sendStatus(400);
    let event;
    try { event = JSON.parse(req.body.toString("utf8")); } catch { return res.sendStatus(400); }
    try {
      const paypal = makeClient(config);
      if (!await paypal.verifyWebhook({ headers: req.headers, event, webhookId: config.webhookId })) {
        return res.sendStatus(400);
      }
      const packs=require("./creditPacks");
      if (event.event_type === "PAYMENT.CAPTURE.REVERSED") {
        const capture = event.resource?.supplementary_data?.related_ids?.capture_id || event.resource?.id;
        if(await packs.paypalAdjustment(db,capture))return res.sendStatus(204);
        return res.sendStatus(await holdForReview(db, event, capture) ? 204 : 503);
      }
      if (event.event_type === "PAYMENT.CAPTURE.REFUNDED") {
        const refundId = event.resource?.id;
        if (typeof refundId !== "string" || !/^[A-Za-z0-9_-]{1,127}$/.test(refundId)) return res.sendStatus(400);
        const found = await db.query("SELECT booking_id, capture_id FROM public.booking_paypal_payments WHERE refund_id = $1", [refundId]);
        const refund = await paypal.getRefund(refundId);
        if (refund?.id !== refundId) return res.sendStatus(503);
        if (!found.rows.length) {
          const up = refund.links?.find(link => link.rel === "up")?.href;
          const capture = refund.supplementary_data?.related_ids?.capture_id ||
            (typeof up === "string" && up.match(/\/payments\/captures\/([A-Za-z0-9_-]+)$/)?.[1]);
          if(await packs.paypalAdjustment(db,capture,refund))return res.sendStatus(204);
          return res.sendStatus(await holdForReview(db, event, capture) ? 204 : 503);
        }
        const client = await db.connect();
        try {
          await client.query("BEGIN");
          await reconcilePayPalRefund(client, found.rows[0].booking_id, found.rows[0].capture_id, refund);
          await client.query("COMMIT");
        } catch (error) { await client.query("ROLLBACK"); throw error; }
        finally { client.release(); }
        return res.sendStatus(204);
      }
      if (event.event_type !== "PAYMENT.CAPTURE.COMPLETED") return res.sendStatus(204);
      const orderId = event.resource?.supplementary_data?.related_ids?.order_id;
      if(orderId && (!event.resource?.custom_id || String(event.resource.custom_id).startsWith("pack-"))){
        const {rows:[pack]}=await db.query("SELECT * FROM ai_credit_purchases WHERE provider='paypal' AND provider_order=$1",[orderId]);
        if(pack){
          if(!pack.paid_at)await packs.paypalPaid(db,pack,await paypal.getOrder(orderId));
          return res.sendStatus(204);
        }
      }
      if (typeof orderId !== "string" || !/^[A-Za-z0-9_-]{1,127}$/.test(orderId)) return res.sendStatus(400);
      const found = await db.query("SELECT booking_id, capture_id, status FROM public.booking_paypal_payments WHERE order_id = $1", [orderId]);
      if (!found.rows.length) return res.sendStatus(204);
      // A signed capture can arrive after the refund. Never reopen a settled payment.
      const payment = found.rows[0];
      if (payment.capture_id && payment.capture_id === event.resource.id &&
          ["captured", "refund_pending", "refunded", "refund_failed"].includes(payment.status)) {
        return res.sendStatus(204);
      }
      const order = await paypal.getOrder(orderId);
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        await settlePayPalBooking(client, found.rows[0].booking_id, order);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally { client.release(); }
      return res.sendStatus(204);
    } catch (error) {
      // Do not log provider response bodies or credentials.
      console.error("PayPal webhook reconciliation failed.");
      return res.sendStatus(503);
    }
  };
}

module.exports = { createWebhookHandler };
