"use strict";

/*

=========================================================

DesignByYou

Creator Showcase Controller

Version 5.3 — Showcase Detail Gallery + 11-Region 3D Shirt

=========================================================

PURPOSE

---------------------------------------------------------

Creator Showcase is a creative discovery surface.

It may display public/published work owned by:

- Creators

- approved Designers

It is NOT:

- ecommerce

- a marketplace

- checkout

- a product store

- design purchasing

- licensing

=========================================================

DISCOVERY TAXONOMY

=========================================================

Showcase discovery navigation is database-driven:

showcase_discovery_terms

Groups:

- style

- garment

- occasion

Endpoint:

GET

/api/v1/creator-showcase/discovery

=========================================================

DESIGN TAXONOMY

=========================================================

Design discovery relationships are stored through:

design_showcase_terms

Example:

Design

    ↓

Streetwear   → style

Dresses      → garment

Graduation   → occasion

The Showcase pipeline can now filter relationally:

GET

/api/v1/creator-showcase/pipeline?term=streetwear

GET

/api/v1/creator-showcase/pipeline?term=dresses

GET

/api/v1/creator-showcase/pipeline?term=graduation

This is the canonical filtering method for:

- Browse by Style

- Browse by Garment

- Browse by Occasion

- Trending Styles

=========================================================

LEGACY / COMPATIBILITY FILTERS

=========================================================

The pipeline still supports:

search

style

category

These remain useful for:

- free-text search

- older designs without Showcase-term relationships

- compatibility during migration

The new `term` filter is the authoritative relational

discovery filter.

=========================================================

OWNER MODEL

=========================================================

Every Showcase design exposes generic owner fields:

owner_id

owner_role

owner_name

owner_avatar

Designer-specific information is available only when the

owner is actually a Designer.

=========================================================

CREATOR FASHION EDITOR REMIX MODEL

=========================================================

Creator-owned Showcase items may expose safe remix

capability metadata:

source_type

is_editable

allow_remix

original_design_id

can_remix

A Showcase item is remixable through the Creator flow only

when:

owner_role = creator

source_type = fashion_editor

is_editable = TRUE

allow_remix = TRUE

Designer-owned Showcase items are never enabled for this

Creator-only remix flow.

The public Showcase API does NOT expose:

editor_project_id

project_data

canvas_state

The authenticated remix endpoint resolves the underlying

Fashion Editor project internally from the public design ID.

=========================================================

SECURITY

=========================================================

Showcase endpoints never expose:

- email

- canvas_state

- raw editable source

- editor_project_id

- payment information

- price

- licensing information

Safe Creator Fashion Editor capability metadata may be

returned:

- source_type

- is_editable

- allow_remix

- original_design_id

- can_remix

Designer-owned Showcase items always return can_remix as

FALSE through this Creator-only remix model.

=========================================================

*/

const db = require("../../config/db");

/*=========================================================

Configuration

=========================================================*/

const DEFAULT_PAGE = 1;

const DEFAULT_LIMIT = 30;

const MAX_LIMIT = 60;

const MAX_SEARCH_LENGTH = 100;

const MAX_STYLE_LENGTH = 80;

const MAX_CATEGORY_LENGTH = 120;

const MAX_TERM_LENGTH = 120;

const TOP_DESIGNERS_LIMIT = 5;

/*=========================================================

Helpers

=========================================================*/

function cleanText(value) {

  return String(value ?? "").trim();

}

function sendError(res, status, code, message) {

  return res.status(status).json({

    status: "error",

    code,

    message,

  });

}

function parsePositiveInteger(value, fallback) {

  if (value === undefined || value === null || value === "") {

    return fallback;

  }

  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed) || parsed < 1) {

    return null;

  }

  return parsed;

}

/*=========================================================

Discovery Slug Validation

=========================================================*/

function isValidDiscoverySlug(value) {

  if (!value) {

    return false;

  }

  /*

  Expected examples:

  minimalist

  streetwear

  dresses

  date-night

  graduation

  */ return /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(value);

}

/*=========================================================

GET SHOWCASE DISCOVERY

GET

/api/v1/creator-showcase/discovery

Returns active database-managed Showcase navigation.

Response:

{

    status: "success",

    data: {

        styles: [],

        garments: [],

        occasions: [],

        trending: []

    }

}

Trending contains active STYLE terms where:

is_trending = TRUE

=========================================================*/

