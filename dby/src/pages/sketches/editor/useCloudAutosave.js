import { useEffect, useRef } from "react";

// Save after a short pause, or at least every ten seconds while editing.
export default function useCloudAutosave({ documentId, dirty, revision, blocked, saving, failed, onSave, isInteracting, delay = 1500, maxWait = 10000, retryDelay = 15000 }) {
  const firstChange = useRef(null);
  useEffect(()=>{firstChange.current=null;},[documentId,failed]);
  const interaction = useRef(isInteracting);
  useEffect(() => { interaction.current = isInteracting; }, [isInteracting]);
  const save = useRef(onSave);
  useEffect(() => { save.current = onSave; }, [onSave]);
  useEffect(() => {
    if (!dirty) { firstChange.current = null; return; }
    if (blocked || saving) return;
    firstChange.current ??= Date.now();
    // Typing during a failed save must not postpone its retry indefinitely.
    const elapsed=Math.max(0,Date.now()-firstChange.current);
    const wait = failed ? Math.max(0,retryDelay-elapsed) : Math.min(delay,Math.max(0,maxWait-elapsed));
    let timer;
    function attempt() {
      // A pending timer can fire mid-stroke before the tool commits a revision.
      if (interaction.current?.()) {
        timer = window.setTimeout(attempt, 250);
        return;
      }
      firstChange.current = null;
      void save.current(null, { silent: true, automatic: true });
    }
    timer = window.setTimeout(attempt, wait);
    return () => window.clearTimeout(timer);
  }, [documentId, dirty, revision, blocked, saving, failed, delay, maxWait, retryDelay]);
}
