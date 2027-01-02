"use strict";
const {editorOriginal,matchesOriginal}=require("../services/editorOriginal");

const { sanitizeReference } = require("../services/bookingToolReference");
const Stripe = require("stripe");
const db = require("../config/db");

const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY)
  : null;

const { designerTerms } = require("../services/designerAccess");
const { tierForCount, lockEarnings, payoutFor, designerBooking } = require("../services/bookingEarnings");
const { bookingTerms, appointmentFee } = require("../services/bookingMembership");
const availability = require("../services/bookingAvailability");

const BOOKING_TYPES = new Set(["commission", "marketplace"]);

const BOOKING_STATUS = Object.freeze({
  PENDING: "pending",
  AWAITING_PAYMENT: "awaiting_payment",
  FUNDED: "funded",
  PROGRESS: "progress",
  REVIEW_PROTOTYPE: "review_prototype",
  FINAL_PRODUCTION: "final_production",
  REVIEW_FINAL: "review_final",
  CANCELLATION_PENDING: "cancellation_pending",
  REFUND_PENDING: "refund_pending",
  REFUND_FAILED: "refund_failed",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
});

/*
=========================================================
WHATSAPP BOOKING CONTACT POLICY
=========================================================

WhatsApp contact is private account data.

It is available only:
- to one of the two booking participants
- after Designer acceptance is represented by the booking state
- when the OTHER participant explicitly opted in
- when the stored number is a valid E.164-style number

Intentionally blocked:
- pending
- funded
- cancellation_pending
- refund_pending
- refund_failed
- cancelled
- legacy "accepted" until its exact historical semantics are retired

"funded" is blocked because Creator payment can happen before
Designer acceptance in this workflow.
=========================================================
*/

const WHATSAPP_CONTACT_ALLOWED_STATUSES = new Set([
  BOOKING_STATUS.PROGRESS,
  BOOKING_STATUS.REVIEW_PROTOTYPE,
  BOOKING_STATUS.FINAL_PRODUCTION,
  BOOKING_STATUS.REVIEW_FINAL,
  BOOKING_STATUS.COMPLETED,
]);

const WHATSAPP_E164_REGEX = /^\+[1-9][0-9]{7,14}$/;

// Keep the outgoing draft limited to details visible to both participants.
function contactText(value, limit) {
  if (typeof value !== "string") return "";
  const text = value.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
  return Array.from(text).slice(0, limit).join("");
}

function bookingChatLinks(booking, partner, digits) {
  const recipient = contactText(partner.full_name, 80);
  const sender = contactText(partner.sender_name, 80);
  const title = contactText(booking.design_title, 80);
  const reference = booking.id.slice(0, 8).toUpperCase();
  const hello = recipient ? `Hi ${recipient}!` : "Hi!";
  const intro = sender ? ` This is ${sender}.` : "";
  const subject = `DesignByYou booking #${reference}${title ? ` for “${title}”` : ""}`;
  const link = message => `https://wa.me/${digits}?text=${encodeURIComponent(hello + intro + " " + message)}`;
  const message = booking.status === BOOKING_STATUS.COMPLETED
    ? `I'd like to follow up on ${subject}.`
    : partner.role === "designer"
      ? `Can we discuss the next steps for ${subject}?`
      : `Let's discuss the next steps for ${subject}.`;
  return {
    message_url: link(message),
    video_call_url: link(`When would be a good time for a video call about ${subject}?`),
  };
}

const { ACTIVE_SCHEDULE_STATUSES } = availability;

const AUTOMATIC_CANCELLATION_STATUSES = new Set([
  BOOKING_STATUS.PENDING,
  BOOKING_STATUS.AWAITING_PAYMENT,
  BOOKING_STATUS.FUNDED,
]);

const DESIGNER_REJECTION_STATUSES = new Set([
  BOOKING_STATUS.FUNDED,
]);

const REFUND_PENDING_STATUSES = new Set(["pending", "requires_action"]);

const REFUND_FAILED_STATUSES = new Set(["failed", "canceled"]);

const CREATOR_PAID_ACCESS_STATUSES = new Set([
  "active",
  "trialing",
  "past_due",
]);

const CREATOR_PAID_TIERS = new Set(["monthly", "quarterly", "yearly"]);

function getStripeClient() {
  if (!stripe) {
    const error = new Error(
      "Stripe is unavailable because STRIPE_SECRET_KEY is not configured.",
    );

    error.statusCode = 503;

    throw error;
  }

  return stripe;
}

function getAuthenticatedUserId(req) {
  return req?.user?.id || null;
}

function getAuthenticatedRole(req) {
  return String(req?.user?.role || "")
    .trim()
    .toLowerCase();
}

function isAdmin(req) {
  return ["admin", "superadmin"].includes(getAuthenticatedRole(req));
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "").trim(),
  );
}

function cleanText(value, maximumLength = 10000) {
  return typeof value === "string" ? value.trim().slice(0, maximumLength) : "";
}

