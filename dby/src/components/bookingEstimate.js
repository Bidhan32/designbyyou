// Rates come from the creator-only access endpoint. Checkout always recalculates them.
export function estimateBooking(terms,amount,choice){
  const base=Math.round(Number(amount)*100);
  if(!terms||terms.unlock_pending||typeof choice!=="string"||!Number.isSafeInteger(base)||base<=0)return null;
  const fee=choice==="none"?0:terms.fee_cents;
  const access=terms.access_cents;
  let percent=terms.discount_percent;
  if(terms.tier==="enterprise"){
    const rule=terms.enterprise_discount;
    if(!Number.isSafeInteger(rule?.minimum_cents))return null;
    percent=base>=rule.minimum_cents?rule.percent:0;
  }
  if(![fee,access,percent].every(v=>Number.isSafeInteger(v)&&v>=0)||percent>100)return null;
  const discount=Math.round(base*percent/100);
  return {baseAmount:base/100,discount:discount/100,connectionFee:fee/100,accessFee:access/100,
    designerLevel:terms.designer_level,totalCharged:(base-discount+fee+access)/100};
}
