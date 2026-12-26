"use strict";
const {randomUUID}=require("node:crypto");
const {paymentClient,processingConfig}=require("./paypalBookingCheckout");
const {paypalPaid,syncStripe}=require("./creditPacks");

function stripeClient(){
  return require("stripe")(process.env.STRIPE_SECRET_KEY,{timeout:12000,maxNetworkRetries:0});
}
function paypalClient(){
  const config=processingConfig();
  if(!config)throw Error("PayPal checks unavailable");
  return paymentClient(config);
}

// A read-only provider lookup. Never approve, capture or refund from a sweep.
async function inspect(db,row,clients={}){
  if(row.provider==="stripe"){
    const stripe=clients.stripe || stripeClient();
    const session=await stripe.checkout.sessions.retrieve(row.provider_order);
    if(session.id!==row.provider_order || session.metadata?.credit_pack!==row.id)throw Error("Session mismatch");
    if(session.payment_status==="paid"){
      await syncStripe(db,stripe,row.id,session.payment_intent);
      return "verified";
    }
    if(session.status==="expired")return "expired";
    return session.status==="open"?"pending":"processing";
  }
  const api=clients.paypal || paypalClient();
  const order=await api.getOrder(row.provider_order);
  if(order.id!==row.provider_order)throw Error("Order mismatch");
  if(order.status==="VOIDED")return "expired";
  if(order.status==="COMPLETED"){
    if(order.purchase_units?.[0]?.payments?.captures?.[0]?.status==="PENDING")return "processing";
    await paypalPaid(db,row,order);
    return "verified";
  }
  if(["CREATED","SAVED","PAYER_ACTION_REQUIRED","APPROVED"].includes(order.status))return "pending";
  return "review";
}

async function reconcile(db,row,clients){
  let state;
  try{state=await inspect(db,row,clients);}
  catch{state="review";}
  if(state==="verified")return state;
  const age=Date.now()-new Date(row.created_at).getTime();
  // A missing order or a timeout is never proof of nonpayment.
  if(state==="pending" && ["closed","processing"].includes(row.check_state))state=row.check_state;
  if(age>86400000 && state==="processing")state="review";
  const stop=state==="expired" || (age>86400000 && ["pending","closed"].includes(state)) || row.check_attempts>=12;
  if(stop && state==="pending")state="review";
  const minutes=stop?null:Math.min(360,5*2**Math.min(row.check_attempts,7));
  const result=await db.query(`UPDATE ai_credit_purchases SET check_state=$2,check_attempts=check_attempts+1,
    last_checked_at=now(),next_check_at=now()+$3::integer*interval '1 minute',check_token=NULL
    WHERE id=$1 AND paid_at IS NULL AND check_token=$4 RETURNING id`,[row.id,state,minutes,row.check_token]);
  return result.rowCount?state:"changed";
}

// Claim a short lease in one statement. No open DB transaction during network calls.
async function claim(db,id=null){
  const {rows}=await db.query(`WITH candidate AS (
    SELECT id FROM ai_credit_purchases WHERE provider_order IS NOT NULL AND paid_at IS NULL
      AND (($1::uuid IS NULL AND next_check_at<=now()) OR
           (id=$1 AND (check_token IS NULL OR next_check_at<=now())))
      ORDER BY next_check_at LIMIT 1 FOR UPDATE SKIP LOCKED
    ) UPDATE ai_credit_purchases p SET check_token=$2,next_check_at=now()+interval '3 minutes'
      FROM candidate c WHERE p.id=c.id RETURNING p.*`,[id,randomUUID()]);
  return rows[0];
}
async function checkById(db,id,clients){
  const row=await claim(db,id);
  return row?reconcile(db,row,clients):"changed";
}
async function sweep(db,clients,stopping=()=>false){
  for(let i=0;i<8 && !stopping();i++){
    const row=await claim(db);
    if(!row)break;
    await reconcile(db,row,clients);
  }
}
let timer,active;
function start(db){
  if(timer)return;
  timer=setInterval(()=>{
    if(!active)active=sweep(db,undefined,()=>!timer)
      .catch(()=>console.error("Credit purchase check failed"))
      .finally(()=>{active=null;});
  },60000);
  timer.unref();
}
async function stop(){clearInterval(timer);timer=null;await active;}
module.exports={checkById,sweep,start,stop};
