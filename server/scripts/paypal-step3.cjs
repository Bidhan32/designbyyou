"use strict";
// Run from server with node scripts/paypal-step3.cjs on a Windows development machine.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");

async function run() {
  process.chdir(path.resolve(__dirname, ".."));
  require("dotenv").config({quiet:true});
  if (!require("../services/paypalBookingCheckout").sandboxConfig()) throw Error("Local sandbox configuration is missing.");
  const file = "dby-cloudflared-2026.12.2.exe";
  const binary = path.join(process.env.LOCALAPPDATA, "Temp", file);
  const digest = "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264";
  if (!fs.existsSync(binary)) {
    const response = await fetch("https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe");
    if (!response.ok) throw Error("Cloudflare download unavailable.");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== digest) throw Error("Download checksum mismatch.");
    fs.writeFileSync(binary, bytes, {flag:"wx"});
  }
  if (createHash("sha256").update(fs.readFileSync(binary)).digest("hex") !== digest) throw Error("Cloudflare executable checksum mismatch.");
  const tunnel = spawn(binary, ["tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:8081"], {
    windowsHide:true, stdio:["ignore","pipe","pipe"],
    env:Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(SystemRoot|PATH|TEMP|TMP|USERPROFILE|LOCALAPPDATA|APPDATA)$/i.test(key))),
  });
  try {
    const origin = await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error("Cloudflare did not issue a URL.")),45000);
      timer.unref();
      let log = "";
      function inspect(chunk) {
        log = (log+chunk).slice(-5000);
        const match = log.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s)/i);
        if (match && log.includes("Registered tunnel connection")) { clearTimeout(timer); resolve(match[0]); }
      }
      tunnel.stdout.on("data",inspect);
      tunnel.stderr.on("data",inspect);
      tunnel.once("error",reject);
      tunnel.once("exit",()=>reject(Error("Temporary tunnel closed. Check Cloudflare connectivity.")));
    });
    process.argv = [process.execPath,"paypal-sandbox-delivery.cjs",origin,...process.argv.slice(2)];
    await require("./paypal-sandbox-delivery.cjs").main();
  } finally {
    if (tunnel.exitCode === null && tunnel.pid) {
      const closed = once(tunnel,"exit");
      tunnel.kill();
      await closed;
    }
  }
}
run().catch(error=>{
  console.error("Sandbox test stopped.",error.code || "Setup incomplete",error.response?.status || "",
    error.stack?.split("\n").find(line=>line.includes("at ") && line.includes("paypal-"))?.trim());
  process.exitCode=1;
});
