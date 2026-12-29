"use strict";
const {editorOriginal}=require("../../services/editorOriginal");
const classification = require("../../services/designClassification");

/*
=========================================================
DesignByYou / FashionVision
Creator Controller
Creator Studio Assets + Fashion Editor Projects
Version 5.6 — Multi-Image Showcase Import + Image-Specific Gallery
=========================================================

CREATOR STUDIO MODEL
---------------------------------------------------------

Creator Studio is NOT:

- ecommerce
- a marketplace
- a store
- checkout
- a sales system
- a licensing system

Creator Studio assets are creative Showcase assets owned
by the Creator.

A Studio asset may contain:

- preview image
- title
- description
- creative format
- general creative category
- Showcase style
- Showcase garment
- Showcase occasions
- tags
- editable/vector canvas state

=========================================================
GENERAL CATEGORY MODEL
=========================================================

design_categories
        ↓
GET /api/v1/creators/studio/categories
        ↓
category_id
        ↓
designs.category_id

Only active categories may be selected.

=========================================================
SHOWCASE DISCOVERY MODEL
=========================================================

showcase_discovery_terms
        ↓
GET /api/v1/creator-showcase/discovery
        ↓
Creator selects:
    exactly 1 Style
    exactly 1 Garment
    0+ Occasions
        ↓
showcase_term_ids
        ↓
validated by this controller
        ↓
design_showcase_terms

A design can therefore belong to multiple discovery
dimensions simultaneously.

Example:

Style:
    Romantic

Garment:
    Dresses

Occasion:
    Wedding
    Party

=========================================================
STYLE CATEGORY COMPATIBILITY
=========================================================

The designs table still contains:

style_category

The frontend may submit style_category for compatibility,
but the backend does NOT trust that value.

The canonical style is loaded from:

showcase_discovery_terms

and its validated database name is written into:

designs.style_category

=========================================================
SHOWCASE VISIBILITY
=========================================================

Creator Studio assets may be public or private.

Manual Creator Studio uploads default to:
  is_public = FALSE; is_published = TRUE
New Fashion Editor shares default to public unless specified;
existing Fashion Editor shares preserve visibility when omitted.

These flags mean Showcase visibility/readiness.

They do NOT mean:

- for sale
- purchasable
- licensed
- marketplace listing

=========================================================
LEGACY DATABASE COLUMNS
=========================================================

The designs table still contains older compatibility
columns including:

base_price
product_type
license_type
sku

These are NOT Creator-facing ecommerce features.

base_price:
    always 0

product_type:
    safe legacy enum value "sketch"

license_type:
    safe legacy value "commercial"

sku:
    internal asset identifier only

Creative format remains separate from legacy product_type.

=========================================================
TRANSACTION GUARANTEE
=========================================================

The following happen atomically:

1. validate category
2. validate Showcase discovery terms
3. insert design
4. insert design_showcase_terms rows
5. commit

If any step fails, the database design insert and Showcase
term assignments are rolled back together.
=========================================================
*/

const crypto = require("crypto");
const cloudinary = require("cloudinary").v2;

const db = require("../../config/db");

/*=========================================================
Limits
=========================================================*/

const MAX_TITLE_LENGTH = 120;

const MAX_DESCRIPTION_LENGTH = 3000;

const MAX_TAG_LENGTH = 40;

const MAX_TAGS = 15;

/*
1 Style
1 Garment
Up to all 8 currently-defined Occasions

10 gives enough room for:

1 + 1 + 8
*/

const MAX_SHOWCASE_TERMS = 10;

/*=========================================================
Creator Fashion Editor Project Limits
=========================================================*/

const EDITOR_PROJECT_MAX_BYTES = 25 * 1024 * 1024;

const EDITOR_PROJECT_SCHEMA_MAX = 100;

/*=========================================================
Creative Formats
=========================================================*/

const ALLOWED_FORMATS = new Set(["sketch", "3d_garment", "tech_pack"]);

/*=========================================================
Legacy Database Compatibility
=========================================================*/

const LEGACY_PRODUCT_TYPE = "sketch";

const LEGACY_LICENSE_TYPE = "commercial";

const LEGACY_BASE_PRICE = 0;

/*=========================================================
Helpers
=========================================================*/

function cleanText(value, maxLength = 500) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value)
    .replace(/\0/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function cleanMultiline(value, maxLength = 3000) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value)
    .replace(/\0/g, "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLength);
}

function normalizeToken(value) {
  return cleanText(value, 100).toLowerCase().replace(/\s+/g, "_");
}

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }

  if (typeof value === "boolean") {
    return value;
  }

  const normalized = String(value).trim().toLowerCase();

  if (["true", "1", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["false", "0", "no", "off"].includes(normalized)) {
    return false;
  }

  return fallback;
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isPositiveBigIntId(value) {
  return /^[1-9]\d*$/.test(String(value ?? "").trim());
}

function getAuthenticatedCreatorId(req) {
  return cleanText(req?.user?.id || req?.user?._id || "", 100);
}

function normalizeTag(value) {
  return cleanText(value, MAX_TAG_LENGTH)
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "");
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

/*=========================================================
UUID Validation
=========================================================*/

function isUuid(value) {
  if (typeof value !== "string") {
    return false;
  }

  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim(),
  );
}

/*=========================================================
Uploaded Preview
=========================================================*/

function getUploadedPreviewUrl(req) {
  return cleanText(
    req?.file?.path || req?.file?.secure_url || req?.file?.url || "",
    2000,
  );
}

/*=========================================================
JSON Parsing
=========================================================*/

function parseJson(value) {
  if (value === undefined || value === null || value === "") {
    return {
      supplied: false,
      valid: true,
      value: null,
    };
  }

  if (typeof value === "object") {
    return {
      supplied: true,
      valid: true,
      value,
    };
  }

  if (typeof value !== "string") {
    return {
      supplied: true,
      valid: false,
      value: null,
    };
  }

  try {
    return {
      supplied: true,
      valid: true,
      value: JSON.parse(value),
    };
  } catch {
    return {
      supplied: true,
      valid: false,
      value: null,
    };
  }
}

/*=========================================================
Fashion Editor Project Validation
=========================================================*/

const {validateProjectHardware}=require("../../services/hardwareRules");
function validateEditorProjectPayload(rawProjectData) {
  const parsed = parseJson(rawProjectData);

  if (!parsed.supplied || !parsed.valid || !isPlainObject(parsed.value)) {
    return {
      error: "A valid Fashion Editor project_data object is required.",
    };
  }

  const projectData = {...parsed.value};
  // Never accept provenance or booking references from a client or cloned canvas.
  delete projectData.editorSourceGuard;
  delete projectData.bookingOriginal;

  if (!isPlainObject(projectData.document)) {
    return {
      error: "The editor project must contain a valid document object.",
    };
  }

  if (!Array.isArray(projectData.layers)) {
    return {
      error: "The editor project must contain a layers array.",
    };
  }

  const hasValidObjects =
    Array.isArray(projectData.objects) || isPlainObject(projectData.objects);

  if (!hasValidObjects) {
    return {
      error: "The editor project must contain an objects array or object map.",
    };
  }

  if (!validateProjectHardware(projectData)) {
    return {error: "Invalid 3D hardware or too many details on a garment."};
  }

  let serializedProject;

  try {
    serializedProject = JSON.stringify(projectData);
  } catch {
    return {
      error: "The editor project contains data that cannot be serialized.",
    };
  }

  const projectBytes = Buffer.byteLength(serializedProject, "utf8");

  if (projectBytes > EDITOR_PROJECT_MAX_BYTES) {
    return {
      error: "The editor project exceeds the 25 MB storage limit.",
    };
  }

  const requestedSchemaVersion = Number(
    projectData.schemaVersion ?? projectData.document?.schemaVersion ?? 2,
  );

  const schemaVersion =
    Number.isInteger(requestedSchemaVersion) &&
    requestedSchemaVersion > 0 &&
    requestedSchemaVersion <= EDITOR_PROJECT_SCHEMA_MAX
      ? requestedSchemaVersion
      : 2;

  const title = cleanText(projectData.document?.name, MAX_TITLE_LENGTH);

  return {
    projectData,
    serializedProject,
    schemaVersion,
    title,
  };
}

async function rollbackQuietly(client) {
  try {
    await client.query("ROLLBACK");
  } catch (rollbackError) {
    console.error("Creator transaction rollback failed:", rollbackError);
  }
}

/*=========================================================
Showcase -> Fashion Editor Helpers
=========================================================*/

function createEditorEntityId(prefix) {
  const suffix =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : crypto.randomBytes(16).toString("hex");

  return `${prefix}-${suffix}`;
}

function normalizeEditorImageUrl(value) {
  const source = cleanText(value, 2048);

  if (!source) {
    return "";
  }

  try {
    const parsed = new URL(source);

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }

    return parsed.toString();
  } catch {
    return "";
  }
}

function inferEditorImageMimeType(url) {
  const normalized = String(url || "")
    .toLowerCase()
    .split("?")[0]
    .split("#")[0];

  if (normalized.endsWith(".jpg") || normalized.endsWith(".jpeg")) {
    return "image/jpeg";
  }

  if (normalized.endsWith(".webp")) {
    return "image/webp";
  }

  if (normalized.endsWith(".svg")) {
    return "image/svg+xml";
  }

  return "image/png";
}

