// Only these three destinations may be resumed, never a URL from a query string.
const destinations = new Map([
  ["editor", "/creator/fashion-editor"],
  ["sketch-to-image", "/creator/tools/sketch-to-image"],
  ["text-to-image", "/creator/tools/text-to-image"],
]);
const key = "dby:trial";
let inMemory;
const lifetime = 60 * 60 * 1000;

export function beginDesignTrial(project) {
  const trial = { id: crypto.randomUUID(), tool: "editor", created: Date.now(), project };
  // Large projects can exceed tab storage. SPA login and OTP keep this reference alive.
  inMemory = trial;
  try {
    sessionStorage.removeItem(key);
    sessionStorage.setItem(key, JSON.stringify(trial));
  } catch { /* Continue in memory in this tab. */ }
  return "?trial=" + trial.id;
}

export function currentTrial() {
  const id = new URLSearchParams(window.location.search).get("trial");
  if (!id || !/^[a-f0-9-]{36}$/i.test(id)) return null;
  let trial = inMemory?.id === id ? inMemory : null;
  try { trial ??= JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
  if (trial?.id !== id || !destinations.has(trial.tool)) return null;
  if (!Number.isFinite(trial.created) || Date.now() - trial.created > lifetime) {
    finishTrial(id);
    return null;
  }
  return trial;
}

export function finishTrial(id) {
  if (!id) return;
  if (inMemory?.id === id) inMemory = null;
  try {
    if (JSON.parse(sessionStorage.getItem(key))?.id === id) sessionStorage.removeItem(key);
  } catch { /* Tab storage may be blocked. */ }
}

export function trialAuthPath(path) {
  const id = new URLSearchParams(window.location.search).get("trial");
  return id && /^[a-f0-9-]{36}$/i.test(id) ? path + "?trial=" + id : path;
}

export function creatorDestination() {
  const trial = currentTrial();
  return trial ? destinations.get(trial.tool) + "?trial=" + trial.id : "/creator/showcase";
}