exports.getShowcaseDiscovery = async (req, res) => {

  try {
    const categories = req.query?.gallery === "1" ? (await db.query(`
      SELECT dc.id, dc.slug, dc.name, dc.sort_order, count(u.id)::int AS design_count
      FROM design_categories dc
      LEFT JOIN designs d ON d.category_id = dc.id AND d.is_public AND d.is_published
      LEFT JOIN users u ON u.id = d.owner_id
        AND (u.role = 'creator' OR (u.role = 'designer' AND u.approval_status = 'approved'))
      WHERE dc.is_active
      GROUP BY dc.id, dc.slug, dc.name, dc.sort_order
      ORDER BY count(u.id) DESC, dc.sort_order, dc.name, dc.slug
    `)).rows : undefined;

    const result = await db.query(

      `

            SELECT

              id,

              group_type,

              name,

              slug,

              search_term,

              emoji,

              description,

              is_trending,

              sort_order

            FROM showcase_discovery_terms

            WHERE

              is_active = TRUE

            ORDER BY

              CASE group_type

                WHEN 'style'

                  THEN 1

                WHEN 'garment'

                  THEN 2

                WHEN 'occasion'

                  THEN 3

                ELSE 4

              END,

              sort_order ASC,

              name ASC

          `,

    );

    const styles = [];

    const garments = [];

    const occasions = [];

    const trending = [];

    for (const row of result.rows) {

      const term = {

        id: row.id,

        name: row.name,

        slug: row.slug,

        search_term: row.search_term,

        emoji: row.emoji || null,

        description: row.description || null,

        sort_order: row.sort_order,

      };

      if (row.group_type === "style") {

        styles.push(term);

        if (row.is_trending === true) {

          trending.push(term);

        }

        continue;

      }

      if (row.group_type === "garment") {

        garments.push(term);

        continue;

      }

      if (row.group_type === "occasion") {

        occasions.push(term);

      }

    }

    return res.status(200).json({

      status: "success",

      data: {

        categories,
        styles,

        garments,

        occasions,

        trending,

      },

    });

  } catch (error) {

    console.error("Creator Showcase discovery query error:", error);

    return sendError(

      res,

      500,

      "SHOWCASE_DISCOVERY_UNAVAILABLE",

      "Showcase discovery options are currently unavailable.",

    );

  }

};

/*=========================================================

GET SHOWCASE PIPELINE

GET

/api/v1/creator-showcase/pipeline

Supports:

?page=1

&limit=30

Free text:

&search=dress

Legacy compatibility:

&style=Streetwear

&category=dress

Canonical relational discovery:

&term=streetwear

&term=dresses

&term=graduation

=========================================================

TERM FILTER

=========================================================

The `term` parameter matches:

showcase_discovery_terms.slug

through:

design_showcase_terms

Example:

?term=graduation

means:

Return only designs with an active Graduation relationship.

No title/description/tag keyword matching is involved.

=========================================================

VISIBILITY RULE

=========================================================

A design must be:

is_public    = TRUE

is_published = TRUE

Designer-owned:

account must be approved

Creator-owned:

Creator accounts do not require admin approval

=========================================================*/

