/*
=========================================================
DesignByYou AI Fashion Routes
Sketch / Drawing / Template → Realistic Fashion Image
Version 1.0.0
=========================================================
*/

const express = require("express");
const { generationUpload } = require("../middlewares/generationUpload");

const {
  generateFashionPreview,
} = require("../controllers/aiFashionController");

const {
  protect,
} = require("../middlewares/authMiddleware");

const router = express.Router();

/*=========================================================
Authentication
=========================================================*/

/*
AI generation consumes paid provider credits.

For now every AI fashion route requires an authenticated
DesignByYou user.

We intentionally do not restrict this route to only
creator or designer here yet. That lets the existing
Fashion Editor decide which authenticated roles can use
the feature without duplicating role rules in this file.
*/

router.use(protect);

/*=========================================================
Generate Realistic Fashion Preview
=========================================================*/

/*
POST /api/v1/ai-fashion/render

Accepts:
- multipart image file or legacy JSON imageSource / imageDataUrl / imageUrl
- garmentType
- material
- style
- creatorInstructions (optional, up to 1,000 characters)
- designNotes
- view
- background
- preserveGraphics
- preserveText
- aspectRatio
- outputFormat

Returns:
- generated image URL
- generation request ID
- model
- prompt
- selected generation options
*/

const parsePreview = generationUpload(
  { files: 1, fields: 11, parts: 13, fieldSize: 16 * 1024 },
  "single", "image",
);

function readPreview(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  return parsePreview(req, res, error => {
    if (error || !req.file) {
      return res.status(400).json({ message: "Upload one image with your fashion preview settings." });
    }
    // Only encode after decoding and bounding the image, for the existing provider API.
    req.body.imageSource = "data:image/webp;base64," + req.file.buffer.toString("base64");
    next();
  });
}

router.post(
  "/render",
  readPreview,
  generateFashionPreview,
);

/*=========================================================
Exports
=========================================================*/

module.exports = router;
