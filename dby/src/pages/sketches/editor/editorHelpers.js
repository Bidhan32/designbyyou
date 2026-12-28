import { previewPng } from "../../../components/fashionPreview";
import { CLOTHING_TEMPLATES } from "../templates/ClothingTemplates";
import { PATTERN_REPEAT_MODES } from "../tools/PatternTool";
import {
  CLOTHING_GROUP_LABELS,
  AI_FASHION_CAPTURE_MAX_DIMENSION,
  LINE_STYLE_OPTIONS,
  PATTERN_REPEAT_OPTIONS,
  SHOWCASE_MAX_TAG_LENGTH,
  SHOWCASE_MAX_TAGS,
  SYMMETRY_MODE_OPTIONS,
  DEFAULT_SYMMETRY_GUIDE_COLOUR
} from "./editorOptions";

/*=========================================================
Helpers
=========================================================*/

function numberOr(value, fallback = 0) {
  const numericValue = Number(value);

  return Number.isFinite(numericValue) ? numericValue : fallback;
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, numberOr(value, minimum)));
}

function normaliseSymmetryMode(mode) {
  const requested = typeof mode === "string" ? mode.trim().toLowerCase() : "";

  return SYMMETRY_MODE_OPTIONS.some((option) => option.value === requested)
    ? requested
    : "vertical";
}

function createDefaultSymmetrySettings(documentData = null) {
  const width = Math.max(1, numberOr(documentData?.width, 1200));

  const height = Math.max(1, numberOr(documentData?.height, 1600));

  return {
    enabled: false,

    mode: "vertical",

    axisX: width / 2,

    axisY: height / 2,

    showGuide: true,

    guideColor: DEFAULT_SYMMETRY_GUIDE_COLOUR,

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
  };
}

function getSymmetryModeLabel(mode) {
  return (
    SYMMETRY_MODE_OPTIONS.find(
      (option) => option.value === normaliseSymmetryMode(mode),
    )?.label || "Vertical"
  );
}

function resolveImageFitMode(object) {
  const requested = (
    object?.fit ||
    object?.imageFit ||
    object?.objectFit ||
    object?.style?.fit ||
    object?.style?.imageFit ||
    object?.style?.objectFit ||
    ""
  )
    .toString()
    .trim()
    .toLowerCase();

  if (
    requested === "contain" ||
    requested === "cover" ||
    requested === "fill"
  ) {
    return requested;
  }

  return object?.preserveAspectRatio === false ||
    object?.style?.preserveAspectRatio === false
    ? "fill"
    : "contain";
}

function resolvePatternRepeatMode(object) {
  const requested = (
    object?.repeat ||
    object?.repeatMode ||
    object?.patternRepeat ||
    object?.style?.repeat ||
    object?.style?.repeatMode ||
    object?.style?.patternRepeat ||
    PATTERN_REPEAT_MODES.REPEAT
  )
    .toString()
    .trim()
    .toLowerCase();

  return PATTERN_REPEAT_OPTIONS.some((option) => option.value === requested)
    ? requested
    : PATTERN_REPEAT_MODES.REPEAT;
}

function resolvePatternScaleX(object) {
  return clamp(
    object?.patternScaleX ??
      object?.style?.patternScaleX ??
      object?.patternScale ??
      object?.style?.patternScale ??
      1,
    0.02,
    50,
  );
}

function resolvePatternScaleY(object) {
  return clamp(
    object?.patternScaleY ??
      object?.style?.patternScaleY ??
      object?.patternScale ??
      object?.style?.patternScale ??
      1,
    0.02,
    50,
  );
}

function normalisePatternBackground(value) {
  return typeof value === "string" && value.trim()
    ? value.trim()
    : "transparent";
}

function getLineStyleId(dash) {
  if (!Array.isArray(dash) || dash.length === 0) {
    return "solid";
  }

  const normalizedDash = dash.map((value) => numberOr(value, 0));

  const match = LINE_STYLE_OPTIONS.find(
    (option) =>
      option.dash.length === normalizedDash.length &&
      option.dash.every((value, index) => value === normalizedDash[index]),
  );

  return match?.id || "solid";
}

function getLineStyle(dash) {
  const styleId = getLineStyleId(dash);

  return (
    LINE_STYLE_OPTIONS.find((option) => option.id === styleId) ||
    LINE_STYLE_OPTIONS[0]
  );
}

function createSafeFilename(value, fallback = "fashion-design") {
  const text = typeof value === "string" ? value.trim() : "";

  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return cleaned || fallback;
}

function downloadTextFile(filename, content, mimeType = "application/json") {
  const blob = new Blob([content], {
    type: `${mimeType};charset=utf-8`,
  });

  const url = URL.createObjectURL(blob);

  const anchor = globalThis.document.createElement("a");

  anchor.href = url;

  anchor.download = filename;

  globalThis.document.body.appendChild(anchor);

  anchor.click();
  anchor.remove();

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 100);
}

