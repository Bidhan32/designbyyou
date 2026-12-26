import useRefreshOnReturn from "../hooks/useRefreshOnReturn";
import { useCallback, useEffect, useState } from "react";
import API from "../api/axios";

export default function CreatorCreditBalance({ refreshKey, store = false, costLabel, cost = costLabel ? 10 : 0 }) {
  const [amount, setAmount] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);
  useRefreshOnReturn(refresh);
  useEffect(() => {
    const controller = new AbortController();
    API.get("/creators/ai/credits", { signal: controller.signal }).then(({ data }) => {
      if (!Number.isInteger(data?.available)) throw new Error("Invalid credit balance");
      if (!controller.signal.aborted) { setFailed(false); setAmount(data.available); }
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt, refreshKey]);

  return <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink" role="status">
    <span className="font-semibold">Available AI credits</span>
    <span>{failed ? "Unavailable" : amount?.toLocaleString() ?? "Loading…"}</span>
    {!store && <a href="/creator/wallet/credits" className="inline-flex min-h-11 items-center font-semibold text-action underline underline-offset-4" target="_blank" rel="noopener noreferrer">Buy AI credits</a>}
    {costLabel && <span className="text-muted">{costLabel}</span>}
    {!failed && amount !== null && amount < cost &&
      <span className="basis-full font-semibold">You need {cost - amount} more AI {cost - amount === 1 ? "credit" : "credits"} for a new generation.</span>}
    {(failed || (amount !== null && amount < cost)) && <button type="button" className="underline" onClick={refresh}>{failed ? "Retry" : "Refresh balance"}</button>}
  </div>;
}
