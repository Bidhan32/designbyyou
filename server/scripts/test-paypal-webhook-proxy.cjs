"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createProxy } = require("./paypal-sandbox-webhook-proxy.cjs");

test("sandbox proxy forwards only the PayPal webhook path", async t => {
  let received = 0;
  const upstream = http.createServer((req, res) => { received++; assert.equal(req.headers["paypal-transmission-id"], "test"); res.writeHead(204).end(); });
  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
  const proxy = createProxy(upstream.address().port);
  await new Promise(resolve => proxy.listen(0, "127.0.0.1", resolve));
  t.after(() => { proxy.close(); upstream.close(); });
  const base = `http://127.0.0.1:${proxy.address().port}`;
  assert.equal((await fetch(`${base}/api/v1/auth/me`)).status, 404);
  assert.equal((await fetch(`${base}/api/v1/webhooks/paypal`, { method: "POST", headers: { "paypal-transmission-id": "test" }, body: "{}" })).status, 204);
  assert.equal(received, 1);
});
