import { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import API from "../../api/axios";
import { bookingRewardBands } from "./bookingRewards";

export default function CreatorRewards() {
  const { rewardPoints } = useOutletContext();
  const [bookings, setBookings] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [referrals, setReferrals] = useState(null);
  const [referralError, setReferralError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    API.get("/creators/referrals", {signal:controller.signal}).then(({data}) => {
      if (!controller.signal.aborted) { setReferrals(data.data); setReferralError(""); }
    }).catch(() => { if (!controller.signal.aborted) setReferralError("Could not load referrals. Please try again."); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const controller = new AbortController();
    API.get("/p2p-bookings/pipeline", { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setBookings(data.data.filter(booking =>
            booking.creator_reward_awarded_at && Number(booking.creator_reward_points) > 0
          ).sort((a, b) => new Date(b.creator_reward_awarded_at) - new Date(a.creator_reward_awarded_at)));
        }
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 text-ink">
      <h1 className="text-2xl font-semibold">Rewards</h1>
      <p className="font-mono text-lg">{rewardPoints} points</p>
      <section className="space-y-3 rounded-md border border-line bg-surface p-4" aria-labelledby="refer-heading">
        <h2 id="refer-heading" className="font-semibold">Refer a friend</h2>
        <p className="text-sm text-muted">Invite a new creator. Once their email is verified and their ID is approved, you receive 10 points and they receive 5 points. Reward points are separate from AI credits and do not expire.</p>
        {referralError ? <p role="alert" className="text-sm">{referralError} <button className="underline" onClick={() => setAttempt(value => value + 1)}>Retry</button></p>
          : !referrals ? <p role="status" className="text-sm">Loading your referral link...</p> : <>
            <label className="block text-sm" htmlFor="referral-link">Your referral link</label>
            <div className="flex flex-wrap gap-2"><input id="referral-link" readOnly value={`${window.location.origin}/register?ref=${encodeURIComponent(referrals.code)}`} onFocus={event=>event.target.select()} className="min-w-0 flex-1 rounded border border-line bg-canvas p-2 text-sm" />
              <button type="button" className="rounded border border-line px-3 py-2 text-sm" onClick={async()=>{try { await navigator.clipboard.writeText(`${window.location.origin}/register?ref=${encodeURIComponent(referrals.code)}`); setCopied(true); } catch { setCopied(false); document.getElementById("referral-link")?.select(); }}}>{copied ? "Copied" : "Copy link"}</button></div>
            <ul className="space-y-2 text-sm">{referrals.referrals.map(item=><li key={item.id} className="flex justify-between gap-3 border-t border-line pt-2"><span>{item.direction === "sent" ? "Creator invited" : "Your referral"} · {item.status === "rewarded" ? "Rewarded" : item.status === "not_eligible" ? "Not eligible" : "Pending verification"}</span><span>{item.status === "rewarded" ? "+" : ""}{item.points} points</span></li>)}</ul>
            {!referrals.referrals.length && <p className="text-sm text-muted">Your referrals will appear here.</p>}
          </>}
      </section>
      <p className="text-sm text-muted">Eligible plans earn points when a booking is completed. Points are based on the design price after your membership discount, excluding booking fees. Fractional points carry forward.</p>
      <details className="rounded-md border border-line bg-surface p-3">
        <summary className="cursor-pointer text-sm font-semibold">Membership reward rates</summary>
        <table className="mt-3 w-full text-left text-sm">
          <thead><tr><th scope="col">Plan</th><th scope="col" className="text-right">Points per $1,000</th></tr></thead>
          <tbody>{bookingRewardBands.map(band => <tr key={band.label} className="border-t border-line">
            <td className="py-2">{band.label}{band.benefit && <small className="block text-muted">{band.benefit}</small>}</td>
            <td className="text-right tabular-nums">{band.points}</td>
          </tr>)}</tbody>
        </table>
      </details>
      <section className="rounded-md border border-line bg-surface p-4">
        <h2 className="mb-2 font-semibold">Bookings that earned points</h2>
        {failed ? <p role="alert">Booking history could not be loaded. <button className="underline" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Retry</button></p>
          : bookings === null ? <p role="status">Loading booking history…</p>
          : bookings.length === 0 ? <p className="text-sm text-muted">Your first booking that earns points will appear here after completion.</p>
          : <ul>{bookings.map(booking => (
            <li key={booking.id} className="border-t border-line">
              <Link className="flex items-center justify-between gap-3 py-3 text-sm hover:underline" to={`/creator/bookings/${booking.id}`}>
                <span>{booking.reference_design_title || booking.receiver_name || "Booking"}<small className="block font-mono text-muted">{new Date(booking.creator_reward_awarded_at).toLocaleDateString()} · {booking.id.slice(0, 8)}</small></span>
                <span className="shrink-0 font-mono">+{booking.creator_reward_points} points</span>
              </Link>
            </li>
          ))}</ul>}
      </section>
    </main>
  );
}
