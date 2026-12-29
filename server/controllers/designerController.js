"use strict";

const crypto = require("crypto");
const db = require("../config/db");
const designerName = require("../services/designerName");

/*=========================================================
Configuration
=========================================================*/

const SHOWCASE_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const SHOWCASE_MAX_IMAGE_BYTES = 15 * 1024 * 1024;

const EDITOR_PROJECT_MAX_BYTES = 25 * 1024 * 1024;

const EDITOR_PROJECT_SCHEMA_MAX = 100;

/*=========================================================
Showcase Taxonomy
=========================================================*/

const classification = require("../services/designClassification");
const { SHOWCASE_ITEM_TYPES, SHOWCASE_FIT_TYPES, SHOWCASE_SIZE_CATEGORIES, SHOWCASE_AUDIENCES, SHOWCASE_MATERIALS, SHOWCASE_WEAR_CATEGORIES, SHOWCASE_SEASONS } = classification;

const SHOWCASE_STYLE_AESTHETICS = new Set([
  "Summer Outfit",
  "Winter Outfit",
  "Beach / Resort",
  "Travel Outfit",
  "Cozy / Lounge",
  "Grunge",
  "Vintage / Retro",
  "Minimalist",
  "Ethnic / Traditional",
  "Boho / Bohemian",
  "Party / Night Out",
  "Business Professional",
  "Formal / Office",
  "Athleisure",
  "Casual",
  // Also accept values from existing designer drafts.
  "Minimalist / Basics",
  "Streetwear",
  "Classic",
  "Modern",
  "Luxury",
  "Vintage",
  "Bohemian",
  "Avant-Garde",
  "Sporty",
  "Preppy",
  "Y2K",
  "Sustainable / Organic",
]);


/*=========================================================
General Helpers
=========================================================*/

function getAuthenticatedUserId(req) {
  return String(req?.user?.id || req?.user?._id || "").trim();
}

function cleanText(value, maxLength = 1000) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function parseArrayValue(value) {
  if (Array.isArray(value)) {
    return value;
  }

  const text = String(value ?? "").trim();

  if (!text) {
    return [];
  }

  try {
    const parsed = JSON.parse(text);

    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Fall through to comma-separated parsing.
  }

  return text.split(",");
}

function uniqueCleanValues(values, maximumLength) {
  const uniqueValues = new Map();

  values.forEach((value) => {
    const cleaned = cleanText(value, maximumLength);

    if (!cleaned) {
      return;
    }

    const key = cleaned.toLowerCase();

    if (!uniqueValues.has(key)) {
      uniqueValues.set(key, cleaned);
    }
  });

  return Array.from(uniqueValues.values());
}

function normalizeShowcaseTag(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\//g, " ")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function createShowcaseSlug(title) {
  const normalized = String(title ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);

  const slugBase = normalized || "showcase-design";

  const suffix = crypto.randomBytes(4).toString("hex");

  return `${slugBase}-${suffix}`;
}