function parseHttpUrl(value, maximumLength = 5000) {
  const cleaned = cleanText(value, maximumLength);

  if (!cleaned) {
    return null;
  }

  try {
    const parsed = new URL(cleaned);

    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function centsToMoney(value) {
  const cents = Number(value);

  return Number.isFinite(cents) ? Number((cents / 100).toFixed(2)) : null;
}

function moneyToCents(value) {
  const amount = Number(value);

  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

/*
=========================================================
CREATOR BOOKING REWARD POINTS
=========================================================

Rewards are based on the booking's agreed base price:

- $100.00+       -> 20 points
- $50.00-99.99   -> 10 points
- $40.00-49.99   -> 8 points
- $30.00-39.99   -> 6 points
- $20.00-29.99   -> 4 points
- $10.00-19.99   -> 2 points
- below $10.00   -> 0 points

The booking row is the idempotency source of truth via:
- creator_reward_points
- creator_reward_awarded_at
=========================================================
*/

function calculateCreatorRewardPoints(agreedPrice) {
  const priceCents = moneyToCents(agreedPrice);

  if (!Number.isInteger(priceCents) || priceCents < 0) {
    return null;
  }

  if (priceCents >= 10000) {
    return 20;
  }

  if (priceCents >= 5000) {
    return 10;
  }

  if (priceCents >= 4000) {
    return 8;
  }

  if (priceCents >= 3000) {
    return 6;
  }

  if (priceCents >= 2000) {
    return 4;
  }

  if (priceCents >= 1000) {
    return 2;
  }

  return 0;
}

async function awardCreatorRewardForCompletedBooking(client, booking) {
  if (!client || !booking) {
    throw new Error(
      "Creator reward processing requires a booking and database transaction.",
    );
  }

  if (!isUuid(booking.id) || !isUuid(booking.creator_id)) {
    throw new Error(
      "The completed booking does not contain valid creator reward identifiers.",
    );
  }

  let rewardPoints;
  let remainder;
  if (booking.membership_terms) {
    const { rows: [creator] } = await client.query(
      "SELECT booking_reward_remainder FROM users WHERE id=$1 FOR UPDATE", [booking.creator_id]);
    // Older bookings captured their rate per $100 at checkout.
    const rate = booking.membership_terms.rewards_per_1000_usd ?? booking.membership_terms.reward_rate * 10;
    const units = creator.booking_reward_remainder + serviceCents(booking) * rate;
    rewardPoints = Math.floor(units / 100000);
    remainder = units % 100000;
  } else {
    rewardPoints = calculateCreatorRewardPoints(booking.agreed_price);
  }

  if (!Number.isInteger(rewardPoints) || rewardPoints < 0) {
    throw new Error(
      "The booking contains an invalid agreed price for creator rewards.",
    );
  }

  /*
  This booking UPDATE is the idempotency gate.

  Because the booking is already locked FOR UPDATE by the payout
  transaction, only the first successful transaction can set
  creator_reward_awarded_at. A retry therefore cannot increment
  creator_profiles.xp_points twice.
  */
  const markerResult = await client.query(
    `
      UPDATE bookings

      SET
        creator_reward_points =
          $1,

        creator_reward_awarded_at =
          NOW(),

        updated_at =
          NOW()

      WHERE
        id = $2

        AND status =
          $3

        AND creator_reward_awarded_at
          IS NULL

      RETURNING
        creator_reward_points,
        creator_reward_awarded_at
    `,
    [rewardPoints, booking.id, BOOKING_STATUS.COMPLETED],
  );

  if (markerResult.rows.length === 0) {
    return {
      awarded: false,
      points: 0,
      alreadyAwarded: true,
    };
  }

  /*
  Persist fractional earnings even when no whole point is due yet.
  */
  if (remainder !== undefined) await client.query("UPDATE users SET booking_reward_remainder=$2 WHERE id=$1", [booking.creator_id, remainder]);
  if (rewardPoints === 0) {
    return {
      awarded: true,
      points: 0,
      totalPoints: null,
      alreadyAwarded: false,
    };
  }

  /*
  Creator-profile self-healing.

  Normal Creator registration creates creator_profiles inside
  the registration transaction. This UPSERT protects legacy
  Creator accounts that may predate that behavior.

  Safety:
  - only a real users row with role = creator may receive rewards
  - existing profiles have XP incremented
  - missing legacy profiles are created atomically
  - the booking marker above remains the idempotency gate
  - failures still roll back the complete payout transaction
  */
  const creatorProfileResult = await client.query(
    `
      INSERT INTO creator_profiles (
        user_id,
        xp_points,
        created_at,
        updated_at
      )

      SELECT
        u.id,
        $1,
        NOW(),
        NOW()

      FROM users u

      WHERE
        u.id = $2

        AND u.role =
          'creator'

      ON CONFLICT (
        user_id
      )

      DO UPDATE SET
        xp_points =
          COALESCE(
            creator_profiles.xp_points,
            0
          ) + EXCLUDED.xp_points,

        updated_at =
          NOW()

      RETURNING
        xp_points
    `,
    [rewardPoints, booking.creator_id],
  );

  if (creatorProfileResult.rows.length === 0) {
    throw new Error(
      "The creator account required for booking rewards was not found.",
    );
  }

  return {
    awarded: true,
    points: rewardPoints,
    totalPoints: Number(creatorProfileResult.rows[0].xp_points),
    alreadyAwarded: false,
  };
}

function parsePositiveMoney(value) {
  const cents = moneyToCents(value);

  if (!Number.isInteger(cents) || cents <= 0) {
    return null;
  }

  return {
    cents,
    amount: centsToMoney(cents),
  };
}

function parseRequiredFutureDate(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    return null;
  }

  return date;
}

function parseOptionalFutureDate(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return parseRequiredFutureDate(value);
}

function normalizeBookingType(value, designId) {
  const requested = String(value || (designId ? "marketplace" : "commission"))
    .trim()
    .toLowerCase();

  return BOOKING_TYPES.has(requested) ? requested : null;
}

function normalizeStatus(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function isActiveSubscription(user) {
  if (!user) {
    return false;
  }

  const tier = normalizeStatus(user.subscription_tier);

  const status = normalizeStatus(user.subscription_status);

  return Boolean(
    CREATOR_PAID_TIERS.has(tier) && CREATOR_PAID_ACCESS_STATUSES.has(status),
  );
}

function isApprovedAccount(user) {
  return normalizeStatus(user?.approval_status) === "approved";
}

/*
=========================================================
NEW BOOKING DESIGNER ELIGIBILITY
=========================================================

A Designer can receive a NEW booking only when:

- role = designer
- approval_status = approved
- is_email_verified = true

Existing funded-booking recovery remains separate.
=========================================================
*/

function isEligibleDesignerForNewBooking(user) {
  return Boolean(
    user &&
    normalizeStatus(user.role) === "designer" &&
    isApprovedAccount(user) &&
    user.is_email_verified === true,
  );
}

// Older deployments supply the publishable key through Vite alone.
function bookingPublishableKey(intent) {
  const key = (process.env.STRIPE_PUBLISHABLE_KEY || process.env.STRIPE_PUB_KEY || "").trim();
  if (!key) return undefined;
  const prefix = intent.livemode ? "pk_live_" : "pk_test_";
  return key.startsWith(prefix) && /^pk_(test|live)_[a-zA-Z0-9]+$/.test(key) ? key : "";
}

function sendError(res, statusCode, message, code = null) {
  return res.status(statusCode).json({
    status: "error",

    ...(code
      ? {
          code,
        }
      : {}),

    message,
  });
}

async function rollbackQuietly(client) {
  if (!client) {
    return;
  }

  try {
    await client.query("ROLLBACK");
  } catch {
    // Preserve original error.
  }
}

function bookingParticipantAllowed(booking, userId) {
  return Boolean(
    booking &&
    userId &&
    (booking.creator_id === userId || booking.designer_id === userId),
  );
}

async function loadBookingForUpdate(client, bookingId) {
  const result = await client.query(
    `
        SELECT *

        FROM bookings

        WHERE id = $1

        FOR UPDATE
      `,
    [bookingId],
  );

  return result.rows[0] || null;
}

function sameDateValue(left, right) {
  if (!left && !right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  const leftTime = new Date(left).getTime();

  const rightTime = new Date(right).getTime();

  return Boolean(
    !Number.isNaN(leftTime) &&
    !Number.isNaN(rightTime) &&
    leftTime === rightTime,
  );
}

function paymentIntentIdFromValue(value) {
  if (!value) {
    return null;
  }

  return typeof value === "string" ? value : value.id || null;
}

function refundStatusMessage(status) {
  switch (status) {
    case "succeeded":
      return "The booking was cancelled and the refund succeeded.";

    case "pending":
      return "The booking cancellation was accepted and the refund is processing.";

    case "requires_action":
      return "The refund requires additional processing before cancellation can be finalized.";

    case "failed":
      return "The refund failed and requires administrator review.";

    case "canceled":
      return "The refund was cancelled and requires administrator review.";

    default:
      return "The refund state was updated.";
  }
}

function serviceCents(booking) {
  return moneyToCents(booking.agreed_price) - (booking.membership_terms?.discount_cents ?? 0);
}

function draftTotal(booking, slot) {
  return serviceCents(booking) + (booking.membership_terms?.access_cents ?? 0) + appointmentFee(slot);
}

function matchesDraft(booking, intent, slot) {
  const metadata = intent?.metadata;
  const total = draftTotal(booking, slot);
  return metadata?.booking_id === booking.id && metadata.creator_id === booking.creator_id &&
    metadata.designer_id === booking.designer_id && intent.currency === "usd" &&
    intent.amount === total && Number(metadata.total_charge_cents) === total &&
    Number(metadata.connection_fee_cents) === appointmentFee(slot);
}

function needsProjectFeeRefresh(booking,intent) {
  return !booking.escrow_locked && !booking.scheduled_at && !!booking.membership_terms &&
    ["requires_payment_method","requires_confirmation"].includes(intent.status) &&
    (booking.membership_terms.fee_cents !== 0 || !matchesDraft(booking,intent,null));
}

// Reprice only an unpaid Stripe draft, under the booking row lock. Keep the
// original discount, unlock and earnings terms. Repeating the edit is safe.
async function updateDraftPrice(client, row, slot, deadline) {
  if (!row.membership_terms || !row.stripe_payment_intent_id || row.payment_provider === "paypal") return null;
  const stripe = getStripeClient().paymentIntents;
  const intent = await stripe.retrieve(row.stripe_payment_intent_id);
  const meta = intent.metadata || {};
  if (intent.id !== row.stripe_payment_intent_id || intent.amount_received > 0 ||
      !["requires_payment_method","requires_confirmation"].includes(intent.status) ||
      meta.booking_id !== row.id || meta.creator_id !== row.creator_id || meta.designer_id !== row.designer_id ||
      intent.currency !== "usd" || Number(meta.base_price_cents) !== moneyToCents(row.agreed_price) ||
      Number(meta.discount_cents ?? 0) !== (row.membership_terms.discount_cents ?? 0) ||
      Number(meta.access_cents ?? 0) !== (row.membership_terms.access_cents ?? 0)) return null;
  const amount = draftTotal(row, slot);
  const unchanged = sameDateValue(row.scheduled_at, slot) && sameDateValue(row.deadline, deadline);
  if (unchanged && matchesDraft(row, intent, slot)) return intent;

  // Revoke the old client secret even when the new appointment costs the same.
  // Do not expose the replacement until cancellation and the DB commit succeed.
  const replacement = await stripe.create({
    amount, currency: "usd", automatic_payment_methods: { enabled: true },
    description: "DesignByYou booking " + row.id,
    metadata: { ...meta, connection_fee_cents: String(appointmentFee(slot)), total_charge_cents: String(amount) },
  }, { idempotencyKey: `draft:${intent.id}:${amount}:${slot?.getTime() ?? "none"}:${deadline.getTime()}` });
  if (!replacement.client_secret || replacement.id === intent.id || replacement.status !== "requires_payment_method" ||
      !matchesDraft(row, replacement, slot)) return null;
  const retired = await stripe.cancel(intent.id);
  if (retired.id !== intent.id || retired.status !== "canceled" || retired.amount_received > 0) return null;
  await client.query("UPDATE bookings SET stripe_payment_intent_id=$2, provider_payment_id=$2 WHERE id=$1",
    [row.id, replacement.id]);
  return replacement;
}

function buildPaymentSummary(booking, paymentIntent) {
  const metadata = paymentIntent?.metadata || {};

  const baseCents = Number.isInteger(Number(metadata.base_price_cents))
    ? Number(metadata.base_price_cents)
    : moneyToCents(booking.agreed_price);

  const connectionFeeCents = Number.isInteger(
    Number(metadata.connection_fee_cents),
  )
    ? Number(metadata.connection_fee_cents)
    : (booking.membership_terms?.fee_cents ?? 0);

  const totalCents = Number.isInteger(Number(metadata.total_charge_cents))
    ? Number(metadata.total_charge_cents)
    : serviceCents(booking) + connectionFeeCents + (booking.membership_terms?.access_cents ?? 0);

  return {
    currency: paymentIntent?.currency || "usd",
    checkoutVersion: paymentIntent?.id || booking.provider_payment_id,

    baseAmount: centsToMoney(baseCents),
    discount: centsToMoney(booking.membership_terms?.discount_cents ?? 0),
    accessFee: centsToMoney(booking.membership_terms?.access_cents ?? 0),
    designerLevel: booking.membership_terms?.designer_level,

    connectionFee: centsToMoney(connectionFeeCents),

    totalCharged: centsToMoney(totalCents),

    connectionFeeWaived: connectionFeeCents === 0,
  };
}

function bookingMatchesCreationRequest(booking, context) {
  return Boolean(
    booking.creator_id === context.creatorId &&
    booking.designer_id === context.receiverId &&
    (booking.design_id || null) === (context.designId || null) &&
    cleanText(booking.brief_text, 20000) === context.briefText &&
    moneyToCents(booking.agreed_price) === context.price.cents &&
    sameDateValue(booking.deadline, context.deadline) &&
    sameDateValue(booking.scheduled_at, context.scheduledAt) &&
    normalizeStatus(booking.booking_type) === context.bookingType,
  );
}

async function returnExistingBookingResponse(res, booking, context) {
  if (!bookingMatchesCreationRequest(booking, context)) {
    return sendError(
      res,
      409,
      "This client_request_id has already been used for a different booking request.",
      "CLIENT_REQUEST_ID_REUSED",
    );
  }

  // A booking retry must not silently swap a private Editor design (or version).
  // This also prevents a request without a design from reusing a design-linked booking.
  const snapshotReference = await db.query(
    `SELECT source_editor_project_id, source_project_version
       FROM public.booking_design_snapshots
       WHERE booking_id = $1::uuid LIMIT 1`,
    [booking.id],
  );
  const savedSnapshot = snapshotReference.rows[0] || null;
  const sameEditorAttachment = context.editorProjectId
    ? Boolean(
        savedSnapshot &&
        String(savedSnapshot.source_editor_project_id) === context.editorProjectId &&
        Number(savedSnapshot.source_project_version) === context.editorProjectVersion
      )
    : !savedSnapshot;
  const referenceMatch = await db.query(
    `SELECT (stored IS NOT DISTINCT FROM $2::jsonb OR stored = $3::jsonb)
       AND ((SELECT snapshot FROM public.booking_measurements WHERE booking_id=$1)
            IS NOT DISTINCT FROM $4::jsonb) AS matches
       FROM (SELECT (SELECT reference FROM public.booking_tool_references
                      WHERE booking_id = $1 AND kind = 'initial') AS stored) AS existing`,
    [booking.id, context.toolReference ? JSON.stringify(context.toolReference) : null,
     context.originalReference ? JSON.stringify(context.originalReference) : null, context.measurements || null]);
  if (!referenceMatch.rows[0].matches) {
    return sendError(res, 409, "The booking request already has different attachments or measurements.", "CLIENT_REQUEST_ID_REUSED");
  }
  if (!sameEditorAttachment) {
    return sendError(res, 409,
      "This client_request_id already belongs to a booking with a different Editor design snapshot.",
      "CLIENT_REQUEST_ID_REUSED");
  }

  if (!booking.stripe_payment_intent_id) {
    return sendError(
      res,
      409,
      "The existing booking does not have a Stripe PaymentIntent.",
      "BOOKING_PAYMENT_CONTEXT_MISSING",
    );
  }

  const paymentIntent = await getStripeClient().paymentIntents.retrieve(
    booking.stripe_payment_intent_id,
  );

  if (paymentIntent.status === "canceled") {
    return sendError(
      res,
      409,
      "This booking's Stripe PaymentIntent was cancelled. Start a new booking request.",
      "PAYMENT_INTENT_ALREADY_CANCELLED",
    );
  }

  /*
  Prevent idempotent retries from bypassing current
  Designer eligibility for an UNFUNDED booking.

  If payment has already succeeded or escrow is locked,
  reconciliation remains available.
  */

  if (!booking.escrow_locked && paymentIntent.status !== "succeeded") {
    const eligibilityResult = await db.query(
      `
          SELECT id

          FROM users

          WHERE
            id = $1

            AND role =
              'designer'

            AND approval_status =
              'approved'

            AND is_email_verified =
              TRUE

          LIMIT 1
        `,
      [booking.designer_id],
    );

    if (eligibilityResult.rows.length === 0) {
      await cancelPaymentIntentQuietly(paymentIntent.id);

      return sendError(
        res,
        409,
        "The selected designer is not currently available for new bookings.",
        "DESIGNER_UNAVAILABLE",
      );
    }
  }

  return res.status(200).json({
    status: "success",

    idempotent: true,

    message: "The existing booking was returned for this request.",
    refreshProjectFee: needsProjectFeeRefresh(booking,paymentIntent),

    booking,

    publishableKey: bookingPublishableKey(paymentIntent),

    clientSecret: paymentIntent.client_secret,

    paymentIntentStatus: paymentIntent.status,

    payment: buildPaymentSummary(booking, paymentIntent),
  });
}

async function cancelPaymentIntentQuietly(paymentIntentId) {
  if (!stripe || !paymentIntentId) {
    return;
  }

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (
      [
        "requires_payment_method",
        "requires_confirmation",
        "requires_action",
        "requires_capture",
        "processing",
      ].includes(paymentIntent.status)
    ) {
      await stripe.paymentIntents.cancel(paymentIntentId);
    }
  } catch (error) {
    console.error(
      "Unable to cancel orphaned Stripe PaymentIntent:",
      error.message,
    );
  }
}

async function reversePendingEscrowIfNecessary(client, booking) {
  if (!booking.escrow_locked) {
    return false;
  }

  const amount = centsToMoney(serviceCents(booking));

  const result = await client.query(
    `
        UPDATE designer_wallets

        SET
          pending_escrow_balance =
            pending_escrow_balance -
            $1

        WHERE
          user_id = $2

          AND
          pending_escrow_balance >=
            $1

        RETURNING
          user_id
      `,
    [amount, booking.designer_id],
  );

  if (result.rows.length === 0) {
    throw new Error(
      "The pending designer wallet balance could not be reconciled.",
    );
  }

  return true;
}

async function insertRefundTransaction(client, booking, refundObject) {
  const refundedCents = Number(refundObject.amount || 0);

  const baseCents = serviceCents(booking);

  const connectionFeeCents = Math.max(0, refundedCents - baseCents);

  await client.query(
    `
      INSERT INTO transactions (
        id,
        sender_id,
        receiver_id,
        reference_id,
        gross_amount,
        platform_fee_deducted,
        net_amount,
        transaction_type,
        stripe_payment_intent_id,
        payment_provider,
        provider_payment_id,
        currency,
        created_at
      )

      SELECT
        gen_random_uuid(),
        $1,
        $2,
        $3,
        $4,
        $5,
        $6,
        'refund',
        NULL,
        'stripe',
        $7,
        $8,
        NOW()

      WHERE NOT EXISTS (
        SELECT 1

        FROM transactions

        WHERE
          reference_id = $3

          AND
          transaction_type =
            'refund'
      )
    `,
    [
      booking.designer_id,
      booking.creator_id,
      booking.id,
      centsToMoney(refundedCents),
      centsToMoney(connectionFeeCents),
      centsToMoney(Math.min(baseCents, refundedCents)),
      refundObject.id,
      String(refundObject.currency || "usd").toLowerCase(),
    ],
  );
}

/*
=========================================================
REVISION RESOLUTION

A revision may now record:

- 2D file URL
- optional 3D model URL

Both are stored in project_revisions.attachments.
=========================================================
*/

async function resolveLatestRevision(client, bookingId, attachmentUrls) {
  const normalizedAttachments = Array.from(
    new Set(
      (Array.isArray(attachmentUrls) ? attachmentUrls : [attachmentUrls])
        .map((value) => parseHttpUrl(value, 5000))
        .filter(Boolean),
    ),
  );

  if (normalizedAttachments.length === 0) {
    return null;
  }

  const result = await client.query(
    `
        WITH latest_open_revision AS (
          SELECT id

          FROM project_revisions

          WHERE
            booking_id = $1

            AND status IN (
              'pending',
              'in_progress'
            )

          ORDER BY
            created_at DESC

          LIMIT 1

          FOR UPDATE
        )

        UPDATE project_revisions pr

        SET
          attachments =
            COALESCE(
              pr.attachments,
              ARRAY[]::varchar[]
            ) || $2::varchar[],

          status =
            'resolved',

          updated_at =
            NOW()

        WHERE
          pr.id IN (
            SELECT id

            FROM latest_open_revision
          )

        RETURNING
          pr.*
      `,
    [bookingId, normalizedAttachments],
  );

  return result.rows[0] || null;
}

async function processRefundStateInternal(refundObject, client) {
  if (!refundObject || !client) {
    return {
      success: false,
      reason: "Refund or database context is missing.",
    };
  }

  const refundId = refundObject.id;

  const refundStatus = normalizeStatus(refundObject.status);

  const bookingId = refundObject.metadata?.booking_id;

  const paymentIntentId = paymentIntentIdFromValue(refundObject.payment_intent);

  if (!refundId || !isUuid(bookingId)) {
    return {
      success: false,
      reason: "The refund does not contain valid booking metadata.",
    };
  }

  if (
    !["pending", "requires_action", "succeeded", "failed", "canceled"].includes(
      refundStatus,
    )
  ) {
    return {
      success: false,
      reason: `Unsupported Stripe refund status: ${refundStatus || "unknown"}.`,
    };
  }

  const booking = await loadBookingForUpdate(client, bookingId);

  if (!booking) {
    return {
      success: false,
      reason: "The booking referenced by the refund was not found.",
    };
  }

  if (
    paymentIntentId &&
    booking.stripe_payment_intent_id &&
    paymentIntentId !== booking.stripe_payment_intent_id
  ) {
    return {
      success: false,
      reason: "The Stripe payment does not match this booking.",
    };
  }

  if (booking.stripe_refund_id && booking.stripe_refund_id !== refundId) {
    return {
      success: false,
      reason:
        "The Stripe refund does not match the refund recorded for this booking.",
    };
  }

  const refundCents = Number(refundObject.amount);

  const expectedCents = Number(refundObject.metadata?.expected_refund_cents);

  if (!Number.isInteger(refundCents) || refundCents <= 0) {
    return {
      success: false,
      reason: "The Stripe refund amount is invalid.",
    };
  }

  if (Number.isInteger(expectedCents) && expectedCents !== refundCents) {
    return {
      success: false,
      reason:
        "The Stripe refund amount does not match its expected metadata amount.",
    };
  }

  const escrowResult = await client.query(
    `
        SELECT
          gross_amount

        FROM transactions

        WHERE
          reference_id = $1

          AND
          transaction_type =
            'escrow_lock'

        ORDER BY
          created_at DESC

        LIMIT 1
      `,
    [bookingId],
  );

  const escrowGrossCents = escrowResult.rows[0]
    ? moneyToCents(escrowResult.rows[0].gross_amount)
    : null;

  if (Number.isInteger(escrowGrossCents) && escrowGrossCents !== refundCents) {
    return {
      success: false,
      reason: "Only a full refund can automatically cancel this booking.",
    };
  }

  if (booking.membership_terms ? refundCents !== serviceCents(booking) + booking.membership_terms.fee_cents + (booking.membership_terms.access_cents ?? 0) : refundCents < moneyToCents(booking.agreed_price)) {
    return {
      success: false,
      reason: "The refund is lower than the booking's base amount.",
    };
  }

  if (
    normalizeStatus(booking.refund_status) === "succeeded" &&
    normalizeStatus(booking.status) === BOOKING_STATUS.CANCELLED &&
    booking.escrow_locked === false
  ) {
    return {
      success: true,
      idempotent: true,
      bookingId,
      refundId,
      refundStatus: "succeeded",
      bookingStatus: booking.status,
    };
  }

  // A dashboard/external refund can arrive after designer earnings were released.
  // The normal pending-escrow reversal cannot recover available/paid-out earnings.
  // Keep completion/accounting intact and expose the event for manual review.
  if (normalizeStatus(booking.status) === BOOKING_STATUS.COMPLETED) {
    return {
      success: true,
      ignored: true,
      manualReconciliationRequired: true,
      bookingId,
      refundId,
      refundStatus,
      bookingStatus: BOOKING_STATUS.COMPLETED,
      reason: "Refund received after booking earnings were released. Manual financial reconciliation is required.",
    };
  }

  if (refundStatus === "succeeded") {
    await reversePendingEscrowIfNecessary(client, booking);

    await client.query(
      `
        UPDATE bookings

        SET
          status = $1,

          escrow_locked =
            false,

          stripe_refund_id =
            $2,

          refund_status =
            'succeeded',

          refund_requested_at =
            COALESCE(
              refund_requested_at,
              NOW()
            ),

          refunded_at =
            NOW(),

          cancelled_at =
            COALESCE(
              cancelled_at,
              NOW()
            ),

          updated_at =
            NOW()

        WHERE id = $3
      `,
      [BOOKING_STATUS.CANCELLED, refundId, bookingId],
    );

    await insertRefundTransaction(client, booking, refundObject);

    return {
      success: true,
      bookingId,
      refundId,
      refundStatus,
      bookingStatus: BOOKING_STATUS.CANCELLED,
    };
  }

  if (REFUND_PENDING_STATUSES.has(refundStatus)) {
    await client.query(
      `
        UPDATE bookings

        SET
          status = $1,

          stripe_refund_id =
            $2,

          refund_status =
            $3,

          refund_requested_at =
            COALESCE(
              refund_requested_at,
              NOW()
            ),

          updated_at =
            NOW()

        WHERE id = $4
      `,
      [BOOKING_STATUS.REFUND_PENDING, refundId, refundStatus, bookingId],
    );

    return {
      success: true,
      pending: true,
      bookingId,
      refundId,
      refundStatus,
      bookingStatus: BOOKING_STATUS.REFUND_PENDING,
    };
  }

  if (REFUND_FAILED_STATUSES.has(refundStatus)) {
    await client.query(
      `
        UPDATE bookings

        SET
          status = $1,

          stripe_refund_id =
            $2,

          refund_status =
            $3,

          refund_requested_at =
            COALESCE(
              refund_requested_at,
              NOW()
            ),

          updated_at =
            NOW()

        WHERE id = $4
      `,
      [BOOKING_STATUS.REFUND_FAILED, refundId, refundStatus, bookingId],
    );

    return {
      success: true,
      failed: true,
      bookingId,
      refundId,
      refundStatus,
      bookingStatus: BOOKING_STATUS.REFUND_FAILED,
    };
  }

  return {
    success: false,
    reason: "The refund state could not be processed.",
  };
}

exports.processRefundUpdatedInternal = processRefundStateInternal;

exports.processRefundFailedInternal = processRefundStateInternal;

async function finalizeUnpaidCancellation(
  client,
  bookingId,
  reason,
  requestedBy,
) {
  const booking = await loadBookingForUpdate(client, bookingId);

  if (!booking) {
    throw new Error(
      "The booking disappeared during cancellation finalization.",
    );
  }

  if (normalizeStatus(booking.status) === BOOKING_STATUS.CANCELLED) {
    return {
      idempotent: true,
      booking,
    };
  }

  if (booking.escrow_locked) {
    throw new Error(
      "An escrow-funded booking cannot be finalized as an unpaid cancellation.",
    );
  }

  const result = await client.query(
    `
        UPDATE bookings

        SET
          status = $1,

          cancellation_reason =
            $2,

          cancellation_requested_by =
            $3,

          cancelled_at =
            COALESCE(
              cancelled_at,
              NOW()
            ),

          escrow_locked =
            false,

          updated_at =
            NOW()

        WHERE id = $4

        RETURNING *
      `,
    [BOOKING_STATUS.CANCELLED, reason, requestedBy, bookingId],
  );

  return {
    idempotent: false,
    booking: result.rows[0],
  };
}

function cancellationAllowedForRequest(req, booking, mode) {
  const currentStatus = normalizeStatus(booking.status);

  if (isAdmin(req)) {
    return currentStatus !== BOOKING_STATUS.COMPLETED;
  }

  if (mode === "designer_rejection") {
    return DESIGNER_REJECTION_STATUSES.has(currentStatus);
  }

  return AUTOMATIC_CANCELLATION_STATUSES.has(currentStatus);
}

async function cancelBookingSafely({
  req,
  res,
  bookingId,
  reason,
  mode = "participant_cancellation",
}) {
  const userId = getAuthenticatedUserId(req);

  let booking;
  let previousStatus = null;
  let externalStripeActionCompleted = false;
  let preparationClient = null;

  try {
    preparationClient = await db.connect();

    await preparationClient.query("BEGIN");

    booking = await loadBookingForUpdate(preparationClient, bookingId);

    if (!booking) {
      await rollbackQuietly(preparationClient);

      return sendError(res, 404, "The booking was not found.");
    }

    const currentStatus = normalizeStatus(booking.status);

    if (booking.designer_id === userId && !booking.request_sent_at) {
      await rollbackQuietly(preparationClient);
      return sendError(res, 404, "Booking not found.");
    }
    if (mode === "designer_rejection") {
      if (booking.designer_id !== userId) {
        await rollbackQuietly(preparationClient);

        return sendError(
          res,
          403,
          "Only the assigned designer can reject this booking.",
        );
      }
    } else if (!bookingParticipantAllowed(booking, userId) && !isAdmin(req)) {
      await rollbackQuietly(preparationClient);

      return sendError(
        res,
        403,
        "Only booking participants can request cancellation.",
      );
    }

    if (currentStatus === BOOKING_STATUS.CANCELLED) {
      await preparationClient.query("COMMIT");

      return res.status(200).json({
        status: "success",

        idempotent: true,

        message:
          mode === "designer_rejection"
            ? "The booking was already rejected."
            : "The booking was already cancelled.",
      });
    }

    if (currentStatus === BOOKING_STATUS.COMPLETED) {
      await rollbackQuietly(preparationClient);

      return sendError(res, 400, "Completed bookings cannot be cancelled.");
    }

    if (currentStatus === BOOKING_STATUS.REFUND_FAILED) {
      await rollbackQuietly(preparationClient);

      return sendError(
        res,
        409,
        "The previous refund failed. This booking requires administrator review.",
        "REFUND_REQUIRES_REVIEW",
      );
    }

    const retryingCancellation = [
      BOOKING_STATUS.CANCELLATION_PENDING,
      BOOKING_STATUS.REFUND_PENDING,
    ].includes(currentStatus);

    if (
      !retryingCancellation &&
      !cancellationAllowedForRequest(req, booking, mode)
    ) {
      await rollbackQuietly(preparationClient);

      return sendError(
        res,
        409,
        "Automatic cancellation is no longer available after work has started. Contact support or use the dispute process.",
        "CANCELLATION_REQUIRES_REVIEW",
      );
    }

    previousStatus = currentStatus;

    if (!booking.stripe_payment_intent_id) {
      if (booking.payment_provider === "paypal") {
        const { processingConfig, cancelPayPalBooking } = require("../services/paypalBookingCheckout");
        const config = processingConfig();
        if (!config) {
          await rollbackQuietly(preparationClient);
          return sendError(res, 503, "PayPal cancellation is temporarily unavailable.");
        }
        let result;
        try {
          result = await cancelPayPalBooking({ client: preparationClient, booking,
            paypal: require("../services/paypalBookingCheckout").paymentClient(config), reason, userId });
        } catch {
          throw new Error("PayPal cancellation needs reconciliation.");
        }
        await preparationClient.query("COMMIT");
        return res.status(200).json({ status: "success", ...result,
          message: result.status === "pending" ? "The PayPal refund is processing." :
            result.status === "failed" ? "The PayPal refund requires review." : "The booking was cancelled." });
      }
      const finalized = await finalizeUnpaidCancellation(
        preparationClient,
        bookingId,
        reason,
        userId,
      );

      await preparationClient.query("COMMIT");

      return res.status(200).json({
        status: "success",

        idempotent: finalized.idempotent,

        message:
          mode === "designer_rejection"
            ? "The booking was rejected."
            : "The booking was cancelled.",

        booking: booking.designer_id === userId ? designerBooking(finalized.booking) : finalized.booking,
      });
    }

    await preparationClient.query(
      `
        UPDATE bookings

        SET
          status =
            CASE
              WHEN status = $1
                THEN $1
              ELSE $2
            END,

          cancellation_reason =
            $3,

          cancellation_requested_by =
            $4,

          updated_at =
            NOW()

        WHERE id = $5
      `,
      [
        BOOKING_STATUS.REFUND_PENDING,
        BOOKING_STATUS.CANCELLATION_PENDING,
        reason,
        userId,
        bookingId,
      ],
    );

    await preparationClient.query("COMMIT");
  } catch (error) {
    await rollbackQuietly(preparationClient);

    console.error("Cancellation preparation failed:", error);

    return sendError(
      res,
      500,
      mode === "designer_rejection"
        ? "The booking rejection could not be prepared."
        : "The cancellation request could not be prepared.",
    );
  } finally {
    preparationClient?.release();
  }

  try {
    const stripeClient = getStripeClient();

    let refund = null;

    if (booking.stripe_refund_id) {
      refund = await stripeClient.refunds.retrieve(booking.stripe_refund_id);
    } else {
      const paymentIntent = await stripeClient.paymentIntents.retrieve(
        booking.stripe_payment_intent_id,
      );

      if (paymentIntent.status === "succeeded") {
        refund = await stripeClient.refunds.create(
          {
            payment_intent: booking.stripe_payment_intent_id,

            reason: "requested_by_customer",

            metadata: {
              booking_id: bookingId,

              requested_by: userId,

              cancellation_mode: mode,

              expected_refund_cents: String(
                paymentIntent.amount_received || paymentIntent.amount,
              ),
            },
          },
          {
            idempotencyKey: `p2p-booking:${bookingId}:refund`,
          },
        );

        externalStripeActionCompleted = true;
      } else if (paymentIntent.status === "canceled") {
        externalStripeActionCompleted = true;

        const finalClient = await db.connect();

        try {
          await finalClient.query("BEGIN");

          const finalized = await finalizeUnpaidCancellation(
            finalClient,
            bookingId,
            reason,
            userId,
          );

          await finalClient.query("COMMIT");

          return res.status(200).json({
            status: "success",

            idempotent: finalized.idempotent,

            message:
              mode === "designer_rejection"
                ? "The booking was rejected before payment completed."
                : "The booking was cancelled before payment completed.",

            paymentIntentCancelled: true,

            booking: booking.designer_id === userId ? designerBooking(finalized.booking) : finalized.booking,
          });
        } catch (error) {
          await rollbackQuietly(finalClient);

          throw error;
        } finally {
          finalClient.release();
        }
      } else {
        const cancelledIntent = await stripeClient.paymentIntents.cancel(
          booking.stripe_payment_intent_id,
          {},
          {
            idempotencyKey: `p2p-booking:${bookingId}:cancel-payment-intent`,
          },
        );

        if (cancelledIntent.status !== "canceled") {
          throw new Error(
            `Stripe returned an unexpected PaymentIntent status: ${cancelledIntent.status}`,
          );
        }

        externalStripeActionCompleted = true;

        const finalClient = await db.connect();

        try {
          await finalClient.query("BEGIN");

          const finalized = await finalizeUnpaidCancellation(
            finalClient,
            bookingId,
            reason,
            userId,
          );

          await finalClient.query("COMMIT");

          return res.status(200).json({
            status: "success",

            idempotent: finalized.idempotent,

            message:
              mode === "designer_rejection"
                ? "The booking was rejected before payment completed."
                : "The booking was cancelled before payment completed.",

            paymentIntentCancelled: true,

            booking: booking.designer_id === userId ? designerBooking(finalized.booking) : finalized.booking,
          });
        } catch (error) {
          await rollbackQuietly(finalClient);

          throw error;
        } finally {
          finalClient.release();
        }
      }
    }

    if (!refund) {
      throw new Error("Stripe did not return a refund object.");
    }

    externalStripeActionCompleted = true;

    const refundClient = await db.connect();

    let result;

    try {
      await refundClient.query("BEGIN");

      result = await processRefundStateInternal(refund, refundClient);

      if (!result.success) {
        await rollbackQuietly(refundClient);

        return sendError(
          res,
          409,
          result.reason || "The refund could not be reconciled.",
        );
      }

      await refundClient.query("COMMIT");
    } catch (error) {
      await rollbackQuietly(refundClient);

      throw error;
    } finally {
      refundClient.release();
    }

    const responseStatus = result.pending ? 202 : result.failed ? 409 : 200;

    return res.status(responseStatus).json({
      status: result.failed ? "error" : "success",

      message:
        mode === "designer_rejection" && result.refundStatus === "succeeded"
          ? "The booking was rejected and the creator was refunded."
          : refundStatusMessage(result.refundStatus),

      data: result,
    });
  } catch (error) {
    console.error("Cancellation Stripe processing failed:", error);

    if (!externalStripeActionCompleted) {
      try {
        await db.query(
          `
            UPDATE bookings

            SET
              status = $1,

              updated_at =
                NOW()

            WHERE
              id = $2

              AND
              status = $3
          `,
          [
            previousStatus || BOOKING_STATUS.PENDING,

            bookingId,

            BOOKING_STATUS.CANCELLATION_PENDING,
          ],
        );
      } catch (restoreError) {
        console.error(
          "Unable to restore booking status after Stripe failure:",
          restoreError,
        );
      }
    }

    return sendError(
      res,
      error.statusCode || 500,
      error.statusCode
        ? error.message
        : mode === "designer_rejection"
          ? "The booking rejection could not be completed safely."
          : "The cancellation could not be completed safely.",
    );
  }
}

/*
=========================================================
AVAILABLE DESIGNERS

Only Designers currently eligible for NEW bookings appear.
=========================================================
*/

function pendingDesignerAccess(res, terms) {
  const message = terms?.unlock_is_draft
    ? "You already have a draft with a designer access fee. Open My Bookings to resume or cancel it before starting another paid unlock."
    : "You already have a designer access booking. Review it in My Bookings before starting another paid unlock.";
  return sendError(res, 409, message, "DESIGNER_ACCESS_PENDING");
}

exports.getDesignerAccess = async (req,res) => {
  const id = getAuthenticatedUserId(req);
  if (!isUuid(req.params.id)) return res.sendStatus(404);
  const { rows:[creator] } = await db.query("SELECT * FROM users WHERE id=$1 AND role='creator'",[id]);
  if (!creator) return res.sendStatus(403);
  const plan = await bookingTerms(db,creator,isActiveSubscription(creator),0);
  const terms = await designerTerms(db,id,req.params.id,plan,0);
  if (!terms) return res.sendStatus(404);
  if (terms.tier === "enterprise") terms.enterprise_discount = require("../services/bookingMembership").enterpriseDiscount;
  return res.set("Cache-Control","private, no-store").json(terms);
};

exports.getAvailableDesigners = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);

  if (!creatorId || !isUuid(creatorId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (getAuthenticatedRole(req) !== "creator") {
    return sendError(
      res,
      403,
      "Only creator accounts can access the booking designer directory.",
    );
  }

  try {
    const result = await db.query(
      `
            SELECT
              u.id,
              u.role,
              u.full_name,
              u.profile_image_url,
              u.approval_status,

              dp.tier, dp.bio, dp.avg_rating, dp.starting_rate,
              dp.total_completed_bookings

            FROM users u

            LEFT JOIN designer_profiles dp
              ON dp.user_id =
                u.id

            WHERE
              u.role =
                'designer'

              AND
              u.approval_status =
                'approved'

              AND
              u.is_email_verified =
                TRUE

              AND
              u.id <> $1

            ORDER BY
              COALESCE(
                dp.total_completed_bookings,
                0
              ) DESC,

              u.full_name ASC
          `,
      [creatorId],
    );

    return res.status(200).json({
      status: "success",

      data: result.rows,
    });
  } catch (error) {
    console.error("Unable to load available designers:", error);

    return sendError(res, 500, "The designer directory could not be loaded.");
  }
};

/*
=========================================================
CREATE P2P BOOKING
=========================================================
*/

const {bookingSnapshot} = require("../services/bodyMeasurements");

exports.createP2PBooking = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);

  const clientRequestId = String(req.body?.client_request_id || "").trim();

  const receiverId = String(req.body?.receiver_id || "").trim();

  const designId = req.body?.design_id
    ? String(req.body.design_id).trim()
    : null;

  const briefText = cleanText(req.body?.brief_text, 20000);

  const price = parsePositiveMoney(req.body?.agreed_price);

  const deadline = parseRequiredFutureDate(req.body?.deadline);

  const scheduledAt = parseOptionalFutureDate(req.body?.scheduled_at);

  const bookingType = normalizeBookingType(req.body?.booking_type, designId);

  // Phase 5.1A: both Editor fields must be supplied together. The ID is BIGINT,
  // NOT bookings.design_id (UUID). Require a decimal string to avoid JS precision loss.
  const body = req.body || {};
  const editorIdSupplied = Object.prototype.hasOwnProperty.call(body, "editor_project_id");
  const editorVersionSupplied = Object.prototype.hasOwnProperty.call(body, "editor_project_version");
  const editorProjectId = editorIdSupplied && typeof body.editor_project_id === "string"
    ? body.editor_project_id.trim() : null;
  const editorProjectVersion = editorVersionSupplied ? Number(body.editor_project_version) : null;

  if (!creatorId || !isUuid(creatorId)) {
    return sendError(
      res,
      401,
      "Your authenticated account could not be verified.",
    );
  }

  if (getAuthenticatedRole(req) !== "creator") {
    return sendError(
      res,
      403,
      "Only creator accounts can initiate designer bookings.",
    );
  }

  if (!isUuid(clientRequestId)) {
    return sendError(
      res,
      400,
      "A valid client_request_id UUID is required.",
      "CLIENT_REQUEST_ID_REQUIRED",
    );
  }

  if (!isUuid(receiverId)) {
    return sendError(res, 400, "A valid designer identifier is required.");
  }

  if (creatorId === receiverId) {
    return sendError(res, 400, "You cannot create a booking with yourself.");
  }

  if (designId && !isUuid(designId)) {
    return sendError(res, 400, "The supplied design identifier is invalid.");
  }

  if (!briefText) {
    return sendError(res, 400, "A project brief is required.");
  }

  if (briefText.length < 20) {
    return sendError(
      res,
      400,
      "The project brief must contain at least 20 characters.",
    );
  }

  if (!price) {
    return sendError(res, 400, "The agreed price must be greater than zero.");
  }

  if (!deadline) {
    return sendError(res, 400, "The deadline must be a valid future date.");
  }

  if (req.body?.scheduled_at && !scheduledAt) {
    return sendError(
      res,
      400,
      "The scheduled date must be a valid future date.",
    );
  }

  if (scheduledAt && scheduledAt.getTime() + 30 * 60000 > deadline.getTime()) {
    return sendError(
      res,
      400,
      "The appointment must finish by the project deadline.",
    );
  }

  if (!bookingType) {
    return sendError(
      res,
      400,
      "booking_type must be either 'commission' or 'marketplace'.",
    );
  }

  if (bookingType === "marketplace" && !designId) {
    return sendError(
      res,
      400,
      "A marketplace-origin booking requires a design_id.",
    );
  }

  if (editorIdSupplied !== editorVersionSupplied) {
    return sendError(res, 400, "editor_project_id and editor_project_version must be provided together.",
      "EDITOR_PROJECT_REFERENCE_REQUIRED");
  }
  if (editorIdSupplied) {
    const isValidBigint = editorProjectId && /^[1-9]\d{0,18}$/.test(editorProjectId) &&
      BigInt(editorProjectId) <= 9223372036854775807n;
    if (!isValidBigint || !Number.isInteger(editorProjectVersion) ||
        editorProjectVersion < 1 || editorProjectVersion > 2147483647) {
      return sendError(res, 400, "A valid numeric Editor project ID and version are required.",
        "INVALID_EDITOR_PROJECT_REFERENCE");
    }
    if (bookingType !== "commission" || designId) {
      return sendError(res, 400,
        "Private Editor designs can only accompany commission bookings without design_id.",
        "INVALID_EDITOR_BOOKING_TYPE");
    }
  }

  const bookingId = clientRequestId;

  const measurements = bookingSnapshot(body.measurements, receiverId);
  if (measurements === false) {
    return sendError(res, 400, "Review the measurements and confirm the selected designer.");
  }
  const toolReference = body.tool_reference == null ? null : await sanitizeReference(body.tool_reference, { allowUpload: true });
  if (toolReference === false) {
    return sendError(res, 400, "The booking reference is invalid. Choose the image again.");
  }

  const requestContext = {
    measurements,
    toolReference,
    // Older bookings stored the validated preview before server-side re-encoding.
    originalReference: body.tool_reference,
    creatorId,
    receiverId,
    designId,
    briefText,
    price,
    deadline,
    scheduledAt,
    bookingType,
    editorProjectId,
    editorProjectVersion,
  };

  let paymentIntent = null;

  let bookingPersisted = false;

  try {
    /*
      Existing idempotent request.
    */

    const existingResult = await db.query(
      `
            SELECT *

            FROM bookings

            WHERE
              client_request_id =
                $1

              OR

              id =
                $1

            LIMIT 1
          `,
      [clientRequestId],
    );

    if (existingResult.rows[0]) {
      return await returnExistingBookingResponse(
        res,
        existingResult.rows[0],
        requestContext,
      );
    }

    /*
      Load current Creator and Designer state.

      IMPORTANT:
      is_email_verified must be selected.
    */

    // Reject missing, foreign, or stale projects BEFORE creating a Stripe PaymentIntent.
    // The same reference is checked again under a database lock in the transaction.
    if (editorProjectId) {
      const projectCheck = await db.query(
        `SELECT id, version, source_design_id, source_image_id, source_image_ids,
                project_data->'editorSourceGuard' AS source_guard FROM public.editor_projects
         WHERE id = $1::bigint AND owner_id = $2::uuid LIMIT 1`,
        [editorProjectId, creatorId],
      );
      if (!projectCheck.rows.length) {
        return sendError(res, 404, "This Fashion Editor project is not available to your account.",
          "EDITOR_PROJECT_NOT_FOUND");
      }
      const original=await editorOriginal(db,projectCheck.rows[0]);
      if(!matchesOriginal(original,receiverId,body.original_design_id)){
        return sendError(res,409,"The original designer or design is unavailable or has changed. Reopen the project.","EDITOR_SOURCE_CHANGED");
      }
      if (Number(projectCheck.rows[0].version) !== editorProjectVersion) {
        return sendError(res, 409, "The Fashion Editor project has changed. Save and retry the booking.",
          "EDITOR_PROJECT_VERSION_CONFLICT");
      }
    }

    const userResult = await db.query(
      `
            SELECT
              id,
              role,
              email,
              approval_status,
              is_email_verified,

              stripe_subscription_price_id,
              subscription_tier,
              subscription_status,
              subscription_active_until,
              subscription_cancel_at_period_end,
              subscription_current_period_start

            FROM users

            WHERE id = ANY(
              $1::uuid[]
            )
          `,
      [[creatorId, receiverId]],
    );

    const creator = userResult.rows.find((user) => user.id === creatorId);

    const designer = userResult.rows.find((user) => user.id === receiverId);

    if (!creator) {
      return sendError(res, 404, "Your creator account no longer exists.");
    }

    if (normalizeStatus(creator.role) !== "creator") {
      return sendError(
        res,
        403,
        "Only creator accounts can initiate designer bookings.",
      );
    }

    /*
      Privacy-safe eligibility response.

      Missing, rejected, suspended or unverified Designers
      receive the same result.
    */

    if (!isEligibleDesignerForNewBooking(designer)) {
      return sendError(
        res,
        409,
        "The selected designer is not currently available for new bookings.",
        "DESIGNER_UNAVAILABLE",
      );
    }

    /*
      Optional Showcase design must belong to this Designer
      and still be publicly visible.
    */

    if (designId) {
      const designResult = await db.query(
        `
              SELECT
                id,
                owner_id,
                is_public,
                is_published

              FROM designs

              WHERE id = $1

              LIMIT 1
            `,
        [designId],
      );

      const design = designResult.rows[0];

      if (
        !design ||
        design.owner_id !== receiverId ||
        design.is_public !== true ||
        design.is_published !== true
      ) {
        return sendError(
          res,
          409,
          "The referenced design is not currently available for this booking.",
          "DESIGN_UNAVAILABLE",
        );
      }
    }

    if (scheduledAt && !(await availability.isOpen(db,receiverId,scheduledAt,ACTIVE_SCHEDULE_STATUSES))) {
      return sendError(res,409,"This appointment is unavailable. Choose another time.","SLOT_UNAVAILABLE");
    }

    const creatorSubscribed = isActiveSubscription(creator);

    const plan = await bookingTerms(db, creator, creatorSubscribed, price.cents);
    plan.fee_cents = appointmentFee(scheduledAt);
    const terms = await designerTerms(db,creatorId,receiverId,plan,price.cents);
    if (!terms) return sendError(res,409,"Designer unavailable.");
    if (terms.unlock_pending) return pendingDesignerAccess(res, terms);
    const connectionFeeCents = terms.fee_cents;
    const totalChargeCents = price.cents - terms.discount_cents + connectionFeeCents + terms.access_cents;

    /*
      Create Stripe PaymentIntent only AFTER initial
      Designer eligibility is confirmed.
    */

    paymentIntent = await getStripeClient().paymentIntents.create(
      {
        amount: totalChargeCents,

        currency: "usd",

        automatic_payment_methods: {
          enabled: true,
        },

        description: `FashionVision P2P booking ${bookingId}`,

        metadata: {
          booking_id: bookingId,

          client_request_id: clientRequestId,

          creator_id: creatorId,

          designer_id: receiverId,

          booking_type: bookingType,

          base_price_cents: String(price.cents),
          discount_cents: String(terms.discount_cents),

          connection_fee_cents: String(connectionFeeCents),
          access_cents: String(terms.access_cents),

          total_charge_cents: String(totalChargeCents),

          transaction_purpose: "p2p_escrow_deposit",
        },
      },
      {
        idempotencyKey: `p2p-booking:create:${clientRequestId}`,
      },
    );

    if (paymentIntent.status === "canceled") {
      return sendError(
        res,
        409,
        "This booking request previously produced a cancelled PaymentIntent. Submit again with a new client_request_id.",
        "PAYMENT_INTENT_ALREADY_CANCELLED",
      );
    }

    const client = await db.connect();

    let concurrentExisting = null;

    try {
      await client.query("BEGIN");

      await client.query(
        `
            SELECT
              pg_advisory_xact_lock(
                hashtext($1),
                hashtext($2)
              )
          `,
        ["p2p-create", clientRequestId],
      );

      const existingInsideTransaction = await client.query(
        `
              SELECT *

              FROM bookings

              WHERE
                client_request_id =
                  $1

                OR

                id =
                  $1

              LIMIT 1

              FOR UPDATE
            `,
        [clientRequestId],
      );

      if (existingInsideTransaction.rows[0]) {
        concurrentExisting = existingInsideTransaction.rows[0];

        await client.query("COMMIT");

        bookingPersisted = true;
      } else {
        /*
          CRITICAL RACE-CLOSING CHECK.

          Re-check Designer AFTER PaymentIntent creation and
          inside the transaction.

          FOR SHARE prevents the relevant account row from
          changing until transaction completion.
        */

        const finalDesignerEligibility = await client.query(
          `
                SELECT id

                FROM users

                WHERE
                  id = $1

                  AND role =
                    'designer'

                  AND approval_status =
                    'approved'

                  AND is_email_verified =
                    TRUE

                LIMIT 1

                FOR SHARE
              `,
          [receiverId],
        );

        if (finalDesignerEligibility.rows.length === 0) {
          await rollbackQuietly(client);

          await cancelPaymentIntentQuietly(paymentIntent.id);

          return sendError(
            res,
            409,
            "The selected designer is not currently available for new bookings.",
            "DESIGNER_UNAVAILABLE",
          );
        }

        /*
          Also close the race for a supplied Showcase design.
        */

        if (designId) {
          const finalDesignEligibility = await client.query(
            `
                  SELECT id

                  FROM designs

                  WHERE
                    id = $1

                    AND owner_id = $2

                    AND is_public =
                      TRUE

                    AND is_published =
                      TRUE

                  LIMIT 1

                  FOR SHARE
                `,
            [designId, receiverId],
          );

          if (finalDesignEligibility.rows.length === 0) {
            await rollbackQuietly(client);

            await cancelPaymentIntentQuietly(paymentIntent.id);

            return sendError(
              res,
              409,
              "The referenced design is not currently available for this booking.",
              "DESIGN_UNAVAILABLE",
            );
          }
        }

        let editorSnapshotSource = null, verifiedOriginal = null;
        if (editorProjectId) {
          const projectResult = await client.query(
            `SELECT id, owner_id, title, project_data, schema_version, version,
                    source_design_id, source_image_id, source_image_ids
             FROM public.editor_projects
             WHERE id = $1::bigint AND owner_id = $2::uuid
             LIMIT 1 FOR SHARE`,
            [editorProjectId, creatorId],
          );
          editorSnapshotSource = projectResult.rows[0] || null;
          if (!editorSnapshotSource ||
              Number(editorSnapshotSource.version) !== editorProjectVersion) {
            await rollbackQuietly(client);
            await cancelPaymentIntentQuietly(paymentIntent.id);
            return sendError(res, 409,
              "The Editor project was changed or removed before booking. Save and retry.",
              "EDITOR_PROJECT_VERSION_CONFLICT");
          }
          verifiedOriginal=await editorOriginal(client,editorSnapshotSource,true);
          if(!matchesOriginal(verifiedOriginal,receiverId,body.original_design_id)){
            await rollbackQuietly(client);
            await cancelPaymentIntentQuietly(paymentIntent.id);
            return sendError(res,409,"The original design changed. Reopen your project.","EDITOR_SOURCE_CHANGED");
          }
          const state = editorSnapshotSource.project_data;
          const validState = state && typeof state === "object" && !Array.isArray(state) &&
            state.document && typeof state.document === "object" &&
            Array.isArray(state.layers) &&
            (Array.isArray(state.objects) ||
              (state.objects && typeof state.objects === "object" && !Array.isArray(state.objects)));
          if (!validState) {
            await rollbackQuietly(client);
            await cancelPaymentIntentQuietly(paymentIntent.id);
            return sendError(res, 409, "The saved Editor project has invalid design data.",
              "INVALID_EDITOR_PROJECT_DATA");
          }
        }

        if (scheduledAt) {
          await availability.lock(client,receiverId);
          if (!(await availability.isOpen(client,receiverId,scheduledAt,ACTIVE_SCHEDULE_STATUSES))) {
            await rollbackQuietly(client);
            await cancelPaymentIntentQuietly(paymentIntent.id);
            return sendError(res,409,"This appointment was just taken. Choose another time.","SLOT_UNAVAILABLE");
          }
        }

        await client.query("SELECT pg_advisory_xact_lock(hashtext('designer-access'),hashtext($1))",[creatorId]);
        const latest = await designerTerms(client,creatorId,receiverId,plan,price.cents);
        if (!latest || latest.unlock_pending || latest.access_cents !== terms.access_cents ||
            latest.discount_cents !== terms.discount_cents || latest.access_rank !== terms.access_rank) {
          await rollbackQuietly(client);
          await cancelPaymentIntentQuietly(paymentIntent.id);
          if (latest?.unlock_pending) return pendingDesignerAccess(res, latest);
          return sendError(res,409,"Your booking terms changed. Review your bookings before trying again.");
        }
        const bookingResult = await client.query(
          `
                INSERT INTO bookings (
                  id,
                  creator_id,
                  designer_id,
                  design_id,
                  brief_text,
                  agreed_price,
                  deadline,
                  status,
                  escrow_locked,
                  booking_type,
                  scheduled_at,
                  stripe_payment_intent_id,
                  client_request_id,
                  membership_terms,
                  creator_timezone,
                  created_at,
                  updated_at
                )

                VALUES (
                  $1,
                  $2,
                  $3,
                  $4,
                  $5,
                  $6,
                  $7,
                  $8,
                  false,
                  $9,
                  $10,
                  $11,
                  $12,
                  $13,
                  $14,
                  NOW(),
                  NOW()
                )

                RETURNING *
              `,
          [
            bookingId,
            creatorId,
            receiverId,
            designId,
            briefText,
            price.amount,
            deadline.toISOString(),
            BOOKING_STATUS.PENDING,
            bookingType,
            scheduledAt?.toISOString() || null,
            paymentIntent.id,
            clientRequestId,
            lockEarnings(latest, price.cents),
            availability.validZone(body.creator_timezone) ? body.creator_timezone : null,
          ],
        );

        // Create the immutable booking-specific design copy atomically with the booking.
        // No Showcase publication and no public preview are created here.
        if (measurements) {
          await client.query("INSERT INTO public.booking_measurements (booking_id,snapshot) VALUES ($1,$2::jsonb)",
            [bookingId, measurements]);
        }
        if (toolReference) {
          await client.query(
            "INSERT INTO public.booking_tool_references (booking_id, kind, reference) VALUES ($1, 'initial', $2::jsonb)",
            [bookingId, JSON.stringify(toolReference)]);
        }
        if (editorSnapshotSource) {
          await client.query(
            `INSERT INTO public.booking_design_snapshots
              (booking_id, creator_id, source_editor_project_id,
               source_project_version, source_schema_version,
               design_title, snapshot_data, preview_image_key)
             VALUES ($1::uuid, $2::uuid, $3::bigint, $4, $5, $6, $7::jsonb, NULL)`,
            [bookingId, creatorId, editorProjectId,
             editorProjectVersion, Number(editorSnapshotSource.schema_version),
             editorSnapshotSource.title,
             JSON.stringify({...editorSnapshotSource.project_data,bookingOriginal:verifiedOriginal || undefined})],
          );
        }

        await client.query(
          `
              UPDATE users

              SET
                bookings_made_count =
                  COALESCE(
                    bookings_made_count,
                    0
                  ) + 1,

                updated_at =
                  NOW()

              WHERE id = $1
            `,
          [creatorId],
        );

        await client.query("COMMIT");

        bookingPersisted = true;

        return res.status(201).json({
          status: "success",

          idempotent: false,

          booking: bookingResult.rows[0],

          publishableKey: bookingPublishableKey(paymentIntent),

          clientSecret: paymentIntent.client_secret,

          paymentIntentStatus: paymentIntent.status,

          payment: buildPaymentSummary(bookingResult.rows[0], paymentIntent),
        });
      }
    } catch (error) {
      await rollbackQuietly(client);

      throw error;
    } finally {
      client.release();
    }

    if (concurrentExisting) {
      return await returnExistingBookingResponse(
        res,
        concurrentExisting,
        requestContext,
      );
    }

    throw new Error("The booking creation state could not be resolved.");
  } catch (error) {
    if (!bookingPersisted && paymentIntent?.id) {
      await cancelPaymentIntentQuietly(paymentIntent.id);
    }

    if (error.code === "23505" && error.constraint === "bookings_pending_designer_unlock") {
      return pendingDesignerAccess(res);
    }
    console.error("P2P booking creation failed:", error);

    return sendError(
      res,
      error.statusCode || 500,
      error.statusCode ? error.message : "The booking could not be created.",
    );
  }
};

exports.processEscrowLockInternal = async (paymentIntentObject, client) => {
  if (!paymentIntentObject || !client) {
    return {
      success: false,
      reason: "Payment or database context is missing.",
    };
  }

  if (paymentIntentObject.status !== "succeeded") {
    return {
      success: false,
      reason: "The Stripe payment has not succeeded.",
    };
  }

  const paymentIntentId = paymentIntentObject.id;

  const metadata = paymentIntentObject.metadata || {};

  const bookingId = metadata.booking_id;

  if (!paymentIntentId || !isUuid(bookingId)) {
    return {
      success: false,
      reason: "The payment does not contain valid booking metadata.",
    };
  }

  if (
    String(paymentIntentObject.currency || "").toLowerCase() !== "usd" ||
    metadata.transaction_purpose !== "p2p_escrow_deposit"
  ) {
    return {
      success: false,
      reason: "The Stripe payment purpose or currency is invalid.",
    };
  }

  const booking = await loadBookingForUpdate(client, bookingId);

  if (!booking) {
    return {
      success: false,
      reason: "The booking referenced by Stripe was not found.",
    };
  }

  if (normalizeStatus(booking.payment_provider) === "paypal") {
    return { success: false, reason: "A Stripe payment cannot fund a PayPal booking." };
  }

  if (
    booking.stripe_payment_intent_id &&
    booking.stripe_payment_intent_id !== paymentIntentId
  ) {
    return {
      success: false,
      reason: "The Stripe payment does not match this booking.",
    };
  }

  const currentStatus = normalizeStatus(booking.status);

  if (
    [
      BOOKING_STATUS.CANCELLED,
      BOOKING_STATUS.COMPLETED,
      BOOKING_STATUS.CANCELLATION_PENDING,
      BOOKING_STATUS.REFUND_PENDING,
      BOOKING_STATUS.REFUND_FAILED,
    ].includes(currentStatus)
  ) {
    return {
      success: true,
      ignored: true,
      bookingId,
      status: currentStatus,
      message:
        "The payment event was ignored because the booking is closed or being cancelled.",
    };
  }

  if (booking.escrow_locked) {
    return {
      success: true,
      idempotent: true,
      bookingId,
      status: booking.status,
      needsAppointment: Boolean(booking.needs_appointment),
      message: "Escrow was already locked.",
    };
  }

  if (
    metadata.creator_id !== booking.creator_id ||
    metadata.designer_id !== booking.designer_id ||
    (booking.client_request_id &&
      metadata.client_request_id !== booking.client_request_id) ||
    normalizeBookingType(metadata.booking_type, booking.design_id) !==
      normalizeBookingType(booking.booking_type, booking.design_id)
  ) {
    return {
      success: false,
      reason: "Stripe booking metadata is invalid.",
    };
  }

  const baseCents = moneyToCents(booking.agreed_price);

  const metadataBaseCents = Number(metadata.base_price_cents);

  const connectionFeeCents = Number(metadata.connection_fee_cents);

  const metadataTotalCents = Number(metadata.total_charge_cents);

  const intentAmount = Number(paymentIntentObject.amount);

  const receivedCents = Number(paymentIntentObject.amount_received ?? 0);

  if (
    !Number.isInteger(baseCents) ||
    baseCents <= 0 ||
    !Number.isInteger(metadataBaseCents) ||
    !Number.isInteger(connectionFeeCents) ||
    connectionFeeCents < 0 ||
    !Number.isInteger(metadataTotalCents) ||
    !Number.isInteger(intentAmount) ||
    !Number.isInteger(receivedCents)
  ) {
    return {
      success: false,
      reason: "The Stripe payment amount metadata is incomplete or invalid.",
    };
  }

  if (booking.membership_terms && (connectionFeeCents !== booking.membership_terms.fee_cents ||
      Number(metadata.discount_cents) !== booking.membership_terms.discount_cents)) {
    return { success: false, reason: "Payment terms differ from the booking quote." };
  }
  const accessCents = booking.membership_terms?.access_cents ?? 0;
  if (Number(metadata.access_cents ?? 0) !== accessCents) return { success:false, reason:"Designer access amount mismatch." };
  const expectedTotalCents = serviceCents(booking) + connectionFeeCents + accessCents;

  if (metadataBaseCents !== baseCents) {
    return {
      success: false,
      reason: "Stripe base-price metadata does not match the booking.",
    };
  }

  if (
    metadataTotalCents !== expectedTotalCents ||
    intentAmount !== expectedTotalCents ||
    receivedCents !== expectedTotalCents
  ) {
    return {
      success: false,
      reason:
        "The received Stripe amount does not exactly match the booking total.",
    };
  }

  // A verified charge must always be accounted for, even if another payment
  // won the appointment during authentication. Keep that request private.
  const nextStatus = BOOKING_STATUS.FUNDED;
  const needsAppointment = await availability.checkSettlementSlot(client, booking, ACTIVE_SCHEDULE_STATUSES);

  await client.query(
    `
        UPDATE bookings

        SET
          escrow_locked =
            true,

          status = $1,

          stripe_payment_intent_id =
            $2,

          updated_at =
            NOW()

        WHERE id = $3
      `,
    [nextStatus, paymentIntentId, bookingId],
  );

  await client.query(
    `
        INSERT INTO designer_wallets (
          user_id,
          available_balance,
          pending_escrow_balance
        )

        VALUES (
          $1,
          0.00,
          $2
        )

        ON CONFLICT (
          user_id
        )

        DO UPDATE SET
          pending_escrow_balance =
            designer_wallets
              .pending_escrow_balance
            +
            EXCLUDED
              .pending_escrow_balance
      `,
    [booking.designer_id, centsToMoney(serviceCents(booking))],
  );

  await client.query(
    `
        INSERT INTO transactions (
          id,
          sender_id,
          receiver_id,
          reference_id,
          gross_amount,
          platform_fee_deducted,
          net_amount,
          transaction_type,
          stripe_payment_intent_id,
          payment_provider,
          provider_payment_id,
          currency,
          created_at
        )

        VALUES (
          gen_random_uuid(),
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          'escrow_lock',
          $7,
          'stripe',
          $7,
          $8,
          NOW()
        )

        ON CONFLICT (
          stripe_payment_intent_id
        )
        DO NOTHING
      `,
    [
      booking.creator_id,
      booking.designer_id,
      bookingId,
      centsToMoney(receivedCents),
      centsToMoney(connectionFeeCents + accessCents),
      centsToMoney(serviceCents(booking)),
      paymentIntentId,
      String(paymentIntentObject.currency || "usd").toLowerCase(),
    ],
  );

  return {
    success: true,
    bookingId,
    status: nextStatus,
    needsAppointment,

    payment: {
      baseAmount: centsToMoney(baseCents),

      connectionFee: centsToMoney(connectionFeeCents),

      accessFee: centsToMoney(accessCents),
      totalCharged: centsToMoney(receivedCents),

      currency: "usd",
    },
  };
};

exports.verifyEscrowPayment = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  const bookingId = String(req.body?.bookingId || "").trim();

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid bookingId is required.");
  }

  try {
    const bookingResult = await db.query(
      `
            SELECT
              id,
              creator_id,
              stripe_payment_intent_id

            FROM bookings

            WHERE id = $1

            LIMIT 1
          `,
      [bookingId],
    );

    const booking = bookingResult.rows[0];

    if (!booking) {
      return sendError(res, 404, "The booking was not found.");
    }

    if (booking.creator_id !== userId && !isAdmin(req)) {
      return sendError(
        res,
        403,
        "You are not authorized to verify this booking payment.",
      );
    }

    if (!booking.stripe_payment_intent_id) {
      return sendError(
        res,
        400,
        "This booking does not have a Stripe PaymentIntent.",
      );
    }

    const paymentIntent = await getStripeClient().paymentIntents.retrieve(
      booking.stripe_payment_intent_id,
    );

    const client = await db.connect();

    try {
      await client.query("BEGIN");

      const result = await exports.processEscrowLockInternal(
        paymentIntent,
        client,
      );

      if (!result.success) {
        await rollbackQuietly(client);

        return sendError(
          res,
          400,
          result.reason || "Escrow could not be verified.",
        );
      }

      await client.query("COMMIT");

      if (result.ignored) {
        return sendError(
          res,
          409,
          result.message ||
            "The payment cannot fund this booking in its current state.",
        );
      }

      return res.status(200).json({
        status: "success",

        message: result.idempotent
          ? "Escrow was already secured."
          : "Stripe payment verified and escrow secured.",

        data: result,
      });
    } catch (error) {
      await rollbackQuietly(client);

      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error("Escrow verification failed:", error);

    return sendError(
      res,
      error.statusCode || 500,
      error.statusCode ? error.message : "Escrow verification failed.",
    );
  }
};

