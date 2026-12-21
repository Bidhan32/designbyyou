const http = require("node:http");
const { randomBytes } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const compression = require("compression");
const serve = require("serve-handler");
const config = require("../serve.json");

function policy(nonce) {
  const payments = "https://*.paypal.com https://*.paypalobjects.com https://*.venmo.com";
  return [
    "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
    "script-src-attr 'none'",
    `script-src 'self' 'nonce-${nonce}' 'wasm-unsafe-eval' https://js.stripe.com https://*.js.stripe.com https://maps.googleapis.com ${payments}`,
    "worker-src 'self' blob:",
    `frame-src 'self' blob: https://*.stripe.com https://link.com https://*.link.com https://*.hcaptcha.com ${payments}`,
    `form-action 'self' https://*.stripe.com https://link.com https://*.link.com ${payments}`,
  ].join("; ");
}

function createAppServer(directory = path.resolve(__dirname, "../dist")) {
  const home = readFileSync(path.join(directory,"index.html"),"utf8");
  const app = readFileSync(path.join(directory,"app.html"),"utf8");
  const compress = compression();
  const assets = {public:directory, headers:config.headers, cleanUrls:false, directoryListing:false, symlinks:false};
  return http.createServer((req,res) => {
    for (const {key,value} of config.headers[0].headers) res.setHeader(key,value);
    const nonce = randomBytes(24).toString("base64");
    res.setHeader("Content-Security-Policy",policy(nonce));
    if (!["GET","HEAD"].includes(req.method)) return res.writeHead(405).end();
    compress(req,res,() => {
      const pathname = req.url.split("?")[0];
      if (/^\/(?:assets|images|models|textures)\/|^\/[^/]+\.(?:css|js|svg|png|ico|txt|xml|webmanifest)$/i.test(pathname)) {
        serve(req,res,assets).catch(() => {
          if (!res.headersSent) res.writeHead(500);
          res.end();
        });
        return;
      }
      const html = ["/","/home","/home.html","/index.html"].includes(pathname) ? home : app;
      res.setHeader("Content-Type","text/html; charset=utf-8");
      res.setHeader("Cache-Control","no-store");
      res.end(html.replace(/<script\b/g, `<script nonce="${nonce}"`));
    });
  });
}
module.exports = { createAppServer };
if (require.main === module) createAppServer().listen(Number(process.env.PORT || 3000),"0.0.0.0");