/*
Creates a valid schema-v2 Fashion Editor project from a
public Showcase preview.

The preview remains an IMAGE object.

Important:
- The Showcase design itself is never modified.
- The source URL comes from the database, never the request body.
- Remote image URLs are stored directly in the project object.
- The Fashion Editor image renderer resolves the actual natural
  dimensions when the image loads.
- A design without an image still receives a valid blank
  Fashion Editor project.
*/
function createShowcaseImageEditorProject({
  title,
  previewUrl,
  sourceDesignId,
}) {
  const timestamp = new Date().toISOString();

  const safeTitle = cleanText(title, MAX_TITLE_LENGTH) || "Showcase Design";

  const safePreviewUrl = normalizeEditorImageUrl(previewUrl);

  const documentId = createEditorEntityId("document");
  const layerId = createEditorEntityId("layer");
  const imageId = safePreviewUrl ? createEditorEntityId("image") : null;

  /*
   * Matches the current Fashion Editor default document.
   */
  const documentWidth = 1200;
  const documentHeight = 1600;

  /*
   * Keep a comfortable margin around the imported image.
   *
   * The image renderer uses contain/preserveAspectRatio, so the
   * real image aspect ratio is preserved once the image loads.
   */
  const imageX = 120;
  const imageY = 160;
  const imageWidth = 960;
  const imageHeight = 1280;

  const objectIds = imageId ? [imageId] : [];
  const objects = {};

  if (imageId) {
    const mimeType = inferEditorImageMimeType(safePreviewUrl);

    objects[imageId] = {
      id: imageId,
      type: "image",
      objectKind: "image",
      name: safeTitle,
      layerId,
      visible: true,
      locked: false,
      selectable: true,
      transient: false,
      x: imageX,
      y: imageY,
      width: imageWidth,
      height: imageHeight,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      skewX: 0,
      skewY: 0,
      offsetX: 0,
      offsetY: 0,
      opacity: 1,

      /*
       * The current image renderer accepts these source aliases.
       *
       * Although the field is historically named dataUrl, the
       * renderer resolves the source as a string and can load a
       * remote http/https image.
       */
      src: safePreviewUrl,
      source: safePreviewUrl,
      dataUrl: safePreviewUrl,
      imageSource: safePreviewUrl,
      assetId: null,
      fileName: `showcase-${sourceDesignId || "design"}`,
      mimeType,
      fileSize: 0,

      /*
       * Initial frame values. The renderer uses the browser-loaded
       * image's actual natural dimensions when available.
       */
      naturalWidth: imageWidth,
      naturalHeight: imageHeight,
      aspectRatio: imageWidth / imageHeight,
      preserveAspectRatio: true,
      imageSmoothingEnabled: true,
      fit: "contain",
      imageFit: "contain",
      objectFit: "contain",
      crop: null,

      style: {
        opacity: 1,
        preserveAspectRatio: true,
        imageSmoothingEnabled: true,
        cornerRadius: 0,
        fit: "contain",
        imageFit: "contain",
        objectFit: "contain",
      },

      geometry: {
        x: imageX,
        y: imageY,
        width: imageWidth,
        height: imageHeight,
        left: imageX,
        top: imageY,
        right: imageX + imageWidth,
        bottom: imageY + imageHeight,
        center: {
          x: imageX + imageWidth / 2,
          y: imageY + imageHeight / 2,
        },
        aspectRatio: imageWidth / imageHeight,
        boundingBox: {
          x: imageX,
          y: imageY,
          width: imageWidth,
          height: imageHeight,
          minX: imageX,
          minY: imageY,
          maxX: imageX + imageWidth,
          maxY: imageY + imageHeight,
        },
      },

      metadata: {
        tool: "image",
        objectKind: "image",
        pointerType: "programmatic",
        transient: false,
        createdWith: "ShowcaseImport",
        sourceDesignId: sourceDesignId || null,
        originalFileName: null,
        originalMimeType: mimeType,
        originalWidth: imageWidth,
        originalHeight: imageHeight,
        importedAt: timestamp,
      },

      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  return {
    schemaVersion: 2,

    document: {
      id: documentId,
      name: safeTitle,
      width: documentWidth,
      height: documentHeight,
      background: "#ffffff",
      unit: "px",
      dpi: 144,
      schemaVersion: 2,
      createdAt: timestamp,
      updatedAt: timestamp,
    },

    layers: [
      {
        id: layerId,
        name: safePreviewUrl ? "Showcase Design" : "Layer 1",
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: "source-over",
        objectIds,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],

    objects,
    activeLayerId: layerId,

    symmetry: {
      enabled: false,
      mode: "vertical",
      axisX: documentWidth / 2,
      axisY: documentHeight / 2,
      showGuide: true,
      guideColor: "#8b5cf6",
      guideOpacity: 0.85,
      guideWidth: 1,
      guideDash: [10, 8],
      snapToAxis: false,
      mirrorPencil: true,
      mirrorBrush: true,
      mirrorLine: true,
      mirrorShape: true,
      mirrorEraser: false,
      linkedMirrors: false,
    },

    exportedAt: timestamp,
  };
}

/*=========================================================
Multiple Showcase Images -> One Fashion Editor Canvas

Every image becomes its own editable image object and layer.
The ordered image sources are database-authorized, never client URLs.
=========================================================*/
function createShowcaseMultiImageEditorProject({
  title,
  images,
  sourceDesignId,
}) {
  if (!Array.isArray(images) || images.length < 2 || images.length > 6) {
    throw new Error("A multi-image project requires 2 to 6 images.");
  }

  const safeTitle = cleanText(title, MAX_TITLE_LENGTH) || "Showcase Gallery";
  const timestamp = new Date().toISOString();
  const documentWidth = 1200;
  const margin = 60;
  const gutter = 40;
  const columns = 2;
  const rows = Math.ceil(images.length / columns);
  const imageWidth = (documentWidth - margin * 2 - gutter) / columns;
  const imageHeight = 650;
  const documentHeight = margin * 2 + rows * imageHeight + (rows - 1) * gutter;

  // Start from the established schema-v2 document, including symmetry options.
  const project = createShowcaseImageEditorProject({
    title: safeTitle,
    previewUrl: null,
    sourceDesignId,
  });
  project.document.name = safeTitle;
  project.document.width = documentWidth;
  project.document.height = documentHeight;
  project.document.updatedAt = timestamp;
  project.layers = [];
  project.objects = {};
  project.symmetry.axisX = documentWidth / 2;
  project.symmetry.axisY = documentHeight / 2;
  project.exportedAt = timestamp;

  images.forEach((image, index) => {
    const sourceImageId = cleanText(image?.id, 100);
    const url = normalizeEditorImageUrl(image?.image_url);
    if (!isUuid(sourceImageId) || !url) {
      throw new Error("The selected Showcase image is invalid.");
    }

    const imageTitle = `Showcase Image ${index + 1}`;
    const single = createShowcaseImageEditorProject({
      title: imageTitle,
      previewUrl: url,
      sourceDesignId,
    });
    const layer = single.layers[0];
    const objectId = layer?.objectIds?.[0];
    const object = objectId ? single.objects[objectId] : null;
    if (!layer || !object) {
      throw new Error(
        "A selected Showcase image could not be added to the canvas.",
      );
    }

    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = margin + column * (imageWidth + gutter);
    const y = margin + row * (imageHeight + gutter);

    layer.name = imageTitle;
    layer.objectIds = [objectId];
    layer.updatedAt = timestamp;
    object.name = imageTitle;
    object.x = x;
    object.y = y;
    object.width = imageWidth;
    object.height = imageHeight;
    object.naturalWidth = imageWidth;
    object.naturalHeight = imageHeight;
    object.aspectRatio = imageWidth / imageHeight;
    object.fileName = `showcase-${sourceDesignId || "design"}-${sourceImageId}`;
    object.geometry = {
      ...object.geometry,
      x,
      y,
      width: imageWidth,
      height: imageHeight,
      left: x,
      top: y,
      right: x + imageWidth,
      bottom: y + imageHeight,
      center: {
        x: x + imageWidth / 2,
        y: y + imageHeight / 2,
      },
      aspectRatio: imageWidth / imageHeight,
      boundingBox: {
        x,
        y,
        width: imageWidth,
        height: imageHeight,
        minX: x,
        minY: y,
        maxX: x + imageWidth,
        maxY: y + imageHeight,
      },
    };
    object.metadata = {
      ...object.metadata,
      sourceDesignId: sourceDesignId || null,
      sourceImageId,
      originalWidth: imageWidth,
      originalHeight: imageHeight,
      importedAt: timestamp,
    };
    object.updatedAt = timestamp;
    project.layers.push(layer);
    project.objects[objectId] = object;
  });

  // Each layer/object is individually editable; no objects overlap initially.
  project.activeLayerId = project.layers[0].id;
  return project;
}

/*=========================================================
Tags
=========================================================*/

function parseTags(rawTags) {
  const parsed = parseJson(rawTags);

  if (!parsed.supplied) {
    return {
      valid: true,
      tags: [],
    };
  }

  if (!parsed.valid || !Array.isArray(parsed.value)) {
    return {
      valid: false,
      tags: [],
    };
  }

  const result = [];
  const seen = new Set();

  for (const rawTag of parsed.value) {
    const tag = normalizeTag(rawTag);

    if (!tag || seen.has(tag)) {
      continue;
    }

    seen.add(tag);
    result.push(tag);

    if (result.length >= MAX_TAGS) {
      break;
    }
  }

  return {
    valid: true,
    tags: result,
  };
}

/*=========================================================
Showcase Term IDs
=========================================================*/

function parseShowcaseTermIds(rawValue) {
  const parsed = parseJson(rawValue);

  if (!parsed.supplied || !parsed.valid || !Array.isArray(parsed.value)) {
    return {
      valid: false,
      ids: [],
    };
  }

  const ids = [];
  const seen = new Set();

  for (const rawId of parsed.value) {
    const id = cleanText(rawId, 100);

    if (!id || !isUuid(id)) {
      return {
        valid: false,
        ids: [],
      };
    }

    if (seen.has(id)) {
      continue;
    }

    seen.add(id);
    ids.push(id);

    if (ids.length > MAX_SHOWCASE_TERMS) {
      return {
        valid: false,
        ids: [],
      };
    }
  }

  return {
    valid: true,
    ids,
  };
}

/*=========================================================
Canvas State
=========================================================*/

function parseCanvasState(rawCanvasState) {
  const parsed = parseJson(rawCanvasState);

  if (!parsed.supplied) {
    return {
      valid: true,
      value: [],
    };
  }

  if (!parsed.valid) {
    return {
      valid: false,
      value: [],
    };
  }

  const value = parsed.value;

  if (Array.isArray(value)) {
    return {
      valid: true,
      value,
    };
  }

  if (value && typeof value === "object") {
    return {
      valid: true,
      value,
    };
  }

  return {
    valid: false,
    value: [],
  };
}

/*=========================================================
Slug
=========================================================*/

function makeSlug(title) {
  const base = cleanText(title, MAX_TITLE_LENGTH)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  const suffix = crypto.randomBytes(4).toString("hex");

  return `${base || "creator-studio"}-${suffix}`;
}

/*=========================================================
Internal Asset Code
=========================================================*/

function createInternalAssetCode() {
  return `CRT-STU-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

/*=========================================================
Public Discovery Term Shape
=========================================================*/

function serializeDiscoveryTerm(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    search_term: row.search_term,
    emoji: row.emoji || null,
    description: row.description || null,
    sort_order: row.sort_order,
  };
}

/*=========================================================
GET CREATOR STUDIO CATEGORIES

GET
/api/v1/creators/studio/categories
=========================================================*/

exports.getCreatorStudioCategories = async (req, res) => {
  try {
    const result = await db.query(`
      SELECT
        id,
        name,
        slug,
        description,
        sort_order

      FROM design_categories

      WHERE is_active = TRUE

      ORDER BY
        sort_order ASC,
        name ASC
    `);

    return res.status(200).json({
      status: "success",
      count: result.rows.length,

      data: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description || null,
        sort_order: row.sort_order,
      })),
    });
  } catch (error) {
    console.error("Creator Studio categories fetch failed:", error);

    return sendError(
      res,
      500,
      "Creator Studio categories could not be loaded.",
      "CREATOR_STUDIO_CATEGORIES_FAILED",
    );
  }
};

/*=========================================================
GET CREATOR FASHION EDITOR PROJECTS

GET
/api/v1/creators/editor-projects
=========================================================*/

exports.deleteSavedProject = async (req, res) => {
  const owner = getAuthenticatedCreatorId(req);
  if (!owner || normalizeToken(req.user.role) !== "creator") return res.sendStatus(403);
  const { projectId, assetId } = req.params;
  try {
    const result = projectId
      ? await db.query("DELETE FROM editor_projects WHERE owner_id=$1 AND id=$2 AND version=$3",
          [owner, projectId, req.query.version])
      : await db.query("DELETE FROM designs WHERE owner_id=$1 AND id=$2 AND source_type='upload'",
          [owner, assetId]);
    if (!result.rowCount) return res.status(409).json({ message: "This item changed or is unavailable. Refresh your projects." });
    return res.sendStatus(204);
  } catch (err) {
    if (err.code === "23503") return res.status(409).json({ message: "This design is linked to a booking or order and cannot be deleted." });
    if (["22P02", "22003"].includes(err.code)) return res.sendStatus(400);
    throw err;
  }
};

exports.getMyEditorProjects = async (req, res) => {
  const creatorId = getAuthenticatedCreatorId(req);

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can access Creator Fashion Editor projects.",
      "CREATOR_REQUIRED",
    );
  }

  try {
    const result = await db.query(
      `
        SELECT
          id,
          owner_id,
          title,
          schema_version,
          COALESCE(NULLIF(project_data->>'thumbnail',''), NULLIF(project_data->>'bookingPreview',''), preview_url) AS thumbnail,
          preview_url,
          source_project_id,
          version,
          created_at,
          updated_at

        FROM editor_projects

        WHERE owner_id = $1

        ORDER BY updated_at DESC
      `,
      [creatorId],
    );

    return res.status(200).json({
      status: "success",
      results: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    console.error("Creator editor project list failed:", error);

    return sendError(
      res,
      500,
      "Creator Fashion Editor projects could not be loaded.",
      "CREATOR_EDITOR_PROJECTS_LOAD_FAILED",
    );
  }
};

/*=========================================================
CREATE CREATOR FASHION EDITOR PROJECT

POST
/api/v1/creators/editor-projects
=========================================================*/

exports.createEditorProject = async (req, res) => {
  const creatorId = getAuthenticatedCreatorId(req);

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can create Creator Fashion Editor projects.",
      "CREATOR_REQUIRED",
    );
  }

  const projectValidation = validateEditorProjectPayload(
    req.body?.project_data,
  );

  if (projectValidation.error) {
    return sendError(
      res,
      400,
      projectValidation.error,
      "INVALID_EDITOR_PROJECT",
    );
  }

  const title = cleanText(
    req.body?.title || projectValidation.title || "Untitled Fashion Design",
    MAX_TITLE_LENGTH,
  );

  if (!title) {
    return sendError(
      res,
      400,
      "A project title is required.",
      "EDITOR_PROJECT_TITLE_REQUIRED",
    );
  }

  const saveKey = req.body?.client_save_id;
  if (saveKey !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(saveKey)) {
    return sendError(res, 400, "Invalid save request ID.");
  }
  let client;
  try {
    if (saveKey) {
      client = await db.connect();
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [creatorId + ":" + saveKey]);
      const existing = await client.query("SELECT * FROM editor_projects WHERE owner_id=$1 AND project_data->>'cloudSaveKey'=$2 LIMIT 1", [creatorId, saveKey]);
      if (existing.rows.length) {
        await client.query("COMMIT");
        return res.status(200).json({ status: "success", reused: true, data: existing.rows[0] });
      }
      projectValidation.serializedProject = JSON.stringify({ ...projectValidation.projectData, cloudSaveKey: saveKey });
    }
    const result = await (client || db).query(
      `
        INSERT INTO editor_projects (
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          version,
          created_at,
          updated_at
        )

        VALUES (
          $1,
          $2,
          $3::jsonb,
          $4,
          NULL,
          NULL,
          1,
          NOW(),
          NOW()
        )

        RETURNING
          id,
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          version,
          created_at,
          updated_at
      `,
      [
        creatorId,
        title,
        projectValidation.serializedProject,
        projectValidation.schemaVersion,
      ],
    );

    if (client) await client.query("COMMIT");
    return res.status(201).json({
      status: "success",
      message: "Creator Fashion Editor project created successfully.",
      data: result.rows[0],
    });
  } catch (error) {
    if (client) await rollbackQuietly(client);
    console.error("Creator editor project creation failed:", error);

    return sendError(
      res,
      500,
      "The Creator Fashion Editor project could not be created.",
      "CREATOR_EDITOR_PROJECT_CREATE_FAILED",
    );
  } finally {
    client?.release();
  }
};

/*=========================================================
GET OWNED CREATOR FASHION EDITOR PROJECT

GET
/api/v1/creators/editor-projects/:projectId
=========================================================*/

exports.getEditorProject = async (req, res) => {
  const creatorId = getAuthenticatedCreatorId(req);
  const projectId = cleanText(req.params?.projectId, 100);

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can access Creator Fashion Editor projects.",
      "CREATOR_REQUIRED",
    );
  }

  if (!isPositiveBigIntId(projectId)) {
    return sendError(
      res,
      400,
      "A valid editor project ID is required.",
      "INVALID_EDITOR_PROJECT_ID",
    );
  }

  try {
    const result = await db.query(
      `
        SELECT
          id,
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          source_design_id, source_image_id, source_image_ids,
          version,
          created_at,
          updated_at

        FROM editor_projects

        WHERE id = $1
          AND owner_id = $2

        LIMIT 1
      `,
      [projectId, creatorId],
    );

    if (result.rows.length === 0) {
      return sendError(
        res,
        404,
        "Creator Fashion Editor project not found.",
        "EDITOR_PROJECT_NOT_FOUND",
      );
    }

    const original=await editorOriginal(db,result.rows[0]);
    return res.status(200).json({
      status: "success",
      data: {...result.rows[0],original},
    });
  } catch (error) {
    console.error("Creator editor project retrieval failed:", error);

    return sendError(
      res,
      500,
      "The Creator Fashion Editor project could not be loaded.",
      "CREATOR_EDITOR_PROJECT_LOAD_FAILED",
    );
  }
};

/*=========================================================
UPDATE OWNED CREATOR FASHION EDITOR PROJECT

PUT
/api/v1/creators/editor-projects/:projectId
=========================================================*/

exports.updateEditorProject = async (req, res) => {
  const creatorId = getAuthenticatedCreatorId(req);
  const projectId = cleanText(req.params?.projectId, 100);

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can update Creator Fashion Editor projects.",
      "CREATOR_REQUIRED",
    );
  }

  if (!isPositiveBigIntId(projectId)) {
    return sendError(
      res,
      400,
      "A valid editor project ID is required.",
      "INVALID_EDITOR_PROJECT_ID",
    );
  }

  let client;
  let transactionActive = false;

  try {
    client = await db.connect();

    await client.query("BEGIN");
    transactionActive = true;

    const existingResult = await client.query(
      `
        SELECT
          id,
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id, source_design_id, source_image_id, source_image_ids,
          version,
          created_at,
          updated_at

        FROM editor_projects

        WHERE id = $1
          AND owner_id = $2

        LIMIT 1

        FOR UPDATE
      `,
      [projectId, creatorId],
    );

    if (existingResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionActive = false;

      return sendError(
        res,
        404,
        "Creator Fashion Editor project not found.",
        "EDITOR_PROJECT_NOT_FOUND",
      );
    }

    const existingProject = existingResult.rows[0];

    const expectedVersionValue =
      req.body?.expected_version ?? req.body?.version;

    if (
      expectedVersionValue !== undefined &&
      expectedVersionValue !== null &&
      String(expectedVersionValue).trim() !== ""
    ) {
      const expectedVersion = Number(expectedVersionValue);

      if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
        await client.query("ROLLBACK");
        transactionActive = false;

        return sendError(
          res,
          400,
          "expected_version must be a positive integer.",
          "INVALID_EDITOR_PROJECT_VERSION",
        );
      }

      if (expectedVersion !== Number(existingProject.version)) {
        await client.query("ROLLBACK");
        transactionActive = false;

        return res.status(409).json({
          status: "error",
          code: "EDITOR_PROJECT_VERSION_CONFLICT",
          message:
            "This project has changed since it was opened. Reload the latest version before saving again.",
          details: {
            current_version: Number(existingProject.version),
          },
        });
      }
    }

    let nextProjectData = existingProject.project_data;
    let nextSchemaVersion = Number(existingProject.schema_version) || 2;

    if (req.body?.project_data !== undefined) {
      const projectValidation = validateEditorProjectPayload(
        req.body.project_data,
      );

      if (projectValidation.error) {
        await client.query("ROLLBACK");
        transactionActive = false;

        return sendError(
          res,
          400,
          projectValidation.error,
          "INVALID_EDITOR_PROJECT",
        );
      }

      nextProjectData = projectValidation.projectData;
      const guard=existingProject.project_data?.editorSourceGuard;
      if(guard)nextProjectData.editorSourceGuard=guard;
      else if(existingProject.source_design_id || existingProject.source_image_id || existingProject.source_image_ids){
        const original=await editorOriginal(client,existingProject);
        if(original?.designerId)nextProjectData.editorSourceGuard={
          designId:original.designId,designerId:original.designerId,
        };
      }
      if (existingProject.project_data?.cloudSaveKey) {
        nextProjectData = { ...nextProjectData, cloudSaveKey: existingProject.project_data.cloudSaveKey };
      }
      nextSchemaVersion = projectValidation.schemaVersion;
    }

    const nextTitle = cleanText(
      req.body?.title ??
        nextProjectData?.document?.name ??
        existingProject.title,
      MAX_TITLE_LENGTH,
    );

    if (!nextTitle) {
      await client.query("ROLLBACK");
      transactionActive = false;

      return sendError(
        res,
        400,
        "A project title is required.",
        "EDITOR_PROJECT_TITLE_REQUIRED",
      );
    }

    const updateResult = await client.query(
      `
        UPDATE editor_projects

        SET
          title = $1,
          project_data = $2::jsonb,
          schema_version = $3,
          version = version + 1,
          updated_at = NOW()

        WHERE id = $4
          AND owner_id = $5

        RETURNING
          id,
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          version,
          created_at,
          updated_at
      `,
      [
        nextTitle,
        JSON.stringify(nextProjectData),
        nextSchemaVersion,
        projectId,
        creatorId,
      ],
    );

    await client.query("COMMIT");
    transactionActive = false;

    return res.status(200).json({
      status: "success",
      message: "Creator Fashion Editor project saved successfully.",
      data: updateResult.rows[0],
    });
  } catch (error) {
    if (client && transactionActive) {
      await rollbackQuietly(client);
      transactionActive = false;
    }

    console.error("Creator editor project update failed:", error);

    return sendError(
      res,
      500,
      "The Creator Fashion Editor project could not be saved.",
      "CREATOR_EDITOR_PROJECT_UPDATE_FAILED",
    );
  } finally {
    if (client) {
      client.release();
    }
  }
};

/*=========================================================
  Creator Studio Gallery Cloudinary Cleanup
=========================================================*/
const MAX_CREATOR_GALLERY_IMAGES = 6;
const CREATOR_GALLERY_IMAGE_BYTES = 5 * 1024 * 1024;
const CREATOR_GALLERY_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

async function cleanupCreatorGalleryCloudinaryFiles(files) {
  if (!Array.isArray(files) || files.length === 0) return;
  const identifiers = [
    ...new Set(
      files
        .map((file) => file?.filename)
        .filter(
          (value) =>
            typeof value === "string" &&
            value.startsWith("designbyyou_previews/"),
        ),
    ),
  ];

  const results = await Promise.allSettled(
    identifiers.map((publicId) =>
      cloudinary.uploader.destroy(publicId, {
        resource_type: "image",
        invalidate: true,
      }),
    ),
  );
  results.forEach((result, index) => {
    if (result.status === "rejected" || result.value?.result === "error") {
      console.error("Creator gallery Cloudinary cleanup failed", {
        publicId: identifiers[index],
        reason:
          result.status === "rejected"
            ? result.reason?.message
            : result.value?.result,
      });
    }
  });
}

function validateCreatorGalleryFiles(files, rawCoverIndex) {
  if (!Array.isArray(files) || files.length > MAX_CREATOR_GALLERY_IMAGES) {
    return { error: "A creation supports no more than six images." };
  }
  const ids = new Set();
  for (const file of files) {
    const size = Number(file?.size);
    const mime = String(file?.mimetype || "").toLowerCase();
    const url = String(file?.path || "");
    const publicId = String(file?.filename || "");
    if (
      !CREATOR_GALLERY_MIME.has(mime) ||
      !Number.isFinite(size) ||
      size <= 0 ||
      size > CREATOR_GALLERY_IMAGE_BYTES ||
      !url.startsWith("https://") ||
      url.length > 2048 ||
      !publicId.startsWith("designbyyou_previews/") ||
      publicId.length > 1024 ||
      ids.has(publicId)
    ) {
      return { error: "One or more gallery images are invalid." };
    }
    ids.add(publicId);
  }
  let coverIndex = 0;
  if (
    rawCoverIndex !== undefined &&
    rawCoverIndex !== null &&
    rawCoverIndex !== ""
  ) {
    const raw = String(rawCoverIndex);
    if (!/^(0|[1-5])$/.test(raw) || Number(raw) >= files.length) {
      return {
        error:
          "cover_image_index must refer to a selected image, starting at zero.",
      };
    }
    coverIndex = Number(raw);
  }
  // Preview selection is independent of the gallery's display order.
  return { files, coverIndex };
}

/*=========================================================
UPLOAD CREATOR STUDIO ASSET / SHARE FASHION EDITOR PROJECT

POST
/api/v1/creators/studio/upload

POST
/api/v1/creators/editor-projects/:projectId/share

Multipart:

preview
title
description
style_category        compatibility only
format
category_id
showcase_term_ids
tags
canvas_state          manual upload compatibility
allow_remix           Fashion Editor share only

Manual Creator Studio upload:

source_type        = upload
editor_project_id  = NULL
is_editable        = FALSE
allow_remix        = FALSE
original_design_id = NULL

Fashion Editor Showcase share:

source_type        = fashion_editor
editor_project_id  = owned editor project
is_editable        = TRUE
allow_remix        = Creator choice

For Fashion Editor shares, the authoritative editable
canvas state is loaded from editor_projects.project_data.
The browser cannot publish another Creator's project.
=========================================================*/

exports.uploadCreatorStudioAsset = async (req, res) => {
  // This mode can only be enabled by the dedicated Creator Studio route.
  const galleryMode = req.creatorGalleryUpload === true;
  const uploadedCloudinaryFiles =
    galleryMode && Array.isArray(req.files) ? [...req.files] : [];
  let galleryDatabaseCommitted = false;
  let galleryImages = [];
  let galleryFiles = [];
  try {
    const creatorId = getAuthenticatedCreatorId(req);

    const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;
    const MAX_CANVAS_STATE_BYTES = 2 * 1024 * 1024;

    const ALLOWED_PREVIEW_TYPES = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);

    /*
     * These are the only multipart/text fields
     * accepted by this endpoint.
     *
     * Clients may send:
     *
     * visibility = "private" | "public"
     *
     * Clients may NOT directly control:
     *
     * is_public
     * is_published
     */
    const ALLOWED_BODY_FIELDS = new Set([
      "title",
      "description",
      "format",
      "product_type",
      "category_id",
      "clothing_details",
      "style_category",
      "showcase_term_ids",
      "tags",
      "canvas_state",
      "editor_project_id",
      "allow_remix",
      "visibility",
      "preview",
      ...(galleryMode ? ["cover_image_index"] : []),
    ]);

    const body = req.body || {};

    /*=====================================================
    Field Presence Helper

    This is important for Fashion Editor re-share.

    Omitted field:
      preserve existing value

    Explicit field:
      update / clear existing value
  =====================================================*/

    const hasBodyField = (fieldName) =>
      Object.prototype.hasOwnProperty.call(body, fieldName);

    /*=====================================================
    Preview Helpers
  =====================================================*/

    const getPreviewFile = () => {
      if (req.file) {
        return req.file;
      }

      if (Array.isArray(req.files)) {
        return req.files[0] || null;
      }

      if (req.files && Array.isArray(req.files.preview)) {
        return req.files.preview[0] || null;
      }

      return null;
    };

    const matchesImageSignature = (buffer, mimeType) => {
      /*
       * CloudinaryStorage normally does not expose
       * an in-memory file buffer.
       *
       * upload.js / Cloudinary handle image validation
       * in that case.
       */
      if (!Buffer.isBuffer(buffer)) {
        return true;
      }

      if (buffer.length < 12) {
        return false;
      }

      if (mimeType === "image/jpeg") {
        return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      }

      if (mimeType === "image/png") {
        return (
          buffer[0] === 0x89 &&
          buffer[1] === 0x50 &&
          buffer[2] === 0x4e &&
          buffer[3] === 0x47 &&
          buffer[4] === 0x0d &&
          buffer[5] === 0x0a &&
          buffer[6] === 0x1a &&
          buffer[7] === 0x0a
        );
      }

      if (mimeType === "image/webp") {
        return (
          buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
          buffer.subarray(8, 12).toString("ascii") === "WEBP"
        );
      }

      return false;
    };

    const getJsonByteLength = (value) => {
      if (value === undefined || value === null || value === "") {
        return 0;
      }

      try {
        const serialized =
          typeof value === "string" ? value : JSON.stringify(value);

        return Buffer.byteLength(serialized, "utf8");
      } catch {
        return Number.POSITIVE_INFINITY;
      }
    };

    /*=====================================================
    Format Mapping
  =====================================================*/

    const PRODUCT_TYPE_TO_FORMAT = Object.freeze({
      sketch: "sketch",

      tech_pack: "tech_pack",

      "3d_model": "3d_garment",
    });

    const FORMAT_TO_PRODUCT_TYPE = Object.freeze({
      sketch: "sketch",

      tech_pack: "tech_pack",

      "3d_garment": "3d_model",
    });

    /*=====================================================
    Internal / User Tag Helpers
  =====================================================*/

    const getUserTagsFromStoredTags = (storedTags) => {
      if (!Array.isArray(storedTags)) {
        return [];
      }

      const result = [];
      const seen = new Set();

      for (const rawTag of storedTags) {
        const tag = normalizeTag(rawTag);

        if (!tag) {
          continue;
        }

        /*
         * Hide server-controlled implementation tags
         * from the Creator-facing response.
         */
        if (
          tag === "creator-studio" ||
          tag === "fashion-editor" ||
          tag.startsWith("format-")
        ) {
          continue;
        }

        if (seen.has(tag)) {
          continue;
        }

        seen.add(tag);

        result.push(tag);

        if (result.length >= MAX_TAGS) {
          break;
        }
      }

      return result;
    };

    const buildStoredTags = ({
      userTags,
      creatorFormat,
      fashionEditorShare,
    }) => {
      const storedTags = [];

      const seen = new Set();

      const pushTag = (rawTag) => {
        const tag = normalizeTag(rawTag);

        if (!tag || seen.has(tag) || storedTags.length >= MAX_TAGS) {
          return;
        }

        seen.add(tag);

        storedTags.push(tag);
      };

      /*
       * Server-controlled tag.
       */
      pushTag("creator-studio");

      /*
       * Keep format tag synchronized with
       * the effective product_type.
       */
      if (creatorFormat) {
        pushTag(`format-${creatorFormat}`);
      }

      /*
       * Fashion Editor server-controlled tag.
       */
      if (fashionEditorShare) {
        pushTag("fashion-editor");
      }

      for (const tag of userTags || []) {
        pushTag(tag);
      }

      return storedTags;
    };

    /*=====================================================
    Authentication Defense
  =====================================================*/

    if (!creatorId) {
      return sendError(
        res,
        401,
        "Authentication is required.",
        "AUTHENTICATION_REQUIRED",
      );
    }

    /*
     * authorize("creator") also exists at route level.
     *
     * This remains defense-in-depth.
     */
    if (normalizeToken(req?.user?.role) !== "creator") {
      return sendError(
        res,
        403,
        "Only Creator accounts can save Creator Studio assets.",
        "CREATOR_REQUIRED",
      );
    }

    /*=====================================================
    Validate Gallery Before Any Database Write
  =====================================================*/
    if (galleryMode) {
      const galleryValidation = validateCreatorGalleryFiles(
        uploadedCloudinaryFiles,
        body.cover_image_index,
      );
      if (galleryValidation.error) {
        return sendError(
          res,
          400,
          galleryValidation.error,
          "INVALID_CREATOR_GALLERY",
        );
      }
      galleryFiles = galleryValidation.files;
      // The existing save handler uses req.file as its cover preview.
      req.file = galleryFiles[galleryValidation.coverIndex] || null;
      // Never allow manual Studio uploads to masquerade as an editor share.
      if (Object.prototype.hasOwnProperty.call(body, "editor_project_id")) {
        return sendError(
          res,
          400,
          "A manual gallery cannot specify an editor project.",
          "INVALID_GALLERY_SOURCE",
        );
      }
    }

    /*=====================================================
    Reject Unexpected Body Fields
  =====================================================*/

    for (const fieldName of Object.keys(body)) {
      if (!ALLOWED_BODY_FIELDS.has(fieldName)) {
        return sendError(
          res,
          400,
          `Unsupported Creator Studio field: ${fieldName}.`,
          "UNSUPPORTED_STUDIO_FIELD",
        );
      }
    }

    /*=====================================================
    Fashion Editor Source
  =====================================================*/

    const editorProjectId = cleanText(
      req.params?.projectId || body.editor_project_id,
      100,
    );

    const isFashionEditorShare = Boolean(editorProjectId);

    if (isFashionEditorShare && !isPositiveBigIntId(editorProjectId)) {
      return sendError(
        res,
        400,
        "A valid Fashion Editor project ID is required.",
        "INVALID_EDITOR_PROJECT_ID",
      );
    }

    /*=====================================================
    Visibility Intent

    IMPORTANT:

    We DO NOT calculate the final default here.

    Why?

    For an existing Fashion Editor publication:

      omitted visibility
      → preserve existing visibility

    For a new Fashion Editor publication:

      omitted visibility
      → public

    For a new manual Studio upload:

      omitted visibility
      → private
  =====================================================*/

    const hasVisibilityField = hasBodyField("visibility");

    let requestedVisibility = null;

    if (hasVisibilityField) {
      if (typeof body.visibility !== "string") {
        return sendError(
          res,
          400,
          "Visibility must be private or public.",
          "INVALID_VISIBILITY",
        );
      }

      requestedVisibility = normalizeToken(body.visibility);

      if (!new Set(["private", "public"]).has(requestedVisibility)) {
        return sendError(
          res,
          400,
          "Visibility must be private or public.",
          "INVALID_VISIBILITY",
        );
      }
    }

    /*=====================================================
    Remix Intent

    Omitted on existing Fashion Editor item:
      preserve existing value

    Supplied:
      update value
  =====================================================*/

    const hasAllowRemixField = hasBodyField("allow_remix");

    /*
     * Preserve the existing endpoint's boolean parsing
     * compatibility for multipart form values.
     */
    const requestedAllowRemix = hasAllowRemixField
      ? parseBoolean(body.allow_remix, false)
      : null;

    /*=====================================================
    Optional Preview Security
  =====================================================*/

    const uploadedPreview = getPreviewFile();

    if (uploadedPreview) {
      const previewMimeType = String(
        uploadedPreview.mimetype || "",
      ).toLowerCase();

      const previewSize = Number(uploadedPreview.size || 0);

      if (!(galleryMode ? CREATOR_GALLERY_MIME : ALLOWED_PREVIEW_TYPES).has(previewMimeType)) {
        return sendError(
          res,
          400,
          "Only JPG, PNG, and WEBP preview images are supported.",
          "INVALID_PREVIEW_TYPE",
        );
      }

      if (!Number.isFinite(previewSize) || previewSize <= 0) {
        return sendError(
          res,
          400,
          "The uploaded preview image is empty or invalid.",
          "INVALID_PREVIEW_FILE",
        );
      }

      if (previewSize > MAX_PREVIEW_BYTES) {
        return sendError(
          res,
          413,
          "The preview image must be 5 MB or smaller.",
          "PREVIEW_TOO_LARGE",
        );
      }

      if (
        Buffer.isBuffer(uploadedPreview.buffer) &&
        !matchesImageSignature(uploadedPreview.buffer, previewMimeType)
      ) {
        return sendError(
          res,
          400,
          "The preview file contents do not match its declared image type.",
          "INVALID_PREVIEW_SIGNATURE",
        );
      }
    }

    const submittedPreviewUrl =
      cleanText(getUploadedPreviewUrl(req), 2048) || null;

    /*=====================================================
    Optional Title
  =====================================================*/

    const hasTitleField = hasBodyField("title");

    if (
      hasTitleField &&
      body.title !== null &&
      typeof body.title !== "string"
    ) {
      return sendError(res, 400, "Title must be text.", "INVALID_TITLE");
    }

    const rawTitle = String(body.title ?? "");

    if (rawTitle.length > MAX_TITLE_LENGTH) {
      return sendError(
        res,
        400,
        `Title must not exceed ${MAX_TITLE_LENGTH} characters.`,
        "INVALID_TITLE",
      );
    }

    const title = cleanText(rawTitle, MAX_TITLE_LENGTH) || null;

    /*=====================================================
    Optional Description
  =====================================================*/

    const hasDescriptionField = hasBodyField("description");

    if (
      hasDescriptionField &&
      body.description !== null &&
      typeof body.description !== "string"
    ) {
      return sendError(
        res,
        400,
        "Description must be text.",
        "INVALID_DESCRIPTION",
      );
    }

    const rawDescription = String(body.description ?? "");

    if (rawDescription.length > MAX_DESCRIPTION_LENGTH) {
      return sendError(
        res,
        400,
        `Description must not exceed ${MAX_DESCRIPTION_LENGTH} characters.`,
        "INVALID_DESCRIPTION",
      );
    }

    const description =
      cleanMultiline(rawDescription, MAX_DESCRIPTION_LENGTH) || null;

    /*=====================================================
    Optional General Category
  =====================================================*/

    const hasCategoryField = hasBodyField("category_id");

    if (
      hasCategoryField &&
      body.category_id !== null &&
      typeof body.category_id !== "string"
    ) {
      return sendError(
        res,
        400,
        "Creative category must be a valid identifier.",
        "INVALID_CATEGORY",
      );
    }

    const categoryId = cleanText(body.category_id, 100);

    if (categoryId && !isUuid(categoryId)) {
      return sendError(
        res,
        400,
        "The selected creative category is invalid.",
        "INVALID_CATEGORY",
      );
    }

    /*=====================================================
    Optional Showcase Discovery Terms
  =====================================================*/

    const hasShowcaseTermsField = hasBodyField("showcase_term_ids");

    const rawShowcaseTermIds = body.showcase_term_ids;

    const showcaseTermResult =
      rawShowcaseTermIds === undefined ||
      rawShowcaseTermIds === null ||
      rawShowcaseTermIds === ""
        ? {
            valid: true,
            ids: [],
          }
        : parseShowcaseTermIds(rawShowcaseTermIds);

    if (!showcaseTermResult.valid) {
      return sendError(
        res,
        400,
        "Showcase discovery selections are invalid.",
        "INVALID_SHOWCASE_TERMS",
      );
    }

    const showcaseTermIds = Array.from(
      new Set(
        Array.isArray(showcaseTermResult.ids) ? showcaseTermResult.ids : [],
      ),
    );

    if (showcaseTermIds.some((id) => !isUuid(id))) {
      return sendError(
        res,
        400,
        "One or more Showcase discovery selections are invalid.",
        "INVALID_SHOWCASE_TERMS",
      );
    }

    /*=====================================================
    Optional Creative Format
  =====================================================*/

    const hasFormatField =
      hasBodyField("format") || hasBodyField("product_type");

    const rawRequestedFormat =
      body.format !== undefined && body.format !== null
        ? body.format
        : body.product_type;

    if (
      hasFormatField &&
      rawRequestedFormat !== null &&
      typeof rawRequestedFormat !== "string"
    ) {
      return sendError(
        res,
        400,
        "Creative format must be text.",
        "INVALID_FORMAT",
      );
    }

    const requestedFormat = normalizeToken(rawRequestedFormat || "");

    const ALLOWED_CREATOR_FORMATS = new Set([
      "sketch",
      "tech_pack",
      "3d_garment",
    ]);

    if (requestedFormat && !ALLOWED_CREATOR_FORMATS.has(requestedFormat)) {
      return sendError(
        res,
        400,
        "The selected creative format is not supported.",
        "INVALID_FORMAT",
      );
    }

    const storedProductType = requestedFormat
      ? FORMAT_TO_PRODUCT_TYPE[requestedFormat]
      : null;

    if (requestedFormat && !storedProductType) {
      return sendError(
        res,
        400,
        "The selected creative format cannot be stored.",
        "INVALID_FORMAT",
      );
    }

    /*=====================================================
    Optional User Tags
  =====================================================*/

    const hasTagsField = hasBodyField("tags");

    const rawTags = body.tags;

    const parsedTags =
      rawTags === undefined || rawTags === null || rawTags === ""
        ? {
            valid: true,
            tags: [],
          }
        : parseTags(rawTags);

    if (!parsedTags.valid) {
      return sendError(
        res,
        400,
        "Tags must be supplied as a valid JSON array.",
        "INVALID_TAGS",
      );
    }

    let clothing;
    try {
      clothing = classification.clothingTags(body.clothing_details);
    } catch (error) {
      if (error instanceof classification.InvalidSelection) return sendError(res, 400, error.message);
      throw error;
    }
    /*=====================================================
    Optional Canvas State
  =====================================================*/

    const rawCanvasState = body.canvas_state;

    if (getJsonByteLength(rawCanvasState) > MAX_CANVAS_STATE_BYTES) {
      return sendError(
        res,
        413,
        "Canvas state is too large.",
        "CANVAS_STATE_TOO_LARGE",
      );
    }

    const canvasStateResult =
      rawCanvasState === undefined ||
      rawCanvasState === null ||
      rawCanvasState === ""
        ? {
            valid: true,
            value: [],
          }
        : parseCanvasState(rawCanvasState);

    if (!canvasStateResult.valid) {
      return sendError(
        res,
        400,
        "Canvas state must contain valid JSON.",
        "INVALID_CANVAS_STATE",
      );
    }

    const submittedCanvasState = canvasStateResult.value ?? [];

    /*=====================================================
    Internal Identifiers
  =====================================================*/

    const internalAssetCode = createInternalAssetCode();

    const slug = makeSlug(title || `creator-studio-${internalAssetCode}`);

    /*=====================================================
    Database Transaction
  =====================================================*/

    let client;

    let transactionActive = false;

    try {
      client = await db.connect();

      await client.query("BEGIN");

      transactionActive = true;

      /*---------------------------------------------------
      Validate Optional Category
    ---------------------------------------------------*/

      let category = null;

      if (categoryId) {
        const categoryResult = await client.query(
          `
            SELECT
              id,
              name,
              slug,
              description

            FROM design_categories

            WHERE id = $1
              AND is_active = TRUE

            LIMIT 1

            FOR SHARE
          `,
          [categoryId],
        );

        if (categoryResult.rows.length === 0) {
          await client.query("ROLLBACK");

          transactionActive = false;

          return sendError(
            res,
            400,
            "The selected category is no longer available.",
            "INVALID_CATEGORY",
          );
        }

        category = categoryResult.rows[0];
      }

      /*---------------------------------------------------
      Validate Showcase Discovery Terms
    ---------------------------------------------------*/

      let discoveryRows = [];

      if (showcaseTermIds.length > 0) {
        const discoveryResult = await client.query(
          `
            SELECT
              id,
              group_type,
              name,
              slug,
              search_term,
              emoji,
              description,
              sort_order

            FROM showcase_discovery_terms

            WHERE id = ANY($1::uuid[])
              AND is_active = TRUE

            ORDER BY
              CASE group_type
                WHEN 'style' THEN 1
                WHEN 'garment' THEN 2
                WHEN 'occasion' THEN 3
                ELSE 4
              END,
              sort_order ASC,
              name ASC

            FOR SHARE
          `,
          [showcaseTermIds],
        );

        if (discoveryResult.rows.length !== showcaseTermIds.length) {
          await client.query("ROLLBACK");

          transactionActive = false;

          return sendError(
            res,
            400,
            "One or more Showcase discovery selections are no longer available.",
            "INVALID_SHOWCASE_TERMS",
          );
        }

        discoveryRows = discoveryResult.rows;
      }

      const unsupportedDiscoveryTerms = discoveryRows.filter(
        (row) =>
          row.group_type !== "style" &&
          row.group_type !== "garment" &&
          row.group_type !== "occasion",
      );

      if (unsupportedDiscoveryTerms.length > 0) {
        await client.query("ROLLBACK");

        transactionActive = false;

        return sendError(
          res,
          400,
          "One or more Showcase discovery selections use an unsupported classification.",
          "INVALID_SHOWCASE_TERMS",
        );
      }

      const styleTerms = discoveryRows.filter(
        (row) => row.group_type === "style",
      );

      const garmentTerms = discoveryRows.filter(
        (row) => row.group_type === "garment",
      );

      const occasionTerms = discoveryRows.filter(
        (row) => row.group_type === "occasion",
      );

      if (styleTerms.length > 1) {
        await client.query("ROLLBACK");

        transactionActive = false;

        return sendError(
          res,
          400,
          "Only one Showcase style may be selected.",
          "INVALID_SHOWCASE_STYLE",
        );
      }

      if (garmentTerms.length > 1) {
        await client.query("ROLLBACK");

        transactionActive = false;

        return sendError(
          res,
          400,
          "Only one garment type may be selected.",
          "INVALID_SHOWCASE_GARMENT",
        );
      }

      const submittedStyleTerm = styleTerms[0] || null;

      /*
       * Browser style_category is NOT trusted.
       *
       * It is derived from the validated style term.
       */
      const submittedStyleCategory = submittedStyleTerm
        ? cleanText(submittedStyleTerm.name, 120) || null
        : null;

      /*---------------------------------------------------
      Resolve Fashion Editor Project
    ---------------------------------------------------*/

      let editorProject = null;

      let resolvedCanvasState = submittedCanvasState;

      let resolvedPreviewUrl = submittedPreviewUrl;

      let originalDesignId = null;

      if (isFashionEditorShare) {
        const editorProjectResult = await client.query(
          `
            SELECT
              id,
              owner_id,
              title,
              project_data,
              schema_version,
              preview_url,
              source_project_id,
              source_design_id,
              source_image_id,
              source_image_ids,
              version,
              created_at,
              updated_at

            FROM editor_projects

            WHERE id = $1
              AND owner_id = $2

            LIMIT 1

            FOR SHARE
          `,
          [editorProjectId, creatorId],
        );

        if (editorProjectResult.rows.length === 0) {
          await client.query("ROLLBACK");

          transactionActive = false;

          return sendError(
            res,
            404,
            "Creator Fashion Editor project not found.",
            "EDITOR_PROJECT_NOT_FOUND",
          );
        }

        editorProject = editorProjectResult.rows[0];

        /*
         * Fashion Editor DB project_data is authoritative.
         */
        const projectValidation = validateEditorProjectPayload(
          editorProject.project_data,
        );

        if (projectValidation.error) {
          await client.query("ROLLBACK");

          transactionActive = false;

          return sendError(
            res,
            400,
            "The Fashion Editor project cannot be shared because its editable state is invalid.",
            "INVALID_EDITOR_PROJECT",
          );
        }

        resolvedCanvasState = projectValidation.projectData;

        /*
         * Preserve project preview when no new preview
         * was supplied.
         */
        if (!resolvedPreviewUrl && editorProject.preview_url) {
          resolvedPreviewUrl =
            cleanText(editorProject.preview_url, 2048) || null;
        }

        /*-------------------------------------------------
        Showcase / Remix Lineage

        New public Showcase -> Fashion Editor projects use
        source_design_id directly.

        Older remix projects may still contain only
        source_project_id, so preserve that fallback.
      -------------------------------------------------*/

        if (editorProject.source_design_id) {
          const sourceDesignResult = await client.query(
            `
              SELECT
                id,
                original_design_id

              FROM designs

              WHERE id = $1

              LIMIT 1

              FOR SHARE
            `,
            [editorProject.source_design_id],
          );

          if (sourceDesignResult.rows.length > 0) {
            const sourceDesign = sourceDesignResult.rows[0];

            originalDesignId =
              sourceDesign.original_design_id || sourceDesign.id;
          }
        } else if (editorProject.source_image_id) {
          /*
           * A gallery-image import has source_design_id = NULL to avoid
           * the historical one-project-per-design unique index. Resolve
           * the parent design through its selected gallery image so a
           * later Share to Showcase retains the correct source lineage.
           * The image URL and private project state are not returned.
           */
          const sourceDesignResult = await client.query(
            `
              SELECT
                d.id,
                d.original_design_id

              FROM public.design_images img

              INNER JOIN designs d
                ON d.id = img.design_id

              WHERE img.id = $1::uuid

              LIMIT 1

              FOR SHARE OF img, d
            `,
            [editorProject.source_image_id],
          );

          if (sourceDesignResult.rows.length > 0) {
            const sourceDesign = sourceDesignResult.rows[0];
            originalDesignId =
              sourceDesign.original_design_id || sourceDesign.id;
          }
        } else if (
          Array.isArray(editorProject.source_image_ids) &&
          editorProject.source_image_ids.length > 1
        ) {
          /*
           * A multi-image gallery import has both single-source keys NULL.
           * Resolve lineage using a verified member of the imported gallery.
           * This remains separate from the owner's editable project state.
           */
          const sourceDesignResult = await client.query(
            `
              SELECT
                d.id,
                d.original_design_id
              FROM public.design_images img
              INNER JOIN designs d
                ON d.id = img.design_id
              WHERE img.id = ($1::uuid[])[1]
              LIMIT 1
              FOR SHARE OF img, d
            `,
            [editorProject.source_image_ids],
          );
          if (sourceDesignResult.rows.length > 0) {
            const sourceDesign = sourceDesignResult.rows[0];
            originalDesignId =
              sourceDesign.original_design_id || sourceDesign.id;
          }
        } else if (editorProject.source_project_id) {
          /*
           * Backward compatibility for projects created by
           * the older Remix / Redesign flow.
           */
          const sourceDesignResult = await client.query(
            `
              SELECT
                id,
                original_design_id

              FROM designs

              WHERE editor_project_id = $1
                AND source_type = 'fashion_editor'
                AND is_public = TRUE
                AND is_published = TRUE

              ORDER BY updated_at DESC

              LIMIT 1

              FOR SHARE
            `,
            [editorProject.source_project_id],
          );

          if (sourceDesignResult.rows.length > 0) {
            const sourceDesign = sourceDesignResult.rows[0];

            originalDesignId =
              sourceDesign.original_design_id || sourceDesign.id;
          }
        }
      }

      /*---------------------------------------------------
      Find Existing Fashion Editor Publication
    ---------------------------------------------------*/

      let existingDesign = null;

      if (isFashionEditorShare) {
        const existingDesignResult = await client.query(
          `
            SELECT
              id,
              original_design_id,
              is_public,
              tags,
              product_type,
              allow_remix

            FROM designs

            WHERE owner_id = $1
              AND editor_project_id = $2
              AND source_type = 'fashion_editor'

            ORDER BY updated_at DESC

            LIMIT 1

            FOR UPDATE
          `,
          [creatorId, editorProjectId],
        );

        existingDesign = existingDesignResult.rows[0] || null;

        if (!originalDesignId && existingDesign?.original_design_id) {
          originalDesignId = existingDesign.original_design_id;
        }
      }

      /*=====================================================
      Resolve Effective Visibility

      NEW manual upload:
        omitted -> private

      NEW Fashion Editor share:
        omitted -> public

      EXISTING Fashion Editor publication:
        omitted -> preserve existing visibility

      Explicit private/public:
        use submitted value
    =====================================================*/

      const effectiveIsPublic = requestedVisibility
        ? requestedVisibility === "public"
        : existingDesign
          ? Boolean(existingDesign.is_public)
          : isFashionEditorShare;

      /*=====================================================
      Resolve Effective Remix Permission
    =====================================================*/

      const effectiveAllowRemix = isFashionEditorShare
        ? hasAllowRemixField
          ? Boolean(requestedAllowRemix)
          : existingDesign
            ? Boolean(existingDesign.allow_remix)
            : false
        : false;

      /*=====================================================
      Resolve Effective Format

      Existing + omitted:
        preserve

      Explicit blank:
        clear to NULL

      Supplied:
        replace
    =====================================================*/

      const effectiveProductType = hasFormatField
        ? storedProductType
        : existingDesign?.product_type || null;

      const effectiveCreatorFormat = effectiveProductType
        ? PRODUCT_TYPE_TO_FORMAT[String(effectiveProductType)] || null
        : null;

      /*=====================================================
      Resolve Effective User Tags

      Existing + omitted:
        preserve existing user tags

      Explicit tag array:
        replace user tags
    =====================================================*/

      const effectiveUserTags = hasTagsField
        ? parsedTags.tags || []
        : existingDesign
          ? getUserTagsFromStoredTags(existingDesign.tags)
          : parsedTags.tags || [];

      /*
       * Rebuild internal tags so a changed format cannot
       * leave an obsolete format-* tag behind.
       */
      const effectiveStoredTags = buildStoredTags({
        userTags: effectiveUserTags,

        creatorFormat: effectiveCreatorFormat,

        fashionEditorShare: isFashionEditorShare,
      });
    for (const detail of clothing) {
      const tag = normalizeTag(detail);
      if (tag && !effectiveStoredTags.includes(tag)) effectiveStoredTags.push(tag);
    }

      /*=====================================================
      Create / Update Design
    =====================================================*/

      let designResult;

      if (existingDesign) {
        /*
         * Existing Fashion Editor publication.
         *
         * Presence booleans ensure omitted optional
         * metadata is preserved.
         *
         * Explicit empty values can still clear fields.
         */
        designResult = await client.query(
          `
            UPDATE designs

            SET
              title =
                CASE
                  WHEN $1::boolean
                    THEN $2
                  ELSE title
                END,

              description =
                CASE
                  WHEN $3::boolean
                    THEN $4
                  ELSE description
                END,

              /*
               * Fashion Editor project_data is always
               * authoritative and should update.
               */
              canvas_state =
                $5::jsonb,

              style_category =
                CASE
                  WHEN $6::boolean
                    THEN $7
                  ELSE style_category
                END,

              /*
               * Tags are rebuilt from:
               *
               * preserved/submitted user tags
               * +
               * current server-controlled tags.
               */
              tags =
                $8::text[],

              product_type =
                CASE
                  WHEN $9::boolean
                    THEN $10
                  ELSE product_type
                END,

              category_id =
                CASE
                  WHEN $11::boolean
                    THEN $12
                  ELSE category_id
                END,

              watermarked_preview_url =
                COALESCE(
                  $13,
                  watermarked_preview_url
                ),

              high_res_file_url =
                NULL,

              /*
               * Already resolved above.
               *
               * If visibility was omitted on an existing
               * publication this contains its previous
               * is_public value.
               */
              is_public =
                $14,

              /*
               * Private means owner-only visibility,
               * not an unpublished draft.
               */
              is_published =
                TRUE,

              source_type =
                'fashion_editor',

              editor_project_id =
                $15,

              is_editable =
                TRUE,

              allow_remix =
                $16,

              original_design_id =
                $17,

              updated_at =
                NOW()

            WHERE id = $18
              AND owner_id = $19

            RETURNING
              id,
              owner_id,
              title,
              slug,
              description,
              canvas_state,
              style_category,
              tags,
              product_type,
              category_id,
              watermarked_preview_url,
              is_public,
              is_published,
              source_type,
              editor_project_id,
              is_editable,
              allow_remix,
              original_design_id,
              created_at,
              updated_at
          `,
          [
            /*
             * $1
             */
            hasTitleField,

            /*
             * $2
             *
             * Explicit blank -> NULL.
             */
            title,

            /*
             * $3
             */
            hasDescriptionField,

            /*
             * $4
             */
            description,

            /*
             * $5
             */
            JSON.stringify(resolvedCanvasState),

            /*
             * $6
             *
             * Discovery terms supplied?
             */
            hasShowcaseTermsField,

            /*
             * $7
             *
             * Derived validated style.
             */
            submittedStyleCategory,

            /*
             * $8
             */
            effectiveStoredTags,

            /*
             * $9
             *
             * Format supplied?
             */
            hasFormatField,

            /*
             * $10
             *
             * Explicit blank can clear to NULL.
             */
            storedProductType,

            /*
             * $11
             *
             * Category supplied?
             */
            hasCategoryField,

            /*
             * $12
             */
            category?.id || null,

            /*
             * $13
             */
            resolvedPreviewUrl,

            /*
             * $14
             *
             * Explicit visibility OR preserved value.
             */
            effectiveIsPublic,

            /*
             * $15
             */
            editorProjectId,

            /*
             * $16
             *
             * Explicit remix setting OR preserved value.
             */
            effectiveAllowRemix,

            /*
             * $17
             */
            originalDesignId,

            /*
             * $18
             */
            existingDesign.id,

            /*
             * $19
             *
             * Ownership defense.
             */
            creatorId,
          ],
        );

        /*
         * IMPORTANT:
         *
         * Only replace discovery relationships when the
         * client actually supplied showcase_term_ids.
         *
         * Omitted:
         *   preserve existing discovery relationships
         *
         * Explicit []:
         *   clear them
         *
         * Explicit IDs:
         *   replace them
         */
        if (hasShowcaseTermsField) {
          await client.query(
            `
            DELETE FROM
              design_showcase_terms

            WHERE design_id = $1
          `,
            [existingDesign.id],
          );
        }
      } else {
        /*-------------------------------------------------
        New Manual Upload / New Fashion Editor Publication
      -------------------------------------------------*/

        designResult = await client.query(
          `
            INSERT INTO designs (
              id,
              owner_id,
              title,
              sku,
              slug,
              description,
              base_price,
              canvas_state,
              style_category,
              tags,
              product_type,
              license_type,
              category_id,
              watermarked_preview_url,
              high_res_file_url,
              is_public,
              is_published,
              source_type,
              editor_project_id,
              is_editable,
              allow_remix,
              original_design_id,
              created_at,
              updated_at
            )

            VALUES (
              gen_random_uuid(),
              $1,
              $2,
              $3,
              $4,
              $5,
              $6,
              $7::jsonb,
              $8,
              $9::text[],
              $10,
              $11,
              $12,
              $13,
              NULL,
              $14,
              TRUE,
              $15,
              $16,
              $17,
              $18,
              $19,
              NOW(),
              NOW()
            )

            RETURNING
              id,
              owner_id,
              title,
              slug,
              description,
              canvas_state,
              style_category,
              tags,
              product_type,
              category_id,
              watermarked_preview_url,
              is_public,
              is_published,
              source_type,
              editor_project_id,
              is_editable,
              allow_remix,
              original_design_id,
              created_at,
              updated_at
          `,
          [
            /*
             * $1
             */
            creatorId,

            /*
             * $2
             */
            title,

            /*
             * $3
             */
            internalAssetCode,

            /*
             * $4
             */
            slug,

            /*
             * $5
             */
            description,

            /*
             * $6
             *
             * Legacy schema compatibility only.
             */
            LEGACY_BASE_PRICE,

            /*
             * $7
             */
            JSON.stringify(resolvedCanvasState),

            /*
             * $8
             */
            submittedStyleCategory,

            /*
             * $9
             */
            effectiveStoredTags,

            /*
             * $10
             */
            storedProductType,

            /*
             * $11
             *
             * Legacy DB compatibility only.
             */
            LEGACY_LICENSE_TYPE,

            /*
             * $12
             */
            category?.id || null,

            /*
             * $13
             */
            resolvedPreviewUrl,

            /*
             * $14
             *
             * New manual upload:
             * default private.
             *
             * New Fashion Editor share:
             * default public.
             *
             * Explicit visibility:
             * respected.
             */
            effectiveIsPublic,

            /*
             * $15
             */
            isFashionEditorShare ? "fashion_editor" : "upload",

            /*
             * $16
             */
            isFashionEditorShare ? editorProjectId : null,

            /*
             * $17
             */
            isFashionEditorShare,

            /*
             * $18
             */
            effectiveAllowRemix,

            /*
             * $19
             */
            isFashionEditorShare ? originalDesignId : null,
          ],
        );
      }

      const design = designResult.rows[0];

      /*=====================================================
      Gallery Images — committed atomically with the design
    =====================================================*/
      if (galleryMode && galleryFiles.length) {
        for (
          let imageIndex = 0;
          imageIndex < galleryFiles.length;
          imageIndex += 1
        ) {
          const file = galleryFiles[imageIndex];
          const imageResult = await client.query(
            `INSERT INTO public.design_images
             (design_id, image_url, cloudinary_public_id, display_order)
           VALUES ($1::uuid, $2, $3, $4)
           RETURNING id, image_url, display_order`,
            [design.id, file.path, file.filename, imageIndex + 1],
          );
          galleryImages.push(imageResult.rows[0]);
        }
      }

      /*=====================================================
      Showcase Discovery Relationships
    =====================================================*/

      /*
       * New design:
       *   insert supplied terms.
       *
       * Existing design + supplied terms:
       *   old terms were deleted above, insert replacements.
       *
       * Existing design + omitted terms:
       *   do nothing, preserving previous relationships.
       */
      if (
        showcaseTermIds.length > 0 &&
        (!existingDesign || hasShowcaseTermsField)
      ) {
        await client.query(
          `
          INSERT INTO
            design_showcase_terms (
              design_id,
              term_id,
              created_at
            )

          SELECT
            $1::uuid,
            selected_term_id,
            NOW()

          FROM UNNEST(
            $2::uuid[]
          ) AS selected_term_id

          ON CONFLICT (
            design_id,
            term_id
          )

          DO NOTHING
        `,
          [design.id, showcaseTermIds],
        );
      }

      /*=====================================================
      Keep Fashion Editor Preview Current
    =====================================================*/

      if (isFashionEditorShare && resolvedPreviewUrl) {
        await client.query(
          `
          UPDATE editor_projects

          SET
            preview_url = $1,
            updated_at = NOW()

          WHERE id = $2
            AND owner_id = $3
        `,
          [resolvedPreviewUrl, editorProjectId, creatorId],
        );
      }

      /*=====================================================
      Resolve Final Effective Category

      Response must represent what is actually stored,
      including preserved existing metadata.
    =====================================================*/

      let finalCategory = null;

      if (design.category_id) {
        const finalCategoryResult = await client.query(
          `
            SELECT
              id,
              name,
              slug,
              description

            FROM design_categories

            WHERE id = $1

            LIMIT 1
          `,
          [design.category_id],
        );

        finalCategory = finalCategoryResult.rows[0] || null;
      }

      /*=====================================================
      Resolve Final Effective Discovery Terms
    =====================================================*/

      const finalDiscoveryResult = await client.query(
        `
          SELECT
            sdt.id,
            sdt.group_type,
            sdt.name,
            sdt.slug,
            sdt.search_term,
            sdt.emoji,
            sdt.description,
            sdt.sort_order

          FROM design_showcase_terms dst

          INNER JOIN showcase_discovery_terms sdt
            ON sdt.id =
              dst.term_id

          WHERE dst.design_id = $1
            AND sdt.is_active = TRUE

          ORDER BY
            CASE sdt.group_type
              WHEN 'style' THEN 1
              WHEN 'garment' THEN 2
              WHEN 'occasion' THEN 3
              ELSE 4
            END,
            sdt.sort_order ASC,
            sdt.name ASC
        `,
        [design.id],
      );

      const finalDiscoveryRows = finalDiscoveryResult.rows;

      const finalStyleTerm =
        finalDiscoveryRows.find((row) => row.group_type === "style") || null;

      const finalGarmentTerm =
        finalDiscoveryRows.find((row) => row.group_type === "garment") || null;

      const finalOccasionTerms = finalDiscoveryRows.filter(
        (row) => row.group_type === "occasion",
      );

      const finalShowcaseTermIds = finalDiscoveryRows.map((row) => row.id);

      /*=====================================================
      Resolve Final Format / User Tags
    =====================================================*/

      const finalFormat = design.product_type
        ? PRODUCT_TYPE_TO_FORMAT[String(design.product_type)] || null
        : null;

      const finalUserTags = getUserTagsFromStoredTags(design.tags);

      /*=====================================================
      Commit
    =====================================================*/

      await client.query("COMMIT");

      transactionActive = false;
      if (galleryMode) galleryDatabaseCommitted = true;

      /*=====================================================
      Success
    =====================================================*/

      return res.status(existingDesign ? 200 : 201).json({
        status: "success",

        message: isFashionEditorShare
          ? design.is_public
            ? existingDesign
              ? "Fashion Editor Showcase item updated successfully."
              : "Fashion Editor project shared to the Creator Showcase successfully."
            : existingDesign
              ? "Fashion Editor item updated and kept private successfully."
              : "Fashion Editor item saved privately successfully."
          : design.is_public
            ? "Creator Studio asset published to the Showcase successfully."
            : "Private Creator Studio asset saved successfully.",

        data: {
          id: design.id,

          owner_id: design.owner_id,

          title: design.title || null,

          slug: design.slug,

          description: design.description || null,

          preview_url: design.watermarked_preview_url || null,
          ...(galleryMode
            ? {
                images: galleryImages,
                image_count: galleryImages.length,
              }
            : {}),

          style_category: design.style_category || null,

          /*
           * Always return the effective stored
           * Creator-facing format.
           */
          format: finalFormat,

          category: finalCategory
            ? {
                id: finalCategory.id,

                name: finalCategory.name,

                slug: finalCategory.slug,

                description: finalCategory.description || null,
              }
            : null,

          showcase_discovery: {
            style: finalStyleTerm
              ? serializeDiscoveryTerm(finalStyleTerm)
              : null,

            garment: finalGarmentTerm
              ? serializeDiscoveryTerm(finalGarmentTerm)
              : null,

            occasions: finalOccasionTerms.map(serializeDiscoveryTerm),
          },

          showcase_term_ids: finalShowcaseTermIds,

          /*
           * Server-only internal tags stay hidden.
           */
          tags: finalUserTags,

          canvas_state: design.canvas_state,

          visibility: design.is_public ? "public" : "private",

          is_public: design.is_public,

          is_published: design.is_published,

          source_type: design.source_type,

          editor_project_id: design.editor_project_id,

          is_editable: design.is_editable,

          allow_remix: design.allow_remix,

          original_design_id: design.original_design_id,

          created_at: design.created_at,

          updated_at: design.updated_at,
        },
      });
    } catch (error) {
      /*=====================================================
      Rollback
    =====================================================*/

      if (client && transactionActive) {
        try {
          await client.query("ROLLBACK");

          transactionActive = false;
        } catch (rollbackError) {
          console.error("Creator Studio rollback failed:", rollbackError);
        }
      }

      console.error("Creator Studio asset save failed:", error);

      /*=====================================================
      PostgreSQL Errors
    =====================================================*/

      if (error.code === "23505") {
        return sendError(
          res,
          409,
          "The asset could not be assigned a unique identifier. Please try again.",
          "ASSET_CONFLICT",
        );
      }

      if (error.code === "23503") {
        return sendError(
          res,
          400,
          "One or more selected creative classifications are no longer available.",
          "ASSET_REFERENCE_UNAVAILABLE",
        );
      }

      if (error.code === "22P02") {
        return sendError(
          res,
          400,
          "One or more asset values are incompatible with the current database configuration.",
          "INVALID_DATABASE_VALUE",
        );
      }

      if (error.code === "23514") {
        return sendError(
          res,
          400,
          "One or more asset values violate a database constraint.",
          "DATABASE_CONSTRAINT_FAILED",
        );
      }

      if (error.code === "23502") {
        return sendError(
          res,
          500,
          "The database schema still requires a Creator Studio field that is now optional.",
          "OPTIONAL_FIELD_SCHEMA_MISMATCH",
        );
      }

      return sendError(
        res,
        500,
        "The Creator Studio asset could not be saved.",
        "CREATOR_STUDIO_SAVE_FAILED",
      );
    } finally {
      /*=====================================================
      Release Connection
    =====================================================*/

      if (client) {
        client.release();
      }
    }
  } finally {
    // Every early return, failed validation and rolled-back DB transaction
    // cleans up successfully uploaded Cloudinary files for gallery requests.
    if (galleryMode && !galleryDatabaseCommitted) {
      await cleanupCreatorGalleryCloudinaryFiles(uploadedCloudinaryFiles);
    }
  }
};

// This separate export activates six-file middleware in creatorRoutes.js.
exports.uploadCreatorStudioGalleryAsset = async (req, res) => {
  req.creatorGalleryUpload = true;
  return exports.uploadCreatorStudioAsset(req, res);
};

exports.updateCreatorStudioAssetVisibility = async (req, res) => {
  /*=====================================================
    Authentication
  =====================================================*/

  const creatorId = getAuthenticatedCreatorId(req);

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  /*
   * authorize("creator") must also remain applied
   * in creatorRoutes.js.
   *
   * This controller check is defense-in-depth.
   */
  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can change asset visibility.",
      "CREATOR_REQUIRED",
    );
  }

  /*=====================================================
    Request Body Security
  =====================================================*/

  /*
   * This endpoint accepts exactly one user-controlled
   * property:
   *
   * visibility
   *
   * Never allow clients to directly set:
   *
   * is_public
   * is_published
   * owner_id
   * source_type
   * allow_remix
   * editor_project_id
   * etc.
   */
  const ALLOWED_BODY_FIELDS = new Set(["visibility"]);

  for (const fieldName of Object.keys(req.body || {})) {
    if (!ALLOWED_BODY_FIELDS.has(fieldName)) {
      return sendError(
        res,
        400,
        `Unsupported visibility field: ${fieldName}.`,
        "UNSUPPORTED_VISIBILITY_FIELD",
      );
    }
  }

  /*=====================================================
    Validate Design ID
  =====================================================*/

  const designId = cleanText(req.params?.designId, 100);

  if (!designId || !isUuid(designId)) {
    return sendError(
      res,
      400,
      "A valid Creator asset ID is required.",
      "INVALID_DESIGN_ID",
    );
  }

  /*=====================================================
    Validate Visibility
  =====================================================*/

  const rawVisibility = req.body?.visibility;

  if (
    rawVisibility === undefined ||
    rawVisibility === null ||
    typeof rawVisibility !== "string"
  ) {
    return sendError(
      res,
      400,
      "Visibility must be private or public.",
      "INVALID_VISIBILITY",
    );
  }

  const visibility = normalizeToken(rawVisibility);

  const ALLOWED_VISIBILITY = new Set(["private", "public"]);

  if (!ALLOWED_VISIBILITY.has(visibility)) {
    return sendError(
      res,
      400,
      "Visibility must be private or public.",
      "INVALID_VISIBILITY",
    );
  }

  /*
   * Browser never decides the raw DB flag.
   *
   * Server maps:
   *
   * private -> FALSE
   * public  -> TRUE
   */
  const isPublic = visibility === "public";

  /*=====================================================
    Update Owner-Owned Asset
  =====================================================*/

  try {
    /*
     * SECURITY:
     *
     * The authenticated Creator ID is included in
     * the WHERE clause.
     *
     * This means guessing another design UUID cannot
     * change another Creator's asset.
     *
     * We intentionally return the same 404 whether:
     *
     * - the design does not exist
     * - the design belongs to somebody else
     * - the design is not an eligible Creator asset
     *
     * This avoids leaking private asset existence.
     */

    const result = await db.query(
      `
          UPDATE designs

          SET
            is_public = $1,
            updated_at = NOW()

          WHERE id = $2
            AND owner_id = $3
            AND is_published = TRUE
            AND source_type IN (
              'upload',
              'fashion_editor'
            )

          RETURNING
            id,
            owner_id,
            title,
            slug,
            description,
            watermarked_preview_url,
            is_public,
            is_published,
            source_type,
            editor_project_id,
            is_editable,
            allow_remix,
            original_design_id,
            created_at,
            updated_at
        `,
      [isPublic, designId, creatorId],
    );

    /*===================================================
      Not Found / Not Owner
    ===================================================*/

    if (result.rows.length === 0) {
      return sendError(
        res,
        404,
        "Creator asset not found.",
        "CREATOR_ASSET_NOT_FOUND",
      );
    }

    const design = result.rows[0];

    /*===================================================
      Success
    ===================================================*/

    return res.status(200).json({
      status: "success",

      message: design.is_public
        ? "Asset is now public and can appear in the Showcase."
        : "Asset is now private and hidden from the public Showcase.",

      data: {
        id: design.id,

        owner_id: design.owner_id,

        title: design.title || null,

        slug: design.slug,

        description: design.description || null,

        preview_url: design.watermarked_preview_url || null,

        /*
         * Friendly frontend state.
         */
        visibility: design.is_public ? "public" : "private",

        /*
         * Keep existing API compatibility.
         */
        is_public: design.is_public,

        is_published: design.is_published,

        source_type: design.source_type,

        editor_project_id: design.editor_project_id,

        is_editable: design.is_editable,

        allow_remix: design.allow_remix,

        original_design_id: design.original_design_id,

        created_at: design.created_at,

        updated_at: design.updated_at,
      },
    });
  } catch (error) {
    console.error("Creator asset visibility update failed:", error);

    /*===================================================
      PostgreSQL Error Mapping
    ===================================================*/

    if (error.code === "22P02") {
      return sendError(
        res,
        400,
        "The Creator asset identifier is invalid.",
        "INVALID_DESIGN_ID",
      );
    }

    if (error.code === "23514") {
      return sendError(
        res,
        400,
        "The requested visibility change violates a database constraint.",
        "VISIBILITY_CONSTRAINT_FAILED",
      );
    }

    return sendError(
      res,
      500,
      "The asset visibility could not be updated.",
      "VISIBILITY_UPDATE_FAILED",
    );
  }
};

exports.getMyCreatorStudioAssets = async (req, res) => {
  /*=====================================================
    Authentication
  =====================================================*/

  const creatorId = getAuthenticatedCreatorId(req);

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  /*
   * authorize("creator") should also remain applied
   * globally in creatorRoutes.js.
   *
   * This is defense-in-depth.
   */
  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can access Creator Studio assets.",
      "CREATOR_REQUIRED",
    );
  }

  /*=====================================================
    Pagination
  =====================================================*/

  const DEFAULT_PAGE = 1;
  const DEFAULT_LIMIT = 12;
  const MAX_LIMIT = 48;

  const parsePositiveInteger = (value, fallback) => {
    if (value === undefined || value === null || value === "") {
      return fallback;
    }

    const parsed = Number.parseInt(String(value), 10);

    if (!Number.isInteger(parsed) || parsed < 1) {
      return null;
    }

    return parsed;
  };

  const page = parsePositiveInteger(req.query?.page, DEFAULT_PAGE);

  const requestedLimit = parsePositiveInteger(req.query?.limit, DEFAULT_LIMIT);

  if (page === null) {
    return sendError(
      res,
      400,
      "Page must be a positive integer.",
      "INVALID_PAGE",
    );
  }

  if (requestedLimit === null) {
    return sendError(
      res,
      400,
      "Limit must be a positive integer.",
      "INVALID_LIMIT",
    );
  }

  const limit = Math.min(requestedLimit, MAX_LIMIT);

  const offset = (page - 1) * limit;

  /*=====================================================
    Filters
  =====================================================*/

  /*
   * Supported:
   *
   * visibility=all
   * visibility=public
   * visibility=private
   *
   * source=all
   * source=upload
   * source=fashion_editor
   */

  const visibility = normalizeToken(req.query?.visibility || "all");

  const source = normalizeToken(req.query?.source || "all");

  const ALLOWED_VISIBILITY_FILTERS = new Set(["all", "public", "private"]);

  const ALLOWED_SOURCE_FILTERS = new Set(["all", "upload", "fashion_editor"]);

  if (!ALLOWED_VISIBILITY_FILTERS.has(visibility)) {
    return sendError(
      res,
      400,
      "Visibility filter must be all, public, or private.",
      "INVALID_VISIBILITY_FILTER",
    );
  }

  if (!ALLOWED_SOURCE_FILTERS.has(source)) {
    return sendError(
      res,
      400,
      "Source filter must be all, upload, or fashion_editor.",
      "INVALID_SOURCE_FILTER",
    );
  }

  /*=====================================================
    Build Secure Owner Query
  =====================================================*/

  /*
   * IMPORTANT:
   *
   * This is an authenticated OWNER endpoint.
   *
   * Therefore we intentionally DO NOT require:
   *
   * d.is_public = TRUE
   *
   * The Creator must be able to see both:
   *
   * Public
   * Private
   *
   * But every returned asset must belong to:
   *
   * d.owner_id = authenticated Creator ID
   */

  const params = [creatorId];

  let whereSql = `
    d.owner_id = $1
    AND d.is_published = TRUE
    AND d.source_type IN (
      'upload',
      'fashion_editor'
    )
  `;

  /*---------------------------------------------------
    Visibility Filter
  ---------------------------------------------------*/

  if (visibility === "public") {
    whereSql += `
      AND d.is_public = TRUE
    `;
  } else if (visibility === "private") {
    whereSql += `
      AND d.is_public = FALSE
    `;
  }

  /*---------------------------------------------------
    Source Filter
  ---------------------------------------------------*/

  if (source !== "all") {
    params.push(source);

    whereSql += `
      AND d.source_type = $${params.length}
    `;
  }

  const countParams = [...params];

  const dataParams = [...params];

  dataParams.push(limit);

  const limitIndex = dataParams.length;

  dataParams.push(offset);

  const offsetIndex = dataParams.length;

  /*=====================================================
    Response Helpers
  =====================================================*/

  /*
   * PostgreSQL enum
   *        ↓
   * Creator-facing format
   */
  const PRODUCT_TYPE_TO_FORMAT = Object.freeze({
    sketch: "sketch",

    tech_pack: "tech_pack",

    "3d_model": "3d_garment",
  });

  /*---------------------------------------------------
    Remove Internal Tags
  ---------------------------------------------------*/

  const getUserTags = (storedTags) => {
    if (!Array.isArray(storedTags)) {
      return [];
    }

    const result = [];

    const seen = new Set();

    for (const rawTag of storedTags) {
      const tag = normalizeTag(rawTag);

      if (!tag) {
        continue;
      }

      /*
       * These are server-controlled implementation tags.
       *
       * Do not expose them as user tags.
       */
      if (
        tag === "creator-studio" ||
        tag === "fashion-editor" ||
        tag.startsWith("format-")
      ) {
        continue;
      }

      if (seen.has(tag)) {
        continue;
      }

      seen.add(tag);

      result.push(tag);

      if (result.length >= MAX_TAGS) {
        break;
      }
    }

    return result;
  };

  /*---------------------------------------------------
    Normalize Discovery Terms
  ---------------------------------------------------*/

  const normalizeShowcaseTerms = (value) => {
    if (!Array.isArray(value)) {
      return [];
    }

    return value
      .filter(
        (term) =>
          term &&
          typeof term === "object" &&
          term.id &&
          term.group_type &&
          term.name,
      )
      .map((term) => ({
        id: term.id,

        group_type: term.group_type,

        name: term.name,

        slug: term.slug || null,

        search_term: term.search_term || null,

        emoji: term.emoji || null,

        description: term.description || null,

        sort_order: Number(term.sort_order || 0),
      }));
  };

  /*=====================================================
    Execute Queries
  =====================================================*/

  try {
    const galleryTableCheck = await db.query(
      "SELECT to_regclass('public.design_images') IS NOT NULL AS gallery_available",
    );
    const galleryTableExists = Boolean(
      galleryTableCheck.rows[0]?.gallery_available,
    );
    const gallerySelectSql = galleryTableExists
      ? `COALESCE(
           (SELECT jsonb_agg(
             jsonb_build_object('id', img.id, 'image_url', img.image_url,
                                'display_order', img.display_order)
             ORDER BY img.display_order)
            FROM public.design_images img WHERE img.design_id = d.id),
           '[]'::jsonb
         ) AS gallery_images,`
      : `'[]'::jsonb AS gallery_images,`;
    /*
     * Three queries are independent:
     *
     * 1. paginated assets
     * 2. filtered total
     * 3. all/public/private counts
     */
    const [dataResult, filteredCountResult, visibilityCountResult] =
      await Promise.all([
        /*-------------------------------------------------
        Asset List
      -------------------------------------------------*/

        db.query(
          `
          SELECT
            d.id,
            d.owner_id,
            d.title,
            d.slug,
            d.description,
            d.watermarked_preview_url,
            d.style_category,
            d.tags,
            d.product_type,
            d.category_id,
            d.is_public,
            d.is_published,
            d.source_type,
            d.editor_project_id,
            d.is_editable,
            d.allow_remix,
            d.original_design_id,
            d.created_at,
            d.updated_at,

            ${gallerySelectSql}

            dc.name
              AS category_name,

            dc.slug
              AS category_slug,

            dc.description
              AS category_description,

            COALESCE(
              (
                SELECT
                  jsonb_agg(
                    jsonb_build_object(
                      'id',
                      sdt.id,

                      'group_type',
                      sdt.group_type,

                      'name',
                      sdt.name,

                      'slug',
                      sdt.slug,

                      'search_term',
                      sdt.search_term,

                      'emoji',
                      sdt.emoji,

                      'description',
                      sdt.description,

                      'sort_order',
                      sdt.sort_order
                    )

                    ORDER BY
                      CASE
                        sdt.group_type

                        WHEN 'style'
                          THEN 1

                        WHEN 'garment'
                          THEN 2

                        WHEN 'occasion'
                          THEN 3

                        ELSE 4
                      END,

                      sdt.sort_order ASC,
                      sdt.name ASC
                  )

                FROM design_showcase_terms dst

                INNER JOIN
                  showcase_discovery_terms sdt

                  ON sdt.id =
                    dst.term_id

                WHERE
                  dst.design_id =
                    d.id

                  AND sdt.is_active =
                    TRUE
              ),

              '[]'::jsonb
            ) AS showcase_terms

          FROM designs d

          LEFT JOIN design_categories dc
            ON dc.id =
              d.category_id

          WHERE
            ${whereSql}

          ORDER BY
            d.updated_at DESC,
            d.id DESC

          LIMIT
            $${limitIndex}

          OFFSET
            $${offsetIndex}
        `,
          dataParams,
        ),

        /*-------------------------------------------------
        Filtered Count
      -------------------------------------------------*/

        db.query(
          `
          SELECT
            COUNT(*)::integer
              AS total

          FROM designs d

          WHERE
            ${whereSql}
        `,
          countParams,
        ),

        /*-------------------------------------------------
        Visibility Counts

        This intentionally ignores current visibility
        filtering so profile tabs always know:

        All
        Public
        Private
      -------------------------------------------------*/

        db.query(
          `
          SELECT
            COUNT(*)::integer
              AS total,

            COUNT(*) FILTER (
              WHERE
                d.is_public =
                  TRUE
            )::integer
              AS public,

            COUNT(*) FILTER (
              WHERE
                d.is_public =
                  FALSE
            )::integer
              AS private

          FROM designs d

          WHERE
            d.owner_id = $1

            AND d.is_published =
              TRUE

            AND d.source_type IN (
              'upload',
              'fashion_editor'
            )
        `,
          [creatorId],
        ),
      ]);

    /*===================================================
      Serialize Assets
    ===================================================*/

    const assets = dataResult.rows.map((row) => {
      const showcaseTerms = normalizeShowcaseTerms(row.showcase_terms);

      const styleTerm =
        showcaseTerms.find((term) => term.group_type === "style") || null;

      const garmentTerm =
        showcaseTerms.find((term) => term.group_type === "garment") || null;

      const occasionTerms = showcaseTerms.filter(
        (term) => term.group_type === "occasion",
      );

      const format = row.product_type
        ? PRODUCT_TYPE_TO_FORMAT[String(row.product_type)] || null
        : null;

      return {
        id: row.id,

        owner_id: row.owner_id,

        title: row.title || null,

        slug: row.slug,

        description: row.description || null,

        preview_url: row.watermarked_preview_url || null,
        images:
          Array.isArray(row.gallery_images) && row.gallery_images.length
            ? row.gallery_images
            : row.watermarked_preview_url
              ? [
                  {
                    id: null,
                    image_url: row.watermarked_preview_url,
                    display_order: 1,
                  },
                ]
              : [],
        image_count:
          Array.isArray(row.gallery_images) && row.gallery_images.length
            ? row.gallery_images.length
            : row.watermarked_preview_url
              ? 1
              : 0,

        style_category: row.style_category || null,

        format,

        category: row.category_id
          ? {
              id: row.category_id,

              name: row.category_name || null,

              slug: row.category_slug || null,

              description: row.category_description || null,
            }
          : null,

        showcase_discovery: {
          style: styleTerm,

          garment: garmentTerm,

          occasions: occasionTerms,
        },

        showcase_term_ids: showcaseTerms.map((term) => term.id),

        /*
         * Only Creator-supplied tags.
         */
        tags: getUserTags(row.tags),

        /*
         * Friendly frontend property.
         */
        visibility: row.is_public ? "public" : "private",

        /*
         * Keep raw flags for compatibility.
         */
        is_public: row.is_public,

        is_published: row.is_published,

        source_type: row.source_type,

        /*
         * This is an authenticated owner-only
         * endpoint.
         *
         * editor_project_id is useful so a
         * Fashion Editor creation can link
         * back to the owner's project.
         */
        editor_project_id: row.editor_project_id,

        is_editable: Boolean(row.is_editable),

        allow_remix: Boolean(row.allow_remix),

        original_design_id: row.original_design_id || null,

        created_at: row.created_at,

        updated_at: row.updated_at,
      };
    });

    /*===================================================
      Pagination
    ===================================================*/

    const filteredTotal = Number(filteredCountResult.rows[0]?.total || 0);

    const visibilityCounts = visibilityCountResult.rows[0] || {
      total: 0,
      public: 0,
      private: 0,
    };

    const totalPages = filteredTotal > 0 ? Math.ceil(filteredTotal / limit) : 0;

    /*===================================================
      Success
    ===================================================*/

    return res.status(200).json({
      status: "success",

      results: assets.length,

      data: assets,

      counts: {
        all: Number(visibilityCounts.total || 0),

        public: Number(visibilityCounts.public || 0),

        private: Number(visibilityCounts.private || 0),
      },

      filters: {
        visibility,
        source,
      },

      pagination: {
        page,

        limit,

        total: filteredTotal,

        total_pages: totalPages,

        has_more: page < totalPages,
      },
    });
  } catch (error) {
    console.error("Creator Studio owner asset list failed:", error);

    return sendError(
      res,
      500,
      "Creator Studio assets could not be loaded.",
      "CREATOR_STUDIO_ASSETS_LOAD_FAILED",
    );
  }
};

/*=========================================================
OPEN PUBLIC SHOWCASE DESIGN / SELECTED GALLERY IMAGE(S) IN EDITOR

POST /api/v1/creators/showcase/:designId/open-in-editor

Optional JSON body:
  { "image_id": "<design_images.id UUID>" }
  { "image_ids": ["<UUID>", "<UUID>", "... up to six"] }

Compatibility alias: source_image_id (do not send both).

No image ID: use the upload cover or the published editor design.
Valid image ID: uses image-specific project reuse and always imports
that exact public Showcase gallery image, not the cover image.

Privacy:
  - Creator authentication is required.
  - The source design must still be public/published.
  - Designer-owned sources must still be approved.
  - The requested image ID must belong to that exact design.
  - Source image URLs are read from the database, NEVER the client.
  - The original design and original Editor project are untouched.

Indexes (both preserved):
  UNIQUE(owner_id, source_design_id) WHERE source_design_id IS NOT NULL
  UNIQUE(owner_id, source_image_id) WHERE source_image_id IS NOT NULL

Single-image imports keep source_image_id and source_design_id = NULL.
Multi-image imports use source_image_ids UUID[] (2 to 6 sorted IDs),
with source_design_id and source_image_id both NULL.
This preserves all existing single-image projects and supports one
private editable canvas per distinct image combination. Earlier projects remain reusable.
=========================================================*/

exports.openShowcaseDesignInEditor = async (req, res) => {
  const creatorId = getAuthenticatedCreatorId(req);
  const designId = cleanText(
    req.params?.designId || req.params?.showcaseId || req.body?.design_id,
    100,
  );

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can open Showcase designs in Fashion Editor.",
      "CREATOR_REQUIRED",
    );
  }

  if (!isUuid(designId)) {
    return sendError(
      res,
      400,
      "A valid Showcase design ID is required.",
      "INVALID_SHOWCASE_DESIGN_ID",
    );
  }

  const body = req.body && isPlainObject(req.body) ? req.body : {};
  const hasImageId = Object.prototype.hasOwnProperty.call(body, "image_id");
  const hasSourceImageId = Object.prototype.hasOwnProperty.call(
    body,
    "source_image_id",
  );

  // Do not permit conflicting interpretations of the selected image.
  if (hasImageId && hasSourceImageId) {
    return sendError(
      res,
      400,
      "Supply image_id only; do not include both image ID fields.",
      "AMBIGUOUS_SHOWCASE_IMAGE_ID",
    );
  }

  const rawImageId = hasImageId
    ? body.image_id
    : hasSourceImageId
      ? body.source_image_id
      : null;

  if (
    (hasImageId || hasSourceImageId) &&
    (typeof rawImageId !== "string" || !isUuid(rawImageId.trim()))
  ) {
    return sendError(
      res,
      400,
      "A valid selected Showcase image ID is required.",
      "INVALID_SHOWCASE_IMAGE_ID",
    );
  }

  const requestedImageId =
    typeof rawImageId === "string" ? rawImageId.trim() : null;

  // Version 5.6: optional image_ids array for a combined private canvas.
  // A length-one array is accepted as the existing single-image operation.
  // Never combine image_ids with the older single-image keys.
  const hasImageIds = Object.prototype.hasOwnProperty.call(body, "image_ids");
  if (hasImageIds && (hasImageId || hasSourceImageId)) {
    return sendError(
      res,
      400,
      "Supply either image_ids or image_id, not both.",
      "AMBIGUOUS_SHOWCASE_IMAGE_SELECTION",
    );
  }

  let requestedImageIds = [];
  if (hasImageIds) {
    if (
      !Array.isArray(body.image_ids) ||
      body.image_ids.length < 1 ||
      body.image_ids.length > MAX_CREATOR_GALLERY_IMAGES
    ) {
      return sendError(
        res,
        400,
        "Select between one and six Showcase images.",
        "INVALID_SHOWCASE_IMAGE_SELECTION",
      );
    }
    requestedImageIds = body.image_ids.map((id) =>
      typeof id === "string" ? id.trim().toLowerCase() : "",
    );
    if (
      requestedImageIds.some((id) => !isUuid(id)) ||
      new Set(requestedImageIds).size !== requestedImageIds.length
    ) {
      return sendError(
        res,
        400,
        "Selected image IDs must be valid and distinct.",
        "INVALID_SHOWCASE_IMAGE_SELECTION",
      );
    }
  }

  const effectiveImageId =
    requestedImageId ||
    (requestedImageIds.length === 1 ? requestedImageIds[0] : null);
  const isMultiImageRequest = requestedImageIds.length > 1;
  // Stable sorted key: selecting 1+2 and 2+1 reopens the same project.
  const canonicalMultiImageIds = isMultiImageRequest
    ? [...requestedImageIds].sort()
    : null;

  let client;
  let transactionActive = false;

  try {
    client = await db.connect();
    await client.query("BEGIN");
    transactionActive = true;

    /* ----------------------------------------------------
       Validate the public Showcase design before considering
       any image or source Editor project.
       ---------------------------------------------------- */
    const sourceResult = await client.query(
      `
        SELECT
          d.id,
          d.owner_id,
          d.title,
          d.slug,
          d.watermarked_preview_url,
          CASE WHEN d.source_type = 'fashion_editor' AND
            (d.owner_id = $2 OR (d.is_editable IS TRUE AND d.allow_remix IS TRUE))
            THEN d.canvas_state END AS canvas_state,
          d.source_type,
          d.editor_project_id,
          d.is_editable,
          d.allow_remix,
          d.original_design_id,
          u.role AS owner_role,
          u.approval_status AS owner_approval_status

        FROM designs d

        INNER JOIN users u
          ON u.id = d.owner_id

        WHERE d.id = $1::uuid
          AND d.is_public = TRUE
          AND d.is_published = TRUE
          AND (
            u.role = 'creator'
            OR (
              u.role = 'designer'
              AND u.approval_status = 'approved'
            )
          )

        LIMIT 1
        FOR SHARE OF d
      `,
      [designId, creatorId],
    );

    if (sourceResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionActive = false;
      return sendError(
        res,
        404,
        "This Showcase design is not currently available in Fashion Editor.",
        "SHOWCASE_DESIGN_NOT_AVAILABLE",
      );
    }

    const source = sourceResult.rows[0];
    const sourceOwnerId = cleanText(source.owner_id, 100);
    const sourceType = normalizeToken(source.source_type);
    const sourceTitle =
      cleanText(source.title, MAX_TITLE_LENGTH) || "Showcase Design";
    const sourcePreviewUrl =
      cleanText(source.watermarked_preview_url, 2048) || null;
    const sourceIsOwnedByCreator =
      sourceOwnerId && String(sourceOwnerId) === String(creatorId);

    /* ----------------------------------------------------
       An image-specific request MUST resolve an image belonging
       to this exact eligible Showcase design. Other designs'
       images, removed images, and fabricated IDs return 404.
       ---------------------------------------------------- */
    let selectedImage = null;
    let selectedImages = [];

    if (isMultiImageRequest) {
      // All IDs must belong to THIS public Showcase design.
      const imagesResult = await client.query(
        `
          SELECT
            img.id,
            img.design_id,
            img.image_url,
            img.display_order
          FROM public.design_images img
          WHERE img.id = ANY($1::uuid[])
            AND img.design_id = $2::uuid
          ORDER BY img.display_order ASC, img.id ASC
          FOR SHARE OF img
        `,
        [canonicalMultiImageIds, source.id],
      );
      if (imagesResult.rows.length !== canonicalMultiImageIds.length) {
        await client.query("ROLLBACK");
        transactionActive = false;
        return sendError(
          res,
          404,
          "One or more selected images are unavailable in this public Showcase design.",
          "SHOWCASE_IMAGES_NOT_AVAILABLE",
        );
      }
      selectedImages = imagesResult.rows;
      if (
        selectedImages.some(
          (image) => !normalizeEditorImageUrl(image.image_url),
        )
      ) {
        await client.query("ROLLBACK");
        transactionActive = false;
        return sendError(
          res,
          409,
          "One or more selected Showcase images cannot be imported.",
          "SHOWCASE_IMAGE_SOURCE_INVALID",
        );
      }
    }

    // Use the same private project as the detail page when the cover has a gallery ID.
    if (!isMultiImageRequest && !effectiveImageId && sourceType === "upload" && sourcePreviewUrl) {
      const cover = await client.query(
        `SELECT img.id, img.design_id, img.image_url, img.display_order
           FROM public.design_images img
          WHERE img.design_id = $1::uuid AND img.image_url = $2
          ORDER BY img.display_order, img.id LIMIT 1 FOR SHARE OF img`,
        [source.id, sourcePreviewUrl],
      );
      selectedImage = cover.rows[0] || null;
    }

    if (effectiveImageId) {
      const imageResult = await client.query(
        `
          SELECT
            img.id,
            img.design_id,
            img.image_url,
            img.display_order

          FROM public.design_images img

          WHERE img.id = $1::uuid
            AND img.design_id = $2::uuid

          LIMIT 1
          FOR SHARE OF img
        `,
        [effectiveImageId, source.id],
      );

      if (imageResult.rows.length === 0) {
        await client.query("ROLLBACK");
        transactionActive = false;
        return sendError(
          res,
          404,
          "That image is not available in this public Showcase design.",
          "SHOWCASE_IMAGE_NOT_AVAILABLE",
        );
      }

      selectedImage = imageResult.rows[0];

      if (!normalizeEditorImageUrl(selectedImage.image_url)) {
        await client.query("ROLLBACK");
        transactionActive = false;
        return sendError(
          res,
          409,
          "The selected Showcase image is not available for import.",
          "SHOWCASE_IMAGE_SOURCE_INVALID",
        );
      }
    }

    /* ----------------------------------------------------
       Owner's original native Fashion Editor project is reused
       ONLY when no individual gallery image was requested.
       Source project data is never exposed to other Creators.
       ---------------------------------------------------- */
    const mayCopyLayers = sourceIsOwnedByCreator ||
      (source.is_editable === true && source.allow_remix === true);
    let sourceEditorProject = null;

    if (
      !selectedImage &&
      !isMultiImageRequest &&
      sourceType === "fashion_editor" &&
      mayCopyLayers && isPositiveBigIntId(source.editor_project_id)
    ) {
      const sourceProjectResult = await client.query(
        `
          SELECT
            id,
            owner_id,
            title,
            preview_url

          FROM editor_projects

          WHERE id = $1
            AND owner_id = $2

          LIMIT 1
          FOR SHARE
        `,
        [source.editor_project_id, source.owner_id],
      );

      sourceEditorProject = sourceProjectResult.rows[0] || null;
    }

    if (
      !selectedImage &&
      !isMultiImageRequest &&
      sourceIsOwnedByCreator &&
      sourceEditorProject &&
      String(sourceEditorProject.owner_id) === String(creatorId)
    ) {
      await client.query("COMMIT");
      transactionActive = false;
      return res.status(200).json({
        status: "success",
        message: "The existing Fashion Editor project is ready.",
        data: {
          project_id: sourceEditorProject.id,
          title: sourceEditorProject.title,
          mode: "original",
          reused: true,
          source_image_id: null,
          source_showcase_design_id: source.id,
          original_design_id: source.original_design_id || source.id,
        },
      });
    }

    /* ----------------------------------------------------
       Find an existing private project using the appropriate
       unique index, avoiding any cross-image reuse.
       ---------------------------------------------------- */
    const existingProjectSql = isMultiImageRequest
      ? `
          SELECT
            id, owner_id, title, schema_version, preview_url,
            source_project_id, source_design_id, source_image_id,
            source_image_ids, version, created_at, updated_at
          FROM editor_projects
          WHERE owner_id = $1
            AND source_image_ids = $2::uuid[]
          LIMIT 1
          FOR SHARE
        `
      : selectedImage
        ? `
          SELECT
            id, owner_id, title, schema_version, preview_url,
            source_project_id, source_design_id, source_image_id,
            version, created_at, updated_at
          FROM editor_projects
          WHERE owner_id = $1
            AND source_image_id = $2::uuid
          LIMIT 1
          FOR SHARE
        `
        : `
          SELECT
            id, owner_id, title, schema_version, preview_url,
            source_project_id, source_design_id, source_image_id,
            version, created_at, updated_at
          FROM editor_projects
          WHERE owner_id = $1
            AND source_design_id = $2::uuid
          LIMIT 1
          FOR SHARE
        `;

    const existingLookupId = isMultiImageRequest
      ? canonicalMultiImageIds
      : selectedImage
        ? selectedImage.id
        : source.id;
    const existingProjectResult = await client.query(existingProjectSql, [
      creatorId,
      existingLookupId,
    ]);

    if (existingProjectResult.rows.length > 0) {
      const existing = existingProjectResult.rows[0];
      await client.query("COMMIT");
      transactionActive = false;
      return res.status(200).json({
        status: "success",
        message: "Your existing private Fashion Editor project is ready.",
        data: {
          ...existing,
          project_id: existing.id,
          mode: isMultiImageRequest
            ? "multi_image_import"
            : selectedImage
              ? "image_import"
              : existing.source_project_id
                ? "project_copy"
                : sourcePreviewUrl
                  ? "image_import"
                  : "blank_import",
          reused: true,
          source_image_id: selectedImage?.id || null,
          source_image_ids: canonicalMultiImageIds || null,
          source_showcase_design_id: source.id,
          original_design_id: source.original_design_id || source.id,
        },
      });
    }

    /* ----------------------------------------------------
       Build a private project. An explicit image always takes
       precedence over the original source design's cover or
       published Editor snapshot. No client URL is accepted.
       ---------------------------------------------------- */
    const requestedTitle = cleanText(req.body?.title, MAX_TITLE_LENGTH);
    const imageSuffix = isMultiImageRequest
      ? ` — ${selectedImages.length} Images`
      : selectedImage
        ? ` — Image ${Number(selectedImage.display_order) || 1}`
        : "";
    const derivedTitle = sourceIsOwnedByCreator
      ? `${sourceTitle}${imageSuffix}`
      : `${sourceTitle}${imageSuffix} Editor Copy`;
    const projectTitle =
      requestedTitle ||
      cleanText(derivedTitle, MAX_TITLE_LENGTH) ||
      "Showcase Design";

    const resolvedPreviewUrl = isMultiImageRequest
      ? normalizeEditorImageUrl(selectedImages[0]?.image_url)
      : selectedImage
        ? normalizeEditorImageUrl(selectedImage.image_url)
        : sourcePreviewUrl ||
          (sourceIsOwnedByCreator
            ? cleanText(sourceEditorProject?.preview_url, 2048)
            : null) ||
          null;

    let projectValidation = null;
    let sourceProjectId = null;
    let projectMode = null;

    // Only legacy/design-level opening may copy the PUBLISHED snapshot.
    // Do not clone the owner's live project_data for another user.
    if (
      !selectedImage &&
      !isMultiImageRequest &&
      sourceType === "fashion_editor" &&
      mayCopyLayers && source.canvas_state
    ) {
      let publishedProjectData = null;
      try {
        publishedProjectData = JSON.parse(JSON.stringify(source.canvas_state));
      } catch {
        publishedProjectData = null;
      }

      if (
        publishedProjectData &&
        isPlainObject(publishedProjectData.document)
      ) {
        publishedProjectData.document.name = projectTitle;
      }

      if (publishedProjectData) {
        const publishedValidation =
          validateEditorProjectPayload(publishedProjectData);

        if (!publishedValidation.error) {
          projectValidation = publishedValidation;
          sourceProjectId = sourceEditorProject?.id || null;
          projectMode = "project_copy";
        } else {
          console.warn(
            "Public Showcase published snapshot is invalid; falling back to public preview.",
            {
              designId: source.id,
              sourceProjectId: sourceEditorProject?.id || null,
            },
          );
        }
      }
    }

    if (!projectValidation) {
      if (!isMultiImageRequest && !normalizeEditorImageUrl(resolvedPreviewUrl)) {
        await client.query("ROLLBACK");
        transactionActive = false;
        return sendError(res, 409, "This design has no usable public preview. Choose another image.", "SHOWCASE_PREVIEW_UNAVAILABLE");
      }
      const generatedProject = isMultiImageRequest
        ? createShowcaseMultiImageEditorProject({
            title: projectTitle,
            images: selectedImages,
            sourceDesignId: source.id,
          })
        : createShowcaseImageEditorProject({
            title: projectTitle,
            previewUrl: resolvedPreviewUrl,
            sourceDesignId: source.id,
          });
      const generatedValidation =
        validateEditorProjectPayload(generatedProject);

      if (generatedValidation.error) {
        await client.query("ROLLBACK");
        transactionActive = false;
        return sendError(
          res,
          500,
          "A Fashion Editor project could not be prepared from this Showcase design.",
          "SHOWCASE_EDITOR_PROJECT_BUILD_FAILED",
        );
      }

      projectValidation = generatedValidation;
      sourceProjectId = null;
      projectMode = isMultiImageRequest ? "multi_image_import" : "image_import";
    }

    /* ----------------------------------------------------
       Insert with BOTH source identifiers, leaving the unused
       one NULL. Each conflict target uses its own partial unique
       index to prevent duplicate projects on concurrent clicks.
       ---------------------------------------------------- */
    if(source.owner_role==="designer"){
      projectValidation.serializedProject=JSON.stringify({...projectValidation.projectData,
        editorSourceGuard:{designId:source.id,designerId:source.owner_id}});
    }
    const conflictSql = isMultiImageRequest
      ? `ON CONFLICT (owner_id, source_image_ids)
         WHERE source_image_ids IS NOT NULL DO NOTHING`
      : selectedImage
        ? `ON CONFLICT (owner_id, source_image_id)
         WHERE source_image_id IS NOT NULL DO NOTHING`
        : `ON CONFLICT (owner_id, source_design_id)
         WHERE source_design_id IS NOT NULL DO NOTHING`;

    const insertResult = await client.query(
      `
        INSERT INTO editor_projects (
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          source_design_id,
          source_image_id,
          source_image_ids,
          version,
          created_at,
          updated_at
        )
        VALUES (
          $1,
          $2,
          $3::jsonb,
          $4,
          $5,
          $6,
          $7::uuid,
          $8::uuid,
          $9::uuid[],
          1,
          NOW(),
          NOW()
        )
        ${conflictSql}
        RETURNING
          id, owner_id, title, schema_version,
          preview_url, source_project_id, source_design_id,
          source_image_id, source_image_ids, version, created_at, updated_at
      `,
      [
        creatorId,
        projectTitle,
        projectValidation.serializedProject,
        projectValidation.schemaVersion,
        resolvedPreviewUrl,
        sourceProjectId,
        selectedImage || isMultiImageRequest ? null : source.id,
        selectedImage?.id || null,
        canonicalMultiImageIds || null,
      ],
    );

    // The uniqueness constraint can produce no RETURNING row when a
    // concurrent request already created this very image/design project.
    let returnedProject = insertResult.rows[0] || null;
    const reused = !returnedProject;

    if (!returnedProject) {
      const concurrentResult = await client.query(existingProjectSql, [
        creatorId,
        existingLookupId,
      ]);

      if (concurrentResult.rows.length === 0) {
        throw new Error(
          "The Showcase Editor project conflict could not be reconciled.",
        );
      }
      returnedProject = concurrentResult.rows[0];
    }

    await client.query("COMMIT");
    transactionActive = false;

    return res.status(reused ? 200 : 201).json({
      status: "success",
      message: reused
        ? "Your existing private Fashion Editor project is ready."
        : projectMode === "project_copy"
          ? "A private Fashion Editor copy was created. The original design was not changed."
          : projectMode === "multi_image_import"
            ? "The selected Showcase images were opened together as editable layers in a private Fashion Editor project."
            : projectMode === "image_import"
              ? "The selected Showcase image was opened in its own private Fashion Editor project."
              : "A new private Fashion Editor project was created from this Showcase item.",
      data: {
        ...returnedProject,
        project_id: returnedProject.id,
        mode: projectMode,
        reused,
        source_image_id: selectedImage?.id || null,
        source_image_ids: canonicalMultiImageIds || null,
        source_showcase_design_id: source.id,
        original_design_id: source.original_design_id || source.id,
      },
    });
  } catch (error) {
    if (client && transactionActive) {
      await rollbackQuietly(client);
      transactionActive = false;
    }

    console.error("Open Showcase design in Fashion Editor failed:", error);

    if (error.code === "23503") {
      return sendError(
        res,
        409,
        "The Showcase source is no longer available.",
        "SHOWCASE_EDITOR_SOURCE_UNAVAILABLE",
      );
    }

    return sendError(
      res,
      500,
      "The Showcase design could not be opened in Fashion Editor.",
      "SHOWCASE_OPEN_IN_EDITOR_FAILED",
    );
  } finally {
    if (client) client.release();
  }
};

/*=========================================================
REMIX CREATOR SHOWCASE FASHION EDITOR DESIGN

POST
/api/v1/creators/showcase/:designId/remix

Creates a brand-new private editor_projects row for the
authenticated Creator.

The original Showcase design and original editor project
are never modified.

Requirements:

- public
- published
- Creator Studio item
- source_type = fashion_editor
- is_editable = TRUE
- allow_remix = TRUE

The new editor project records:

source_project_id = source Showcase editor project ID

If the remix is later shared to Showcase, the share flow
resolves original_design_id automatically.
=========================================================*/

exports.remixCreatorShowcaseDesign = async (req, res) => {
  const creatorId = getAuthenticatedCreatorId(req);

  const designId = cleanText(
    req.params?.designId || req.params?.showcaseId || req.body?.design_id,
    100,
  );

  if (!creatorId) {
    return sendError(
      res,
      401,
      "Authentication is required.",
      "AUTHENTICATION_REQUIRED",
    );
  }

  if (normalizeToken(req?.user?.role) !== "creator") {
    return sendError(
      res,
      403,
      "Only Creator accounts can remix Creator Showcase designs.",
      "CREATOR_REQUIRED",
    );
  }

  if (!isUuid(designId)) {
    return sendError(
      res,
      400,
      "A valid Showcase design ID is required.",
      "INVALID_SHOWCASE_DESIGN_ID",
    );
  }

  let client;
  let transactionActive = false;

  try {
    client = await db.connect();

    await client.query("BEGIN");
    transactionActive = true;

    /*---------------------------------------------------
      Resolve Remixable Creator Showcase Design

      creator-studio internal tag prevents this Creator-only
      route from silently becoming a Designer remix route.
      ---------------------------------------------------*/

    const sourceResult = await client.query(
      `
        SELECT
          d.id,
          d.owner_id,
          d.title,
          d.watermarked_preview_url,
          d.editor_project_id,
          d.original_design_id,
          d.source_type,
          d.is_editable,
          d.allow_remix,

          d.canvas_state AS project_data

        FROM designs d

        INNER JOIN editor_projects ep
          ON ep.id = d.editor_project_id AND ep.owner_id = d.owner_id

        WHERE d.id = $1
          AND d.is_public = TRUE
          AND d.is_published = TRUE
          AND d.source_type = 'fashion_editor'
          AND d.is_editable = TRUE
          AND d.allow_remix = TRUE
          AND COALESCE(d.tags, ARRAY[]::text[])
              @> ARRAY['creator-studio']::text[]

        LIMIT 1

        FOR SHARE OF d, ep
      `,
      [designId],
    );

    if (sourceResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionActive = false;

      return sendError(
        res,
        404,
        "This Showcase design is not available for remixing.",
        "SHOWCASE_DESIGN_NOT_REMIXABLE",
      );
    }

    const source = sourceResult.rows[0];

    const requestedTitle = cleanText(
      req.body?.title || `${source.title || "Fashion Design"} Remix`,
      MAX_TITLE_LENGTH,
    );

    const remixTitle = requestedTitle || "Fashion Design Remix";

    /*---------------------------------------------------
      Deep-copy + Validate Editable State
      ---------------------------------------------------*/

    let clonedProjectData;

    try {
      clonedProjectData = JSON.parse(JSON.stringify(source.project_data));
    } catch {
      await client.query("ROLLBACK");
      transactionActive = false;

      return sendError(
        res,
        400,
        "The source Fashion Editor project cannot be copied.",
        "INVALID_SOURCE_EDITOR_PROJECT",
      );
    }

    if (isPlainObject(clonedProjectData?.document)) {
      clonedProjectData.document.name = remixTitle;
    }

    const projectValidation = validateEditorProjectPayload(clonedProjectData);

    if (projectValidation.error) {
      await client.query("ROLLBACK");
      transactionActive = false;

      return sendError(
        res,
        400,
        "The source Fashion Editor project is not valid for remixing.",
        "INVALID_SOURCE_EDITOR_PROJECT",
      );
    }

    /*---------------------------------------------------
      Create Private Remix Project

      owner_id changes to the remixer.

      source_project_id points to the source project's ID.

      Nothing is written to the original project.
      ---------------------------------------------------*/

    const remixResult = await client.query(
      `
        INSERT INTO editor_projects (
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          version,
          created_at,
          updated_at
        )

        VALUES (
          $1,
          $2,
          $3::jsonb,
          $4,
          $5,
          $6,
          1,
          NOW(),
          NOW()
        )

        RETURNING
          id,
          owner_id,
          title,
          project_data,
          schema_version,
          preview_url,
          source_project_id,
          version,
          created_at,
          updated_at
      `,
      [
        creatorId,
        remixTitle,
        projectValidation.serializedProject,
        projectValidation.schemaVersion,
        source.watermarked_preview_url || null,
        source.editor_project_id,
      ],
    );

    await client.query("COMMIT");
    transactionActive = false;

    const remixProject = remixResult.rows[0];

    return res.status(201).json({
      status: "success",

      message:
        "A private Fashion Editor remix was created successfully. The original design was not changed.",

      data: {
        ...remixProject,

        source_showcase_design_id: source.id,

        original_design_id: source.original_design_id || source.id,
      },
    });
  } catch (error) {
    if (client && transactionActive) {
      await rollbackQuietly(client);
      transactionActive = false;
    }

    console.error("Creator Showcase remix failed:", error);

    if (error.code === "23503") {
      return sendError(
        res,
        409,
        "The source Fashion Editor project is no longer available.",
        "REMIX_SOURCE_UNAVAILABLE",
      );
    }

    return sendError(
      res,
      500,
      "The Showcase design could not be remixed.",
      "CREATOR_SHOWCASE_REMIX_FAILED",
    );
  } finally {
    if (client) {
      client.release();
    }
  }
};
