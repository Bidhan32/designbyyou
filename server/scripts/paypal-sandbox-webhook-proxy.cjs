"use strict";

// A narrow local target for a temporary HTTPS tunnel. It does not expose the
// application's other routes. PayPal signatures are verified by the backend.
const http = require("node:http");
const PATH = "/api/v1/webhooks/paypal";
const MAX_BYTES = 1024 * 1024;

function createProxy(targetPort = 8080) {
  return http.createServer((req, res) => {
    if (req.method !== "POST" || req.url !== PATH) { res.writeHead(404).end(); return; }
    const length = Number(req.headers["content-length"] || 0);
    if (length > MAX_BYTES) { res.writeHead(413).end(); return; }
    const headers = { ...req.headers, host: `127.0.0.1:${targetPort}` };
    delete headers.connection;
    const upstream = http.request({ hostname: "127.0.0.1", port: targetPort, path: PATH,
      method: "POST", headers, timeout: 20000 }, response => {
      res.writeHead(response.statusCode || 502); response.pipe(res);
    });
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BYTES) { upstream.destroy(); if (!res.headersSent) res.writeHead(413).end(); req.destroy(); }
      else upstream.write(chunk);
    });
    req.on("end", () => upstream.end());
    req.on("error", () => upstream.destroy());
    upstream.on("timeout", () => upstream.destroy());
    upstream.on("error", () => { if (!res.headersSent) res.writeHead(502).end(); else res.destroy(); });
  });
}

if (require.main === module) {
  require("dotenv").config({ quiet: true });
  if (!require("../services/paypalBookingCheckout").sandboxConfig()) {
    console.error("PayPal sandbox is not configured for a local database and Stripe test key.");
    process.exitCode = 1;
  } else {
    createProxy().listen(8081, "127.0.0.1", () => console.log("PayPal sandbox webhook proxy listening on 127.0.0.1:8081"));
  }
}

module.exports = { createProxy };
