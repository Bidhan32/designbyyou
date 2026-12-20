"use strict";

async function designerName(value, db) {
  if (value === undefined) return { name: null };
  const name = typeof value === "string" ? value.replace(/\s+/gu, " ").trim() : "";
  if (name.length < 2 || name.length > 120 || /\p{Cc}/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) {
    return { error: "Enter a public name with 2–120 characters including a letter or number." };
  }
  if (!await require("./registrationNameReady")(db)) {
    return { error: "Name changes are temporarily unavailable. Please try again later.", status: 503 };
  }
  return { name };
}

module.exports = designerName;
