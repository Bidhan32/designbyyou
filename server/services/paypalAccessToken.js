"use strict";

const { createHash } = require("node:crypto");

// Per-process, separate sandbox/live credentials. Share concurrent refreshes.
// Only the server supplies the origin and credentials.
const caches = new WeakMap();
async function withPayPalToken(http, origin, clientId, secret, authenticate, request) {
  let cache = caches.get(http);
  if (!cache) {
    cache = new Map();
    caches.set(http, cache);
  }
  const key = createHash("sha256").update(JSON.stringify([origin, clientId, secret])).digest("hex");
  const now = Date.now();
  for (const [id, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(id);
  }
  let entry = cache.get(key);
  if (!entry) {
    entry = { expiresAt: now + 30000 };
    cache.set(key, entry);
    entry.pending = Promise.resolve().then(authenticate).then(({ data }) => {
      if (typeof data?.access_token !== "string" || !data.access_token) throw new Error("PayPal authentication failed.");
      const seconds = Number(data.expires_in);
      entry.expiresAt = now + (Number.isFinite(seconds) ? Math.max(0, Math.min(seconds, 28800) - 60) * 1000 : 0);
      return data.access_token;
    });
  }
  const invalidate = () => {
    if (cache.get(key) === entry) cache.delete(key);
  };
  const token = await entry.pending.catch(error => { invalidate(); throw error; });
  if (entry.expiresAt <= Date.now()) invalidate();
  try {
    return await request(token);
  } catch (error) {
    // Never automatically replay a payment, even if credentials expired.
    if (error.response?.status === 401) invalidate();
    throw error;
  }
}

module.exports = { withPayPalToken };
