export default function BookingPriceLines({ payment, format }) {
  const rows = [["Agreed price", payment.baseAmount]];
  if (Number(payment.discount) > 0) rows.push(["Membership discount", -Number(payment.discount)]);
  if (Number(payment.connectionFee) > 0) rows.push(["Booking fee", payment.connectionFee]);
  if (Number(payment.accessFee) > 0) rows.push(["One-time " + payment.designerLevel + " unlock", payment.accessFee]);
  return <dl className="my-3 space-y-1 text-sm">
    {rows.map(([label, amount]) => <div key={label} className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt><dd className="tabular-nums">{amount < 0 ? "-" + format(-amount) : format(amount)}</dd>
    </div>)}
  </dl>;
}
