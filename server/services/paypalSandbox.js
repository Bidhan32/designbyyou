"use strict";

// Each factory pins its own PayPal origin. No request can supply an API host.
const axios = require("axios");
const { withPayPalToken } = require("./paypalAccessToken");


function createPayPalSandbox(config) {
  if (config.mode && config.mode !== "sandbox") throw new Error("Wrong PayPal environment.");
  return createClient(config, "https://api-m.sandbox.paypal.com", null);
}

function createMerchantClient(config) {
  if (config.mode !== "live" || !/^[2-9A-HJ-NP-Z]{13}$/.test(config.merchantId || "")) {
    throw new Error("Invalid merchant configuration.");
  }
  return createClient(config, "https://api-m.paypal.com", config.merchantId);
}

function createClient({ clientId, clientSecret, http = axios }, BASE, merchantId) {
  function verifyRecipient(order) {
    if (merchantId && (order?.purchase_units?.length !== 1 ||
        order.purchase_units[0]?.payee?.merchant_id !== merchantId)) {
      throw new Error("PayPal merchant mismatch.");
    }
    return order;
  }
  if (!clientId || !clientSecret) throw new Error("PayPal credentials are required.");

  async function request(method, path, body, requestId) {
    const response = await withPayPalToken(http, BASE, clientId, clientSecret, () => http.post(`${BASE}/v1/oauth2/token`, "grant_type=client_credentials", {
      auth: { username: clientId, password: clientSecret },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 15000, maxRedirects: 0,
    }), token => http({
      method, url: `${BASE}${path}`, data: body, timeout: 15000, maxRedirects: 0,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
        ...(requestId ? { "PayPal-Request-Id": requestId } : {}),
      },
    }));
    return response.data;
  }

  function identifier(value) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,127}$/.test(value)) {
      throw new Error("Invalid PayPal identifier.");
    }
    return encodeURIComponent(value);
  }

  return {
    mode: merchantId ? "live" : "sandbox",
    async createOrder({ bookingId, amountCents, requestId }) {
      identifier(bookingId);
      identifier(requestId);
      if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Invalid booking amount.");
      const created = await request("post", "/v2/checkout/orders", {
        intent: "CAPTURE",
        purchase_units: [{ reference_id: bookingId, custom_id: bookingId,
          amount: { currency_code: "USD", value: (amountCents / 100).toFixed(2) } }],
      }, requestId);
      // A minimal create response may omit the payee. Check the full order
      // before allowing the browser to open approval or cancelling Stripe.
      if (merchantId && !created?.purchase_units?.[0]?.payee?.merchant_id) {
        const full = await request("get", "/v2/checkout/orders/" + identifier(created?.id)).then(verifyRecipient);
        if (full.id !== created.id) throw new Error("PayPal order mismatch.");
        return full;
      }
      return verifyRecipient(created);
    },
    getOrder(orderId) { return request("get", `/v2/checkout/orders/${identifier(orderId)}`).then(verifyRecipient); },
    getRefund(refundId) { return request("get", `/v2/payments/refunds/${identifier(refundId)}`); },
    captureOrder(orderId, requestId) {
      identifier(requestId);
      return request("post", `/v2/checkout/orders/${identifier(orderId)}/capture`, {}, requestId);
    },
    refundCapture(captureId, requestId) {
      identifier(requestId);
      return request("post", `/v2/payments/captures/${identifier(captureId)}/refund`, {}, requestId);
    },
    async verifyWebhook({ headers, event, webhookId }) {
      identifier(webhookId);
      const fields = {
        auth_algo: headers?.["paypal-auth-algo"],
        cert_url: headers?.["paypal-cert-url"],
        transmission_id: headers?.["paypal-transmission-id"],
        transmission_sig: headers?.["paypal-transmission-sig"],
        transmission_time: headers?.["paypal-transmission-time"],
      };
      if (!event || typeof event !== "object" || Array.isArray(event) ||
          Object.values(fields).some(value => typeof value !== "string" || !value.trim())) return false;
      const result = await request("post", "/v1/notifications/verify-webhook-signature", {
        ...fields, webhook_id: webhookId, webhook_event: event,
      });
      return result?.verification_status === "SUCCESS";
    },
  };
}

// Values supplied by the browser are never evidence of payment. Call this
// only with an order obtained directly from PayPal and a quote from our DB.
function verifyCapturedOrder(order, { bookingId, orderId, amountCents }, expectedStatus="COMPLETED") {
  if(!["COMPLETED","REFUNDED","PARTIALLY_REFUNDED"].includes(expectedStatus))return null;
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) return null;
  if (!orderId || order?.id !== orderId || order.status !== "COMPLETED") return null;
  if (!Array.isArray(order.purchase_units) || order.purchase_units.length !== 1) return null;
  const unit = order.purchase_units[0];
  if (unit.reference_id !== bookingId || unit.custom_id !== bookingId) return null;
  const captures = unit.payments?.captures;
  if (!Array.isArray(captures) || captures.length !== 1) return null;
  const capture = captures[0];
  if (!capture.id || capture.status !== expectedStatus || capture.amount?.currency_code !== "USD" ||
      capture.amount?.value !== (amountCents / 100).toFixed(2)) return null;
  return { orderId: order.id, captureId: capture.id, amountCents };
}

module.exports = { createPayPalSandbox, createMerchantClient, verifyCapturedOrder };
