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

export function CheckoutSummary({ payment, format, bookingId, saving }) {
  return <section aria-label="Payment summary" aria-live="polite" aria-busy={saving}
    className="min-w-0 rounded-xl border border-line bg-subtle px-3 py-3 sm:px-4">
    <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted">
      <span className="font-semibold text-ink">Booking summary</span>
      <span title={bookingId} className="font-mono">#{String(bookingId).slice(0,8).toUpperCase()}</span>
    </div>
    <BookingPriceLines payment={payment} format={format} />
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line pt-2 text-sm font-semibold">
      <span>Total to pay <span className="text-xs text-muted">{(payment.currency || "USD").toUpperCase()}</span></span>
      <strong className="break-all text-xl tabular-nums text-action">{saving ? "Updating…" : format(payment.totalCharged)}</strong>
    </div>
  </section>;
}
