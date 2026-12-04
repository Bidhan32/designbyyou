import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

const ConfirmationContext = createContext(null);
export const useConfirmation = () => useContext(ConfirmationContext);

export default function ConfirmationProvider({ children }) {
  const { key } = useLocation();
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(null);
  const dialog = useRef(null);
  const confirm = useCallback((options, action) => new Promise(resolve => {
    if (current.current) return resolve(false);
    current.current = { ...options, action, resolve };
    setError("");
    setBusy(false);
    setRequest(current.current);
  }), []);
  const finish = useCallback((accepted) => {
    const pending = current.current;
    if (!pending) return;
    current.current = null;
    dialog.current?.close();
    setRequest(null);
    pending.resolve(accepted);
  }, []);
  useEffect(() => () => finish(false), [key, finish]);
  useEffect(() => {
    if (request) dialog.current?.showModal();
  }, [request]);
  async function accept() {
    if (!request || current.current !== request || request.running) return;
    request.running = true;
    setBusy(true);
    setError("");
    try {
      await request.action?.();
      if (current.current === request) finish(true);
    } catch (err) {
      if (current.current !== request) return;
      request.running = false;
      setBusy(false);
      setError(err.response?.data?.message || err.message || "Please try again.");
    }
  }
  return <ConfirmationContext.Provider value={confirm}>
    {children}
    {request && <dialog ref={dialog} aria-labelledby="confirm-action-title" aria-describedby="confirm-action-description"
      onCancel={event => { event.preventDefault(); if (!request.running) finish(false); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border border-line bg-surface p-5 text-ink shadow-2xl backdrop:bg-black/65 sm:p-6">
      <div className="flex items-center gap-4">
        {request.image && <img src={request.image} alt="" className="h-20 w-16 shrink-0 rounded-lg bg-subtle object-contain" />}
        <div><h2 id="confirm-action-title" className="text-xl font-semibold">{request.title}</h2>
          {request.detail && <p className="mt-1 text-sm text-muted">{request.detail}</p>}</div>
      </div>
      <p id="confirm-action-description" className="mt-4 text-sm text-muted">{request.description}</p>
      {error && <p role="alert" className="mt-3 rounded-lg bg-subtle p-3 text-sm">{error}</p>}
      <div className="mt-6 grid grid-cols-2 gap-3">
        <button type="button" autoFocus disabled={busy} onClick={() => finish(false)} className="min-h-11 rounded-lg border border-line px-2 text-sm font-semibold hover:bg-subtle">Cancel</button>
        <button type="button" disabled={busy} onClick={accept} className="min-h-11 rounded-lg bg-red-700 px-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60">{busy ? "Working…" : request.label}</button>
      </div>
    </dialog>}
  </ConfirmationContext.Provider>;
}
