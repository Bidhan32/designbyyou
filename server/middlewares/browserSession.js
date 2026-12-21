const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");

function settings() {
  const secure = String(process.env.NODE_ENV).trim().toLowerCase() === "production";
  return {
    name: secure ? "__Host-dby_session" : "dby_session_dev",
    options: { httpOnly: true, secure, sameSite: "lax", path: "/" },
  };
}

function readCookie(req) {
  const prefix = settings().name + "=";
  const entry = req.headers.cookie?.split(";").map(value => value.trim()).find(value => value.startsWith(prefix));
  return entry?.slice(prefix.length);
}

async function startBrowserSession(res, issue) {
  const csrfToken = crypto.randomBytes(32).toString("hex");
  const token = await issue(csrfToken);
  const { name, options } = settings();
  res.set("Cache-Control", "no-store");
  res.cookie(name, token, { ...options, expires: new Date(jwt.decode(token).exp * 1000) });
  return { csrfToken };
}

function clearBrowserSession(res) {
  const { name, options } = settings();
  res.clearCookie(name, options);
}

// Mounted after signed webhooks and CORS, before any ordinary body parsers.
// A custom header forces browser preflight even for multipart forms and login.
function guardBrowserWrites(allowOrigin) {
  return (req, res, next) => {
    if (["GET","HEAD","OPTIONS"].includes(req.method)) return next();
    const origin = req.headers.origin;
    const createsSession = /^\/auth\/(login|verify-otp)\/?$/i.test(req.path);
    if (!origin && !readCookie(req) && !createsSession) return next();
    if (!origin || !allowOrigin(origin) || req.headers["x-dby-request"] !== "web") {
      return res.status(403).json({code:"CSRF_REJECTED",message:"Please reload the page and try again."});
    }
    next();
  };
}

module.exports = { readCookie, startBrowserSession, clearBrowserSession, guardBrowserWrites };
