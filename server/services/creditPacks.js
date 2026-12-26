"use strict";
const {verifyCapturedOrder}=require("./paypalSandbox");
const packs=Object.freeze({100:500,250:1000,600:2000,1500:4500});
const uuid=v=>typeof v==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
const validId=v=>typeof v==="string" && /^[\w-]{1,127}$/.test(v);
const fields="id, creator_id, provider, provider_order, capture_id, amount_cents, credits, paid_at, refunded_cents, disputed, created_at";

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
async function paid(db,id,provider,orderId,captureId,cents,refunded=0,disputed=false){
  if(!uuid(id)||!validId(orderId)||!validId(captureId))throw Error("Missing payment identifiers");
  await locked(db,id,async(client,row)=>{
    if(row.provider!==provider || row.amount_cents!==cents || row.provider_order!==orderId ||
      (row.capture_id && row.capture_id!==captureId))throw Error("Credit purchase mismatch");
    await client.query(`UPDATE ai_credit_purchases SET paid_at=coalesce(paid_at,now()),capture_id=$2,
      refunded_cents=greatest(refunded_cents,$3),disputed=disputed OR $4 WHERE id=$1`,[id,captureId,refunded,disputed]);
  });
}
async function paypalPaid(db,row,order){
  const result=verifyCapturedOrder(order,{bookingId:"pack-"+row.id,orderId:row.provider_order,amountCents:row.amount_cents});
  if(!result)throw Error("Capture not confirmed");
  await paid(db,row.id,"paypal",result.orderId,result.captureId,result.amountCents);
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
    if(inserted.rowCount)await client.query("UPDATE ai_credit_purchases SET refunded_cents=refunded_cents+$2 WHERE id=$1",[row.id,cents]);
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
  await db.query("UPDATE ai_credit_purchases SET stripe_intent=$2 WHERE id=$1",[id,pi.id]);
  await paid(db,id,"stripe",session.id,charge.id,pi.amount,charge.amount_refunded,charge.disputed===true);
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