function createSku(prefix = "DSN-SHW") {
  return `${prefix}-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

function parseBoolean(value, fallback = false) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    return value === 1;
  }

  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();

  if (["true", "1", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["false", "0", "no", "off"].includes(normalized)) {
    return false;
  }

  return fallback;
}

function isPositiveBigIntId(value) {
  return /^[1-9]\d*$/.test(String(value ?? "").trim());
}

function parseJsonObject(value) {
  if (isPlainObject(value)) {
    return value;
  }

  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  try {
    const parsed = JSON.parse(value);

    return isPlainObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/*=========================================================
Project Validation
=========================================================*/

const {validateProjectHardware}=require("../services/hardwareRules");
function validateProjectPayload(rawProjectData) {
  const projectData = parseJsonObject(rawProjectData);

  if (!projectData) {
    return {
      error: "A valid Fashion Editor project_data object is required.",
    };
  }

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

  const title = cleanText(projectData.document?.name, 120);

  return {
    projectData,
    serializedProject,
    schemaVersion,
    title,
  };
}

/*=========================================================
Showcase Validation
=========================================================*/

function collectShowcaseInput(body, defaults = {}, descriptionLimit = 2000) {
  const title = cleanText(body?.title ?? defaults.title, 120);

  const description = cleanText(
    body?.description ?? defaults.description,
    descriptionLimit,
  );

  const itemType = cleanText(body?.item_type ?? defaults.itemType, 60);

  const fitType = cleanText(body?.fit_type ?? defaults.fitType, 60);

  const sizeCategory = cleanText(
    body?.size_category ?? defaults.sizeCategory,
    60,
  );

  const audience = cleanText(body?.audience ?? defaults.audience, 60);

  const wearCategory = cleanText(
    body?.wear_category ?? defaults.wearCategory,
    60,
  );

  const styleAesthetic = cleanText(
    body?.style_aesthetic ?? defaults.styleAesthetic,
    60,
  );

  const season = cleanText(body?.season ?? defaults.season, 60);

  const materials = uniqueCleanValues(
    parseArrayValue(body?.materials ?? defaults.materials),
    60,
  );

  const tags = uniqueCleanValues(
    parseArrayValue(body?.tags ?? defaults.tags),
    40,
  );

  return {
    title,
    description,
    itemType,
    fitType,
    sizeCategory,
    audience,
    wearCategory,
    styleAesthetic,
    season,
    materials,
    tags,
  };
}

function validateShowcaseInput(input, useDiscovery = false, editor = false) {
  const minTitle = editor ? 2 : 3;
  const minDescription = editor ? 10 : 20;
  const maxTags = editor ? 12 : 10;
  if (input.title.length < minTitle) {
    return `The design title must contain at least ${minTitle} characters.`;
  }

  if (input.description.length < minDescription) {
    return `The design description must contain at least ${minDescription} characters.`;
  }

  const choiceChecks = [
    [input.itemType, SHOWCASE_ITEM_TYPES, "clothing item type"],
    [input.fitType, SHOWCASE_FIT_TYPES, "fit type"],
    [input.sizeCategory, SHOWCASE_SIZE_CATEGORIES, "size category"],
    [input.audience, SHOWCASE_AUDIENCES, "audience"],
    [input.wearCategory, SHOWCASE_WEAR_CATEGORIES, "wear category"],
    ...(useDiscovery ? [] : [[input.styleAesthetic, SHOWCASE_STYLE_AESTHETICS, "outfit type"]]),
    [input.season, SHOWCASE_SEASONS, "season"],
  ];

  const invalidChoice = choiceChecks.find(
    ([value, allowedValues]) => !value || !allowedValues.has(value),
  );

  if (invalidChoice) {
    return `Select a valid ${invalidChoice[2]}.`;
  }

  if (input.materials.length > 5) {
    return "Select no more than 5 materials.";
  }

  const invalidMaterial = input.materials.find(
    (material) => !SHOWCASE_MATERIALS.has(material),
  );

  if (invalidMaterial) {
    return `${invalidMaterial} is not a valid material.`;
  }

  if (input.tags.length > maxTags) {
    return `Add no more than ${maxTags} custom search tags.`;
  }

  return "";
}

function buildProcessedTags(input) {
  const attributeValues = [
    input.itemType,
    input.fitType,
    input.sizeCategory,
    input.audience,
    input.wearCategory,
    input.styleAesthetic,
    input.season,
    ...input.materials,
    ...input.tags,
  ];

  return [
    ...new Set(attributeValues.map(normalizeShowcaseTag).filter(Boolean)),
  ].slice(0, 30);
}

function validateUploadedPreview(req, { required = true } = {}) {
  if (!req.file) {
    return required ? "A display image is required for the showcase." : "";
  }

  if (!req.file.path) {
    return "The uploaded preview did not return a valid storage path.";
  }

  if (req.file.mimetype && !SHOWCASE_IMAGE_TYPES.has(req.file.mimetype)) {
    return "Only JPG, PNG and WEBP images are accepted.";
  }

  const uploadedFileSize = Number(req.file.size);

  if (
    Number.isFinite(uploadedFileSize) &&
    uploadedFileSize > SHOWCASE_MAX_IMAGE_BYTES
  ) {
    return "The showcase image must not exceed 15 MB.";
  }

  return "";
}

/*=========================================================
Response and Database Helpers
=========================================================*/

function sendError(res, statusCode, message, details) {
  const payload = {
    status: statusCode >= 500 ? "error" : "fail",

    message,
  };

  if (details !== undefined) {
    payload.details = details;
  }

  return res.status(statusCode).json(payload);
}

async function rollbackQuietly(client) {
  try {
    await client.query("ROLLBACK");
  } catch (rollbackError) {
    console.error("Transaction rollback failed:", rollbackError);
  }
}

function sendDatabaseError(res, error, fallbackMessage) {
  if (error?.code === "23505") {
    return sendError(res, 409, "A record with this identifier already exists.");
  }

  if (error?.code === "23503") {
    return sendError(res, 409, "A required related record no longer exists.");
  }

  if (error?.code === "23514") {
    return sendError(
      res,
      400,
      "One or more values are not allowed by the current database constraints.",
    );
  }

  if (error?.code === "22P02") {
    return sendError(
      res,
      400,
      "One or more values are incompatible with the database structure.",
    );
  }

  return sendError(res, 500, fallbackMessage);
}

/*=========================================================
Get Private Designer Dashboard
=========================================================*/

exports.getDashboard = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  try {
    const stats = await db.query(
      `
            SELECT
              w.available_balance,

              (
                SELECT COUNT(*)
                FROM designs
                WHERE owner_id = $1
              ) AS total_designs,

              (
                SELECT COUNT(*)
                FROM editor_projects
                WHERE owner_id = $1
              ) AS total_editor_projects,

              dp.avg_rating,
              dp.xp_points

            FROM designer_wallets w

            JOIN designer_profiles dp
              ON w.user_id =
                 dp.user_id

            WHERE w.user_id = $1

            LIMIT 1
          `,
      [userId],
    );

    if (stats.rows.length === 0) {
      return sendError(res, 404, "Designer profile or wallet not found.");
    }

    return res.status(200).json({
      status: "success",

      data: stats.rows[0],
    });
  } catch (error) {
    console.error("Dashboard database mapping error:", error);

    return sendDatabaseError(res, error, "Dashboard synchronization failed.");
  }
};

/*=========================================================
Upload Manual Showcase Design

Manual uploads are always:

source_type       = upload
editor_project_id = NULL
is_editable       = false
allow_remix       = false
original_design_id = NULL
=========================================================*/

const gallery = require("../services/designerGallery");
exports.getPrivateGalleryImage = (req, res) => gallery.serve(db, req, res);

exports.uploadShowcaseDesign = async (req, res) => {
  const transaction = { commitStarted: false };
  try {
    return await persistGallery(req, res, transaction);
  } finally {
    // A lost COMMIT response can still mean success. Never delete assets in that case.
    if (!transaction.commitStarted) await gallery.discard(req.files || []);
  }
};

async function persistGallery(req, res, transaction) {
  const ownerId = getAuthenticatedUserId(req);
  const visibility = req.body?.visibility ?? "public";
  if (!["public", "private"].includes(visibility)) {
    return sendError(res, 400, "Visibility must be public or private.");
  }
  const publish = visibility === "public";

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  const files = req.files || (req.file ? [req.file] : []);
  if (files.some(file => file.designerUpload && file.privateGallery !== !publish)) {
    return sendError(res, 400, "Gallery visibility changed during upload.");
  }
  const fileError = files.length ? files.map(file=>validateUploadedPreview({file},{required:true})).find(Boolean) : "Select at least one image.";
  const cover=Number(req.body?.cover_index ?? 0);
  const labels=String(req.body?.image_labels || "").split("|");
  if(files.length>6 || !Number.isInteger(cover) || cover<0 || cover>=files.length ||
    (req.body?.image_labels && (labels.length!==files.length || labels.some(label=>!["Sketch","Final design","Front","Back","Detail","Other"].includes(label))))){
    return sendError(res,400,"Check the gallery images and cover.");
  }

  if (fileError) {
    return sendError(res, 400, fileError);
  }

  const showcaseInput = collectShowcaseInput(req.body);

  const validationError = validateShowcaseInput(showcaseInput, req.body?.showcase_term_ids !== undefined);

  if (validationError) {
    return sendError(res, 400, validationError);
  }

  const previewUrl = files[cover].path;

  const slug = createShowcaseSlug(showcaseInput.title);

  const autoSku = createSku("DSN-SHW");

  let client;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    const selection = await classification.resolve(client, req.body, showcaseInput);
    const processedTags = buildProcessedTags(showcaseInput);
    const result = await client.query(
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
              0,
              $6::jsonb,
              $7,
              $8,
              'sketch',
              'commercial',
              $9,
              NULL,
              $10,
              $10,
              'upload',
              NULL,
              FALSE,
              FALSE,
              NULL,
              NOW(),
              NOW()
            )
            RETURNING
              id,
              owner_id,
              title,
              sku,
              slug,
              description,
              style_category,
              tags,
              product_type,
              license_type,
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
        ownerId,
        showcaseInput.title,
        autoSku,
        slug,
        showcaseInput.description,
        JSON.stringify([]),
        showcaseInput.styleAesthetic,
        processedTags,
        previewUrl,
        publish,
      ],
    );

    for(const [index,file] of files.entries()){
      await client.query(`INSERT INTO public.design_images
        (design_id,image_url,cloudinary_public_id,display_order,image_label)
        VALUES ($1,$2,$3,$4,$5)`,[result.rows[0].id,file.path,file.filename,index+1,labels[index]||null]);
    }
    await classification.save(client, result.rows[0], selection);
    transaction.commitStarted = true;
    await client.query("COMMIT");
    return res.status(201).json({
      status: "success",

      message: publish ? "Design published to the showcase successfully." : "Private design saved.",

      data: {
        ...result.rows[0],

        showcase_attributes: {
          item_type: showcaseInput.itemType,

          fit_type: showcaseInput.fitType,

          size_category: showcaseInput.sizeCategory,

          audience: showcaseInput.audience,

          materials: showcaseInput.materials,

          wear_category: showcaseInput.wearCategory,

          style_aesthetic: showcaseInput.styleAesthetic,

          season: showcaseInput.season,
        },
      },
    });
  } catch (error) {
    if (client) await rollbackQuietly(client);
    if (error instanceof classification.InvalidSelection) return sendError(res, 400, error.message);
    console.error("Showcase upload failed:", error);

    return sendDatabaseError(
      res,
      error,
      "The design could not be published to the showcase.",
    );
  } finally {
    client?.release();
  }
};

/*=========================================================
List Designer Editor Projects
=========================================================*/

exports.getMyEditorProjects = async (req, res) => {
  const ownerId = getAuthenticatedUserId(req);

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  try {
    const result = await db.query(
      `
            SELECT
              ep.id,
              ep.owner_id,
              ep.title,
              ep.schema_version,
              ep.preview_url,
              COALESCE(NULLIF(ep.project_data->>'thumbnail', ''), ep.preview_url) AS thumbnail,
              ep.source_project_id,
              ep.version,
              ep.created_at,
              ep.updated_at,

              d.id AS showcase_design_id,
              d.slug AS showcase_slug,
              d.is_public AS showcase_is_public,
              d.is_published AS showcase_is_published,
              d.allow_remix AS showcase_allow_remix

            FROM editor_projects ep

            LEFT JOIN LATERAL (
              SELECT
                id,
                slug,
                is_public,
                is_published,
                allow_remix

              FROM designs

              WHERE owner_id =
                    ep.owner_id

                AND editor_project_id =
                    ep.id

                AND source_type =
                    'fashion_editor'

              ORDER BY
                updated_at DESC

              LIMIT 1
            ) d ON TRUE

            WHERE ep.owner_id = $1

            ORDER BY
              ep.updated_at DESC
          `,
      [ownerId],
    );

    return res.status(200).json({
      status: "success",

      results: result.rows.length,

      data: result.rows,
    });
  } catch (error) {
    console.error("Editor project list failed:", error);

    return sendDatabaseError(
      res,
      error,
      "Editor projects could not be loaded.",
    );
  }
};

/*=========================================================
Create Editable Fashion Editor Project
=========================================================*/

exports.createEditorProject = async (req, res) => {
  const ownerId = getAuthenticatedUserId(req);

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  const projectValidation = validateProjectPayload(req.body?.project_data);

  if (projectValidation.error) {
    return sendError(res, 400, projectValidation.error);
  }

  const title = cleanText(
    req.body?.title || projectValidation.title || "Untitled Fashion Design",
    120,
  );

  if (!title) {
    return sendError(res, 400, "A project title is required.");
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
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [ownerId + ":" + saveKey]);
      const existing = await client.query("SELECT * FROM editor_projects WHERE owner_id=$1 AND project_data->>'cloudSaveKey'=$2 LIMIT 1", [ownerId, saveKey]);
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
        ownerId,
        title,
        projectValidation.serializedProject,
        projectValidation.schemaVersion,
      ],
    );

    if (client) await client.query("COMMIT");
    return res.status(201).json({
      status: "success",

      message: "Fashion Editor project created successfully.",

      data: result.rows[0],
    });
  } catch (error) {
    if (client) await rollbackQuietly(client);
    console.error("Editor project creation failed:", error);

    return sendDatabaseError(
      res,
      error,
      "The editor project could not be created.",
    );
  } finally {
    client?.release();
  }
};

/*=========================================================
Get Owned Fashion Editor Project
=========================================================*/

exports.getEditorProject = async (req, res) => {
  const ownerId = getAuthenticatedUserId(req);

  const projectId = String(req.params?.projectId ?? "").trim();

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isPositiveBigIntId(projectId)) {
    return sendError(res, 400, "A valid editor project ID is required.");
  }

  try {
    const result = await db.query(
      `
            SELECT
              ep.id,
              ep.owner_id,
              ep.title,
              ep.project_data,
              ep.schema_version,
              ep.preview_url,
              ep.source_project_id,
              ep.version,
              ep.created_at,
              ep.updated_at,

              d.id AS showcase_design_id,
              d.slug AS showcase_slug,
              d.allow_remix AS showcase_allow_remix,
              d.is_public AS showcase_is_public,
              d.is_published AS showcase_is_published

            FROM editor_projects ep

            LEFT JOIN LATERAL (
              SELECT
                id,
                slug,
                allow_remix,
                is_public,
                is_published

              FROM designs

              WHERE owner_id =
                    ep.owner_id

                AND editor_project_id =
                    ep.id

                AND source_type =
                    'fashion_editor'

              ORDER BY
                updated_at DESC

              LIMIT 1
            ) d ON TRUE

            WHERE ep.id = $1
              AND ep.owner_id = $2

            LIMIT 1
          `,
      [projectId, ownerId],
    );

    if (result.rows.length === 0) {
      return sendError(res, 404, "Editor project not found.");
    }

    return res.status(200).json({
      status: "success",

      data: result.rows[0],
    });
  } catch (error) {
    console.error("Editor project retrieval failed:", error);

    return sendDatabaseError(
      res,
      error,
      "The editor project could not be loaded.",
    );
  }
};

/*=========================================================
Update Owned Fashion Editor Project
=========================================================*/

exports.updateEditorProject = async (req, res) => {
  const ownerId = getAuthenticatedUserId(req);

  const projectId = String(req.params?.projectId ?? "").trim();

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isPositiveBigIntId(projectId)) {
    return sendError(res, 400, "A valid editor project ID is required.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const existingResult = await client.query(
      `
            SELECT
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

            FROM editor_projects

            WHERE id = $1
              AND owner_id = $2

            LIMIT 1

            FOR UPDATE
          `,
      [projectId, ownerId],
    );

    if (existingResult.rows.length === 0) {
      await rollbackQuietly(client);

      return sendError(res, 404, "Editor project not found.");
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
        await rollbackQuietly(client);

        return sendError(
          res,
          400,
          "expected_version must be a positive integer.",
        );
      }

      if (expectedVersion !== Number(existingProject.version)) {
        await rollbackQuietly(client);

        return sendError(
          res,
          409,
          "This project has changed since it was opened. Reload the latest version before saving again.",
          {
            current_version: Number(existingProject.version),
          },
        );
      }
    }

    let nextProjectData = existingProject.project_data;

    let nextSchemaVersion = Number(existingProject.schema_version) || 2;

    if (req.body?.project_data !== undefined) {
      const projectValidation = validateProjectPayload(req.body.project_data);

      if (projectValidation.error) {
        await rollbackQuietly(client);

        return sendError(res, 400, projectValidation.error);
      }

      nextProjectData = { ...projectValidation.projectData, cloudSaveKey: existingProject.project_data?.cloudSaveKey };

      nextSchemaVersion = projectValidation.schemaVersion;
    }

    const nextTitle = cleanText(
      req.body?.title ??
        nextProjectData?.document?.name ??
        existingProject.title,
      120,
    );

    if (!nextTitle) {
      await rollbackQuietly(client);

      return sendError(res, 400, "A project title is required.");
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
        ownerId,
      ],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: "Fashion Editor project saved successfully.",

      data: updateResult.rows[0],
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Editor project update failed:", error);

    return sendDatabaseError(
      res,
      error,
      "The editor project could not be saved.",
    );
  } finally {
    client.release();
  }
};

/*=========================================================
Share Fashion Editor Project to Showcase
=========================================================*/

exports.shareEditorProject = async (req, res) => {
  const ownerId = getAuthenticatedUserId(req);

  const projectId = String(req.params?.projectId ?? "").trim();

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isPositiveBigIntId(projectId)) {
    return sendError(res, 400, "A valid editor project ID is required.");
  }

  const previewValidationError = validateUploadedPreview(req, {
    required: false,
  });

  if (previewValidationError) {
    return sendError(res, 400, previewValidationError);
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const projectResult = await client.query(
      `
            SELECT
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

            FROM editor_projects

            WHERE id = $1
              AND owner_id = $2

            LIMIT 1

            FOR UPDATE
          `,
      [projectId, ownerId],
    );

    if (projectResult.rows.length === 0) {
      await rollbackQuietly(client);

      return sendError(res, 404, "Editor project not found.");
    }

    const project = projectResult.rows[0];

    const showcaseInput = collectShowcaseInput(req.body, {
      title: project.title,

      itemType: "Other",

      fitType: "Regular Fit",

      sizeCategory: "Standard Size",

      audience: "Unisex",

      materials: [],

      wearCategory: "Casual Wear",

      styleAesthetic: "Modern",

      season: "All Season",

      tags: [],
    }, 3000);

    const validationError = validateShowcaseInput(showcaseInput, req.body?.showcase_term_ids !== undefined, true);

    if (validationError) {
      await rollbackQuietly(client);

      return sendError(res, 400, validationError);
    }

    const selection = await classification.resolve(client, req.body, showcaseInput);
    const allowRemix = parseBoolean(req.body?.allow_remix, false);

    const processedTags = buildProcessedTags(showcaseInput);

    const existingShowcaseResult = await client.query(
      `
            SELECT
              id,
              slug,
              watermarked_preview_url,
              created_at

            FROM designs

            WHERE owner_id = $1
              AND editor_project_id = $2
              AND source_type =
                  'fashion_editor'

            ORDER BY
              updated_at DESC

            LIMIT 1

            FOR UPDATE
          `,
      [ownerId, projectId],
    );

    const existingShowcase = existingShowcaseResult.rows[0] || null;

    const previewUrl =
      req.file?.path ||
      project.preview_url ||
      existingShowcase?.watermarked_preview_url ||
      null;

    if (!previewUrl) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "A preview image is required the first time an editor project is shared.",
      );
    }

    let originalDesignId = null;

    if (project.source_project_id) {
      const sourceDesignResult = await client.query(
        `
              SELECT id

              FROM designs

              WHERE editor_project_id = $1
                AND source_type =
                    'fashion_editor'
                AND is_public = TRUE
                AND is_published = TRUE

              ORDER BY
                updated_at DESC

              LIMIT 1
            `,
        [project.source_project_id],
      );

      originalDesignId = sourceDesignResult.rows[0]?.id || null;
    }

    let showcaseResult;
    let statusCode;
    let message;

    if (existingShowcase) {
      showcaseResult = await client.query(
        `
              UPDATE designs

              SET
                title = $1,
                description = $2,
                canvas_state = $3::jsonb,
                style_category = $4,
                tags = $5,
                watermarked_preview_url = $6,
                is_public = TRUE,
                is_published = TRUE,
                source_type =
                    'fashion_editor',
                editor_project_id = $7,
                is_editable = TRUE,
                allow_remix = $8,
                original_design_id = $9,
                updated_at = NOW()

              WHERE id = $10
                AND owner_id = $11

              RETURNING
                id,
                owner_id,
                title,
                sku,
                slug,
                description,
                style_category,
                tags,
                product_type,
                license_type,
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
          showcaseInput.title,
          showcaseInput.description,
          JSON.stringify(project.project_data),
          showcaseInput.styleAesthetic,
          processedTags,
          previewUrl,
          projectId,
          allowRemix,
          originalDesignId,
          existingShowcase.id,
          ownerId,
        ],
      );

      statusCode = 200;

      message = "Showcase publication updated successfully.";
    } else {
      const slug = createShowcaseSlug(showcaseInput.title);

      const sku = createSku("DSN-EDT");

      showcaseResult = await client.query(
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
                0,
                $6::jsonb,
                $7,
                $8,
                'sketch',
                'commercial',
                $9,
                NULL,
                TRUE,
                TRUE,
                'fashion_editor',
                $10,
                TRUE,
                $11,
                $12,
                NOW(),
                NOW()
              )
              RETURNING
                id,
                owner_id,
                title,
                sku,
                slug,
                description,
                style_category,
                tags,
                product_type,
                license_type,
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
          ownerId,
          showcaseInput.title,
          sku,
          slug,
          showcaseInput.description,
          JSON.stringify(project.project_data),
          showcaseInput.styleAesthetic,
          processedTags,
          previewUrl,
          projectId,
          allowRemix,
          originalDesignId,
        ],
      );

      statusCode = 201;

      message = "Fashion Editor project shared to the showcase successfully.";
    }

    await client.query(
      `
          UPDATE editor_projects

          SET
            title = $1,
            preview_url = $2,
            updated_at = NOW()

          WHERE id = $3
            AND owner_id = $4
        `,
      [showcaseInput.title, previewUrl, projectId, ownerId],
    );

    await classification.save(client, showcaseResult.rows[0], selection);
    await client.query("COMMIT");

    return res.status(statusCode).json({
      status: "success",

      message,

      data: {
        ...showcaseResult.rows[0],

        showcase_attributes: {
          item_type: showcaseInput.itemType,

          fit_type: showcaseInput.fitType,

          size_category: showcaseInput.sizeCategory,

          audience: showcaseInput.audience,

          materials: showcaseInput.materials,

          wear_category: showcaseInput.wearCategory,

          style_aesthetic: showcaseInput.styleAesthetic,

          season: showcaseInput.season,
        },
      },
    });
  } catch (error) {
    await rollbackQuietly(client);

    if (error instanceof classification.InvalidSelection) return sendError(res, 400, error.message);
    console.error("Editor project sharing failed:", error);

    return sendDatabaseError(
      res,
      error,
      "The editor project could not be shared to the showcase.",
    );
  } finally {
    client.release();
  }
};

