import { useCallback, useEffect, useRef, useState } from "react";
import { createDraftWriter, draftStorage } from "./localDrafts";

export default function useDraftRecovery(store, owner, storage = draftStorage) {
  const writer = useRef(null);
  const [drafts, setDrafts] = useState([]);
  const [notice, setNotice] = useState(null);
  const setError = useCallback(message => setNotice({owner, message}), [owner]);
  useEffect(() => {
    if (!owner) return;
    let active = true;
    const fail = () => { if(active) setError("Browser backup unavailable. Keep this tab open and download a copy before leaving."); };
    const current = createDraftWriter({ owner, instance: crypto.randomUUID(), storage, onError: fail });
    writer.current = current;
    storage.list(owner).then(rows => { if(active) setDrafts(rows); }).catch(fail);
    // A write on every document revision avoids waiting for a debounce at logout.
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.persistence.dirty && (state.revision !== previous.revision || !previous.persistence.dirty || state.document !== previous.document)) {
        void current.capture(state);
      }
    });
    return () => { active = false; unsubscribe(); writer.current = null; };
  }, [store, owner, storage, setError]);
  const saved = useCallback((id, revision) => writer.current?.saved(id, revision), []);
  return { drafts: drafts.filter(row => owner && row.owner === owner), error: notice && notice.owner === owner ? notice.message : "", saved,
    async readDraft(row) {
      if (!owner || row.owner !== owner || !writer.current) return null;
      const session = writer.current;
      try {
        const stored = await storage.get(row.key);
        if (session !== writer.current) return null;
        if (!stored || stored.owner !== owner || stored.key !== row.key ||
            stored.revision !== row.revision || stored.updatedAt !== row.updatedAt ||
            !stored.project?.document || !Array.isArray(stored.project.layers)) {
          setError("This browser draft changed or was removed. Reopen the editor to refresh the list.");
          return null;
        }
        setError("");
        return stored.project;
      } catch {
        if (session === writer.current) setError("Could not read this browser draft. Try again.");
        return null;
      }
    },
    async discard(row) {
      if (row.owner !== owner) return;
      const session=writer.current;
      if(!session)return;
      try {
        const removed=storage.discardSnapshot?await storage.discardSnapshot(row):await storage.remove(row.key);
        if(session!==writer.current)return;
        if(removed===false){
          const rows=await storage.list(owner);
          if(session===writer.current){
            setDrafts(rows);
            setError("This draft changed. Review the latest copy before removing it.");
          }
          return;
        }
        setDrafts(items=>items.filter(item=>item.key!==row.key));
      }
      catch { setError("Could not remove the browser draft. Please try again."); }
    },
  };
}