/**
 * GET /api/v1/p2p-bookings/:id/design-snapshot
 * Private: booking Creator or assigned Designer only; never public Showcase.
 * Source project changes/deletion do not change this booking's snapshot.
 */
exports.saveBookingTryOnReference = async (req, res) => {
  const bookingId = req.params.id;
  const creatorId = getAuthenticatedUserId(req);
  if (!isUuid(bookingId) || req.body?.reference?.tool !== "Virtual Try-On") {
    return sendError(res, 400, "A valid booking and try-on reference are required.");
  }
  const reference = await sanitizeReference(req.body.reference);
  if (!reference) {
    return sendError(res, 400, "A valid booking and try-on reference are required.");
  }
  const result = await db.query(
    `INSERT INTO public.booking_tool_references (booking_id, kind, reference)
     SELECT id, 'booking_try_on', $3::jsonb FROM public.bookings
     WHERE id = $1 AND creator_id = $2 AND status IN ('funded','progress','review_prototype','final_production','review_final') FOR UPDATE
     ON CONFLICT (booking_id, kind) DO UPDATE SET reference = EXCLUDED.reference
     RETURNING booking_id`, [bookingId, creatorId, JSON.stringify(reference)]);
  if (!result.rowCount) return sendError(res, 404, "This booking is unavailable for updates.");
  return res.sendStatus(204);
};