exports.getShowcase = async (req, res) => {

  try {

    /*=================================================

      Filters

      =================================================*/

    const search = cleanText(req.query.search);

    const style = cleanText(req.query.style);

    const category = cleanText(req.query.category);

    const term = cleanText(req.query.term).toLowerCase();

    const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);

    const requestedLimit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT);

    /*=================================================

      Pagination Validation

      =================================================*/

    if (page === null) {

      return sendError(

        res,

        400,

        "INVALID_PAGE",

        "Page must be a positive integer.",

      );

    }

    if (requestedLimit === null) {

      return sendError(

        res,

        400,

        "INVALID_LIMIT",

        "Limit must be a positive integer.",

      );

    }

    const limit = Math.min(requestedLimit, MAX_LIMIT);

    /*=================================================

      Filter Validation

      =================================================*/

    if (search.length > MAX_SEARCH_LENGTH) {

      return sendError(

        res,

        400,

        "SEARCH_TOO_LONG",

        `Search must not exceed ${MAX_SEARCH_LENGTH} characters.`,

      );

    }

    if (style.length > MAX_STYLE_LENGTH) {

      return sendError(

        res,

        400,

        "STYLE_TOO_LONG",

        `Style must not exceed ${MAX_STYLE_LENGTH} characters.`,

      );

    }

    if (category.length > MAX_CATEGORY_LENGTH) {

      return sendError(

        res,

        400,

        "CATEGORY_TOO_LONG",

        `Category must not exceed ${MAX_CATEGORY_LENGTH} characters.`,

      );

    }

    if (term.length > MAX_TERM_LENGTH) {

      return sendError(

        res,

        400,

        "TERM_TOO_LONG",

        `Discovery term must not exceed ${MAX_TERM_LENGTH} characters.`,

      );

    }

    if (term && !isValidDiscoverySlug(term)) {

      return sendError(

        res,

        400,

        "INVALID_DISCOVERY_TERM",

        "The selected Showcase discovery term is invalid.",

      );

    }

    /*=================================================

      Base Query

      =================================================*/

    const params = [];

    let query = `

        SELECT

          d.id AS design_id,

          d.title,

          d.slug,

          d.description,

          d.watermarked_preview_url,

          d.style_category,

          d.tags,

          d.created_at,
          d.updated_at,

          d.source_type,

          CASE

            WHEN u.role = 'creator'

              THEN COALESCE(d.is_editable, FALSE)

            ELSE FALSE

          END AS is_editable,

          CASE

            WHEN u.role = 'creator'

              THEN COALESCE(d.allow_remix, FALSE)

            ELSE FALSE

          END AS allow_remix,

          CASE

            WHEN u.role = 'creator'

              THEN d.original_design_id

            ELSE NULL

          END AS original_design_id,

          CASE

            WHEN u.role = 'creator'

              AND d.source_type = 'fashion_editor'

              AND COALESCE(d.is_editable, FALSE) = TRUE

              AND COALESCE(d.allow_remix, FALSE) = TRUE

              THEN TRUE

            ELSE FALSE

          END AS can_remix,

          dc.id AS category_id,

          dc.name AS category_name,

          dc.slug AS category_slug,

          u.id AS owner_id,

          u.role AS owner_role,

          u.full_name AS owner_name,

          u.profile_image_url AS owner_avatar,

          CASE

            WHEN u.role = 'designer'

              THEN u.id

            ELSE NULL

          END AS designer_id,

          CASE

            WHEN u.role = 'designer'

              THEN u.full_name

            ELSE NULL

          END AS designer_name,

          CASE

            WHEN u.role = 'designer'

              THEN u.profile_image_url

            ELSE NULL

          END AS designer_avatar,

          CASE

            WHEN u.role = 'designer'

              THEN TRUE

            ELSE FALSE

          END AS can_book_designer,

          CASE

            WHEN u.role = 'designer'

              THEN COALESCE(

                dp.avg_rating,

                0

              )

            ELSE 0

          END AS designer_avg_rating,

          CASE

            WHEN u.role = 'designer'

              THEN COALESCE(

                dp.total_completed_bookings,

                0

              )

            ELSE 0

          END AS total_completed_bookings

        FROM designs d

        INNER JOIN users u

          ON u.id =

             d.owner_id

        LEFT JOIN designer_profiles dp

          ON dp.user_id =

             u.id

         AND u.role =

             'designer'

        LEFT JOIN design_categories dc

          ON dc.id =

             d.category_id

        WHERE

          d.is_published =

            TRUE

          AND d.is_public =

            TRUE

          AND (

            u.role =

              'creator'

            OR (

              u.role =

                'designer'

              AND u.approval_status =

                'approved'

            )

          )

      `;

    /*=================================================

      Canonical Relational Discovery Filter

      term examples:

      streetwear

      dresses

      graduation

      date-night

      =================================================*/

    if (term) {

      params.push(term);

      const termIndex = params.length;

      query += `

          AND (EXISTS (

            SELECT 1

            FROM design_showcase_terms dst

            INNER JOIN showcase_discovery_terms sdt

              ON sdt.id =

                 dst.term_id

            WHERE

              dst.design_id =

                d.id

              AND sdt.is_active =

                TRUE

              AND LOWER(

                sdt.slug

              ) = LOWER(

                $${termIndex}

              )

          ) OR EXISTS (
            SELECT 1 FROM showcase_discovery_terms outfit
            WHERE outfit.group_type = 'style' AND outfit.is_active
              AND LOWER(outfit.slug) = LOWER($${termIndex})
              AND LOWER(outfit.name) = LOWER(d.style_category)
          ))
        `;

    }

    /*=================================================

      Legacy Style Filter

      Kept for compatibility.

      New Browse-by-Style navigation should use:

      ?term=<style-slug>

      =================================================*/

    if (style) {

      params.push(style);

      query += `

          AND LOWER(

            d.style_category

          ) = LOWER(

            $${params.length}

          )

        `;

    }

    /*=================================================

      General Category Filter

      Uses:

      designs.category_id

          ↓

      design_categories.slug

      =================================================*/

    if (category) {

      params.push(category);

      query += `

          AND dc.is_active AND LOWER(

            dc.slug

          ) = LOWER(

            $${params.length}

          )

        `;

    }

    /*=================================================

      Free-Text Search

      This remains intentionally separate from relational

      discovery filtering.

      Searches:

      - title

      - description

      - owner

      - style

      - general category

      - exact normalized tag

      =================================================*/

    if (search) {

      const searchPattern = `%${search}%`;

      params.push(searchPattern);

      const patternIndex = params.length;

      params.push(search.toLowerCase());

      const exactTagIndex = params.length;

      query += `

          AND (

            d.title ILIKE

              $${patternIndex}

            OR d.description ILIKE

              $${patternIndex}

            OR u.full_name ILIKE

              $${patternIndex}

            OR d.style_category ILIKE

              $${patternIndex}

            OR dc.name ILIKE

              $${patternIndex}

            OR $${exactTagIndex}

              = ANY(

                  COALESCE(

                    d.tags,

                    ARRAY[]::text[]

                  )

                )

          )

        `;

    }

    /*=================================================

      Pagination

      =================================================*/

    const offset = (page - 1) * limit;

    /*

      Fetch one extra result to determine hasMore without

      an additional COUNT(*) query.

      */

    params.push(limit + 1);

    const limitIndex = params.length;

    params.push(offset);

    const offsetIndex = params.length;

    query += `

        ORDER BY

          d.created_at DESC,

          d.id DESC

        LIMIT

          $${limitIndex}

        OFFSET

          $${offsetIndex}

      `;

    /*=================================================

      Execute

      =================================================*/

    const result = await db.query(query, params);

    const hasMore = result.rows.length > limit;

    const designs = hasMore ? result.rows.slice(0, limit) : result.rows;

    return res.status(200).json({

      status: "success",

      results: designs.length,

      data: designs,

      filters: {

        search: search || null,

        style: style || null,

        category: category || null,

        term: term || null,

      },

      pagination: {

        page,

        limit,

        hasMore,

      },

    });

  } catch (error) {

    console.error("Creator Showcase pipeline query error:", error);

    return sendError(

      res,

      500,

      "SHOWCASE_UNAVAILABLE",

      "The Creator Showcase is currently unavailable.",

    );

  }

};

