"use strict";
const router=require("express").Router();
const {rateLimit}=require("express-rate-limit");
const {createHash}=require("node:crypto");
const db=require("../config/db");
const {packs,uuid,fields,paypalPaid,syncStripe}=require("../services/creditPacks");
const {paymentClient,checkoutConfig}=require("../services/paypalBookingCheckout");
const stripeClient=()=>require("stripe")(process.env.STRIPE_SECRET_KEY);
const requestId=(id,action)=>createHash("sha256").update(action+id).digest("hex").slice(0,32);
const run=fn=>async(req,res)=>{
  res.set("Cache-Control","private, no-store");
  try{await fn(req,res);}catch(err){
    console.error("Credit checkout failed",err?.code || "unavailable");
    res.status(503).json({message:"Could not confirm payment. Check purchase history before trying again."});
  }
};
router.get("/",run(async(req,res)=>{
  const {rows}=await db.query(`SELECT ${fields} FROM ai_credit_purchases WHERE creator_id=$1
    AND (paid_at IS NOT NULL OR provider_order IS NOT NULL) ORDER BY created_at DESC LIMIT 12`,[req.user.id]);
  const balance=await db.query("SELECT pack_balance($1) AS purchased",[req.user.id]);
  res.json({packs,purchased:balance.rows[0].purchased,history:rows,card:!!process.env.STRIPE_SECRET_KEY});
}));
router.use(rateLimit({windowMs:60000,limit:12,keyGenerator:req=>String(req.user.id),standardHeaders:true,legacyHeaders:false}));
router.post("/",run(async(req,res)=>{
  const {id,provider,credits}=req.body||{};
  if(!uuid(id)||!["stripe","paypal"].includes(provider)||!Number.isInteger(credits)||!Object.hasOwn(packs,credits))return res.sendStatus(400);
  const cents=packs[credits];
  const config=provider==="paypal"?await checkoutConfig():null;
  if(provider==="paypal"?!config:!process.env.STRIPE_SECRET_KEY)return res.sendStatus(503);
  const {rows:[row]}=await db.query(`INSERT INTO ai_credit_purchases(id,creator_id,provider,amount_cents,credits)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET id=EXCLUDED.id
    WHERE ai_credit_purchases.creator_id=$2 AND ai_credit_purchases.provider=$3
      AND ai_credit_purchases.credits=$5 AND ai_credit_purchases.amount_cents=$4
      AND ai_credit_purchases.paid_at IS NULL AND ai_credit_purchases.created_at>now()-interval '30 minutes'
    RETURNING *`,[id,req.user.id,provider,cents,credits]);
  if(!row)return res.sendStatus(409);
  let order;
  if(provider==="stripe"){
    const stripe=stripeClient();
    const origin=process.env.NODE_ENV==="production"?"https://dby.studio":new URL(process.env.CLIENT_URL || "http://localhost:5173").origin;
    const wallet=origin+"/creator/wallet/credits";
    const metadata={credit_pack:id};
    order=row.provider_order?await stripe.checkout.sessions.retrieve(row.provider_order):
      await stripe.checkout.sessions.create({mode:"payment",payment_method_types:["card"],metadata,
        payment_intent_data:{metadata},client_reference_id:id,
        success_url:wallet+"?credit_purchase="+id,cancel_url:wallet+"?credit_cancelled=1",
        line_items:[{quantity:1,price_data:{currency:"usd",unit_amount:cents,product_data:{name:credits+" DesignByYou AI credits"}}}]
      },{idempotencyKey:"credit-pack-"+id});
    if(!order.url || new URL(order.url).origin!=="https://checkout.stripe.com")return res.sendStatus(409);
  }else{
    const paypal=paymentClient(config);
    order=row.provider_order?await paypal.getOrder(row.provider_order):
      await paypal.createOrder({bookingId:"pack-"+id,amountCents:cents,requestId:requestId(id,"create")});
  }
  if(!order?.id)throw Error("Missing order");
  const saved=await db.query("UPDATE ai_credit_purchases SET provider_order=$2 WHERE id=$1 AND (provider_order IS NULL OR provider_order=$2) AND paid_at IS NULL",[id,order.id]);
  if(!saved.rowCount)return res.sendStatus(409);
  res.json(provider==="stripe"?{url:order.url}:{orderId:order.id});
}));
router.post("/:id/confirm",run(async(req,res)=>{
  if(!uuid(req.params.id))return res.sendStatus(400);
  const {rows:[row]}=await db.query("SELECT * FROM ai_credit_purchases WHERE id=$1 AND creator_id=$2",[req.params.id,req.user.id]);
  if(!row?.provider_order)return res.sendStatus(404);
  if(!row.paid_at){
    if(row.provider==="paypal"){
      const config=await checkoutConfig();
      if(!config)return res.sendStatus(503);
      const paypal=paymentClient(config);
      let order=await paypal.getOrder(row.provider_order);
      if(order.status==="APPROVED" && req.body?.orderId===row.provider_order){
        const unit=order.purchase_units?.[0];
        if(order.id!==row.provider_order || order.purchase_units.length!==1 || unit.custom_id!=="pack-"+row.id ||
          unit.reference_id!==unit.custom_id || unit.amount?.currency_code!=="USD" || unit.amount.value!==(row.amount_cents/100).toFixed(2))
          return res.sendStatus(409);
        await paypal.captureOrder(row.provider_order,requestId(row.id,"capture"));
        order=await paypal.getOrder(row.provider_order);
      }
      if(order.status!=="COMPLETED")return res.sendStatus(409);
      await paypalPaid(db,row,order);
    }else{
      const stripe=stripeClient();
      const session=await stripe.checkout.sessions.retrieve(row.provider_order);
      if(session.payment_status!=="paid")return res.sendStatus(409);
      await syncStripe(db,stripe,row.id,session.payment_intent);
    }
  }
  res.json({paid:true,credits:row.credits});
}));
module.exports=router;
module.exports.history=run(async(req,res)=>{
  const offset=Math.max(0,parseInt(req.query.offset,10)||0);
  const {rows}=await db.query(`SELECT ${fields} FROM ai_credit_purchases WHERE paid_at IS NOT NULL
    ORDER BY paid_at DESC,id LIMIT 25 OFFSET $1`,[offset]);
  res.json({data:rows});
});