/*=========================================================
Remix Shared Fashion Editor Project

A remix always creates a private copy owned by the current
designer. It never modifies the original project.
=========================================================*/

exports.remixEditorProject = async (req, res) => {
  const ownerId = getAuthenticatedUserId(req);

  const sourceProjectId = String(req.params?.projectId ?? "").trim();

  if (!ownerId) {
    return sendError(res, 401, "Authentication is required.");
  }

  if (!isPositiveBigIntId(sourceProjectId)) {
    return sendError(res, 400, "A valid source editor project ID is required.");
  }

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    const sourceResult = await client.query(
      `
            SELECT ep.id, ep.owner_id, d.title,
                   d.canvas_state AS project_data,
                   d.watermarked_preview_url AS preview_url,
                   d.id AS source_design_id,
                   d.slug AS source_design_slug
              FROM editor_projects ep
              JOIN designs d ON d.editor_project_id = ep.id AND d.owner_id = ep.owner_id
              JOIN users u ON u.id = d.owner_id
             WHERE ep.id = $1
               AND d.source_type = 'fashion_editor'
               AND d.is_editable IS TRUE
               AND d.allow_remix IS TRUE
               AND d.is_public IS TRUE
               AND d.is_published IS TRUE
               AND (u.role = 'creator' OR (u.role = 'designer' AND u.approval_status = 'approved'))
             ORDER BY d.updated_at DESC
             LIMIT 1
             FOR SHARE OF d, ep
          `,
      [sourceProjectId],
    );

    if (sourceResult.rows.length === 0) {
      await rollbackQuietly(client);

      return sendError(
        res,
        404,
        "This Fashion Editor project is unavailable for remixing.",
      );
    }

    const sourceProject = sourceResult.rows[0];

    if (String(sourceProject.owner_id) === ownerId) {
      await rollbackQuietly(client);

      return sendError(
        res,
        400,
        "You own this project. Open and edit the original instead of remixing it.",
      );
    }

    const remixTitle = cleanText(
      req.body?.title || `${sourceProject.title} — Remix`,
      120,
    );

    const clonedProjectData = JSON.parse(
      JSON.stringify(sourceProject.project_data),
    );

    const timestamp = new Date().toISOString();

    if (isPlainObject(clonedProjectData?.document)) {
      clonedProjectData.document = {
        ...clonedProjectData.document,

        id: `document-${crypto.randomUUID()}`,

        name: remixTitle,

        createdAt: timestamp,

        updatedAt: timestamp,
      };
    }

    if (isPlainObject(clonedProjectData)) clonedProjectData.exportedAt = timestamp;
    const published = validateProjectPayload(clonedProjectData);
    if (published.error) {
      await rollbackQuietly(client);
      return sendError(res, 409, "The published design cannot be remixed.");
    }

    const insertResult = await client.query(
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
        ownerId,
        remixTitle,
        published.serializedProject,
        published.schemaVersion,
        sourceProject.preview_url,
        sourceProject.id,
      ],
    );

    await client.query("COMMIT");

    return res.status(201).json({
      status: "success",

      message: "A private remix project was created successfully.",

      data: {
        ...insertResult.rows[0],

        source_design_id: sourceProject.source_design_id,

        source_design_slug: sourceProject.source_design_slug,
      },
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Editor project remix failed:", error);

    return sendDatabaseError(
      res,
      error,
      "The remix project could not be created.",
    );
  } finally {
    client.release();
  }
};

