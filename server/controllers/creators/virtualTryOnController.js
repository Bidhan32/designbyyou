"use strict";
const { createHash } = require("node:crypto");
const jobs = require("./creatorVirtualTryOnController");
const db = require("../../config/db");

/*=========================================================
FASHN Configuration
=========================================================*/

const { FAL_MODEL } = require("../../services/ai/falTryOn");

/*
Use quality mode by default; deployments may choose a different mode.

Optional backend environment override:

FASHN_TRYON_MODE=performance
FASHN_TRYON_MODE=balanced
FASHN_TRYON_MODE=quality
*/

const ALLOWED_FASHN_MODES = new Set(["performance", "balanced", "quality"]);

const configuredMode = String(process.env.FASHN_TRYON_MODE || "quality")
  .trim()
  .toLowerCase();

const FASHN_TRYON_MODE = ALLOWED_FASHN_MODES.has(configuredMode)
  ? configuredMode
  : "quality";

const MAX_PERSON_IMAGE_BYTES = 20 * 1024 * 1024;

const ALLOWED_PERSON_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

// Keep the exported configuration aligned with the shared image preparation.
const PERSON_IMAGE_MAX_WIDTH = 1280;

const PERSON_IMAGE_MAX_HEIGHT = 1600;

const PERSON_IMAGE_JPEG_QUALITY = 95;

const PERSON_IMAGE_OUTPUT_MIME = "image/jpeg";

/*=========================================================
Virtual Try-On Options
=========================================================*/

const ALLOWED_PHASES = new Set(["prototype", "final"]);

const ALLOWED_CATEGORIES = new Set(["auto", "tops", "bottoms", "one-pieces"]);

/*=========================================================
Generic Helpers
=========================================================*/

function cleanText(value, maximumLength = 5000) {
  return typeof value === "string" ? value.trim().slice(0, maximumLength) : "";
}

function normalizeValue(value) {
  return cleanText(value, 100).toLowerCase();
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value || "").trim(),
  );
}

function getAuthenticatedUserId(req) {
  return req?.user?.id || null;
}

