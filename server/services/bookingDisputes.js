// Both callers run in transactions. Serialize dispute changes with manual payout decisions.
async function lockDesigner(client, id) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('designer-dispute'),hashtext($1))",[id]);
}

async function payoutHeld(client, id) {
  await lockDesigner(client,id);
  const result = await client.query("SELECT id FROM bookings WHERE designer_id=$1 AND dispute_hold LIMIT 1",[id]);
  return result.rows.length > 0;
}

async function recordDispute(client,event,intent) {
  const dispute = event.data.object;
  const {rows:[booking]} = await client.query(
    "SELECT id,designer_id FROM bookings WHERE stripe_payment_intent_id=$1 FOR UPDATE",[intent]);
  if (!booking) return {success:true,ignored:true};
  await lockDesigner(client,booking.designer_id);
  const closed = event.type === "charge.dispute.closed" ||
    ["won","lost","warning_closed","prevented"].includes(dispute.status);
  await client.query(`INSERT INTO booking_disputes(dispute_id,booking_id,status,event_time,closed,amount,currency)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(dispute_id) DO UPDATE
    SET status=excluded.status,event_time=excluded.event_time,closed=excluded.closed,
        amount=excluded.amount,currency=excluded.currency,
        review_version=CASE WHEN (excluded.status,excluded.amount,excluded.currency)
          IS DISTINCT FROM (booking_disputes.status,booking_disputes.amount,booking_disputes.currency)
          THEN excluded.review_version ELSE booking_disputes.review_version END
    WHERE booking_disputes.booking_id=excluded.booking_id
      AND (excluded.closed,excluded.event_time) >= (booking_disputes.closed,booking_disputes.event_time)`,
    [dispute.id,booking.id,dispute.status,event.created,closed,dispute.amount,dispute.currency]);
  await refreshHold(client,booking.id);
  return {success:true,bookingId:booking.id};
}

async function refreshHold(client,id) {
  await client.query(`UPDATE bookings SET dispute_hold=EXISTS(
    SELECT 1 FROM booking_disputes d LEFT JOIN booking_dispute_reviews r USING(review_version)
    WHERE d.booking_id=$1 AND d.status NOT IN ('won','warning_closed','prevented')
      AND (d.status <> 'lost' OR r.review_version IS NULL)
  ) WHERE id=$1`,[id]);
}

async function reconcile(client,id,version,reviewer,coverage) {
  const {rows:[booking]} = await client.query(`SELECT b.id,b.designer_id FROM bookings b
    JOIN booking_disputes d ON d.booking_id=b.id WHERE d.dispute_id=$1 FOR UPDATE OF b`,[id]);
  if (!booking) return false;
  await lockDesigner(client,booking.designer_id);
  const saved = await client.query(`INSERT INTO booking_dispute_reviews
    (review_version,dispute_id,reviewer,amount,currency,coverage)
    SELECT review_version,dispute_id,$3,amount,currency,$4 FROM booking_disputes
    WHERE dispute_id=$1 AND review_version::text=$2 AND status='lost' AND closed
      AND amount>0 AND currency IS NOT NULL ON CONFLICT DO NOTHING`,[id,version,reviewer,coverage]);
  if (!saved.rowCount) return false;
  await refreshHold(client,booking.id);
  return true;
}
module.exports = {recordDispute,payoutHeld,reconcile};
