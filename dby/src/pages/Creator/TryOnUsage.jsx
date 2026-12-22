import { useEffect } from "react";
import useRefreshOnReturn from "../../hooks/useRefreshOnReturn";

export default function TryOnUsage({ allowance, refresh }) {
  useRefreshOnReturn(refresh);
  useEffect(() => {
    const delay = Date.parse(allowance?.next_at) - Date.parse(allowance?.server_time);
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(refresh, Math.max(delay + 1000, 2000));
    return () => clearTimeout(timer);
  }, [allowance, refresh]);

  return <div className="my-2 text-sm" role="status">
    {allowance && <div className="font-semibold">
      {allowance.remaining} of {allowance.limit} try-ons remaining
      {allowance.next_at && <> &middot; Next slot opens <time dateTime={allowance.next_at}>
        {new Date(allowance.next_at).toLocaleString(undefined, {month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"})}
      </time></>}
    </div>}
    <div className="text-xs text-muted">Runway and Virtual Try-On share 7 fittings per rolling 24 hours. Failed attempts and booking fittings do not count.</div>
    {allowance?.remaining === 0 && <button type="button" className="underline" onClick={refresh}>Refresh allowance</button>}
  </div>;
}