/*=========================================================
Fetch Designer Inventory
=========================================================*/

exports.getMyInventory = async (req, res) => {
  res.set?.("Cache-Control", "private, no-store");
  const userId = getAuthenticatedUserId(req);

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  // Portfolio uses the full inventory. Project folders request one page.
  const { collection, page = "1", limit = "12" } = req.query || {};
  const paged = collection !== undefined;
  if (paged && (!["uploads", "published"].includes(collection) ||
      !/^[1-9][0-9]{0,5}$/.test(page) || !/^[1-9][0-9]?$/.test(limit) || Number(limit) > 48)) {
    return sendError(res, 400, "Invalid project collection or page.");
  }
  const pageSize = Number(limit);
  const filter = collection === "published"
    ? "AND is_public AND is_published"
    : "AND COALESCE(source_type, 'upload') = 'upload' AND editor_project_id IS NULL";

  try {
    const designs = await db.query(
      `
            SELECT
              id,
              owner_id,
              sku,
              slug,
              title,
              base_price,
              watermarked_preview_url,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', img.id, 'image_url', img.image_url,
                    'image_label', img.image_label, 'display_order', img.display_order) ORDER BY img.display_order)
                FROM public.design_images img WHERE img.design_id = designs.id
              ), '[]'::jsonb) AS images,
              description,
              category_id,
              (SELECT jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug)
               FROM design_categories c WHERE c.id = designs.category_id) AS category,
              style_category,
              tags,
              product_type,
              is_public,
              is_published,
              source_type,
              editor_project_id,
              is_editable,
              allow_remix,
              original_design_id,
              created_at,
              updated_at

            FROM designs

            WHERE owner_id = $1
              ${paged ? filter : ""}
            ORDER BY created_at DESC, id DESC
            ${paged ? "LIMIT $2 OFFSET $3" : ""}
          `,
      paged ? [userId, pageSize + 1, (Number(page) - 1) * pageSize] : [userId],
    );

    const rows = paged ? designs.rows.slice(0, pageSize) : designs.rows;
    return res.status(200).json({
      status: "success",
      results: rows.length,
      data: rows,
      ...(paged && { pagination: { page: Number(page), has_more: designs.rows.length > pageSize } }),
    });
  } catch (error) {
    console.error("Inventory fetch database error:", error);

    return sendDatabaseError(res, error, "Error fetching inventory.");
  }
};

