import { useEffect, useState } from "react";
import { deadlineMessage, nextStep, paymentLabel } from "./bookingProgress";

export default function BookingNextStep({ booking, role }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!booking.follow_up_at) return;
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [booking.follow_up_at]);
  return <div className="mt-4 border-t border-line pt-4 text-sm">
    <h3 className="font-semibold text-ink">Next step</h3>
    <p className="mt-1 max-w-2xl leading-6 text-muted">{nextStep(booking, role)}</p>
    {booking.follow_up_at && <p className="mt-2 text-sm text-ink">
      {booking.status==="funded" ? "Designer response" : booking.status.startsWith("review") ? "Creator review" : "Delivery"} requested by {new Date(booking.follow_up_at).toLocaleString()}.
      {Date.parse(booking.follow_up_at)<=now && " Overdue. Listed for admin follow-up."}
    </p>}
    <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted">
      <div><dt className="inline font-semibold">Payment: </dt><dd className="inline">{paymentLabel(booking)}</dd></div>
      <div><dt className="inline font-semibold">Deadline: </dt><dd className="inline">{deadlineMessage(booking.deadline, booking.status)}</dd></div>
    </dl>
  </div>;
}