function downloadDataUrl(filename, dataUrl) {
  const anchor = globalThis.document.createElement("a");

  anchor.href = dataUrl;

  anchor.download = filename;

  globalThis.document.body.appendChild(anchor);

  anchor.click();
  anchor.remove();
}

function rasterizeImageSourceToPng(
  source,
  {
    maxDimension = AI_FASHION_CAPTURE_MAX_DIMENSION,
    background = "#ffffff",
  } = {},
) {
  const safeSource = typeof source === "string" ? source.trim() : "";

  if (!safeSource) {
    return Promise.reject(new Error("The garment reference image is empty."));
  }

  return new Promise((resolve, reject) => {
    const image = new globalThis.Image();

    image.decoding = "async";

    image.onload = () => {
      try {
        const sourceWidth = Math.max(
          1,
          numberOr(image.naturalWidth || image.width, 1),
        );

        const sourceHeight = Math.max(
          1,
          numberOr(image.naturalHeight || image.height, 1),
        );

        const safeMaximum = Math.max(
          256,
          numberOr(maxDimension, AI_FASHION_CAPTURE_MAX_DIMENSION),
        );

        const scale = Math.min(
          1,
          safeMaximum / Math.max(sourceWidth, sourceHeight),
        );

        const outputWidth = Math.max(1, Math.round(sourceWidth * scale));

        const outputHeight = Math.max(1, Math.round(sourceHeight * scale));

        const canvas = globalThis.document.createElement("canvas");

        canvas.width = outputWidth;
        canvas.height = outputHeight;

        const context = canvas.getContext("2d");

        if (!context) {
          throw new Error("The browser could not prepare the garment image.");
        }

        context.fillStyle = background;
        context.fillRect(0, 0, outputWidth, outputHeight);

        context.imageSmoothingEnabled = true;

        if ("imageSmoothingQuality" in context) {
          context.imageSmoothingQuality = "high";
        }

        context.drawImage(image, 0, 0, outputWidth, outputHeight);

        resolve(previewPng(canvas));
      } catch (error) {
        reject(error);
      }
    };

    image.onerror = () => {
      reject(new Error("The garment reference image could not be prepared."));
    };

    image.src = safeSource;
  });
}

function getApiErrorMessage(error, fallbackMessage) {
  if (
    error?.code === "ERR_CANCELED" ||
    error?.name === "CanceledError" ||
    error?.name === "AbortError"
  ) {
    return "";
  }

  return (
    error?.response?.data?.message ||
    error?.response?.data?.error ||
    error?.message ||
    fallbackMessage
  );
}

function extractApiRecord(response) {
  return response?.data?.data || null;
}

function parseStoredProjectData(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }

  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  try {
    const parsed = JSON.parse(value);

    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function isPositiveProjectId(value) {
  return /^[1-9]\d*$/.test(String(value || "").trim());
}

function cleanShowcaseText(value, fallback = "") {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

  return text || fallback;
}

function normalizeShowcaseCategoriesResponse(response) {
  const raw = Array.isArray(response?.data?.data)
    ? response.data.data
    : Array.isArray(response?.data?.categories)
      ? response.data.categories
      : [];

  const result = [];

  const seen = new Set();

  for (const item of raw) {
    const id = cleanShowcaseText(item?.id);

    const name = cleanShowcaseText(item?.name);

    if (!id || !name || seen.has(id)) {
      continue;
    }

    seen.add(id);

    result.push({
      id,
      name,
      slug: cleanShowcaseText(item?.slug) || null,
      description: cleanShowcaseText(item?.description) || null,
      sort_order: Number.isFinite(Number(item?.sort_order))
        ? Number(item.sort_order)
        : 0,
    });
  }

  return result;
}

function normalizeShowcaseDiscoveryTerm(item) {
  if (!item || typeof item !== "object") {
    return null;
  }

  const id = cleanShowcaseText(item.id);

  const name = cleanShowcaseText(item.name);

  if (!id || !name) {
    return null;
  }

  return {
    id,
    name,
    slug: cleanShowcaseText(item.slug) || null,
    search_term: cleanShowcaseText(item.search_term, name),
    emoji: cleanShowcaseText(item.emoji) || null,
    description: cleanShowcaseText(item.description) || null,
    sort_order: Number.isFinite(Number(item.sort_order))
      ? Number(item.sort_order)
      : 0,
  };
}

function normalizeShowcaseDiscoveryArray(value) {
  if (!Array.isArray(value)) {
    return [];
  }

  const result = [];

  const seen = new Set();

  for (const item of value) {
    const normalized = normalizeShowcaseDiscoveryTerm(item);

    if (!normalized || seen.has(normalized.id)) {
      continue;
    }

    seen.add(normalized.id);

    result.push(normalized);
  }

  return result;
}

function normalizeShowcaseDiscoveryResponse(response) {
  const data = response?.data?.data || {};

  return {
    styles: normalizeShowcaseDiscoveryArray(data.styles),
    garments: normalizeShowcaseDiscoveryArray(data.garments),
    occasions: normalizeShowcaseDiscoveryArray(data.occasions),
  };
}

function normalizeShowcaseTag(value) {
  return cleanShowcaseText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, SHOWCASE_MAX_TAG_LENGTH);
}