exports.getBookingDesignSnapshot = async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  const bookingId = String(req.params?.id || "").trim();
  res.set("Cache-Control", "private, no-store, max-age=0");
  res.set("Pragma", "no-cache");
  if (!userId || !isUuid(userId)) {
    return sendError(res, 401, "Authentication is required.");
  }
  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }
  try {
    const result = await db.query(
      `SELECT s.id, s.booking_id, s.design_title,
              CASE WHEN $3::boolean THEN jsonb_build_object('bookingPreview',s.snapshot_data->'bookingPreview',
                   'bookingOriginal',s.snapshot_data->'bookingOriginal')
                   ELSE s.snapshot_data END AS snapshot_data,
              s.source_project_version, s.source_schema_version, s.created_at
              , (SELECT snapshot FROM public.booking_measurements WHERE booking_id=b.id) AS measurements
              , (SELECT jsonb_agg(r.reference ORDER BY r.kind DESC)
                   FROM public.booking_tool_references r WHERE r.booking_id = b.id) AS tool_references
         FROM public.bookings b LEFT JOIN public.booking_design_snapshots s ON b.id = s.booking_id
         WHERE b.id = $1::uuid
           AND (b.creator_id = $2::uuid OR (b.designer_id = $2::uuid AND b.request_sent_at IS NOT NULL))
         LIMIT 1`,
      [bookingId, userId, req.query?.preview === "1"],
    );
    if (!result.rows[0]?.id && !result.rows[0]?.tool_references && !result.rows[0]?.measurements) {
      // Do not disclose whether an unrelated booking or private snapshot exists.
      return sendError(res, 404, "The booking design snapshot was not found.",
        "BOOKING_DESIGN_NOT_FOUND");
    }
    return res.status(200).json({ status: "success", data: result.rows[0] });
  } catch (error) {
    console.error("Unable to retrieve private booking design snapshot:", error);
    return sendError(res, 500, "The booking design could not be loaded.");
  }
};

