"use strict";
const {verifyCapturedOrder}=require("./paypalSandbox");
const packs=Object.freeze({100:500,250:1000,600:2000,1500:4500});
const uuid=v=>typeof v==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
const validId=v=>typeof v==="string" && /^[\w-]{1,127}$/.test(v);
const fields="id, creator_id, provider, provider_order, capture_id, amount_cents, credits, paid_at, refunded_cents, disputed, created_at, check_state, last_checked_at, next_check_at, check_attempts";

async function locked(db,id,run){
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    const {rows:[row]}=await client.query("SELECT * FROM ai_credit_purchases WHERE id=$1 FOR UPDATE",[id]);
    if(!row)throw Error("Unknown credit purchase");
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE",[row.creator_id]);
    const value=await run(client,row);
    await client.query("COMMIT");
    return value;
  }catch(err){await client.query("ROLLBACK");throw err;}
  finally{client.release();}
}
async function paid(db,id,provider,orderId,captureId,cents,refunded=0,disputed=false,intentId=null,refunds=[]){
  if(!uuid(id)||!validId(orderId)||!validId(captureId))throw Error("Missing payment identifiers");
  await locked(db,id,async(client,row)=>{
    if(row.provider!==provider || row.amount_cents!==cents || row.provider_order!==orderId ||
      (row.capture_id && row.capture_id!==captureId))throw Error("Credit purchase mismatch");
    for(const [ref,cents] of refunds){
      const inserted=await client.query(`INSERT INTO ai_credit_refunds(provider_refund,purchase_id,amount_cents)
        VALUES ($1,$2,$3) ON CONFLICT(provider_refund) DO UPDATE SET amount_cents=EXCLUDED.amount_cents
        WHERE ai_credit_refunds.purchase_id=$2 AND ai_credit_refunds.amount_cents=$3`,[ref,id,cents]);
      if(!inserted.rowCount)throw Error("Refund mismatch");
    }
    await client.query(`UPDATE ai_credit_purchases SET paid_at=coalesce(paid_at,now()),capture_id=$2,
      refunded_cents=greatest(refunded_cents,$3),disputed=disputed OR $4,
      stripe_intent=coalesce(stripe_intent,$5),check_state='verified',last_checked_at=now(),next_check_at=NULL,check_token=NULL
      WHERE id=$1`,[id,captureId,refunded,disputed,intentId]);
  });
}
async function paypalPaid(db,row,order){
  const unit=order.purchase_units?.[0];
  const capture=unit?.payments?.captures?.[0];
  // A refund can arrive before the original capture notification. Reconstruct
  // only from an authenticated order with a matching capture and refund total.
  const adjusted=["REFUNDED","PARTIALLY_REFUNDED"].includes(capture?.status);
  const result=verifyCapturedOrder(order,{bookingId:"pack-"+row.id,orderId:row.provider_order,amountCents:row.amount_cents},adjusted?capture.status:"COMPLETED");
  if(!result)throw Error("Capture not confirmed");
  let refunded=0;
  const refunds=[];
  if(capture.status==="REFUNDED")refunded=row.amount_cents;
  else if(adjusted){
    const seen=new Set();
    for(const refund of unit.payments.refunds || []){
      if(refund.status!=="COMPLETED" || !validId(refund.id) || seen.has(refund.id) ||
        refund.amount?.currency_code!=="USD" || !/^\d+\.\d{2}$/.test(refund.amount.value))throw Error("Incomplete refund history");
      seen.add(refund.id);
      const cents=Math.round(Number(refund.amount.value)*100);
      refunds.push([refund.id,cents]);
      refunded+=cents;
    }
    if(!refunded || refunded>=row.amount_cents)throw Error("Incomplete refund total");
  }
  await paid(db,row.id,"paypal",result.orderId,result.captureId,result.amountCents,refunded,false,null,refunds);
}
async function paypalAdjustment(db,capture,refund){
  if(!validId(capture))return false;
  const {rows:[match]}=await db.query("SELECT id FROM ai_credit_purchases WHERE provider='paypal' AND capture_id=$1",[capture]);
  if(!match)return false;
  await locked(db,match.id,async(client,row)=>{
    if(!refund){
      await client.query("UPDATE ai_credit_purchases SET disputed=true WHERE id=$1",[row.id]);
      return;
    }
    if(!validId(refund.id)||refund.status!=="COMPLETED" || refund.amount?.currency_code!=="USD" ||
      !/^\d+\.\d{2}$/.test(refund.amount.value))throw Error("Invalid refund");
    const cents=Math.round(Number(refund.amount.value)*100);
    const inserted=await client.query(`INSERT INTO ai_credit_refunds(provider_refund,purchase_id,amount_cents)
      VALUES($1,$2,$3) ON CONFLICT DO NOTHING`,[refund.id,row.id,cents]);
    if(inserted.rowCount)await client.query(`UPDATE ai_credit_purchases SET refunded_cents=greatest(refunded_cents,
      (SELECT sum(amount_cents) FROM ai_credit_refunds WHERE purchase_id=$1)) WHERE id=$1`,[row.id]);
  });
  return true;
}
async function syncStripe(db,stripe,id,intentId){
  const {rows:[purchase]}=await db.query("SELECT provider_order FROM ai_credit_purchases WHERE id=$1 AND provider='stripe'",[id]);
  const session=await stripe.checkout.sessions.retrieve(purchase.provider_order);
  if(session.payment_intent!==intentId || session.payment_status!=="paid" || session.metadata.credit_pack!==id)
    throw Error("Unmatched session");
  const pi=await stripe.paymentIntents.retrieve(intentId,{expand:["latest_charge"]});
  const charge=pi.latest_charge;
  if(pi.id!==intentId || pi.metadata?.credit_pack!==id || pi.currency!=="usd" || pi.status!=="succeeded" ||
    pi.amount_received!==pi.amount || !charge?.paid || !charge.captured || charge.payment_intent!==pi.id ||
    charge.currency!=="usd" || charge.amount_captured!==pi.amount || !Number.isInteger(charge.amount_refunded))
    throw Error("Invalid Stripe payment");
  let hold=charge.disputed===true;
  if(hold){
    const disputes=await stripe.disputes.list({charge:charge.id,limit:100});
    hold=disputes.has_more || !disputes.data.length || disputes.data.some(d=>d.status!=="won");
  }
  await paid(db,id,"stripe",session.id,charge.id,pi.amount,charge.amount_refunded,hold,pi.id);
}
async function stripeEvent(db,stripe,event){
  const object=event.data?.object;
  if(event.account || !object)return false;
  if(event.type==="checkout.session.completed" && object.metadata?.credit_pack){
    if(object.payment_status==="paid")await syncStripe(db,stripe,object.metadata.credit_pack,object.payment_intent);
    return true;
  }
  if(event.type==="payment_intent.succeeded" && object.metadata?.credit_pack){
    await syncStripe(db,stripe,object.metadata.credit_pack,object.id);
    return true;
  }
  if(!/^(refund\.|charge\.refunded|charge\.dispute\.)/.test(event.type))return false;
  const intent=object.payment_intent;
  const charge=object.object==="charge"?object.id:object.charge;
  if(!validId(intent) && !validId(charge))return false;
  const {rows:[row]}=await db.query(`SELECT id,stripe_intent FROM ai_credit_purchases
    WHERE provider='stripe' AND (stripe_intent=$1 OR capture_id=$2)`,[intent||null,charge||null]);
  if(!row)return false;
  await syncStripe(db,stripe,row.id,row.stripe_intent);
  if(event.type.startsWith("charge.dispute.")){
    const current=await stripe.disputes.retrieve(object.id);
    if(current.charge!==charge)throw Error("Dispute mismatch");
    await db.query("UPDATE ai_credit_purchases SET disputed=$2 WHERE id=$1",[row.id,current.status!=="won"]);
  }
  return true;
}
module.exports={packs,uuid,fields,paypalPaid,paypalAdjustment,syncStripe,stripeEvent};