/*=========================================================
Get Designer Review Statistics
=========================================================*/

exports.getMyReviews = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  try {
    const result = await db.query(
      `
            SELECT
              avg_rating,
              total_completed_bookings

            FROM designer_profiles

            WHERE user_id = $1

            LIMIT 1
          `,
      [userId],
    );

    if (result.rows.length === 0) {
      return sendError(res, 404, "Designer profile not found.");
    }

    return res.status(200).json({
      status: "success",

      data: result.rows[0],
    });
  } catch (error) {
    console.error("Review aggregation error:", error);

    return sendDatabaseError(res, error, "Error loading reviews.");
  }
};

/*=========================================================
Get Public Designer Profile
=========================================================*/

exports.getPublicProfile = async (req, res) => {
  const userId = String(req.params?.userId ?? "").trim();

  if (!userId) {
    return sendError(res, 400, "A designer ID is required.");
  }

  try {
    const profileQuery = await db.query(
      `
            SELECT
              dp.*,
              u.full_name,
              u.profile_image_url,
              u.created_at AS joined_at,

              COALESCE(
                JSON_AGG(
                  JSON_BUILD_OBJECT(
                    'id',
                      d.id,

                    'owner_id',
                      d.owner_id,

                    'title',
                      d.title,

                    'slug',
                      d.slug,

                    'description',
                      d.description,

                    'watermarked_preview_url',
                      d.watermarked_preview_url,

                    'product_type',
                      d.product_type,

                    'style_category',
                      d.style_category,

                    'tags',
                      d.tags,

                    'base_price',
                      d.base_price,

                    'source_type',
                      d.source_type,

                    'editor_project_id',
                      d.editor_project_id,

                    'is_editable',
                      d.is_editable,

                    'allow_remix',
                      d.allow_remix,

                    'original_design_id',
                      d.original_design_id,

                    'created_at',
                      d.created_at,

                    'updated_at',
                      d.updated_at
                  )

                  ORDER BY
                    d.created_at DESC
                )

                FILTER (
                  WHERE d.id IS NOT NULL

                    AND d.is_public =
                        TRUE

                    AND d.is_published =
                        TRUE
                ),

                '[]'::json
              ) AS public_portfolio

            FROM designer_profiles dp

            JOIN users u
              ON dp.user_id =
                 u.id

            LEFT JOIN designs d
              ON dp.user_id =
                 d.owner_id

            WHERE dp.user_id = $1

            GROUP BY
              dp.user_id,
              u.id
          `,
      [userId],
    );

    if (profileQuery.rows.length === 0) {
      return sendError(res, 404, "Designer catalog entry not found.");
    }

    return res.status(200).json({
      status: "success",

      data: { ...profileQuery.rows[0], commission_rate: undefined },
    });
  } catch (error) {
    console.error("Public profile fetch failed:", error);

    return sendDatabaseError(
      res,
      error,
      "Failed to recover designer profile data.",
    );
  }
};

