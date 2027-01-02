import { compactImageObjects } from "../useFashionEditorStore.js";

let connection;
function open() {
  connection ||= new Promise((resolve, reject) => {
    const request = indexedDB.open("dby-editor-recovery", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts", { keyPath: "key" });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db=request.result,current=connection;
      const forget=()=>{if(connection===current)connection=null;};
      db.onversionchange=()=>{forget();db.close();};
      db.onclose=forget;
      resolve(db);
    };
  }).catch(error => { connection = null; throw error; });
  return connection;
}
async function transaction(mode, operation) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", mode);
    const request = operation(tx.objectStore("drafts"));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error("Draft storage failed"));
    tx.onerror = () => reject(tx.error);
  });
}
export const draftStorage = {
  async libraryItems(prefix) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("drafts","readonly"), rows=[];
      const range=IDBKeyRange.bound(prefix,prefix+"\uffff");
      const request=tx.objectStore("drafts").openCursor(range);
      tx.onabort=()=>reject(tx.error || Error("Could not read library"));
      tx.oncomplete=()=>resolve(rows.sort((a,b)=>b.created-a.created));
      request.onsuccess=()=>{
        const cursor=request.result;
        if(!cursor)return;
        const {key,name,thumbnail,created,collection}=cursor.value;
        rows.push({key,name,thumbnail,created,...(typeof collection==="string"&&collection&&{collection:collection.slice(0,36)})});
        cursor.continue();
      };
    });
  },
  put: row => transaction("readwrite", store => store.put(row)),
  async discardSnapshot(row){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("drafts","readwrite");
      const store=tx.objectStore("drafts"),request=store.get(row.key);
      let removed=false;
      tx.oncomplete=()=>resolve(removed);
      tx.onabort=()=>reject(tx.error||Error("Draft removal failed"));
      request.onsuccess=()=>{
        const saved=request.result;
        if(!saved){removed=true;return;}
        if(saved.owner!==row.owner||saved.revision!==row.revision||saved.updatedAt!==row.updatedAt)return;
        store.delete(row.key);
        removed=true;
      };
    });
  },
  remove: key => transaction("readwrite", store => store.delete(key)),
  get: key => transaction("readonly", store => store.get(key)),
  async list(owner) {
    // Existing keys are JSON arrays [owner, instance, document]. Keep only
    // labels in memory and fetch full artwork when the user chooses a copy.
    const prefix = JSON.stringify([owner]).slice(0, -1) + ",";
    const range = IDBKeyRange.bound(prefix, prefix + "\uffff");
    const db = await open();
    return new Promise((resolve, reject) => {
      const rows = [];
      const tx = db.transaction("drafts", "readonly");
      const request = tx.objectStore("drafts").openCursor(range);
      tx.onabort = () => reject(tx.error || new Error("Draft lookup failed"));
      tx.oncomplete = () => resolve(rows.sort((a,b) => b.updatedAt-a.updatedAt));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const { key, owner: user, updatedAt, revision, project } = cursor.value;
        if (user === owner && project?.document && Array.isArray(project.layers)) {
          rows.push({ key, owner, updatedAt, revision, name: project.document.name });
        }
        cursor.continue();
      };
    });
  },
};

// Each editor instance owns its keys: two tabs cannot erase each other's drafts.
export function createDraftWriter({ owner, instance, storage = draftStorage, onError = () => {} }) {
  const latest = new Map();
  let queue = Promise.resolve();
  function enqueue(action) { queue = queue.then(action).catch(onError); return queue; }
  return {
    capture(state) {
      if (!owner || !state.persistence.dirty) return;
      const id = state.document.id;
      const row = { key: JSON.stringify([owner,instance,id]), owner, revision: state.revision, updatedAt: Date.now(),
        project: { schemaVersion: 2, document: state.document, layers: state.layers, objects: state.objects,
          activeLayerId: state.activeLayerId, symmetry: state.symmetry } };
      // Replace the pending snapshot in place. A slow IndexedDB write must not
      // keep a promise and an entire artwork tree for every intermediate edit.
      const pending = latest.get(id);
      if (pending?.row) {
        pending.row = row;
        pending.revision = row.revision;
        return queue;
      }
      const slot = { key:row.key, revision:row.revision, row };
      latest.set(id,slot);
      return enqueue(() => {
        if (latest.get(id) !== slot) return;
        const snapshot = slot.row;
        slot.row = null;
        const project = { ...snapshot.project, objects: compactImageObjects(snapshot.project.objects) };
        return storage.put({ ...snapshot, project });
      });
    },
    saved(id, revision) {
      const slot = latest.get(id);
      if (!slot || slot.revision !== revision) return queue;
      slot.row = null;
      latest.delete(id);
      return enqueue(() => storage.remove(slot.key));
    },
    settled: () => queue,
  };
}
