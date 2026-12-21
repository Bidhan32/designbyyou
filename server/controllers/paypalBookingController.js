"use strict";

const Stripe = require("stripe");
const db = require("../config/db");
const { paymentClient, processingConfig, checkoutConfig, preparePayPalOrder, capturePayPalOrder, restoreCard } = require("../services/paypalBookingCheckout");
const { validateDraftPayment } = require("./P2PBookingController");

async function configuration(res, restoring = false) {
  const config = restoring ? processingConfig() : await checkoutConfig();
  if (!config || !process.env.STRIPE_SECRET_KEY) {
    res.status(503).json({ message: "PayPal checkout is unavailable." });
    return null;
  }
  return config;
}

function validId(id) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id); }

exports.config = async (req, res) => {
  const config = await checkoutConfig();
  res.set("Cache-Control", "no-store");
  return res.json({ enabled: Boolean(config), mode: config?.mode || "disabled", clientId: config?.clientId || null });
};

exports.prepare = async (req, res) => {
  const config = await configuration(res);
  if (!config) return;
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid booking." });
  try {
    const result = await preparePayPalOrder({ db, stripe: new Stripe(process.env.STRIPE_SECRET_KEY),
      validateDraft: validateDraftPayment, checkoutVersion: req.body?.checkout_version, expectedTotal: req.body?.expected_total_cents,
      paypal: paymentClient(config), bookingId: req.params.id, creatorId: req.user.id });
    res.set("Cache-Control", "no-store");
    return res.json(result);
  } catch (error) {
    if (error.checkoutMessage) return res.status(409).json({message:error.checkoutMessage});
    console.error("PayPal preparation failed.");
    return res.status(409).json({ message: "PayPal checkout could not be prepared. Check the booking payment status before retrying." });
  }
};

exports.card = async (req,res) => {
  const config = await configuration(res, true);
  if (!config) return;
  if (!validId(req.params.id)) return res.status(400).json({message:"Invalid booking."});
  try {
    await restoreCard({db, stripe:new Stripe(process.env.STRIPE_SECRET_KEY), paypal:paymentClient(config),
      bookingId:req.params.id, creatorId:req.user.id, orderId:req.body?.orderId});
    return res.json({status:"success"});
  } catch (error) {
    return res.status(409).json({message:error.checkoutMessage || "Could not restore card checkout. Reopen the booking to check its status."});
  }
};

exports.capture = async (req, res) => {
  const config = await configuration(res);
  if (!config) return;
  if (!validId(req.params.id)) return res.status(400).json({ message: "Invalid booking." });
  try {
    const result = await capturePayPalOrder({ db, paypal: paymentClient(config), bookingId: req.params.id, creatorId: req.user.id,
      validateDraft:validateDraftPayment, orderId:req.body?.orderId, expectedTotal:req.body?.expected_total_cents });
    return res.json({ status: "success", ...result });
  } catch (error) {
    if (error.checkoutMessage) return res.status(409).json({message:error.checkoutMessage});
    // Log only allowlisted diagnostic fields: never credentials or provider bodies.
    const safeCode = (value) => typeof value === "string" && /^[A-Z0-9_]{1,80}$/.test(value) ? value : undefined;
    console.error("PayPal capture requires reconciliation.", {
      httpStatus: Number.isInteger(error.response?.status) ? error.response.status : undefined,
      networkCode: safeCode(error.code),
      providerIssue: safeCode(error.response?.data?.details?.[0]?.issue),
      reason: ["PayPal capture could not be verified.", "Payment quote does not match the booking.",
        "PayPal order does not match the stored booking quote.", "Booking cannot be paid in its current state."]
        .includes(error.message) ? error.message : undefined,
    });
    return res.status(409).json({ message: "Payment confirmation is pending. Check the booking before attempting another payment." });
  }
};