exports.getUnifiedPeerPipeline = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  try {
    const pipeline = await db.query(
      `
            SELECT
              b.*,
              CASE WHEN NOT b.needs_appointment THEN booking_follow_up(b) END AS follow_up_at,
              (SELECT net_amount FROM transactions WHERE reference_id=b.id AND transaction_type='escrow_release' LIMIT 1) AS credited,
              CASE WHEN b.membership_terms IS NOT NULL THEN greatest(0,
                (b.membership_terms->>'alterations')::int -
                (SELECT count(*)::int FROM project_revisions r WHERE r.booking_id=b.id))
              END AS alterations_remaining,

              creator.full_name
                AS sender_name,

              creator.profile_image_url
                AS sender_avatar,

              designer.full_name
                AS receiver_name,

              designer.profile_image_url
                AS receiver_avatar,

              d.title
                AS reference_design_title

            FROM bookings b

            JOIN users creator
              ON b.creator_id =
                creator.id

            JOIN users designer
              ON b.designer_id =
                designer.id

            LEFT JOIN designs d
              ON b.design_id =
                d.id

            WHERE
              b.creator_id =
                $1

              OR

              (b.designer_id = $1 AND b.request_sent_at IS NOT NULL)

            ORDER BY
              b.updated_at DESC,
              b.created_at DESC
          `,
      [userId],
    );

    // Keep the original booking list available during a rolling migration.
    const stages = new Map();
    const ids = pipeline.rows.filter(row=>!row.scheduled_at && !row.needs_appointment).map(row=>row.id);
    if (ids.length) {
      try {
        const events = await db.query(`SELECT DISTINCT ON (booking_id) booking_id,kind
          FROM booking_tracking_events WHERE booking_id=ANY($1::uuid[])
          AND kind NOT IN ('note','shipment_update','reply','delay','admin_note','resolved') ORDER BY booking_id,id DESC`,[ids]);
        for (const event of events.rows) stages.set(event.booking_id,event.kind);
      } catch(error) {
        if (error.code!=="42P01") throw error;
      }
    }
    return res.status(200).json({
      status: "success",

      data: pipeline.rows.map(row => {
        row.tracking_stage=stages.get(row.id) || null;
        if (row.designer_id === userId) return designerBooking(row);
        const { credited, designer_share_percent, ...booking } = row;
        return booking;
      }),
    });
  } catch (error) {
    console.error("Unable to load the P2P pipeline:", error);

    return sendError(res, 500, "The booking pipeline could not be loaded.");
  }
};

