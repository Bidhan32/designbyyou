"use strict";
const crypto = require("node:crypto");
const lifetime = 30 * 86400000;
const digest = value => crypto.createHmac("sha256",process.env.JWT_SECRET)
  .update("guest-image:"+value).digest("hex");

const secure = process.env.NODE_ENV?.trim().toLowerCase()==="production";
const name = secure ? "__Host-dby_trial" : "dby_trial_dev";
function identify(req) {
  const token = req.headers?.cookie?.split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="))?.slice(name.length+1);
  if (token && /^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) {
    const [issued,nonce,signature] = token.split(".");
    const age = Date.now()-Number(issued);
    if (age>=0 && age<lifetime && crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(digest(issued+"."+nonce)))) {
      return {visitor:digest(nonce),age};
    }
  }
}
module.exports = {identify, secure, name, lifetime, digest};