function getAuthenticatedRole(req) {
  return normalizeValue(req?.user?.role);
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

function parseGarmentUrl(value) {
  const cleaned = cleanText(value, 5000);

  if (!cleaned) {
    return null;
  }

  try {
    const parsed = new URL(cleaned);

    if (!["http:", "https:"].includes(parsed.protocol)) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function isPrivateIpv4(hostname) {
  const match = String(hostname || "").match(
    /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/,
  );

  if (!match) {
    return false;
  }

  const parts = match.slice(1).map(Number);

  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [first, second] = parts;

  return Boolean(
    first === 10 ||
    first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168),
  );
}

function isPublicGarmentUrl(value) {
  const parsed = parseGarmentUrl(value);

  if (!parsed) {
    return false;
  }

  const hostname = parsed.hostname.trim().toLowerCase();

  if (!hostname) {
    return false;
  }

  if (
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname.endsWith(".localhost") ||
    isPrivateIpv4(hostname)
  ) {
    return false;
  }

  return true;
}

async function loadCreatorBooking(bookingId) {
  const result = await db.query(
    `
      SELECT
        id,
        creator_id,
        designer_id,
        status,

        prototype_file_url,
        prototype_tryon_image_url,

        delivery_file_url,
        delivery_tryon_image_url,

        created_at,
        updated_at

      FROM bookings

      WHERE id = $1

      LIMIT 1
    `,
    [bookingId],
  );

  return result.rows[0] || null;
}

/*=========================================================
Resolve Garment Image
=========================================================*/

function getGarmentImageForPhase(booking, phase) {
  if (phase === "prototype") {
    return cleanText(booking?.prototype_tryon_image_url, 5000);
  }

  if (phase === "final") {
    return cleanText(booking?.delivery_tryon_image_url, 5000);
  }

  return "";
}

/*=========================================================
Public Controller
=========================================================*/

/*
POST
/api/v1/virtual-tryon/bookings/:bookingId

Expected multipart/form-data:

person_image = image file
phase        = prototype | final
category     = auto | tops | bottoms | one-pieces
*/

exports.generateBookingTryOn = async (req, res) => {
  const creatorId = getAuthenticatedUserId(req);

  const role = getAuthenticatedRole(req);

  const bookingId = cleanText(req.params?.bookingId || req.params?.id, 100);

  const phase = normalizeValue(req.body?.phase);

  const categoryInput = normalizeValue(req.body?.category || "auto");

  const category = categoryInput || "auto";

  /*=====================================================
    Authentication
    =====================================================*/

  if (!creatorId || !isUuid(creatorId)) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (role !== "creator") {
    return sendError(
      res,
      403,
      "Only creator accounts can use booking Virtual Try-On.",
    );
  }

  /*=====================================================
    Booking Validation
    =====================================================*/

  if (!isUuid(bookingId)) {
    return sendError(res, 400, "A valid booking ID is required.");
  }

  if (!ALLOWED_PHASES.has(phase)) {
    return sendError(res, 400, "phase must be either 'prototype' or 'final'.");
  }

  if (!ALLOWED_CATEGORIES.has(category)) {
    return sendError(
      res,
      400,
      "category must be 'auto', 'tops', 'bottoms', or 'one-pieces'.",
    );
  }

  /*=====================================================
    Person Image Validation
    =====================================================*/

  if (!req.file) {
    return sendError(
      res,
      400,
      "Please upload a photo using the person_image field.",
    );
  }

  const mimeType = normalizeValue(req.file?.mimetype);

  if (!ALLOWED_PERSON_IMAGE_TYPES.has(mimeType)) {
    return sendError(res, 400, "The person image must be JPEG, PNG, or WEBP.");
  }

  const fileSize = Number(req.file?.size || req.file?.buffer?.length || 0);

  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    return sendError(
      res,
      400,
      "The uploaded person image is empty or invalid.",
    );
  }

  if (fileSize > MAX_PERSON_IMAGE_BYTES) {
    return sendError(res, 413, "The person image must be 20 MB or smaller.");
  }

  /*=====================================================
    Provider Configuration
    =====================================================*/

  if (!process.env.FAL_KEY?.trim()) {
    return sendError(
      res,
      503,
      "Virtual Try-On is temporarily unavailable.",
      "TRYON_PROVIDER_UNAVAILABLE",
    );
  }

  try {
    /*===================================================
      Load Booking
      ===================================================*/

    const booking = await loadCreatorBooking(bookingId);

    if (!booking) {
      return sendError(res, 404, "The booking was not found.");
    }

    /*===================================================
      Creator Ownership
      ===================================================*/

    if (booking.creator_id !== creatorId) {
      return sendError(
        res,
        403,
        "Only the creator who owns this booking can use Virtual Try-On.",
      );
    }

    /*===================================================
      Resolve Designer Garment
      ===================================================*/

    const garmentImage = getGarmentImageForPhase(booking, phase);

    if (!garmentImage) {
      return sendError(
        res,
        409,
        phase === "prototype"
          ? "This prototype does not have a Virtual Try-On garment image."
          : "This final delivery does not have a Virtual Try-On garment image.",
        "TRYON_GARMENT_NOT_AVAILABLE",
      );
    }

    /*
      FASHN must be able to reach the garment image from
      its own servers.

      localhost and private network addresses cannot be
      used as production garment sources.
    */

    if (!isPublicGarmentUrl(garmentImage)) {
      return sendError(
        res,
        409,
        "The Designer's Virtual Try-On garment image is not publicly accessible.",
        "TRYON_GARMENT_NOT_PUBLIC",
      );
    }

    /*===================================================
      Optimize Creator Photo Directly From Memory
      ===================================================*/

    const photoType=normalizeValue(req.body?.garment_photo_type || "auto");
    req.bookingFitting={id:booking.id,phase,url:garmentImage,hash:sourceHash(garmentImage)};
    req.files={person_image:[req.file]};
    req.body={action:"try_on",category,mode:FASHN_TRYON_MODE,garment_photo_type:photoType,request_key:req.body?.request_key};
    return await jobs.start(req,res);
  } catch(error) {
    console.error("Booking try-on failed",error.code || error.name);
    return sendError(res,500,"The fitting could not be started. Check the latest preview before retrying.");
  }
};

function sourceHash(url){
  return createHash("sha256").update(url).digest("hex");
}

// Recover only the current designer asset for this creator, booking and phase.
exports.latest = async (req,res)=>{
  const phase=normalizeValue(req.query.phase);
  const id=req.params.bookingId;
  if(!isUuid(id) || !ALLOWED_PHASES.has(phase))return sendError(res,400,"Invalid booking or phase.");
  try{
    const booking=await loadCreatorBooking(id);
    if(!booking || booking.creator_id!==req.user.id || req.user.role!=="creator")return sendError(res,404,"Booking not found.");
    const url=getGarmentImageForPhase(booking,phase);
    const {rows}=await db.query(`SELECT id FROM public.creator_virtual_tryon_jobs
      WHERE creator_id=$1 AND booking_id=$2 AND booking_phase=$3 AND booking_source_hash=$4
      ORDER BY created_at DESC LIMIT 1`,[req.user.id,id,phase,sourceHash(url)]);
    if(!rows.length)return res.json({status:"success",data:null});
    req.params.jobId=rows[0].id;
    return await jobs.status(req,res);
  }catch(error){
    console.error("Booking try-on recovery",error.code || error.name);
    return sendError(res,503,"Could not load your last fitting.");
  }
};
exports.VIRTUAL_TRYON_CONFIG = Object.freeze({
  provider: "fal",

  model: FAL_MODEL,

  mode: FASHN_TRYON_MODE,

  maxPersonImageBytes: MAX_PERSON_IMAGE_BYTES,

  optimizedPersonImage: {
    maxWidth: PERSON_IMAGE_MAX_WIDTH,

    maxHeight: PERSON_IMAGE_MAX_HEIGHT,

    jpegQuality: PERSON_IMAGE_JPEG_QUALITY,

    outputMime: PERSON_IMAGE_OUTPUT_MIME,
  },

  allowedImageTypes: Array.from(ALLOWED_PERSON_IMAGE_TYPES),

  allowedPhases: Array.from(ALLOWED_PHASES),

  allowedCategories: Array.from(ALLOWED_CATEGORIES),
});
