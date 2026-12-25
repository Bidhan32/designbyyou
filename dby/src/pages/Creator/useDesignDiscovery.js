import { useEffect, useState } from "react";
import API from "../../api/axios";

export default function useDesignDiscovery(enabled = true) {
  const [terms, setTerms] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    API.get("/creator-showcase/discovery", { signal, params: { gallery: 1 } })
      .then(({ data }) => {
        if (!signal.aborted) setTerms({ categories: [], ...data.data });
      })
      .catch(() => { if (!signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt, enabled]);
  return { terms, failed, retry() { setFailed(false); setAttempt(n => n + 1); } };
}
