"use strict";
require("dotenv").config({quiet:true});
const { readiness, checkRegistration } = require("../services/paypalEnvironment");
const { Pool } = require("pg");
const { connectionConfig } = require("../database/schema-tools.cjs");

async function check() {
  const report = readiness();
  const pool = new Pool({...connectionConfig(),connectionTimeoutMillis:5000,statement_timeout:5000});
  try {
    const {rows:[schema]} = await pool.query("SELECT to_regclass('public.booking_paypal_payments') IS NOT NULL AS installed");
    if (!schema.installed) report.issues.push("Apply 0049_booking_paypal_payments.sql before deploying booking changes.");
    else {
      const {rows:[counts]} = await pool.query(`
        SELECT count(*) FILTER (WHERE p.status IN ('capture_pending','refund_pending','review_required','refund_failed'))::int AS unresolved,
          count(*) FILTER (WHERE p.booking_id IS NULL OR b.payment_provider IS DISTINCT FROM 'paypal'
            OR b.provider_payment_id IS DISTINCT FROM p.order_id OR b.stripe_payment_intent_id IS NOT NULL)::int AS mismatched
        FROM bookings b LEFT JOIN booking_paypal_payments p ON p.booking_id=b.id
        WHERE b.payment_provider='paypal' OR p.booking_id IS NOT NULL`);
      report.paymentChecks = counts;
      if (counts.unresolved || counts.mismatched) report.issues.push("Review outstanding PayPal records before launch.");
    }
  } catch { report.issues.push("Could not inspect the target database."); }
  finally { await pool.end(); }
  report.registration = "unchecked";
  if (process.argv.includes("--verify-registration") && !report.issues.length) {
    try {
      report.registration = await checkRegistration(process.env) ? "matched" : "mismatch";
    } catch { report.registration = "unavailable"; }
    if (report.registration !== "matched") report.issues.push("Verify the PayPal app, webhook URL and event subscriptions.");
  }
  if (report.liveRequested && report.registration === "matched" && !report.issues.length) report.liveEnabled = true;
  console.log(JSON.stringify(report,null,2));
  if(report.issues.length) process.exitCode=1;
}
check().catch(()=>{ console.error("PayPal configuration check failed."); process.exitCode=1; });