/*
=========================================================
PRIVATE WHATSAPP BOOKING CONTACT

GET /api/v1/p2p-bookings/:id/whatsapp-contact

Security:
- authenticated user only
- requester must be the booking Creator OR assigned Designer
- no administrator bypass
- booking must be in an allowed post-acceptance state
- only the OTHER participant's opted-in contact is returned
- WhatsApp data remains absent from /pipeline and public endpoints
- response is explicitly non-cacheable
=========================================================
*/

function trackingHandler(role) {
  return async (req,res)=>{
    const user=getAuthenticatedUserId(req);
    if (!isUuid(user)) return sendError(res,401,"Authentication is required.");
    if (!isUuid(req.params.id)) return sendError(res,400,"A valid booking ID is required.");
    try {
      const data=await require("../services/bookingTracking").tracking(db,req.params.id,user,role,req.body);
      res.set("Cache-Control","private, no-store");
      return res.json({status:"success",data});
    } catch(error) {
      if(error.trackingStatus)return sendError(res,error.trackingStatus,error.message);
      console.error("Booking tracking failed",error.code);
      return sendError(res,500,"Unable to load booking activity. Please try again.");
    }
  };
}
exports.getTracking=trackingHandler(null);
exports.postTracking=trackingHandler("designer");
exports.creatorTracking=trackingHandler("creator");

// Only return references. Resolve private details on the booking page.
exports.getContactNotices = async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const id = getAuthenticatedUserId(req);
  const role = getAuthenticatedRole(req);
  if (!isUuid(id) || !["creator", "designer"].includes(role)) {
    return sendError(res, 403, "Booking access is required.");
  }
  try {
    const { rows } = await db.query(`
      SELECT b.id
      FROM bookings b
      WHERE ${role === "creator" ? "b.creator_id" : "b.designer_id"} = $1
        AND b.request_sent_at IS NOT NULL AND b.status = 'progress'
        AND b.stage_started_at >= now() - interval '7 days'
        AND b.refunded_at IS NULL AND b.refund_status IS DISTINCT FROM 'succeeded'
        AND b.dispute_hold IS NOT TRUE
      ORDER BY b.stage_started_at DESC, b.id DESC LIMIT 30
    `, [id]);
    return res.status(200).json({ data: rows.map(row => row.id) });
  } catch {
    return sendError(res, 503, "Booking updates are temporarily unavailable.");
  }
};

exports.getWhatsAppContact = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  if (!userId || !isUuid(userId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  /*
  This response can contain a private phone number.
  Prevent browsers/proxies from retaining it as cacheable API data.
  */
  res.set("Cache-Control", "private, no-store, max-age=0");
  res.set("Pragma", "no-cache");

  try {
    const bookingResult = await db.query(
      `
        SELECT
          id,
          creator_id,
          designer_id,
          status, request_sent_at, refunded_at, refund_status, dispute_hold,
          (SELECT d.title FROM designs d WHERE d.id = bookings.design_id) AS design_title

        FROM bookings

        WHERE id = $1

        LIMIT 1
      `,
      [bookingId],
    );

    const booking = bookingResult.rows[0];

    if (!booking) {
      return sendError(res, 404, "The booking was not found.");
    }

    /*
    Do not allow administrators or unrelated authenticated users
    to retrieve private booking-participant contact information.
    */
    if (!booking.request_sent_at || !bookingParticipantAllowed(booking, userId)) {
      return sendError(
        res,
        403,
        "Only the participants in this booking can access booking contact information.",
        "BOOKING_CONTACT_FORBIDDEN",
      );
    }

    const currentStatus = normalizeStatus(booking.status);

    /*
    Important:
    funded is intentionally NOT sufficient because payment may
    complete before the Designer accepts the booking.
    */
    if (!WHATSAPP_CONTACT_ALLOWED_STATUSES.has(currentStatus) || booking.refunded_at ||
        booking.refund_status === "succeeded" || booking.dispute_hold) {
      return sendError(
        res,
        409,
        "WhatsApp contact is not available at this stage of the booking.",
        "WHATSAPP_CONTACT_UNAVAILABLE",
      );
    }

    const requesterIsCreator = booking.creator_id === userId;

    const partnerId = requesterIsCreator
      ? booking.designer_id
      : booking.creator_id;

    const expectedPartnerRole = requesterIsCreator ? "designer" : "creator";

    const partnerResult = await db.query(
      `
        SELECT
          id,
          full_name,
          role,
          whatsapp_number,
          whatsapp_contact_enabled,
          (SELECT sender.full_name FROM users sender WHERE sender.id = $2) AS sender_name

        FROM users

        WHERE id = $1

        LIMIT 1
      `,
      [partnerId, userId],
    );

    const partner = partnerResult.rows[0];

    /*
    A missing/mismatched participant is a booking-account integrity
    problem. Do not return partial/private contact information.
    */
    if (!partner || normalizeStatus(partner.role) !== expectedPartnerRole) {
      return sendError(
        res,
        409,
        "The booking contact could not be resolved.",
        "BOOKING_CONTACT_UNAVAILABLE",
      );
    }

    const whatsappNumber = String(partner.whatsapp_number || "").trim();

    const sharingEnabled = partner.whatsapp_contact_enabled === true;

    /*
    Use the same generic unavailable response for:
    - user has not opted in
    - no number is stored
    - legacy/invalid number somehow bypassed the DB constraint

    This avoids exposing unnecessary details about the partner's
    private settings.
    */
    if (!sharingEnabled || !WHATSAPP_E164_REGEX.test(whatsappNumber)) {
      return res.status(200).json({
        status: "success",

        data: {
          available: false,

          message: "WhatsApp contact is not available for this booking.",
        },
      });
    }

    const whatsappDigits = whatsappNumber.replace(/\D/g, "");

    const partnerRole = normalizeStatus(partner.role);

    return res.status(200).json({
      status: "success",

      data: {
        available: true,

        participant: {
          display_name:
            cleanText(partner.full_name, 120) ||
            (partnerRole === "designer" ? "Designer" : "Creator"),

          role: partnerRole,
        },

        whatsapp_number: whatsappNumber,

        ...bookingChatLinks(booking, partner, whatsappDigits),

        video_call_instruction:
          "Open the chat, then tap the video icon in WhatsApp to start a video call.",
      },
    });
  } catch (error) {
    console.error("Unable to load private WhatsApp booking contact:", error);

    return sendError(res, 500, "The booking contact could not be loaded.");
  }
};

exports.acceptProject = async (req, res) => {
  const designerId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  if (!designerId || !isUuid(designerId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const booking = await loadBookingForUpdate(client, bookingId);

    if (!booking) {
      await rollbackQuietly(client);

      return sendError(res, 404, "The booking was not found.");
    }

    if (!booking.request_sent_at || !booking.escrow_locked) {
      await rollbackQuietly(client);
      return sendError(res, 409, "Only paid booking requests can be accepted.");
    }
    if (booking.designer_id !== designerId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        403,
        "Only the assigned designer can accept this booking.",
      );
    }

    const currentStatus = normalizeStatus(booking.status);

    if (
      [
        BOOKING_STATUS.CANCELLED,
        BOOKING_STATUS.COMPLETED,
        BOOKING_STATUS.CANCELLATION_PENDING,
        BOOKING_STATUS.REFUND_PENDING,
        BOOKING_STATUS.REFUND_FAILED,
      ].includes(currentStatus)
    ) {
      await rollbackQuietly(client);

      return sendError(res, 400, "This booking can no longer be accepted.");
    }

    if (
      [BOOKING_STATUS.PROGRESS].includes(
        currentStatus,
      )
    ) {
      await client.query("COMMIT");

      return res.status(200).json({
        status: "success",

        idempotent: true,

        message: "The booking was already accepted.",

        booking: designerBooking(booking),
      });
    }

    if (
      ![BOOKING_STATUS.FUNDED, "accepted"].includes(
        currentStatus,
      )
    ) {
      await rollbackQuietly(client);

      return sendError(res, 400, "The booking is not in an acceptable state.");
    }

    const nextStatus = BOOKING_STATUS.PROGRESS;

    const updated = await client.query(
      `
            UPDATE bookings

            SET
              status = $1,

              updated_at =
                NOW()

            WHERE id = $2

            RETURNING *
          `,
      [nextStatus, bookingId],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: booking.escrow_locked
        ? "Project accepted. Escrow is funded and work can begin."
        : "Project accepted. The creator can now fund escrow.",

      booking: designerBooking(updated.rows[0]),
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Project acceptance failed:", error);

    return sendError(res, 500, "The project could not be accepted.");
  } finally {
    client.release();
  }
};

exports.rejectProject = async (req, res) => {
  const designerId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  const reason =
    cleanText(req.body?.reason, 3000) ||
    "Declined by the designer without additional feedback.";

  if (!designerId || !isUuid(designerId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  return cancelBookingSafely({
    req,
    res,
    bookingId,
    reason,
    mode: "designer_rejection",
  });
};

/*
=========================================================
SUBMIT PROTOTYPE

Required:
- file_url       -> prototype_file_url

Optional:
- model_url      -> prototype_model_url
- message        -> prototype_message

/*=========================================================
8. Designer Submits Prototype
=========================================================*/

exports.submitPrototype = async (req, res) => {
  const designerId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  const fileUrl = parseHttpUrl(req.body?.file_url, 5000);

  const message = cleanText(req.body?.message, 10000);

  /*
  Optional clean garment image used only for
  Virtual Try-On.

  Existing prototype submission continues working
  even when this field is not supplied.
  */
  const tryonImageInput = cleanText(req.body?.tryon_image_url, 5000);

  const tryonImageUrl = tryonImageInput
    ? parseHttpUrl(tryonImageInput, 5000)
    : null;

  if (!designerId || !isUuid(designerId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  if (!fileUrl) {
    return sendError(
      res,
      400,
      "A valid HTTP or HTTPS prototype file URL is required.",
    );
  }

  /*
  Only reject tryon_image_url when the Designer actually
  supplied a value and that value is invalid.

  This keeps Virtual Try-On optional and does not break
  existing bookings/submissions.
  */
  if (tryonImageInput && !tryonImageUrl) {
    return sendError(
      res,
      400,
      "The Virtual Try-On garment image must be a valid HTTP or HTTPS URL.",
    );
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const booking = await loadBookingForUpdate(client, bookingId);

    if (!booking) {
      await rollbackQuietly(client);

      return sendError(res, 404, "The booking was not found.");
    }

    if (booking.designer_id !== designerId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        403,
        "Only the assigned designer can submit the prototype.",
      );
    }

    if (!booking.escrow_locked) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "Escrow must be funded before prototype submission.",
      );
    }

    if (
      ![BOOKING_STATUS.PROGRESS, "accepted"].includes(
        normalizeStatus(booking.status),
      )
    ) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "The booking is not ready for prototype submission.",
      );
    }

    const updated = await client.query(
      `
          UPDATE bookings

          SET
            prototype_file_url =
              $1,

            prototype_message =
              $2,

            prototype_tryon_image_url =
              $3,

            status =
              $4,

            revision_notes =
              NULL,

            updated_at =
              NOW()

          WHERE id =
            $5

          RETURNING *
        `,
      [
        fileUrl,

        message || null,

        tryonImageUrl,

        BOOKING_STATUS.REVIEW_PROTOTYPE,

        bookingId,
      ],
    );

    /*
    Keep existing revision behavior exactly as-is.
    The normal deliverable URL remains the revision
    attachment. The Try-On image is separate.
    */
    const revision = await resolveLatestRevision(client, bookingId, fileUrl);

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: "Prototype submitted for creator review.",

      booking: designerBooking(updated.rows[0]),

      revision,
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Prototype submission failed:", error);

    return sendError(res, 500, "The prototype could not be submitted.");
  } finally {
    client.release();
  }
};

exports.approvePrototype = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  if (!creatorId || !isUuid(creatorId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const booking = await loadBookingForUpdate(client, bookingId);

    if (!booking) {
      await rollbackQuietly(client);

      return sendError(res, 404, "The booking was not found.");
    }

    if (booking.creator_id !== creatorId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        403,
        "Only the booking creator can approve the prototype.",
      );
    }

    if (!booking.escrow_locked) {
      await rollbackQuietly(client);

      return sendError(res, 400, "Escrow is not active for this booking.");
    }

    if (normalizeStatus(booking.status) !== BOOKING_STATUS.REVIEW_PROTOTYPE) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "The booking is not awaiting prototype approval.",
      );
    }

    const updated = await client.query(
      `
            UPDATE bookings

            SET
              status =
                $1,

              revision_notes =
                NULL,

              updated_at =
                NOW()

            WHERE id = $2

            RETURNING *
          `,
      [BOOKING_STATUS.FINAL_PRODUCTION, bookingId],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: "Prototype approved. Final production can begin.",

      booking: updated.rows[0],
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Prototype approval failed:", error);

    return sendError(res, 500, "The prototype could not be approved.");
  } finally {
    client.release();
  }
};

