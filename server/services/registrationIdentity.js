"use strict";

const crypto = require("node:crypto");
const sharp = require("sharp");

function key() {
  const value = String(process.env.IDENTITY_DOCUMENT_KEY || "").trim();
  if (!/^[a-f0-9]{64}$/i.test(value)) throw Object.assign(new Error("Identity review is not configured."), { code: "IDENTITY_NOT_CONFIGURED" });
  return Buffer.from(value, "hex");
}

function validateDetails(body, role) {
  if (body.whatsapp_number != null && (typeof body.whatsapp_number !== "string" ||
      (body.whatsapp_number.trim() && !/^\+[1-9][0-9]{7,14}$/.test(body.whatsapp_number.trim())))) {
    return "Enter a WhatsApp number with its country code.";
  }
  const sharing = body.whatsapp_contact_enabled;
  if (sharing !== undefined && ![true, false, "true", "false"].includes(sharing)) return "Invalid WhatsApp preference.";
  if ((sharing === true || sharing === "true") && !body.whatsapp_number?.trim()) return "Add a WhatsApp number to enable sharing.";
  const date = String(body.date_of_birth || "").trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + "T00:00:00Z") : null;
  if (date && (!parsed || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date > new Date().toISOString().slice(0, 10))) return "Enter a valid date of birth.";
  const city = String(body.city || "").trim(), country = String(body.country || "").trim();
  if (city.length > 100 || country.length > 100) return "City and country must each be 100 characters or fewer.";
  if (String(body.phone || "").trim() && !/^\+[1-9][0-9]{7,14}$/.test(String(body.phone || "").trim())) return "Enter your phone number with its country code, for example +9779812345678.";
  if (role === "designer" && String(body.portfolio_url || "").trim()) {
    try { const url = new URL(String(body.portfolio_url || "").trim()); if (!["http:", "https:"].includes(url.protocol)) throw new Error(); }
    catch { return "Enter a valid portfolio link beginning with http:// or https://."; }
  }
  return null;
}

async function validateDocument(file, required = true) {
  if (!file) { if (required) throw new Error("Upload an ID document."); return null; }
  if (!Buffer.isBuffer(file.buffer) || !file.buffer.length || file.buffer.length > 5 * 1024 * 1024) throw new Error("Choose a file up to 5 MB.");
  const bytes = file.buffer;
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") return { bytes, mime: "application/pdf" };
  try {
    const meta = await sharp(bytes, { limitInputPixels: 25_000_000, failOn: "error" }).metadata();
    if (["jpeg", "png"].includes(meta.format) && meta.width && meta.height) return { bytes, mime: meta.format === "jpeg" ? "image/jpeg" : "image/png" };
  } catch { /* Invalid image. */ }
  throw new Error("Choose a JPG, PNG or PDF document.");
}

function encrypt(doc) {
  if (!doc) return null;
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const payload = Buffer.from(JSON.stringify({ mime: doc.mime, bytes: doc.bytes.toString("base64") }));
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

function decrypt(data) {
  if (!Buffer.isBuffer(data) || data.length < 29) throw new Error("Invalid document.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  const parsed = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8"));
  if (!["image/jpeg", "image/png", "application/pdf"].includes(parsed.mime)) throw new Error("Invalid document type.");
  return { mime: parsed.mime, bytes: Buffer.from(parsed.bytes, "base64") };
}

module.exports = { validateDetails, validateDocument, encrypt, decrypt };
