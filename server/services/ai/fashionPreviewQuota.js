"use strict";

const { createHash } = require("node:crypto");
const db = require("../../config/db");

function dailyLimit(name, fallback) {
  const raw = process.env[name] ?? String(fallback);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) {
    throw new Error(`Invalid preview limit: ${name}`);
  }
  return Number(raw);
}

function deny(status, message, code) {
  return { status, message, code };
}

// The optional shared budget uses AI credits, including pending and unconfirmed
// submissions. Preserve an explicitly configured legacy ceiling on rollout.
function sharedSlots() {
  if (process.env.FASHION_PREVIEW_DAILY_BUDGET_CREDITS !== undefined) {
    return Math.floor(dailyLimit("FASHION_PREVIEW_DAILY_BUDGET_CREDITS", 0) / 10);
  }
  return process.env.FASHION_PREVIEW_GLOBAL_DAILY_LIMIT === undefined
    ? Infinity : dailyLimit("FASHION_PREVIEW_GLOBAL_DAILY_LIMIT", 0);
}

async function reserve(userId, input) {
  const slots = sharedSlots();
  const fingerprint = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    // Serialize only admission, across all API replicas. Release before provider I/O.
    await client.query("SELECT pg_advisory_xact_lock(763214091)");
    await client.query("DELETE FROM fashion_preview_attempts WHERE created_at <= clock_timestamp() - interval '24 hours'");
    // The provider call times out after two minutes. Release abandoned holds
    // after a worker crash without blindly dispatching the same job again.
    await client.query(
      "UPDATE fashion_preview_attempts SET state='uncertain' WHERE user_id=$1 AND state='pending' AND created_at < clock_timestamp() - interval '10 minutes'",
      [userId],
    );
    const { rows: [previous] } = await client.query(
      "SELECT state, result FROM fashion_preview_attempts WHERE user_id=$1 AND fingerprint=$2",
      [userId, fingerprint],
    );
    let admission;
    if (previous?.state === "complete") {
      admission = { result: previous.result };
    } else if (previous) {
      admission = previous.state === "pending"
        ? deny(409, "This preview is processing. Check again shortly.", "PREVIEW_PENDING")
        : deny(409, "This preview was not confirmed. No credits were charged. You can submit a different design or retry this one 24 hours after submission.", "PREVIEW_UNCONFIRMED");
    } else {
      const { rows: [usage] } = await client.query(
        `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND role='creator') AS billed,
         count(*) AS total, count(*) FILTER (WHERE credit_image_id IS NULL) AS unbilled,
         count(*) FILTER (WHERE user_id=$1) AS personal,
         count(*) FILTER (WHERE user_id=$1 AND state='pending') AS running FROM fashion_preview_attempts`,
        [userId],
      );
      if (Number(usage.running)) {
        admission = deny(409, "You already have a preview processing. Wait for it to finish.", "PREVIEW_PENDING");
      } else if (!usage.billed && Number(usage.personal) >= dailyLimit("FASHION_PREVIEW_USER_DAILY_LIMIT", 4)) {
        admission = deny(429, "Your account has reached its rolling 24-hour preview allowance.", "PREVIEW_ACCOUNT_LIMIT");
      } else if (Number(usage.total) >= slots || (!usage.billed && slots === Infinity && Number(usage.unbilled) >= 50)) {
        admission = deny(429, "The shared preview budget is temporarily exhausted. No credits were charged. Please try later.", "PREVIEW_BUDGET_EXHAUSTED");
      } else {
        const { rows: [attempt] } = await client.query(
          "INSERT INTO fashion_preview_attempts(user_id,fingerprint) VALUES ($1,$2) RETURNING id,credit_image_id",
          [userId, fingerprint],
        );
        if (usage.billed && !attempt.credit_image_id) throw new Error("Missing preview credit reservation");
        admission = { id: attempt.id };
      }
    }
    await client.query("COMMIT");
    return admission;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function renderOnce(userId, input, generate) {
  const admission = await reserve(userId, input);
  if (!admission.id) return admission;
  try {
    const result = await generate(input);
    const saved = await db.query("UPDATE fashion_preview_attempts SET state='complete', result=$2 WHERE id=$1 AND state='pending'",
      [admission.id, result]);
    if (!saved.rowCount) throw new Error("Preview reservation expired");
    return { result };
  } catch (error) {
    // Both operations release the hold via track_fashion_preview_credit.
    // Only a confirmed rejection is safe to retry immediately.
    const rejected = error?.code === "PREVIEW_REJECTED";
    const released = await db.query(rejected
      ? "DELETE FROM fashion_preview_attempts WHERE id=$1 AND state='pending'"
      : "UPDATE fashion_preview_attempts SET state='uncertain' WHERE id=$1 AND state='pending'", [admission.id]);
    if (!rejected && released.rowCount) {
      throw Object.assign(new Error(error?.message || "Unconfirmed preview"), { code: "PREVIEW_UNCONFIRMED" });
    }
    throw error;
  }
}

module.exports = { renderOnce };
