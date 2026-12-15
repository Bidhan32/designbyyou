"use strict";

// Booking uploads stay in memory. The shared creator job saves the generated preview privately.
const express = require("express");
const multer = require("multer");

const virtualTryOnController = require("../controllers/creators/virtualTryOnController");

const {
  protect,
  authorize,
  requireVerifiedEmail,
} = require("../middlewares/authMiddleware");

const router = express.Router();

/*=========================================================
Configuration
=========================================================*/



/*=========================================================
Memory Storage
=========================================================*/

/*
IMPORTANT:

Do NOT change this to diskStorage.

The Creator's personal photo is intentionally held only
in server memory for the duration of the request.
*/



/*=========================================================
Upload Error Helper
=========================================================*/

function createUploadError(message, code) {
  const error = new Error(message);

  error.code = code;

  error.statusCode = 400;

  return error;
}

/*=========================================================
Person Image Upload
=========================================================*/

const { generationUpload } = require("../middlewares/generationUpload");
const personImageUpload = generationUpload({files:1,fields:5,parts:8}, "single", "person_image");

function uploadPersonImage(req, res, next) {
  personImageUpload(req, res, (error) => {
    if (!error) {
      return next();
    }

    /*===============================================
      Multer Errors
      ===============================================*/

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({
          status: "error",

          code: "PERSON_IMAGE_TOO_LARGE",

          message: "The person image must be 20 MB or smaller.",
        });
      }

      if (error.code === "LIMIT_UNEXPECTED_FILE") {
        return res.status(400).json({
          status: "error",

          code: "UNEXPECTED_UPLOAD_FIELD",

          message: "Upload exactly one image using the person_image field.",
        });
      }

      if (error.code === "LIMIT_FILE_COUNT") {
        return res.status(400).json({
          status: "error",

          code: "TOO_MANY_IMAGES",

          message: "Only one person image may be uploaded.",
        });
      }

      if (error.code === "LIMIT_FIELD_COUNT") {
        return res.status(400).json({
          status: "error",

          code: "TOO_MANY_FIELDS",

          message: "The Virtual Try-On request contains too many fields.",
        });
      }

      if (error.code === "LIMIT_PART_COUNT") {
        return res.status(400).json({
          status: "error",

          code: "TOO_MANY_MULTIPART_PARTS",

          message:
            "The Virtual Try-On request contains too many multipart fields.",
        });
      }

      return res.status(400).json({
        status: "error",

        code: "PERSON_IMAGE_UPLOAD_FAILED",

        message: "The person image could not be uploaded.",
      });
    }

    /*===============================================
      Custom File Type Error
      ===============================================*/

    if (error?.code === "INVALID_PERSON_IMAGE_TYPE") {
      return res.status(400).json({
        status: "error",

        code: error.code,

        message: error.message,
      });
    }

    /*===============================================
      Unknown Upload Error
      ===============================================*/

    console.error("Virtual Try-On image upload failed:", error);

    return res.status(500).json({
      status: "error",

      code: "PERSON_IMAGE_UPLOAD_FAILED",

      message: "The person image could not be prepared for Virtual Try-On.",
    });
  });
}

/*=========================================================
Concurrent Generation Protection
=========================================================*/

/*
FASHN generations consume provider resources / credits.

Prevent the same authenticated Creator from accidentally
starting multiple concurrent predictions in this Node
process.

This is primarily double-submit protection.

It does NOT replace a future distributed production
rate limiter if the application runs across multiple
server instances.
*/

const activeCreatorTryOns = new Set();

function preventConcurrentTryOn(req, res, next) {
  const creatorId = String(req?.user?.id || "").trim();

  if (!creatorId) {
    /*
    protect middleware normally prevents reaching this
    point without req.user.

    Let the controller/auth layer remain authoritative.
    */
    return next();
  }

  if (activeCreatorTryOns.has(creatorId)) {
    return res.status(429).json({
      status: "error",

      code: "TRYON_ALREADY_RUNNING",

      message:
        "A Virtual Try-On is already being generated. Please wait for it to finish.",
    });
  }

  activeCreatorTryOns.add(creatorId);

  let released = false;

  const release = () => {
    if (released) {
      return;
    }

    released = true;

    activeCreatorTryOns.delete(creatorId);
  };

  /*
  finish:
  normal completed HTTP response

  close:
  browser/client disconnected before completion
  */

  res.once("finish", release);

  res.once("close", release);

  return next();
}

/*=========================================================
Global Creator Protection
=========================================================*/

/*
Middleware order:

protect
    ↓
authorize creator
    ↓
verified email
    ↓
concurrent-generation protection
    ↓
Multer memory upload
    ↓
Virtual Try-On controller
*/

router.use(protect);

router.use(authorize("creator"));

router.use(requireVerifiedEmail);

/*=========================================================
Generate Booking Virtual Try-On
=========================================================*/

/*
POST
/api/v1/virtual-tryon/bookings/:bookingId

Content-Type:

multipart/form-data

Fields:

person_image
phase
category


Example:

person_image = creator.jpg

phase =
prototype

category =
auto


OR:

person_image = creator.jpg

phase =
final

category =
one-pieces


Controller performs final authorization:

booking.creator_id
    ===
authenticated Creator ID

Then selects:

prototype
→ prototype_tryon_image_url

final
→ delivery_tryon_image_url
*/

router.get("/bookings/:bookingId/latest", virtualTryOnController.latest);

router.post(
  "/bookings/:bookingId",

  preventConcurrentTryOn,

  uploadPersonImage,

  virtualTryOnController.generateBookingTryOn,
);

/*=========================================================
Export
=========================================================*/

module.exports = router;