/*=========================================================

GET SINGLE SHOWCASE ITEM

GET

/api/v1/creator-showcase/item/:slug

Returns one safe public Showcase item and its ordered image gallery.

Also returns active relational Showcase classifications.

canvas_state is deliberately NOT returned.

Safe Creator Fashion Editor capability metadata may be

returned, but editor_project_id and project_data remain

private.

=========================================================*/

/*=========================================================

 Public 3D preview: deliberately read-only and derived ONLY from

 a public, published Fashion Editor garment. Never expose the

 underlying canvas_state, editing layers, project IDs or raw SVG.

=========================================================*/

const SHOWCASE_3D_REGIONS_BY_MODEL = Object.freeze({
  "agc-jacket": Object.freeze(["frontLeftBody","frontRightBody","backLeftBody","backRightBody","leftSleeve","rightSleeve","leftCuff","rightCuff","collar","leftPocket","rightPocket","frontPlacket"]),

  "leather-coat": Object.freeze(["frontLeftUpper","frontRightUpper","frontLeftLower","frontRightLower","backUpper","backLower","frontLeftSleeve","frontRightSleeve","backLeftSleeve","backRightSleeve","frontLeftLapel","frontRightLapel","backCollar"]),

  "kurta": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontNeckline", "backNeckline", "frontHem", "backHem"]),
  "suruwal": Object.freeze(["frontWaistband", "backWaistband", "frontLeftLeg", "frontRightLeg", "backLeftLeg", "backRightLeg"]),
  "tshirt": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontCollar", "backCollar"]),
  "oversized-tshirt": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontCollar", "backCollar", "frontHem", "backHem"]),
  "polo": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontLeftCuff", "frontRightCuff", "backLeftCuff", "backRightCuff", "frontCollar", "backCollar", "frontPlacket"]),
  "long-sleeve-tshirt": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontLeftCuff", "frontRightCuff", "backLeftCuff", "backRightCuff", "frontCollar", "backCollar"]),
  "crop-top": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontCollar", "backCollar", "frontHem", "backHem"]),
  "shirt": Object.freeze(["frontLeftBody", "frontRightBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontLeftCollar", "frontRightCollar", "backCollar", "frontPocket"]),
  "hoodie": Object.freeze(["frontBody", "backBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontHood", "backHood", "frontPocket", "frontHem", "backHem", "frontLeftCuff", "frontRightCuff", "backLeftCuff", "backRightCuff"]),
  "dress": Object.freeze(["frontBodice", "backBodice", "frontSkirt", "backSkirt", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontWaistband", "backWaistband", "frontNeckline", "backNeckline"]),
  "pants": Object.freeze(["frontWaistband", "backWaistband", "frontLeftLeg", "frontRightLeg", "backLeftLeg", "backRightLeg", "frontLeftPocket", "frontRightPocket", "backLeftPocket", "backRightPocket"]),
  "womens-blazer": Object.freeze(["frontLeftBody", "frontRightBody", "backBody", "sideLeftBody", "sideRightBody", "frontLeftSleeve", "frontRightSleeve", "backLeftSleeve", "backRightSleeve", "frontLeftLapel", "frontRightLapel", "topCollar", "backInnerCollar"]),
  "jeans": Object.freeze(["frontWaistband", "backWaistband", "frontLeftLeg", "frontRightLeg", "backLeftLeg", "backRightLeg", "frontLeftPocket", "frontRightPocket", "backLeftPocket", "backRightPocket"]),
  "skirt": Object.freeze(["frontWaistband", "backWaistband", "frontLeftPanel", "frontCentrePanel", "frontRightPanel", "backLeftPanel", "backCentrePanel", "backRightPanel"]),
});

const SHOWCASE_3D_MODEL_IDS = Object.freeze(Object.keys(SHOWCASE_3D_REGIONS_BY_MODEL));

const SHOWCASE_3D_HEX = /^#[0-9a-f]{6}$/i;

const SHOWCASE_3D_IMAGE =

  /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i;

const SHOWCASE_3D_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const SHOWCASE_3D_MAX_OUTPUT_BYTES = 300 * 1024;

let showcaseSharp;

function readShowcaseSharp() {

  if (showcaseSharp !== undefined) return showcaseSharp;

  try {

    showcaseSharp = require("sharp");

  } catch {

    showcaseSharp = null;

  }

  return showcaseSharp;

}

async function makePublic3DOverlay(raw) {

  if (typeof raw !== "string" || raw.length > 7_000_000) return null;

  const match = SHOWCASE_3D_IMAGE.exec(raw);

  if (!match) return null;

  const bytes = Buffer.from(match[2], "base64");

  if (!bytes.length || bytes.length > SHOWCASE_3D_MAX_IMAGE_BYTES) return null;

  const sharp = readShowcaseSharp();

  if (sharp) {

    try {

      const converted = await sharp(bytes, { limitInputPixels: 6_000_000 })

        .rotate()

        .resize({

          width: 768,

          height: 768,

          fit: "inside",

          withoutEnlargement: true,

        })

        .webp({ quality: 76, effort: 4 })

        .toBuffer();

      if (converted.length <= SHOWCASE_3D_MAX_OUTPUT_BYTES) {

        return `data:image/webp;base64,${converted.toString("base64")}`;

      }

    } catch (error) {

      // Invalid preview data must never fail the whole Showcase detail.

      console.warn("Public 3D overlay conversion skipped:", error?.message);

    }

    return null;

  }

  // A very small, already-flattened artwork can render without Sharp.

  // Larger artwork is omitted instead of exposing its full-resolution source.

  if (bytes.length <= SHOWCASE_3D_MAX_OUTPUT_BYTES) return raw;

  return null;

}

async function getPublicGarment3DPreview(designId) {

  // This query selects ONLY the published garment's appearance fields.

  // It never reads private projects or returns all of canvas_state to JS.

  const result = await db.query(

    `

      SELECT

        region.value #>> '{metadata,clothingTemplateId}' AS model,

        region.value #> '{metadata,clothingColours}' AS colours,

        region.value #> '{metadata,clothingArtwork}' AS artwork,
        m->'meshPulls' AS shape, m->'hardware3D' AS hardware,
        CASE WHEN m #>> '{paintStudio,projectionVersion}'='2'
          THEN m #> '{paintStudio,continuous}' END AS prints,
        ARRAY(SELECT a.key FROM jsonb_each(CASE WHEN jsonb_typeof(m->'clothingArtwork')='object'
          THEN m->'clothingArtwork' ELSE '{}'::jsonb END) AS a
          WHERE a.value->>'source'=m->'clothingArtworkLayers'->a.key->'studio'->>'source') AS aligned

      FROM public.designs d

      INNER JOIN public.users u ON u.id = d.owner_id

      CROSS JOIN LATERAL jsonb_each(

        CASE

          WHEN jsonb_typeof(d.canvas_state->'objects') = 'object'

          THEN d.canvas_state->'objects'

          ELSE '{}'::jsonb

        END

      ) AS region(key, value)
      CROSS JOIN LATERAL (SELECT region.value->'metadata' AS m) AS appearance

      WHERE d.id = $1::uuid

        AND d.source_type = 'fashion_editor'

        AND d.is_public = TRUE

        AND d.is_published = TRUE

        AND (

          u.role = 'creator'

          OR (u.role = 'designer' AND u.approval_status = 'approved')

        )

        AND region.value #>> '{metadata,clothingTemplateId}' = ANY($2::text[])

        AND region.value->>'visible' IS DISTINCT FROM 'false'

      ORDER BY region.value #>> '{metadata,clothingUpdatedAt}' DESC NULLS LAST

      LIMIT 1

    `,

    [designId, SHOWCASE_3D_MODEL_IDS],

  );

  const garment = result.rows[0];

  if (!garment) return null;

  // Only known garment types are allowed; model paths are never user supplied.

  const model = String(garment.model || "");

  const regionIds = SHOWCASE_3D_REGIONS_BY_MODEL[model];

  if (!regionIds) return null;

  const colours = {};

  const artwork = {};

  const rawColours =

    garment.colours && typeof garment.colours === "object"

      ? garment.colours

      : {};

  const rawArtwork =

    garment.artwork && typeof garment.artwork === "object"

      ? garment.artwork

      : {};

  // Only expose finite, bounded deformation vectors and flattened previews.
  const shape=Array.isArray(garment.shape)?garment.shape.slice(0,512).filter(p=>
    Array.isArray(p)&&p.length===7&&p.every(Number.isFinite)&&Math.hypot(...p.slice(0,3))<2&&
    p[3]>=.04&&p[3]<=.5&&Math.hypot(...p.slice(4))<=p[3]*.46):[];
  const s=garment.shape?.[0];
  if(s?.version===1 && Number.isSafeInteger(s.strokes) && s.strokes>0 &&
     Number.isInteger(s.points) && s.points>0 && s.points<=200000 &&
     Number.isInteger(s.layout) && s.layout>=0 && s.layout<=0xffffffff &&
     Number.isFinite(s.unit) && s.unit>0 && s.unit<=4/32767 &&
     typeof s.data==="string" && s.data.length%4===0 &&
     s.data.length<=4*Math.ceil((Math.ceil(s.points/8)+6*s.points)/3) &&
     /^[A-Za-z0-9+/]+={0,2}$/.test(s.data)){
    shape.unshift({version:1,points:s.points,strokes:s.strokes,layout:s.layout,unit:s.unit,data:s.data});
  }
  const prints={};
  const aligned=new Set(Array.isArray(garment.aligned)?garment.aligned:[]);
  for (const id of regionIds) {

    const colour = rawColours[id];

    colours[id] =

      typeof colour === "string" && SHOWCASE_3D_HEX.test(colour)

        ? colour

        : "#ffffff";

    const side=id.startsWith("back")?"back":"front";
    if(aligned.has(id)&&garment.prints?.[side]){
      if(!(side in prints))prints[side]=await makePublic3DOverlay(garment.prints[side]);
      if(prints[side]){
        artwork[id]={side,type:"image",fit:"fill"};
        continue;
      }
    }
    const source = await makePublic3DOverlay(rawArtwork[id]?.source);

    if (source) {

      // The 2D/3D editor already flattened its pattern, logos, and text into

      // one transparent image. Avoid sending the editable layer source here.

      artwork[id] = {

        source,

        type: "image",

        scale: 1,

        rotation: 0,

        offsetX: 0,

        offsetY: 0,

        opacity: 1,

        fit: "fill",

      };

    }

  }

  // Expose only bounded geometric data, never raw project metadata.
  const hardware = [];
  let hardwareBudget=2048;
  for (const item of Array.isArray(garment.hardware) ? garment.hardware : []) {
    if (!["zip","snap","button","seam"].includes(item?.kind) || !Array.isArray(item.path) ||
        !item.path.length || item.path.length > 49 || !item.path.every(p =>
          typeof p?.region==="string" && p.region.length<=100 && Number.isInteger(p.mesh) &&
          Array.isArray(p.vertices) && p.vertices.length===3 && p.vertices.every(Number.isInteger) &&
          Array.isArray(p.weights) && p.weights.length===3 && p.weights.every(Number.isFinite))) continue;
    hardwareBudget-=({button:1,snap:1,zip:24,seam:6})[item.kind];
    if(hardwareBudget<0)break;
    hardware.push({
      kind:item.kind, size:Number.isFinite(item.size)?item.size:1, open:Number.isFinite(item.open)?item.open:0,
      colour:typeof item.colour==="string" && SHOWCASE_3D_HEX.test(item.colour)?item.colour:"#baa16a",
      path:item.path.map(({region,mesh,vertices,weights,flip})=>({region,mesh,vertices,weights,flip:flip===true})),
    });
  }
  return { model, version: 1, colours, artwork, shape, prints, ...(hardware.length && {hardware}) };

}

exports.getShowcaseItem = async (req, res) => {

  const slug = cleanText(req.params.slug);

  if (!slug) {

    return sendError(

      res,

      400,

      "SHOWCASE_SLUG_REQUIRED",

      "A showcase item identifier is required.",

    );

  }

  if (slug.length > 200) {

    return sendError(

      res,

      400,

      "INVALID_SHOWCASE_SLUG",

      "The showcase item identifier is invalid.",

    );

  }

  try {

    const result = await db.query(

      `

            SELECT

              d.id AS design_id,

              d.title,

              d.slug,

              d.description,

              d.watermarked_preview_url,

              d.tags,

              d.style_category,

              d.created_at,

              d.source_type,

              CASE

                WHEN u.role = 'creator'

                  THEN COALESCE(d.is_editable, FALSE)

                ELSE FALSE

              END AS is_editable,

              CASE

                WHEN u.role = 'creator'

                  THEN COALESCE(d.allow_remix, FALSE)

                ELSE FALSE

              END AS allow_remix,

              CASE

                WHEN u.role = 'creator'

                  THEN d.original_design_id

                ELSE NULL

              END AS original_design_id,

              CASE

                WHEN u.role = 'creator'

                  AND d.source_type = 'fashion_editor'

                  AND COALESCE(d.is_editable, FALSE) = TRUE

                  AND COALESCE(d.allow_remix, FALSE) = TRUE

                  THEN TRUE

                ELSE FALSE

              END AS can_remix,

              dc.id AS category_id,

              dc.name AS category_name,

              dc.slug AS category_slug,

              u.id AS owner_id,

              u.role AS owner_role,

              u.full_name AS owner_name,

              u.profile_image_url AS owner_avatar,

              CASE

                WHEN u.role =

                  'designer'

                THEN u.id

                ELSE NULL

              END AS designer_id,

              CASE

                WHEN u.role =

                  'designer'

                THEN u.full_name

                ELSE NULL

              END AS designer_name,

              CASE

                WHEN u.role =

                  'designer'

                THEN u.profile_image_url

                ELSE NULL

              END AS designer_avatar,

              CASE

                WHEN u.role =

                  'designer'

                THEN TRUE

                ELSE FALSE

              END AS can_book_designer,

              CASE

                WHEN u.role =

                  'designer'

                THEN dp.bio

                ELSE NULL

              END AS designer_bio,

              CASE

                WHEN u.role =

                  'designer'

                THEN dp.portfolio_url

                ELSE NULL

              END AS portfolio_url,

              CASE

                WHEN u.role =

                  'designer'

                THEN dp.city

                ELSE NULL

              END AS city,

              CASE

                WHEN u.role =

                  'designer'

                THEN COALESCE(

                  dp.avg_rating,

                  0

                )

                ELSE 0

              END AS designer_avg_rating,

              CASE

                WHEN u.role =

                  'designer'

                THEN COALESCE(

                  dp.total_completed_bookings,

                  0

                )

                ELSE 0

              END AS total_completed_bookings,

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

                        CASE sdt.group_type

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

                  INNER JOIN showcase_discovery_terms sdt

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

            INNER JOIN users u

              ON u.id =

                 d.owner_id

            LEFT JOIN designer_profiles dp

              ON dp.user_id =

                 u.id

             AND u.role =

                 'designer'

            LEFT JOIN design_categories dc

              ON dc.id =

                 d.category_id

            WHERE

              d.slug =

                $1

              AND d.is_published =

                TRUE

              AND d.is_public =

                TRUE

              AND (

                u.role =

                  'creator'

                OR (

                  u.role =

                    'designer'

                  AND u.approval_status =

                    'approved'

                )

              )

            LIMIT 1

          `,

      [slug],

    );

    if (result.rows.length === 0) {

      return sendError(

        res,

        404,

        "SHOWCASE_ITEM_NOT_FOUND",

        "Showcase item not found.",

      );

    }

    /*=========================================================

      PUBLIC SHOWCASE IMAGE GALLERY

      This handler has already verified that the design is

      public, published, and belongs to either a Creator

      or an approved Designer.

      The public response exposes only image URLs and their

      display positions — never Cloudinary public IDs or

      private editable project data.

      Older installations may not yet have design_images.

      Preserve their single-cover behavior during rollout.

    =========================================================*/

    const design = result.rows[0];

    let images = [];

    const galleryTable = await db.query(

      "SELECT to_regclass('public.design_images') AS table_name",

    );

    if (galleryTable.rows[0]?.table_name) {

      const galleryResult = await db.query(

        `

          SELECT

            di.id,

            di.image_url,

            di.display_order

          FROM public.design_images di

          INNER JOIN public.designs d

            ON d.id = di.design_id

          INNER JOIN public.users u

            ON u.id = d.owner_id

          WHERE di.design_id = $1::uuid

            AND d.is_public = TRUE

            AND d.is_published = TRUE

            AND (

              u.role = 'creator'

              OR (

                u.role = 'designer'

                AND u.approval_status = 'approved'

              )

            )

          ORDER BY di.display_order ASC

          LIMIT 6

        `,

        [design.design_id],

      );

      images = galleryResult.rows.map((row) => ({

        id: row.id,

        image_url: row.image_url,

        display_order: Number(row.display_order),

      }));

    }

    // Existing single-image previews and Fashion Editor publications

    // have no design_images rows; use their established cover image.

    if (!images.length && design.watermarked_preview_url) {

      images = [

        {

          id: null,

          image_url: design.watermarked_preview_url,

          display_order: 1,

        },

      ];

    }

    // Only public/published appearance is revealed. This cannot grant remix

    // rights or expose privately saved project/layer metadata.

    let preview3d = null;

    if (design.source_type === "fashion_editor") {

      try {

        preview3d = await getPublicGarment3DPreview(design.design_id);

      } catch (previewError) {

        console.error(

          "Showcase 3D preview could not be prepared:",

          previewError,

        );

        // Preserve the public image gallery if an older schema lacks 3D fields.

      }

    }

    return res.status(200).json({

      status: "success",

      data: {

        ...design,

        images,

        image_count: images.length,

        preview_3d: preview3d,

      },

    });

  } catch (error) {

    console.error("Creator Showcase item query error:", error);

    return sendError(

      res,

      500,

      "SHOWCASE_ITEM_UNAVAILABLE",

      "Unable to load the showcase item.",

    );

  }

};

/*=========================================================

GET TOP DESIGNERS

GET

/api/v1/creator-showcase/top-designers

This endpoint remains Designer-only because its purpose is

featured Designer discovery.

=========================================================*/

exports.getTopDesigners = async (req, res) => {

  try {

    const result = await db.query(

      `

            SELECT

              u.id AS designer_id,

              u.full_name AS designer_name,

              u.profile_image_url AS designer_avatar,

              COALESCE(

                dp.avg_rating,

                0

              ) AS avg_rating,

              COALESCE(

                dp.total_completed_bookings,

                0

              ) AS total_completed_bookings

            FROM users u

            LEFT JOIN designer_profiles dp

              ON dp.user_id =

                 u.id

            WHERE

              u.role =

                'designer'

              AND u.approval_status =

                'approved'

              AND u.is_email_verified = TRUE

            ORDER BY

              COALESCE(

                dp.total_completed_bookings,

                0

              ) DESC,

              COALESCE(

                dp.avg_rating,

                0

              ) DESC,

              u.created_at ASC

            LIMIT $1

          `,

      [TOP_DESIGNERS_LIMIT],

    );

    return res.status(200).json({

      status: "success",

      results: result.rows.length,

      data: result.rows,

    });

  } catch (error) {

    console.error("Creator Showcase top designers query error:", error);

    return sendError(

      res,

      500,

      "TOP_DESIGNERS_UNAVAILABLE",

      "Unable to load featured designers.",

    );

  }

};

// Keep converted public appearances bounded and reuse them across thumbnail requests.
const thumbnailAppearances = new Map();
let thumbnailAppearanceBytes = 0;
exports.getShowcasePreview = async (req, res) => {
  const slug = String(req.params?.slug || "").trim();
  if (!slug || slug.length > 300) return res.status(400).json({ message: "Invalid design slug." });
  try {
    // Always recheck visibility before consulting the cache (including cache hits).
    const result = await db.query(`SELECT d.id, d.updated_at FROM designs d
      JOIN users u ON u.id = d.owner_id
      WHERE d.slug = $1 AND d.is_public = TRUE AND d.is_published = TRUE
        AND d.source_type = 'fashion_editor'
        AND (u.role = 'creator' OR (u.role = 'designer' AND u.approval_status = 'approved'))
      LIMIT 1`, [slug]);
    const design = result.rows[0];
    if (!design) return res.status(404).json({ message: "Preview unavailable." });
    const key = `${design.id}:${new Date(design.updated_at).toISOString()}`;
    let entry = thumbnailAppearances.get(key);
    if (entry && entry.expires <= Date.now()) {
      thumbnailAppearanceBytes -= entry.bytes;
      thumbnailAppearances.delete(key);
      entry = null;
    }
    if (!entry) {
      const preview = await getPublicGarment3DPreview(design.id);
      const bytes = Buffer.byteLength(JSON.stringify(preview));
      entry = { preview, bytes, expires: Date.now() + 300000 };
      while (thumbnailAppearances.size && (thumbnailAppearanceBytes + bytes > 16 * 1024 * 1024 || thumbnailAppearances.size >= 80)) {
        const oldest = thumbnailAppearances.keys().next().value;
        thumbnailAppearanceBytes -= thumbnailAppearances.get(oldest).bytes;
        thumbnailAppearances.delete(oldest);
      }
      // Another request may have populated this key while conversion was running.
      if (thumbnailAppearances.has(key)) thumbnailAppearanceBytes -= thumbnailAppearances.get(key).bytes;
      thumbnailAppearances.set(key, entry);
      thumbnailAppearanceBytes += bytes;
    }
    res.set("Cache-Control", "private, no-store");
    return res.status(200).json({ status: "success", data: { preview_3d: entry.preview } });
  } catch (error) {
    console.error("Showcase thumbnail preview failed:", error.message);
    return res.status(500).json({ message: "Preview unavailable." });
  }
};
