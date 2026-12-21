"use strict";
const { withPayPalToken } = require("./paypalAccessToken");

// Checkout requires an explicit production opt-in. Webhooks and refunds stay available during a pause.
const productionWebhook = "https://api.dby.studio/api/v1/webhooks/paypal";
const webhookEvents = ["PAYMENT.CAPTURE.COMPLETED", "PAYMENT.CAPTURE.REFUNDED", "PAYMENT.CAPTURE.REVERSED"];
const has = value => typeof value === "string" && Boolean(value.trim());

function sandboxConfig(env = process.env) {
  const mode = env.PAYPAL_MODE ?? "sandbox";
  if (mode !== "sandbox" || env.PAYPAL_SANDBOX_ENABLED !== "true" ||
      !["development", "test", "local", ""].includes(env.NODE_ENV ?? "") ||
      env.RAILWAY_ENVIRONMENT_ID || env.RAILWAY_SERVICE_ID || env.RAILWAY_ENVIRONMENT_NAME ||
      ["CLIENT_ID","CLIENT_SECRET","WEBHOOK_ID","MERCHANT_ID"].some(key => has(env["PAYPAL_LIVE_"+key])) ||
      !has(env.PAYPAL_SANDBOX_CLIENT_ID) || !has(env.PAYPAL_SANDBOX_CLIENT_SECRET) ||
      !["localhost","127.0.0.1","::1"].includes(String(env.DB_HOST || "").toLowerCase()) ||
      !/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY || "")) return null;
  return {clientId:env.PAYPAL_SANDBOX_CLIENT_ID, clientSecret:env.PAYPAL_SANDBOX_CLIENT_SECRET};
}

// Never return any secret or credential value, including on configuration failure.
function readiness(env = process.env) {
  const issues = [];
  if (!["disabled","live"].includes(env.PAYPAL_MODE)) issues.push("Set PAYPAL_MODE=disabled for staging this release.");
  if (!/^[2-9A-HJ-NP-Z]{13}$/.test(env.PAYPAL_LIVE_MERCHANT_ID || "")) issues.push("Missing or invalid PAYPAL_LIVE_MERCHANT_ID.");
  if (env.PAYPAL_SANDBOX_ENABLED === "true" ||
      ["CLIENT_ID","CLIENT_SECRET","WEBHOOK_ID","MERCHANT_ID"].some(key=>has(env["PAYPAL_SANDBOX_"+key]))) {
    issues.push("Remove sandbox settings from the production API service.");
  }
  for (const key of ["PAYPAL_LIVE_CLIENT_ID","PAYPAL_LIVE_CLIENT_SECRET","PAYPAL_LIVE_WEBHOOK_ID"]) {
    if (!has(env[key])) issues.push("Missing " + key);
  }
  if (env.PAYPAL_LIVE_WEBHOOK_ID && !/^[a-zA-Z0-9_-]{1,127}$/.test(env.PAYPAL_LIVE_WEBHOOK_ID)) {
    issues.push("Invalid webhook identifier.");
  }
  const liveRequested = env.PAYPAL_MODE === "live" && env.PAYPAL_LIVE_CHECKOUT_ENABLED === "true";
  if (env.PAYPAL_MODE === "live" && !liveRequested) issues.push("Live checkout is paused.");
  if (liveRequested && (!productionContext(env) || !/^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || ""))) {
    issues.push("Live checkout requires the production API and matching Stripe environment.");
  }
  return {liveRequested, liveEnabled:liveRequested && !issues.length ? "unverified" : false, sandboxEnabled:Boolean(sandboxConfig(env)), productionWebhook, webhookEvents, issues};
}
function productionContext(env) {
  return env.NODE_ENV === "production" && env.RAILWAY_ENVIRONMENT_NAME === "production" &&
    env.RAILWAY_SERVICE_NAME === "designbyyou" && has(env.DB_HOST) &&
    !["localhost","127.0.0.1","::1"].includes(env.DB_HOST.toLowerCase());
}

function processingConfig(env = process.env) {
  const sandbox = sandboxConfig(env);
  if (sandbox) return {...sandbox, mode:"sandbox", webhookId:env.PAYPAL_SANDBOX_WEBHOOK_ID};
  if (!productionContext(env) || !["disabled","live"].includes(env.PAYPAL_MODE)) return null;
  // Disabling new orders must never block reconciliation of existing charges.
  if (readiness({...env,PAYPAL_MODE:"disabled"}).issues.length) return null;
  return {mode:"live",clientId:env.PAYPAL_LIVE_CLIENT_ID,clientSecret:env.PAYPAL_LIVE_CLIENT_SECRET,
    merchantId:env.PAYPAL_LIVE_MERCHANT_ID,webhookId:env.PAYPAL_LIVE_WEBHOOK_ID};
}

async function checkoutConfig(env = process.env, http) {
  const config = processingConfig(env);
  if (!config || config.mode === "sandbox") return config;
  const report = readiness(env);
  if (!report.liveRequested || report.issues.length) return null;
  try { return await checkRegistration(env,http) ? config : null; }
  catch { return null; }
}

// Explicit read-only audit of an existing registration. No order, capture,
// webhook subscription or transfer can be created by this check.
async function checkRegistration(env, http = require("axios")) {
  const report = readiness(env);
  if (report.issues.length) throw new Error("Resolve environment checks first.");
  const api = http.create({baseURL:"https://api-m.paypal.com",timeout:15000,maxRedirects:0});
  const {data} = await withPayPalToken(http, "https://api-m.paypal.com",
    env.PAYPAL_LIVE_CLIENT_ID, env.PAYPAL_LIVE_CLIENT_SECRET, () => api.post("/v1/oauth2/token", "grant_type=client_credentials", {
    auth:{username:env.PAYPAL_LIVE_CLIENT_ID,password:env.PAYPAL_LIVE_CLIENT_SECRET},
    headers:{"Content-Type":"application/x-www-form-urlencoded"},
  }), token => api.get("/v1/notifications/webhooks/" + env.PAYPAL_LIVE_WEBHOOK_ID, {
    headers:{Authorization:"Bearer " + token},
  }));
  return data?.id === env.PAYPAL_LIVE_WEBHOOK_ID && data.url === productionWebhook &&
    Array.isArray(data.event_types) && webhookEvents.every(name=>data.event_types.some(t=>t.name === name || t.name === "*"));
}
module.exports = { sandboxConfig, readiness, productionWebhook, webhookEvents, checkRegistration, processingConfig, checkoutConfig };