/*=========================================================
10. Designer Submits Final Deliverables
=========================================================*/

exports.submitFinalDeliverables = async (req, res) => {
  const designerId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  const fileUrl = parseHttpUrl(req.body?.file_url, 5000);

  const message = cleanText(req.body?.message, 10000);

  /*
  Optional clean final garment image used only for
  Virtual Try-On.
  */
  const tryonImageInput = cleanText(req.body?.tryon_image_url, 5000);

  const tryonImageUrl = tryonImageInput
    ? parseHttpUrl(tryonImageInput, 5000)
    : null;

  if (!designerId || !isUuid(designerId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  if (!fileUrl) {
    return sendError(
      res,
      400,
      "A valid HTTP or HTTPS final-deliverable file URL is required.",
    );
  }

  if (tryonImageInput && !tryonImageUrl) {
    return sendError(
      res,
      400,
      "The Virtual Try-On garment image must be a valid HTTP or HTTPS URL.",
    );
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const booking = await loadBookingForUpdate(client, bookingId);

    if (!booking) {
      await rollbackQuietly(client);

      return sendError(res, 404, "The booking was not found.");
    }

    if (booking.designer_id !== designerId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        403,
        "Only the assigned designer can submit final deliverables.",
      );
    }

    if (!booking.escrow_locked) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "Escrow must remain funded until final approval.",
      );
    }

    if (normalizeStatus(booking.status) !== BOOKING_STATUS.FINAL_PRODUCTION) {
      await rollbackQuietly(client);

      return sendError(res, 400, "The booking is not in final production.");
    }

    const updated = await client.query(
      `
          UPDATE bookings

          SET
            delivery_file_url =
              $1,

            delivery_message =
              $2,

            delivery_tryon_image_url =
              $3,

            status =
              $4,

            revision_notes =
              NULL,

            updated_at =
              NOW()

          WHERE id =
            $5

          RETURNING *
        `,
      [
        fileUrl,

        message || null,

        tryonImageUrl,

        BOOKING_STATUS.REVIEW_FINAL,

        bookingId,
      ],
    );

    /*
    Preserve existing revision behavior.
    */
    const revision = await resolveLatestRevision(client, bookingId, fileUrl);

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: "Final deliverables submitted for creator approval.",

      booking: designerBooking(updated.rows[0]),

      revision,
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Final-deliverable submission failed:", error);

    return sendError(
      res,
      500,
      "The final deliverables could not be submitted.",
    );
  } finally {
    client.release();
  }
};

exports.requestRevision = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  const notes = cleanText(req.body?.notes, 10000);

  if (!creatorId || !isUuid(creatorId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  if (!notes) {
    return sendError(res, 400, "Revision notes are required.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const booking = await loadBookingForUpdate(client, bookingId);

    if (!booking) {
      await rollbackQuietly(client);

      return sendError(res, 404, "The booking was not found.");
    }

    if (booking.creator_id !== creatorId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        403,
        "Only the booking creator can request revisions.",
      );
    }

    if (!booking.escrow_locked) {
      await rollbackQuietly(client);

      return sendError(res, 400, "Escrow is not active for this booking.");
    }

    const currentStatus = normalizeStatus(booking.status);

    let nextStatus;

    if (currentStatus === BOOKING_STATUS.REVIEW_PROTOTYPE) {
      nextStatus = BOOKING_STATUS.PROGRESS;
    } else if (currentStatus === BOOKING_STATUS.REVIEW_FINAL) {
      nextStatus = BOOKING_STATUS.FINAL_PRODUCTION;
    } else {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "Revisions can only be requested while reviewing a prototype or final delivery.",
      );
    }

    if (booking.membership_terms) {
      const { rows: [usage] } = await client.query("SELECT count(*)::int AS used FROM project_revisions WHERE booking_id=$1", [booking.id]);
      if (usage.used >= booking.membership_terms.alterations) {
        await rollbackQuietly(client);
        return sendError(res, 409, "You have used all alterations included with this booking.", "ALTERATION_LIMIT_REACHED");
      }
    }

    const updated = await client.query(
      `
            UPDATE bookings

            SET
              status =
                $1,

              revision_notes =
                $2,

              updated_at =
                NOW()

            WHERE id =
              $3

            RETURNING *
          `,
      [nextStatus, notes, bookingId],
    );

    const revisionResult = await client.query(
      `
            INSERT INTO project_revisions (
              id,
              booking_id,
              creator_id,
              feedback_text,
              attachments,
              status,
              created_at,
              updated_at
            )

            VALUES (
              gen_random_uuid(),
              $1,
              $2,
              $3,
              ARRAY[]::text[],
              'pending',
              NOW(),
              NOW()
            )

            RETURNING *
          `,
      [bookingId, creatorId, notes],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: "Revision requested. The designer can continue working.",

      booking: updated.rows[0],

      revision: revisionResult.rows[0],
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Revision request failed:", error);

    return sendError(res, 500, "The revision request could not be submitted.");
  } finally {
    client.release();
  }
};

exports.releaseP2PPayout = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  if (!creatorId || !isUuid(creatorId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const booking = await loadBookingForUpdate(client, bookingId);

    if (!booking) {
      await rollbackQuietly(client);

      return sendError(res, 404, "The booking was not found.");
    }

    if (booking.creator_id !== creatorId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        403,
        "Only the booking creator can release this payout.",
      );
    }

    if (booking.dispute_hold) {
      await rollbackQuietly(client);
      return sendError(res,409,"Payment dispute under review. Earnings cannot be released.");
    }

    /*
    A completed booking may have been completed before the
    reward feature existed.

    This branch safely backfills the missing reward without
    releasing escrow or incrementing designer earnings again.
    */
    if (
      normalizeStatus(booking.status) === BOOKING_STATUS.COMPLETED &&
      booking.escrow_locked === false
    ) {
      const creatorReward = await awardCreatorRewardForCompletedBooking(
        client,
        booking,
      );

      await client.query("COMMIT");

      return res.status(200).json({
        status: "success",

        idempotent: true,

        message: "The payout was already released.",

        creatorReward,
      });
    }

    if (
      ![BOOKING_STATUS.REVIEW_FINAL, "review"].includes(
        normalizeStatus(booking.status),
      ) ||
      !booking.escrow_locked
    ) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "Final deliverables must be under review with funded escrow before payout.",
      );
    }

    let captureId = null;
    if (booking.payment_provider === "paypal") {
      const result = await client.query(`
        SELECT p.capture_id FROM booking_paypal_payments p
        JOIN transactions t ON t.reference_id=p.booking_id AND t.payment_provider='paypal'
          AND t.transaction_type='escrow_lock' AND t.provider_payment_id=p.capture_id
          AND t.sender_id=$3 AND t.receiver_id=$4 AND t.gross_amount*100=p.amount_cents
          AND t.net_amount*100=$5 AND lower(t.currency)='usd'
        WHERE p.booking_id=$1 AND p.order_id=$2 AND p.status='captured'
          AND p.refund_id IS NULL AND p.currency='USD' FOR UPDATE OF p
      `, [bookingId, booking.provider_payment_id, creatorId, booking.designer_id, serviceCents(booking)]);
      if (booking.stripe_payment_intent_id || result.rows.length !== 1 || !result.rows[0].capture_id) {
        await rollbackQuietly(client);
        return sendError(res, 409, "PayPal capture and escrow must match before releasing earnings.");
      }
      captureId = result.rows[0].capture_id;
    }

    const designerProfileResult = await client.query(
      `
            SELECT
              tier,
              total_completed_bookings

            FROM designer_profiles

            WHERE user_id = $1

            FOR UPDATE
          `,
      [booking.designer_id],
    );

    if (designerProfileResult.rows.length === 0) {
      throw new Error(
        "The designer profile required for commission calculation was not found.",
      );
    }

    const designerProfile = designerProfileResult.rows[0];

    const currentCompletedBookings = Math.max(
      0,
      Number.parseInt(designerProfile.total_completed_bookings, 10) || 0,
    );

    // Profile progression is independent from the quote stored at booking time.
    const nextCompletedBookings = currentCompletedBookings + 1;
    const nextTier = tierForCount(nextCompletedBookings);
    const { percent: commissionPercent, cents: designerCommissionCents } = payoutFor(booking, nextCompletedBookings);
    const platformRetainedCents = serviceCents(booking) - designerCommissionCents;

    const grossAmount = centsToMoney(serviceCents(booking));

    const designerCommissionAmount = centsToMoney(designerCommissionCents);

    const platformRetainedAmount = centsToMoney(platformRetainedCents);

    /*
    Preserve the existing transactions schema semantics:

    gross_amount
    =
    discounted service price

    platform_fee_deducted
    =
    amount retained by the platform

    net_amount
    =
    Designer commission credited to the internal wallet
    */
    const platformFee = Math.max(0, platformRetainedAmount);
    const platformContribution = Math.max(0, -platformRetainedAmount);

    const netAmount = designerCommissionAmount;

    const walletResult = await client.query(
      `
            UPDATE designer_wallets

            SET
              pending_escrow_balance =
                pending_escrow_balance -
                $1,

              available_balance =
                available_balance +
                $2

            WHERE
              user_id =
                $3

              AND
              pending_escrow_balance >=
                $1

            RETURNING *
          `,
      [grossAmount, designerCommissionAmount, booking.designer_id],
    );

    if (walletResult.rows.length === 0) {
      throw new Error(
        "The designer wallet does not contain the expected escrow balance.",
      );
    }

    /*
    First move the booking to completed.

    The Creator reward helper only awards a booking whose
    database status is already completed.
    */
    await client.query(
      `
          UPDATE bookings

          SET
            status =
              $1,

            escrow_locked =
              false,

            designer_share_percent = $3,
            updated_at = NOW()

          WHERE id = $2
        `,
      [BOOKING_STATUS.COMPLETED, bookingId, commissionPercent],
    );

    /*
    Award Creator XP inside this SAME transaction.

    If this fails, PostgreSQL rolls back:
    - booking completion
    - wallet escrow release
    - Creator reward
    - Designer completed-booking increment
    - escrow_release transaction

    Therefore there cannot be a partially completed payout.
    */
    const creatorReward = await awardCreatorRewardForCompletedBooking(client, {
      ...booking,
      id: bookingId,
      status: BOOKING_STATUS.COMPLETED,
    });

    await client.query(
      `
          UPDATE designer_profiles

          SET
            total_completed_bookings = $1,

            tier = $2::designer_tier,

            commission_rate = $3

          WHERE user_id = $4
        `,
      [
        nextCompletedBookings,
        nextTier.level,
        nextTier.percent,
        booking.designer_id,
      ],
    );

    await client.query(
      `
          INSERT INTO transactions (
            id,
            sender_id,
            receiver_id,
            reference_id,
            gross_amount,
            platform_fee_deducted,
            platform_contribution,
            net_amount,
            transaction_type,
            stripe_payment_intent_id,
            payment_provider,
            provider_payment_id,
            currency,
            created_at
          )

          SELECT
            gen_random_uuid(),
            $1,
            $2,
            $3,
            $4,
            $5,
            $7,
            $6,
            'escrow_release',
            NULL,
            $8,
            $9,
            'usd',
            NOW()

          WHERE NOT EXISTS (
            SELECT 1

            FROM transactions

            WHERE
              reference_id =
                $3

              AND
              transaction_type =
                'escrow_release'
          )
        `,
      [
        creatorId,
        booking.designer_id,
        bookingId,
        grossAmount,
        platformFee,
        netAmount,
        platformContribution,
        captureId ? "paypal" : null,
        captureId,
      ],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      idempotent: false,

      message:
        "Final work approved and the internal wallet payout was released.",

      payout: {
        grossAmount,

        designerCommission: designerCommissionAmount,

        platformRetained: platformRetainedAmount,

        /*
        Backward-compatible accounting fields.
        */
        platformFee,
        platformContribution,

        netAmount: designerCommissionAmount,

        commissionRate: commissionPercent / 100,

        commissionPercent,

        tier: booking.membership_terms?.payout ? booking.membership_terms.designer_level.toLowerCase() : nextTier.level,

        completedBookings: nextCompletedBookings,

        currency: "usd",

        destination: "internal_wallet",
      },

      creatorReward,
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("P2P payout release failed:", error);

    return sendError(res, 500, "The payout could not be released safely.");
  } finally {
    client.release();
  }
};

