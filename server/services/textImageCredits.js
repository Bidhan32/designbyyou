"use strict";

const COST = 10;

// Caller holds a transaction. Serialize with paid invoice grants and failed-job refunds.
async function balance(client, userId, reserve = false) {
  const result = await client.query(
    "SELECT available, paid_period::text, free_month::text, pack_used FROM public.allocate_image_credits($1,CASE WHEN $2 THEN 10 ELSE 0 END)",
    [userId, reserve]);
  const { available, paid_period, free_month } = result.rows[0];
  return {available,packUsed:result.rows[0].pack_used,...(paid_period?{paidPeriod:paid_period}:{freeMonth:free_month})};
}

module.exports = { COST, balance };
