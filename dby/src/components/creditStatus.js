export function creditStatus(row){
  if(row.disputed)return "Under review";
  if(row.refunded_cents)return row.refunded_cents===row.amount_cents?"Refunded":"Partially refunded";
  if(row.paid_at)return "Paid";
  return ({pending:"Awaiting payment",processing:"Processing",closed:"Checkout closed",expired:"Expired",review:"Needs review"})[row.check_state] || "Unconfirmed";
}
