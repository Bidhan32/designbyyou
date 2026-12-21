const destinations = new Map([
  ["editor", "/creator/fashion-editor"],
  ["sketch-to-image", "/creator/tools/sketch-to-image"],
  ["text-to-image", "/creator/tools/text-to-image"],
]);
const key = "dby:trial";
const lifetime = 60 * 60 * 1000;
const validId = id => typeof id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);
const requestId = () => new URLSearchParams(window.location.search).get("trial");
let inMemory;
let expiry;

export function clearTrial() {
  clearTimeout(expiry);
  inMemory = null;
  try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
}

function scheduleExpiry(trial) {
  clearTimeout(expiry);
  const id = trial.id;
  expiry = setTimeout(() => finishTrial(id), trial.created + lifetime - Date.now());
  expiry.unref?.();
}

function pendingTrial() {
  let trial = inMemory;
  if (!trial) {
    try {
      const raw = sessionStorage.getItem(key);
      if (raw === null) return null;
      if (raw.length > 25 * 1024 * 1024 + 1024) throw new Error("Oversized trial");
      trial = JSON.parse(raw);
    } catch { clearTrial(); return null; }
  }
  const age = Number.isSafeInteger(trial?.created) ? Date.now() - trial.created : Infinity;
  if (!validId(trial?.id) || !destinations.has(trial.tool) ||
      age < 0 || age >= lifetime ||
      (trial.tool === "editor" ? !trial.project?.document :
        typeof trial.prompt !== "string" || trial.prompt.length > (trial.tool === "sketch-to-image" ? 500 : 1200))) {
    clearTrial();
    return null;
  }
  return trial;
}

function keep(trial) {
  clearTrial();
  try { sessionStorage.setItem(key, JSON.stringify(trial)); } catch { inMemory = trial; }
  scheduleExpiry(trial);
}

export function beginDesignTrial(project) {
  const trial = { id: crypto.randomUUID(), tool: "editor", created: Date.now(), project };
  keep(trial);
  return "?trial=" + trial.id;
}

export function currentTrial() {
  const trial = pendingTrial();
  return trial && trial.id === requestId() ? trial : null;
}

// Claim only the guest transfer being completed by this login. Session
// restoration may resume an already claimed transfer for the same creator.
export function reconcileTrial(user, signingIn = false) {
  const trial = pendingTrial();
  if (!trial) return;
  if (!user) {
    if (trial.owner || trial.id !== requestId()) clearTrial();
    else scheduleExpiry(trial);
    return;
  }
  if (user.role !== "creator" || !user.id || trial.id !== requestId() ||
      (trial.owner ? trial.owner !== String(user.id) : !signingIn)) {
    clearTrial();
    return;
  }
  keep({ ...trial, owner: String(user.id) });
}

export function finishTrial(id) {
  if (id && pendingTrial()?.id === id) clearTrial();
}

export function trialAuthPath(path) {
  const id = requestId();
  return validId(id) ? path + "?trial=" + id : path;
}

export function creatorDestination() {
  const trial = currentTrial();
  return trial ? destinations.get(trial.tool) + "?trial=" + trial.id : "/creator/showcase";
}