async function validateDraftPayment(db, booking) {
  const creator = booking.creator_id;
  const issue = (message, code = "QUOTE_CHANGED") => ({message, code});
  const { ttlMinutes } = require("../services/p2pBookingExpiryService").getP2PBookingExpiryConfig();
  if (Date.now() >= +new Date(booking.created_at) + ttlMinutes * 60000 ||
      Date.now() >= +new Date(booking.deadline)) {
    return issue("This draft or its deadline has expired. Start a new booking.");
  }
  const { rows } = await db.query("SELECT id, role, approval_status, is_email_verified, subscription_tier, subscription_status, stripe_subscription_price_id FROM users WHERE id=ANY($1::uuid[])", [[creator, booking.designer_id]]);
  const user = rows.find(row => row.id === creator);
  if (!user?.is_email_verified || !isEligibleDesignerForNewBooking(rows.find(row => row.id === booking.designer_id))) {
    return issue("This booking is no longer available for payment.");
  }
  if (booking.scheduled_at && (+new Date(booking.scheduled_at)+1800000 > +new Date(booking.deadline) || !await availability.isOpen(db, booking.designer_id,
      new Date(booking.scheduled_at), ACTIVE_SCHEDULE_STATUSES))) {
    return issue("This appointment is no longer available. Choose another time in My Bookings.", "SLOT_UNAVAILABLE");
  }
  const quote = booking.membership_terms;
  if (quote) {
    const base = moneyToCents(booking.agreed_price);
    const plan = await bookingTerms(db, user, isActiveSubscription(user), base);
    plan.fee_cents = appointmentFee(booking.scheduled_at);
    const terms = await designerTerms(db, creator, booking.designer_id, plan, base, booking.id);
    if (!terms || terms.unlock_pending || ["access_cents","discount_cents","fee_cents","access_rank"]
      .some(key => (quote[key] ?? 0) !== (terms[key] ?? 0))) {
      return issue("Your booking terms have changed. Cancel this draft and review a new quote.");
    }
  }
  return null;
}
exports.validateDraftPayment = validateDraftPayment;

// Check the quote and slot immediately before Stripe confirmation. This is
// deliberately read-only: an abandoned checkout must never hold a time.
exports.checkPayment = async (req, res) => {
  const id = String(req.params.id);
  const creator = getAuthenticatedUserId(req);
  if (!isUuid(id)) return sendError(res, 400, "Invalid booking.");
  const { rows: [booking] } = await db.query(
    "SELECT * FROM bookings WHERE id=$1 AND creator_id=$2", [id, creator]);
  if (!booking) return sendError(res, 404, "Booking not found.");
  if (!["pending", "awaiting_payment"].includes(booking.status) || booking.escrow_locked ||
      !booking.stripe_payment_intent_id || booking.payment_provider === "paypal") {
    return sendError(res, 409, "Check the payment status in My Bookings before continuing.");
  }
  const expected = req.body?.expected_total_cents;
  if (!Number.isSafeInteger(expected) || expected <= 0) {
    return sendError(res, 400, "A positive payment total in cents is required.");
  }
  if (req.body.checkout_version !== booking.stripe_payment_intent_id || booking.dispute_hold ||
      (booking.payment_provider && booking.payment_provider !== "stripe")) {
    return sendError(res, 409, "Checkout changed. Reopen it from My Bookings.", "QUOTE_CHANGED");
  }
  const issue = await validateDraftPayment(db, booking);
  if (issue) return sendError(res, 409, issue.message, issue.code);
  const intent = await getStripeClient().paymentIntents.retrieve(booking.stripe_payment_intent_id);
  if (!matchesDraft(booking, intent, booking.scheduled_at) ||
      intent.id !== booking.stripe_payment_intent_id || expected !== intent.amount || intent.amount_received > 0 ||
      !["requires_payment_method", "requires_confirmation", "requires_action"].includes(intent.status)) {
    return sendError(res,409,"The booking amount changed. Reopen checkout to review the total.","QUOTE_CHANGED");
  }
  return res.status(200).json({ status: "success" });
};

exports.chooseAppointment = async (req, res) => {
  const id = String(req.params.id);
  const slot = req.body?.scheduled_at === null ? null : parseRequiredFutureDate(req.body?.scheduled_at);
  if (!isUuid(id) || (!slot && req.body?.scheduled_at !== null)) return sendError(res, 400, "Choose a future appointment.");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const row = await loadBookingForUpdate(client, id);
    if (!row || row.creator_id !== getAuthenticatedUserId(req) || row.request_sent_at ||
        !(req.body?.draft_only !== true && row.status === "funded" && row.escrow_locked && row.needs_appointment ||
          ["pending","awaiting_payment"].includes(row.status) && !row.escrow_locked)) {
      await client.query("ROLLBACK");
      return sendError(res, 409, "This booking cannot be rescheduled.");
    }
    if (!row.escrow_locked && (row.dispute_hold ||
        (req.body.checkout_version !== undefined && req.body.checkout_version !== row.stripe_payment_intent_id) ||
        (req.body.draft_only === true && !sameDateValue(row.scheduled_at, req.body.previous_slot)))) {
      await client.query("ROLLBACK");
      return sendError(res, 409, "This draft changed. Reopen checkout from My Bookings.", "QUOTE_CHANGED");
    }
    const refresh = req.body.refresh_only === true;
    if (refresh && (row.escrow_locked || row.scheduled_at || slot)) {
      await client.query("ROLLBACK");
      return sendError(res,409,"This booking changed. Reopen checkout.");
    }
    const deadline = req.body.extend_deadline ? parseRequiredFutureDate(req.body.extend_deadline) : new Date(row.deadline);
    if (!deadline || (req.body.extend_deadline && (!slot || row.escrow_locked || +deadline <= +new Date(row.deadline)))) {
      await client.query("ROLLBACK");
      return sendError(res,400,"Choose a later project deadline for this unpaid appointment.");
    }
    await availability.lock(client, row.designer_id);
    if (slot && (+slot + 1800000 > +deadline ||
        !await availability.isOpen(client, row.designer_id, slot, ACTIVE_SCHEDULE_STATUSES))) {
      await client.query("ROLLBACK");
      return sendError(res, 409, "Choose an available time before the deadline.", "SLOT_UNAVAILABLE");
    }
    if (!row.escrow_locked && row.membership_terms) row.membership_terms.fee_cents = appointmentFee(slot);
    await client.query("UPDATE bookings SET scheduled_at=$1, deadline=$3, membership_terms=$4, stage_started_at=CASE WHEN needs_appointment THEN now() ELSE stage_started_at END, needs_appointment=false, updated_at=now() WHERE id=$2", [slot, id, deadline, row.membership_terms]);
    let payment, clientSecret;
    if (!row.escrow_locked) {
      const intent = await updateDraftPrice(client, row, slot, deadline);
      if (!intent) {
        await client.query("ROLLBACK");
        return sendError(res,409,"Unable to update this payment. Check its status before continuing.");
      }
      payment = buildPaymentSummary(row,intent);
      clientSecret = intent.client_secret;
    }
    await client.query("COMMIT");
    res.set("Cache-Control", "private, no-store");
    return res.json({ status: "success", payment, deadline, clientSecret });
  } catch (error) {
    await rollbackQuietly(client);
    throw error;
  } finally { client.release(); }
};

// Checkout never enters the paid cancellation/refund flow. Serialize with
// funding and provider switches, and allow retry after an interrupted commit.
exports.cancelCheckout = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);
  const id = String(req.params?.id || "").trim();
  if (!creatorId || !isUuid(creatorId)) return sendError(res, 401, "Authentication is required.");
  if (!isUuid(id)) return sendError(res, 400, "A valid booking ID is required.");

  let client;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    const booking = await loadBookingForUpdate(client, id);
    if (!booking || booking.creator_id !== creatorId) {
      await client.query("ROLLBACK");
      return sendError(res, 404, "Booking not found.");
    }
    const status = normalizeStatus(booking.status);
    if (status === BOOKING_STATUS.CANCELLED) {
      await client.query("COMMIT");
      return res.json({ status: "success", idempotent: true });
    }
    const conflict = async () => {
      await client.query("ROLLBACK");
      return sendError(res, 409, "Payment or booking status changed. Check My Bookings before continuing.");
    };
    if (booking.payment_provider === "paypal") {
      if (booking.stripe_payment_intent_id || booking.stripe_refund_id) return await conflict();
      const { processingConfig, releaseUnpaidOrder } = require("../services/paypalBookingCheckout");
      const config = processingConfig();
      if (!config || booking.escrow_locked || !["pending","awaiting_payment"].includes(status)) return await conflict();
      const paypal = require("../services/paypalBookingCheckout").paymentClient(config);
      if (!await releaseUnpaidOrder(client, booking, paypal)) return await conflict();
      await finalizeUnpaidCancellation(client, id, "Creator cancelled during checkout", creatorId);
      await client.query("COMMIT");
      return res.json({ status:"success" });
    }
    const intentId = booking.stripe_payment_intent_id;
    if (![BOOKING_STATUS.PENDING, BOOKING_STATUS.AWAITING_PAYMENT].includes(status) ||
        booking.escrow_locked || booking.stripe_refund_id || !intentId ||
        (booking.payment_provider && booking.payment_provider !== "stripe")) {
      return await conflict();
    }

    const intents = getStripeClient().paymentIntents;
    const options = { timeout: 6000, maxNetworkRetries: 0 };
    const intent = await intents.retrieve(intentId, {}, options);
    if (intent.id !== intentId || intent.metadata?.booking_id !== id ||
        intent.metadata?.creator_id !== creatorId || intent.metadata?.designer_id !== booking.designer_id ||
        intent.amount_received > 0 ||
        !["requires_payment_method", "requires_confirmation", "requires_action", "canceled"].includes(intent.status)) {
      return await conflict();
    }
    if (intent.status !== "canceled") {
      const result = await intents.cancel(intentId, {}, {
        ...options, idempotencyKey: `p2p-booking:${id}:cancel-payment-intent`,
      });
      if (result.id !== intentId || result.status !== "canceled") return await conflict();
    }
    await finalizeUnpaidCancellation(client, id, "Creator cancelled during checkout", creatorId);
    await client.query("COMMIT");
    return res.json({ status: "success" });
  } catch (error) {
    await rollbackQuietly(client);
    console.error("Checkout cancellation failed", id, error.code || error.name);
    return sendError(res, 503, "Cancellation could not be confirmed. Retry or check My Bookings.");
  } finally {
    client?.release();
  }
};

exports.requestCancellation = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  const bookingId = String(req.params?.id || "").trim();

  const reason = cleanText(req.body?.reason, 5000);

  if (!userId || !isUuid(userId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  if (!reason) {
    return sendError(res, 400, "A cancellation reason is required.");
  }

  return cancelBookingSafely({
    req,
    res,
    bookingId,
    reason,
    mode: "participant_cancellation",
  });
};

exports.BOOKING_STATUS = BOOKING_STATUS;

// Resume an existing creator-owned payment without creating another booking or intent.
exports.getBookingPayment = async (req, res) => {
  const id = String(req.params.id || '');
  if (!isUuid(id)) return sendError(res, 400, 'A valid booking ID is required.');
  try {
    const result = await db.query(`SELECT b.*, u.full_name AS designer_name,
      (SELECT snapshot FROM public.booking_measurements WHERE booking_id=b.id) AS measurements,
      u.approval_status AS designer_approval, u.is_email_verified AS designer_verified
      FROM bookings b JOIN users u ON u.id=b.designer_id
      WHERE b.id=$1 AND b.creator_id=$2`, [id, getAuthenticatedUserId(req)]);
    const row = result.rows[0];
    if (!row) return sendError(res, 404, 'Booking not found.');
    if (row.payment_provider === 'paypal') {
      if (!require('../services/paypalBookingCheckout').processingConfig()) return sendError(res, 503, 'PayPal is unavailable.');
      if (!['pending','awaiting_payment','funded','progress'].includes(normalizeStatus(row.status))) return sendError(res, 409, 'This booking cannot accept payment.');
      const paypal = await db.query('SELECT order_id, status FROM public.booking_paypal_payments WHERE booking_id=$1', [id]);
      if (!paypal.rows[0]) return sendError(res, 409, 'PayPal payment context is missing.');
      const { designer_name, designer_approval, designer_verified, ...booking } = row;
      res.set('Cache-Control', 'private, no-store');
      return res.json({ status: 'success', booking, designerName: designer_name, paymentProvider: 'paypal',
        paypalStatus: paypal.rows[0].status, paypalOrderId: paypal.rows[0].order_id, payment: buildPaymentSummary(booking, null) });
    }
    if (!['pending','awaiting_payment','funded','progress'].includes(normalizeStatus(row.status)) || !row.stripe_payment_intent_id)
      return sendError(res, 409, 'This booking cannot accept payment. Open its details to view the current status.');
    const intent = await getStripeClient().paymentIntents.retrieve(row.stripe_payment_intent_id);
    if (intent.metadata?.booking_id !== row.id || intent.metadata?.creator_id !== row.creator_id || intent.metadata?.designer_id !== row.designer_id)
      return sendError(res, 409, 'Payment ownership could not be verified.');
    if (intent.status === 'canceled') {
      if (require('../services/paypalBookingCheckout').processingConfig() && !row.escrow_locked) {
        const { designer_name, designer_approval, designer_verified, ...booking } = row;
        res.set('Cache-Control', 'private, no-store');
        return res.json({ status: 'success', booking, designerName: designer_name,
          paymentProvider: 'paypal_switch_pending', payment: buildPaymentSummary(booking, intent) });
      }
      return sendError(res, 409, 'This payment was cancelled.');
    }
    if (!['succeeded','processing'].includes(intent.status) && !row.escrow_locked &&
      (!req.user.isEmailVerified || row.designer_approval !== 'approved' || !row.designer_verified))
      return sendError(res, 409, 'This booking is not currently eligible for payment.');
    const { designer_name, designer_approval, designer_verified, ...booking } = row;
    res.set('Cache-Control', 'private, no-store');
    return res.json({ status: 'success', booking, designerName: designer_name,
      refreshProjectFee: needsProjectFeeRefresh(booking,intent),
      publishableKey: bookingPublishableKey(intent),
      clientSecret: intent.client_secret, paymentIntentStatus: intent.status, payment: buildPaymentSummary(booking, intent) });
  } catch (error) {
    console.error('Booking payment resume failed:', error.message);
    return sendError(res, 503, 'Could not load this payment. Please try again.');
  }
};

exports.availableAppointments = async (req,res) => {
  const {id} = req.params;
  const {first} = req.query;
  if (!isUuid(id) || !availability.validDate(first)) return sendError(res,400,"Choose a valid designer and date.");
  const {rows} = await db.query("SELECT role,approval_status,is_email_verified FROM users WHERE id=$1",[id]);
  if (!isEligibleDesignerForNewBooking(rows[0])) return sendError(res,404,"Designer unavailable.");
  res.set("Cache-Control","private, no-store");
  return res.json({slots:await availability.slots(db,id,first,36,ACTIVE_SCHEDULE_STATUSES)});
};
exports.myHours = async (req,res) => res.json(await availability.hours(db,req.user.id));
exports.saveHours = availability.save;
