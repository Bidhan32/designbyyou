"use strict";
const crypto = require("node:crypto");
const express = require("express");
const {rateLimit, ipKeyGenerator} = require("express-rate-limit");
const images = require("../services/guestImages");
const {readCookie} = require("../middlewares/browserSession");
const lifetime = 30 * 86400000;
const digest = value => crypto.createHmac("sha256",process.env.JWT_SECRET)
  .update("guest-image:"+value).digest("hex");

module.exports = function guestImageRoutes({db, trustedBrowserOrigin,
  provider=require("../services/FalTextToImageService"), render}) {
  const router = express.Router();
  const secure = process.env.NODE_ENV?.trim().toLowerCase()==="production";
  const name = secure ? "__Host-dby_trial" : "dby_trial_dev";
  const sweep = setInterval(()=>images.cleanup(db).catch(()=>console.warn("Guest image cleanup unavailable")),3600000);
  sweep.unref();
  router.use((req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    if (req.method!=="POST" || !req.is("application/json") || !req.get("origin") ||
        !trustedBrowserOrigin(req.get("origin")) || req.get("X-DBY-Request")!=="web")
      return res.sendStatus(403);
    if (readCookie(req) || req.get("authorization")) return res.sendStatus(403);
    if (!process.env.JWT_SECRET) return res.sendStatus(503);
    next();
  },rateLimit({windowMs:60000,limit:50,legacyHeaders:false}),express.json({limit:"8kb",inflate:false}));

  router.use((req,res,next)=>{
    const token = req.headers.cookie?.split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="))?.slice(name.length+1);
    if (token && /^\d{13}\.[a-f0-9]{64}\.[a-f0-9]{64}$/.test(token)) {
      const [issued,nonce,signature] = token.split(".");
      const age = Date.now()-Number(issued);
      if (age>=0 && age<lifetime && crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(digest(issued+"."+nonce)))) {
        req.visitor = digest(nonce);
        req.age = age;
      }
    }
    next();
  });

  router.post("/session",(req,res)=>{
    if (!req.visitor) {
      const body = Date.now()+"."+crypto.randomBytes(32).toString("hex");
      res.cookie(name,body+"."+digest(body),{path:"/",httpOnly:true,secure,sameSite:"strict",maxAge:lifetime});
    }
    res.json({existing:!!req.visitor});
  });

  router.post("/generate",rateLimit({windowMs:60000,limit:5,legacyHeaders:false}),async(req,res)=>{
    const limit = Number(process.env.GUEST_IMAGE_DAILY_LIMIT ?? 20);
    if (!Number.isInteger(limit) || limit<1 || limit>1000 || !process.env.FAL_KEY?.trim() ||
      (process.env.TEXT_TO_IMAGE_ENABLED ?? process.env.FASHN_TEXT_TO_IMAGE_ENABLED)!=="true")
      return res.sendStatus(503);
    if (!req.visitor || req.age<1200 || !req.ip) return res.sendStatus(403);
    const prompt = typeof req.body?.prompt==="string" ? req.body.prompt.trim() : "";
    if (prompt.length<12 || prompt.length>1200 || prompt.includes("\0") || Object.keys(req.body).length!==1)
      return res.sendStatus(400);
    const id = await images.reserve(db,req.visitor,digest("ip:"+ipKeyGenerator(req.ip)),limit);
    if (!id) return res.sendStatus(429);
    await images.start(db,provider,id,prompt);
    res.sendStatus(202);
  });
  router.post("/status",async(req,res)=>{
    if (!req.visitor) return res.sendStatus(403);
    const row = await images.status(db,provider,req.visitor,render);
    if (!row) return res.status(204).end();
    if (row.state==="running") return res.sendStatus(202);
    if (!row.preview) return res.sendStatus(410);
    res.type("image/webp").send(row.preview);
  });
  router.use((error,req,res,next)=>{
    if (res.headersSent) return next(error);
    if (error.type==="entity.too.large") return res.sendStatus(413);
    if (error.type==="entity.parse.failed") return res.sendStatus(400);
    console.warn("Guest generation unavailable",error.code==="42P01"?"migration required":"check service");
    res.sendStatus(503);
  });
  return router;
};