function uniqueShowcaseTags(values) {
  const result = [];

  const seen = new Set();

  for (const value of values) {
    const tag = normalizeShowcaseTag(value);

    if (!tag || seen.has(tag)) {
      continue;
    }

    seen.add(tag);
    result.push(tag);

    if (result.length >= SHOWCASE_MAX_TAGS) {
      break;
    }
  }

  return result;
}

function createFileFromDataUrl(
  dataUrl,
  filename = "fashion-editor-showcase.png",
) {
  const source = String(dataUrl || "").trim();

  const match = source.match(/^data:([^;,]+)(;base64)?,(.*)$/s);

  if (!match) {
    throw new Error("The Showcase preview is not a valid image.");
  }

  const mimeType = String(match[1] || "image/png").toLowerCase();

  const encoded = match[3] || "";

  let byteString;

  try {
    byteString = match[2] ? window.atob(encoded) : decodeURIComponent(encoded);
  } catch {
    throw new Error("The Showcase preview could not be decoded.");
  }

  const bytes = new Uint8Array(byteString.length);

  for (let index = 0; index < byteString.length; index += 1) {
    bytes[index] = byteString.charCodeAt(index);
  }

  const file = new File([bytes], filename, {
    type: mimeType,
  });

  if (file.size <= 0) {
    throw new Error("The Showcase preview is empty.");
  }

  return file;
}

function resolveClothingTemplate(image) {
  if (!image) {
    return null;
  }

  const metadata =
    image.metadata &&
    typeof image.metadata === "object"
      ? image.metadata
      : {};

  const explicitTemplateId = String(metadata.clothingTemplateId || "").trim();

  if (explicitTemplateId) {
    const explicitTemplate =
      CLOTHING_TEMPLATES.find(
        (template) => template.id === explicitTemplateId,
      ) || null;

    if (explicitTemplate) {
      return explicitTemplate;
    }
  }

  const fileName = String(
    image.fileName || metadata.originalFileName || "",
  )
    .trim()
    .toLowerCase();

  if (!fileName) {
    return null;
  }

  return (
    CLOTHING_TEMPLATES.find(
      (template) =>
        String(template.fileName || "")
          .trim()
          .toLowerCase() === fileName,
    ) || null
  );
}

function getFirstChild(node) {
  const children = node?.getChildren?.();

  if (!children) {
    return null;
  }

  if (typeof children.toArray === "function") {
    return children.toArray()[0] || null;
  }

  try {
    return Array.from(children)[0] || null;
  } catch {
    return null;
  }
}

function getClothingRegionView(region) {
  const explicitView = String(region?.view || "")
    .trim()
    .toLowerCase();

  if (explicitView === "front" || explicitView === "back") {
    return explicitView;
  }

  const regionId = String(region?.id || "");

  if (/^front[A-Z]/.test(regionId)) {
    return "front";
  }

  if (/^back[A-Z]/.test(regionId)) {
    return "back";
  }

  return "other";
}

function getPairedClothingRegionId(regionId, targetView) {
  const id = String(regionId || "").trim();
  const target = String(targetView || "")
    .trim()
    .toLowerCase();

  if (!id || (target !== "front" && target !== "back")) {
    return "";
  }

  if (/^front[A-Z]/.test(id)) {
    const suffix = id.slice("front".length);

    return target === "front" ? id : `back${suffix}`;
  }

  if (/^back[A-Z]/.test(id)) {
    const suffix = id.slice("back".length);

    return target === "back" ? id : `front${suffix}`;
  }

  return "";
}

function getClothingGroupLabel(groupId) {
  const normalized = String(groupId || "")
    .trim()
    .toLowerCase();

  if (!normalized) {
    return "Regions";
  }

  return (
    CLOTHING_GROUP_LABELS[normalized] ||
    normalized
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (character) => character.toUpperCase())
  );
}

export {
  numberOr,
  clamp,
  normaliseSymmetryMode,
  createDefaultSymmetrySettings,
  getSymmetryModeLabel,
  resolveImageFitMode,
  resolvePatternRepeatMode,
  resolvePatternScaleX,
  resolvePatternScaleY,
  normalisePatternBackground,
  getLineStyle,
  createSafeFilename,
  downloadTextFile,
  downloadDataUrl,
  rasterizeImageSourceToPng,
  getApiErrorMessage,
  extractApiRecord,
  parseStoredProjectData,
  isPositiveProjectId,
  cleanShowcaseText,
  normalizeShowcaseCategoriesResponse,
  normalizeShowcaseDiscoveryResponse,
  normalizeShowcaseTag,
  uniqueShowcaseTags,
  createFileFromDataUrl,
  resolveClothingTemplate,
  getFirstChild,
  getClothingRegionView,
  getPairedClothingRegionId,
  getClothingGroupLabel
};