/*=========================================================
Update Professional Designer Profile
=========================================================*/

exports.updateProfile = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  const { bio, portfolio_url, address_line, city, country } = req.body || {};

  const display = await designerName(req.body?.full_name, db);
  if (display.error) return sendError(res, display.status || 400, display.error);
  const rate = req.body?.starting_rate;
  if (rate != null && rate !== "" && (!/^\d+(\.\d{1,2})?$/.test(String(rate)) || Number(rate) < 200 || Number(rate) > 9999999999.99)) {
    return res.status(400).json({ message: "Enter a starting rate of at least $200." });
  }
  const newProfileImage = req.file?.path || null;

  const safeBio = bio === undefined ? null : cleanText(bio, 2000);

  const safePortfolio =
    portfolio_url === undefined ? null : cleanText(portfolio_url, 500);

  const safeAddress =
    address_line === undefined ? null : cleanText(address_line, 255);

  const safeCity = city === undefined ? null : cleanText(city, 100);

  const safeCountry = country === undefined ? null : cleanText(country, 100);

  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           profile_image_url = COALESCE($2, profile_image_url),
           updated_at = NOW()
       WHERE id = $3`,
      [display.name, newProfileImage, userId],
    );

    await client.query(
      `
          INSERT INTO designer_profiles (
            user_id,
            bio,
            portfolio_url,
            address_line,
            city,
            country
          )
          VALUES (
            $1,
            COALESCE($2, ''),
            COALESCE($3, ''),
            COALESCE($4, ''),
            COALESCE($5, ''),
            COALESCE($6, '')
          )

          ON CONFLICT (user_id)

          DO UPDATE SET
            bio =
              COALESCE(
                $2,
                designer_profiles.bio
              ),

            portfolio_url =
              COALESCE(
                $3,
                designer_profiles
                  .portfolio_url
              ),

            address_line =
              COALESCE(
                $4,
                designer_profiles
                  .address_line
              ),

            city =
              COALESCE(
                $5,
                designer_profiles.city
              ),

            country =
              COALESCE(
                $6,
                designer_profiles
                  .country
              )
        `,
      [userId, safeBio, safePortfolio, safeAddress, safeCity, safeCountry],
    );

    if (rate !== undefined) {
      await client.query("UPDATE designer_profiles SET starting_rate=$1 WHERE user_id=$2", [rate || null, userId]);
    }
    const updatedRecord = await client.query(
      `
            SELECT
              u.id,
              u.full_name,
              u.email,
              u.profile_image_url,
              u.role,
              u.approval_status,

              dp.bio,
              dp.starting_rate, dp.portfolio_url,
              dp.address_line,
              dp.city,
              dp.country,
              dp.tier,
              dp.xp_points

            FROM users u

            LEFT JOIN designer_profiles dp
              ON u.id =
                 dp.user_id

            WHERE u.id = $1

            LIMIT 1
          `,
      [userId],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      status: "success",

      message: "Professional designer profile updated successfully.",

      data: updatedRecord.rows[0],
    });
  } catch (error) {
    await rollbackQuietly(client);

    console.error("Profile database save failure:", error);

    return sendDatabaseError(res, error, "Profile update failed.");
  } finally {
    client.release();
  }
};

/*=========================================================
Fetch Current Designer Profile
=========================================================*/

exports.getMe = async (req, res) => {
  const userId = getAuthenticatedUserId(req);

  if (!userId) {
    return sendError(res, 401, "Authentication is required.");
  }

  try {
    const result = await db.query(
      `
            SELECT
              u.id,
              u.full_name,
              u.email,
              u.profile_image_url,
              u.role,
              u.approval_status,

              dp.bio,
              dp.starting_rate, dp.portfolio_url,
              dp.address_line,
              dp.city,
              dp.country,
              dp.tier,
              dp.xp_points

            FROM users u

            LEFT JOIN designer_profiles dp
              ON u.id =
                 dp.user_id

            WHERE u.id = $1

            LIMIT 1
          `,
      [userId],
    );

    if (result.rows.length === 0) {
      return sendError(res, 404, "Designer profile not found.");
    }

    return res.status(200).json({
      status: "success",

      data: result.rows[0],
    });
  } catch (error) {
    console.error("Profile extraction failed:", error);

    return sendDatabaseError(res, error, "Error retrieving profile.");
  }
};
