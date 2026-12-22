import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API from "../../api/axios";

const dollars = cents => (cents / 100).toLocaleString("en-US", {style:"currency",currency:"USD"});

export default function DesignerAccess({id,projectOnly}) {
  const [quote, setQuote] = useState();
  useEffect(() => {
    const controller = new AbortController();
    API.get("/p2p-bookings/designers/" + encodeURIComponent(id) + "/access", {signal:controller.signal})
      .then(({data}) => { if (!controller.signal.aborted) setQuote({id,data}); })
      .catch(() => { if (!controller.signal.aborted) setQuote({id}); });
    return () => controller.abort();
  }, [id]);
  const t = quote?.id === id && quote.data;
  return <aside aria-live="polite" className="my-3 rounded-xl border border-line p-4 text-sm leading-6 text-ink">
    {!t ? (quote?.id === id ? "Access estimate unavailable. Review fees before paying." : "Checking designer access…") : <>
      <strong>{t.designer_level} designer · {t.access_cents ? "Early access" : "Unlocked"}</strong>
      {t.unlock_pending ? <div className="mt-1">
        <p>{t.unlock_is_draft
          ? "You already have a draft with a designer access fee. Resume or cancel it before starting another booking that needs an access fee."
          : "You already have a designer access booking in progress. Review it before starting another paid unlock."}</p>
        <Link className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
          to={t.unlock_booking_id ? "/creator/bookings/" + encodeURIComponent(t.unlock_booking_id) : "/creator/bookings"}>
          {t.unlock_is_draft ? "Open existing draft" : "View access booking"}
        </Link>
      </div>
        : t.access_cents > 0 && <p>Pay {dollars(t.access_cents)} once with this booking, or spend {dollars(t.remaining_cents)} more on completed bookings to unlock for free. Completing this booking permanently opens this level and all lower levels. A full refund includes the unlock fee.</p>}
      <p>{t.bronze_pending ? `Spend ${dollars(t.remaining_cents)} more on completed bookings to activate your Bronze discount.`
        : t.tier === "enterprise" ? "Enterprise pricing applies at checkout." : t.discount_percent > 0 ? `${t.discount_percent}% off the agreed price.` : null}
        {!projectOnly && t.fee_cents > 0 && ` Designer appointments include a ${dollars(t.fee_cents)} booking fee.`}</p>
    </>}
  </aside>;
}
