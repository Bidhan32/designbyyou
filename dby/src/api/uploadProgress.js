// Track transport only. Finishing the transfer does not imply AI job success.
const active = new Map();
const listeners = new Set();
let snapshot = null;
function update() {
  const values = [...active.values()];
  snapshot = values.length ? {
    count: values.length,
    percent: values.every(n => n !== null)
      ? Math.floor(values.reduce((a,b) => a+b,0) / values.length) : null,
  } : null;
  for (const notify of listeners) notify();
}
export function subscribeUploads(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}
export const currentUploads = () => snapshot;
export function trackUpload(config) {
  if (config.onUploadProgress || !(config.data instanceof FormData)) return;
  if (![...config.data.values()].some(value => value instanceof Blob && value.type.startsWith("image/"))) return;
  // Keep the indicator out of the way for short transfers. Never store file names.
  let finished = false;
  const token = Symbol();
  const timer = setTimeout(() => {
    active.set(token,null);
    update();
  }, 400);
  config.onUploadProgress = ({loaded,total}) => {
    if (finished) return;
    if (total && loaded >= total) return config.finishImageUpload();
    if (active.has(token)) {
      active.set(token,total ? Math.floor(loaded * 100 / total) : null);
      update();
    }
  };
  config.finishImageUpload = () => {
    finished = true;
    clearTimeout(timer);
    if (active.delete(token)) update();
  };
}
