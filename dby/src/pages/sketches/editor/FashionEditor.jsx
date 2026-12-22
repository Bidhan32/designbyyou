import { validateGuestProject } from "./guestProject";
import { beginDesignTrial, currentTrial, finishTrial } from "../../../guestTrial";
import { useConfirmation } from "../../../components/ConfirmationProvider";
import { fashionPreviewForm, previewPng } from "../../../components/fashionPreview";
import { prepareHandoff, prepareModelHandoff, toolPath, useToolHandoff } from "../../../components/toolHandoff";
import ToolBookingAction from "../../../components/ToolBookingAction";
import CreatorCreditBalance from "../../../components/CreatorCreditBalance";
/*
=========================================================
FashionVision Professional Editor
Responsive Main Fashion Editor
Version 3.7.0 — Creator Showcase Share
=========================================================
*/

import TryOnButton from "../../Creator/TryOnButton";
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { MousePointer2, PenTool as PenIcon, Pencil, Eraser, Hand, Paintbrush, Minus, Shapes, Shirt, PaintBucket, Type, Image as ImageIcon, Grid2X2, Maximize2, Minimize2, Scan, Undo2, Redo2, ArrowLeftRight, SlidersHorizontal, X } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";

import API from "/src/api/axios";

import EditorCanvas from "./EditorCanvas";
import useCloudAutosave from "./useCloudAutosave";
import useDraftRecovery from "./useDraftRecovery";
import { useAuth } from "../../../context/AuthContext.helpers.js";
import GarmentTextControls, { GarmentTextStyleFields } from "./GarmentTextControls";
import GarmentPatternControls from "./GarmentPatternControls";
import {splitBoard} from "./paintSelection";
import { assertProjectSize } from "./fabricStorage";
import { replaceMasks } from "./garmentMaskLayers";
import { isCustomFabric } from "../brushes/CustomFabric";
import { fashionPreset } from "../brushes/StampBrush";
import { cleanGarmentRegionStack, summarizeGarmentArtwork } from "./GarmentArtworkCleanup";
import { DEFAULT_GARMENT_TEXT_STYLE, restyleGarmentTextLayer } from "./GarmentTextArtwork";

import ImageTool, {
  IMAGE_FILE_ACCEPT,
  loadImageAsset,
} from "../tools/ImageTool";

import ClothingTool from "../tools/ClothingTool";

import {
  CLOTHING_TEMPLATES,
  CLOTHING_ARTWORK_DEFAULTS,
  CLOTHING_ARTWORK_TYPES,
  createClothingTemplateFile,
  createClothingTemplatePreview,
  createClothingTemplateSvg,
  createClothingTemplateMetadata,
  getClothingTemplateColourRegions,
  getClothingTemplateDefaultColours,
  getClothingTemplateViews,
  getClothingTemplateArtworkRegions,
  isDualViewClothingTemplate,
  normaliseClothingTemplateArtwork,
} from "../templates/ClothingTemplates";

import PatternTool, {
  PATTERN_FILE_ACCEPT,
  PATTERN_REPEAT_MODES,
  loadPatternAsset,
} from "../tools/PatternTool";

import PatternMaskTool, {
  createPatternMaskUpdates,
  createPatternMaskRemovalUpdates,
  hasPatternMask,
} from "../tools/PatternMaskTool";

import {
  BRUSH_PRESETS,
  DEFAULT_BRUSH_PRESET_ID,
  createBrushSettingsFromPreset,
  getBrushPreset,
} from "../brushes/BrushPresets";

import {
  BLEND_MODES,
  compactImageObjects,
  EDITOR_TOOLS,
  OBJECT_TYPES,
  useFashionEditorStore,
} from "../useFashionEditorStore";

import { createGarmentArtworkClipboard, applyGarmentArtworkTransfer, getGarmentMirrorPartner } from "./GarmentArtworkTransfer";
import { getPatternLayers, withPatternLayers } from "./GarmentPatternLayers";

// Keep optional studios and checkout out of the first drawing session.
const GarmentTemplateBrowser = React.lazy(() => import("./GarmentTemplateBrowser"));
const FashionEditorBookingModal = React.lazy(() => import("./FashionEditorBookingModal"));
const TrimsDialog = React.lazy(() => import("./TrimsDialog"));
const MockupStudio = React.lazy(() => import("./MockupStudio"));
const DesignWorkspace = React.lazy(() => import("../../Creator/DesignWorkspace"));
const FashionBrushDialog = React.lazy(() => import("./FashionBrushDialog"));
const ImageFabricDialog = React.lazy(() => import("./ImageFabricDialog"));
const GarmentMaskDialog = React.lazy(() => import("./GarmentMaskDialog"));
const toolFallback = <div role="status" className="fixed inset-x-0 bottom-20 z-[150] mx-auto w-fit rounded-lg bg-surface px-4 py-3 text-sm text-ink shadow-lg">Opening tool...</div>;
function prepare3D() {
  if (!navigator.connection?.saveData) void import("./Garment3DViewer").catch(() => {});
}
const Garment3DViewer = React.lazy(() => import("./Garment3DViewer"));

/*=========================================================
Constants
=========================================================*/

const DEFAULT_COLOURS = Object.freeze([
  "#111111",
  "#ffffff",
  "#ef4444",
  "#f97316",
  "#f59e0b",
  "#84cc16",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#6366f1",
  "#8b5cf6",
  "#a855f7",
  "#d946ef",
  "#ec4899",
  "#78716c",
]);

const CLOTHING_VIEW_LABELS = Object.freeze({
  front: "Front",
  back: "Back",
  other: "Other",
});

const CLOTHING_GROUP_LABELS = Object.freeze({
  body: "Body",
  bodice: "Bodice",
  skirt: "Skirt",
  sleeves: "Sleeves",
  collar: "Collars",
  neckline: "Necklines",
  hood: "Hood",
  hem: "Hems",
  cuffs: "Cuffs",
  waist: "Waist",
  legs: "Legs",
  pockets: "Pockets",
  panels: "Panels",
  details: "Details",
});

const CLOTHING_ARTWORK_FIT_OPTIONS = Object.freeze([
  {
    value: "contain",
    label: "Contain",
  },
  {
    value: "cover",
    label: "Cover",
  },
  {
    value: "fill",
    label: "Stretch",
  },
]);

const CLOTHING_ARTWORK_TYPE_LABELS = Object.freeze({
  [CLOTHING_ARTWORK_TYPES.IMAGE]: "Graphic",
  [CLOTHING_ARTWORK_TYPES.PATTERN]: "Pattern",
});

const AI_FASHION_ENDPOINT = "/ai-fashion/render";

const AI_FASHION_DEFAULT_STYLE =
  "premium realistic fashion product photography";

const AI_FASHION_DEFAULT_NOTES =
  "Preserve the exact visible silhouette, proportions, colors, graphics, text, pattern placement and construction details from the supplied editor design.";

const AI_FASHION_CLOTHING_NOTES =
  "Treat the supplied garment board as a strict technical fashion reference. Preserve the exact garment silhouette, neckline, sleeve shape, hem, proportions, panel construction, colors, color blocking, graphics, logos, text and pattern placement. Do not redesign, simplify, replace or invent garment details. Only add realistic fabric texture, stitching, seams, folds, material depth, shadows and professional studio lighting.";

const AI_FASHION_DUAL_VIEW_NOTES = [
  "The supplied reference is one clean technical fashion board containing two separate views of the same garment.",
  "LEFT SIDE IS THE FRONT VIEW. RIGHT SIDE IS THE BACK VIEW.",
  "Generate one realistic product image containing BOTH views side by side in that same left-to-right order.",
  "Preserve the front and back independently. Do not merge the two views and do not copy artwork from one side to the other.",
  "Keep every front graphic, logo, text element, color block and pattern only where it appears on the front reference.",
  "Keep every back graphic, logo, text element, color block and pattern only where it appears on the back reference.",
  "Do not remove the back artwork. Do not replace either side's artwork with invented artwork.",
  "Preserve the exact silhouette, neckline, sleeve shape, hem, proportions, panel construction, seam layout and colors of both views.",
  "Only convert the flat fashion board into a believable manufactured garment by adding realistic fabric texture, stitching, seams, folds, material depth, shadows and professional studio lighting.",
  "Faithfulness to the supplied front and back design is more important than creative reinterpretation.",
].join(" ");

const AI_FASHION_CAPTURE_MAX_DIMENSION = 1536;

const LINE_STYLE_OPTIONS = Object.freeze([
  {
    id: "solid",
    label: "Solid",
    dash: [],
  },
  {
    id: "dashed",
    label: "Dashed",
    dash: [14, 10],
  },
  {
    id: "dotted",
    label: "Dotted",
    dash: [2, 8],
  },
  {
    id: "dash-dot",
    label: "Dash Dot",
    dash: [14, 8, 2, 8],
  },
]);

const LINE_CAP_OPTIONS = Object.freeze([
  {
    id: "round",
    label: "Round",
  },
  {
    id: "butt",
    label: "Butt",
  },
  {
    id: "square",
    label: "Square",
  },
]);

const SHAPE_TYPE_OPTIONS = Object.freeze([
  {
    id: "rectangle",
    label: "Rectangle",
  },
  {
    id: "ellipse",
    label: "Ellipse",
  },
  {
    id: "circle",
    label: "Circle",
  },
  {
    id: "triangle",
    label: "Triangle",
  },
  {
    id: "polygon",
    label: "Polygon",
  },
]);

const TEXT_FONT_OPTIONS = Object.freeze([
  "Arial",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Georgia",
  "Times New Roman",
  "Courier New",
  "Comic Sans MS",
  "Impact",
]);

const TEXT_WEIGHT_OPTIONS = Object.freeze([
  {
    value: 300,
    label: "Light",
  },
  {
    value: 400,
    label: "Regular",
  },
  {
    value: 500,
    label: "Medium",
  },
  {
    value: 600,
    label: "Semi Bold",
  },
  {
    value: 700,
    label: "Bold",
  },
  {
    value: 800,
    label: "Extra Bold",
  },
  {
    value: 900,
    label: "Black",
  },
]);

const TEXT_ALIGN_OPTIONS = Object.freeze([
  {
    value: "left",
    label: "Left",
  },
  {
    value: "center",
    label: "Center",
  },
  {
    value: "right",
    label: "Right",
  },
  {
    value: "justify",
    label: "Justify",
  },
]);

const TEXT_VERTICAL_ALIGN_OPTIONS = Object.freeze([
  {
    value: "top",
    label: "Top",
  },
  {
    value: "middle",
    label: "Middle",
  },
  {
    value: "bottom",
    label: "Bottom",
  },
]);

const DEFAULT_TEXT_SETTINGS = Object.freeze({
  content: "Text",
  text: "Text",
  value: "Text",
  fontFamily: "Arial",
  fontSize: 32,
  fontWeight: 400,
  fontStyle: "normal",
  textDecoration: "",
  align: "left",
  verticalAlign: "top",
  lineHeight: 1.2,
  letterSpacing: 0,
  fill: "#111111",
  color: "#111111",
  opacity: 1,
  width: 240,
  height: 64,
  wrap: "word",
  padding: 0,
});

const IMAGE_FIT_OPTIONS = Object.freeze([
  {
    value: "contain",
    label: "Contain",
  },
  {
    value: "cover",
    label: "Cover",
  },
  {
    value: "fill",
    label: "Stretch",
  },
]);

const DEFAULT_IMAGE_SETTINGS = Object.freeze({
  opacity: 1,
  fit: "contain",
  preserveAspectRatio: true,
  cornerRadius: 0,
  imageSmoothingEnabled: true,
});

const PATTERN_REPEAT_OPTIONS = Object.freeze([
  {
    value: PATTERN_REPEAT_MODES.REPEAT,
    label: "Repeat",
  },
  {
    value: PATTERN_REPEAT_MODES.REPEAT_X,
    label: "Repeat X",
  },
  {
    value: PATTERN_REPEAT_MODES.REPEAT_Y,
    label: "Repeat Y",
  },
  {
    value: PATTERN_REPEAT_MODES.NO_REPEAT,
    label: "No Repeat",
  },
]);

const DEFAULT_PATTERN_SETTINGS = Object.freeze({
  repeat: PATTERN_REPEAT_MODES.REPEAT,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  opacity: 1,
  offsetX: 0,
  offsetY: 0,
  imageSmoothingEnabled: true,
  clipToBounds: true,
  background: "transparent",
});

/*=========================================================
Creator Cloud Project Configuration
=========================================================*/

const CREATOR_EDITOR_ENDPOINT = "/creators/editor-projects";

const CREATOR_EDITOR_ROUTE = "/creator/fashion-editor";

const CREATOR_SHOWCASE_ROUTE = "/creator/showcase";

const SHOWCASE_CATEGORIES_ENDPOINT = "/creators/studio/categories";

const SHOWCASE_DISCOVERY_ENDPOINT = "/creator-showcase/discovery";

const SHOWCASE_PREVIEW_MAX_BYTES = 5 * 1024 * 1024;

const SHOWCASE_MAX_TITLE_LENGTH = 120;

const SHOWCASE_MAX_DESCRIPTION_LENGTH = 3000;

const SHOWCASE_MAX_TAG_LENGTH = 30;

const SHOWCASE_MAX_TAGS = 12;

const SHOWCASE_FORMAT_OPTIONS = Object.freeze([
  {
    value: "sketch",
    label: "Fashion Sketch",
  },
  {
    value: "3d_garment",
    label: "3D Garment",
  },
  {
    value: "tech_pack",
    label: "Technical Design",
  },
]);

const INITIAL_SHOWCASE_SHARE_FORM = Object.freeze({
  title: "",
  description: "",
  format: "sketch",
  category_id: "",
  style_term_id: "",
  garment_term_id: "",
  occasion_term_ids: [],
  allow_remix: true,
});

const TOOL_DEFINITIONS = Object.freeze([
  {
    id: EDITOR_TOOLS.SELECT,
    label: "Select",
    shortcut: "V",
    icon: MousePointer2,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.PENCIL,
    label: "Pencil",
    shortcut: "P",
    icon: Pencil,
    enabled: true,
  },
  { id: EDITOR_TOOLS.PEN, label: "Pen", shortcut: "N", icon: PenIcon, enabled: true },
  {
    id: EDITOR_TOOLS.ERASER,
    label: "Eraser",
    shortcut: "E",
    icon: Eraser,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.PAN,
    label: "Pan",
    shortcut: "H",
    icon: Hand,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.BRUSH,
    label: "Brush",
    shortcut: "B",
    icon: Paintbrush,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.LINE,
    label: "Line",
    shortcut: "L",
    icon: Minus,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.SHAPE,
    label: "Shape",
    shortcut: "S",
    icon: Shapes,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.CLOTHING,
    label: "Clothing",
    shortcut: "C",
    icon: Shirt,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.FILL,
    label: "Fill",
    shortcut: "F",
    icon: PaintBucket,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.TEXT,
    label: "Text",
    shortcut: "T",
    icon: Type,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.IMAGE,
    label: "Image",
    shortcut: "I",
    icon: ImageIcon,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.PATTERN,
    label: "Pattern",
    shortcut: "R",
    icon: Grid2X2,
    enabled: true,
  },
  {
    id: EDITOR_TOOLS.PATTERN_MASK,
    label: "Pattern Mask",
    shortcut: "M",
    icon: Scan,
    enabled: true,
  },
]);

const EDITOR_AI_TOOLS = [["virtual-try-on", "Virtual Try-On"], ["sketch-to-image", "Sketch to Image"], ["image-to-3d", "Image to 3D"]];

const MOBILE_PRIMARY_TOOLS = [
  { id: EDITOR_TOOLS.SELECT, label: "Select" },
  { id: EDITOR_TOOLS.PENCIL, label: "Draw" },
  { id: EDITOR_TOOLS.PAN, label: "Pan" },
  { id: EDITOR_TOOLS.CLOTHING, label: "Garment" },
  { id: EDITOR_TOOLS.PATTERN_MASK, label: "Pattern Mask" },
];
const MOBILE_EXTRA_TOOLS = TOOL_DEFINITIONS.filter(tool =>
  !MOBILE_PRIMARY_TOOLS.some(primary => primary.id === tool.id)
);

const SYMMETRY_MODE_OPTIONS = Object.freeze([
  {
    value: "vertical",
    label: "Vertical",
    shortLabel: "V",
  },
  {
    value: "horizontal",
    label: "Horizontal",
    shortLabel: "H",
  },
  {
    value: "four-way",
    label: "Four Way",
    shortLabel: "4",
  },
]);

const SYMMETRY_TOOL_OPTIONS = Object.freeze([
  {
    id: EDITOR_TOOLS.PENCIL,
    label: "Pencil",
    settingKey: "mirrorPencil",
    available: true,
  },
  {
    id: EDITOR_TOOLS.BRUSH,
    label: "Brush",
    settingKey: "mirrorBrush",
    available: true,
  },
  {
    id: EDITOR_TOOLS.LINE,
    label: "Line",
    settingKey: "mirrorLine",
    available: true,
  },
  {
    id: EDITOR_TOOLS.SHAPE,
    label: "Shape",
    settingKey: "mirrorShape",
    available: true,
  },
  {
    id: EDITOR_TOOLS.ERASER,
    label: "Eraser",
    settingKey: "mirrorEraser",
    available: false,
  },
]);

const DEFAULT_SYMMETRY_GUIDE_COLOUR = "#8b5cf6";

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

/*=========================================================
Media Query Hook
=========================================================*/

function useMediaQuery(query) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return undefined;
    }

    const mediaQuery = window.matchMedia(query);

    const updateMatch = () => {
      setMatches(mediaQuery.matches);
    };

    updateMatch();

    mediaQuery.addEventListener?.("change", updateMatch);

    return () => {
      mediaQuery.removeEventListener?.("change", updateMatch);
    };
  }, [query]);

  return matches;
}

/*=========================================================
Reusable Components
=========================================================*/

function HeaderButton({
  children,
  onClick,
  disabled = false,
  active = false,
  title = "",
  className = "",
  display = "inline-flex",
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={typeof children !== "string" && title ? title : undefined}
      className={[
        display,
        "h-9 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition",
        "px-2",
        active
          ? "border-line bg-action text-on-action"
          : "border-line bg-subtle text-ink hover:border-line hover:bg-subtle",
        disabled
          ? "cursor-not-allowed opacity-40 hover:border-line hover:bg-subtle"
          : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}

function ToolButton({ tool, active, onClick }) {
  return (
    <button
      type="button"
      disabled={!tool.enabled}
      onClick={() => {
        if (tool.enabled) {
          onClick(tool.id);
        }
      }}
      title={
        tool.enabled
          ? `${tool.label} (${tool.shortcut})`
          : `${tool.label} — coming soon`
      }
      aria-pressed={active}
      className={[
        "flex h-8 w-full shrink-0 items-center gap-2 rounded-md border px-2 text-left transition focus-visible:outline-offset-[-2px]",
        active
          ? "border-line bg-action text-on-action"
          : "border-transparent bg-surface text-muted hover:border-line hover:bg-subtle hover:text-ink",
        !tool.enabled
          ? "cursor-not-allowed opacity-35 hover:border-transparent hover:bg-surface hover:text-muted"
          : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <tool.icon size={16} className="shrink-0" aria-hidden="true" />

      <span className="whitespace-nowrap text-xs font-medium">
        {tool.label}
      </span>
    </button>
  );
}

function PenControls() {
  const shape = useFashionEditorStore(state => state.shape);
  const setShape = useFashionEditorStore(state => state.setShapeSettings);
  const mode = shape.penMode || "freeform";
  const hints = { freeform: "Drag to draw a path.", curvature: "Tap to place anchors. Tap the last anchor again or press Enter to finish.",
    add: "Tap a pen path to insert an anchor. Drag an existing anchor to reshape it.", delete: "Tap an anchor to remove it. Each path needs two anchors." };
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    <select aria-label="Pen mode" className="h-9 rounded-md border border-line bg-surface px-2 text-ink"
      value={mode} onChange={e => setShape({ penMode: e.target.value })}>
      <option value="freeform">Freeform Pen</option><option value="curvature">Curvature Pen</option>
      <option value="add">Add Anchor Point</option><option value="delete">Delete Anchor Point</option>
    </select>
    {(mode === "freeform" || mode === "curvature") && <label>Width <input type="number" min="0.25" max="200" step="0.25"
      className="w-16 rounded border border-line bg-surface px-1" value={shape.strokeWidth}
      onChange={e => setShape({ strokeWidth: Math.max(0.25, Number(e.target.value)) })} /> px</label>}
    <span className="text-muted">{hints[mode]}</span>
  </div>;
}

function PanelSection({ title, children, action = null }) {
  return (
    <section className="border-b border-line p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
          {title}
        </h3>

        {action}
      </div>

      {children}
    </section>
  );
}

function SliderField({
  label,
  value,
  minimum,
  maximum,
  step = 1,
  suffix = "",
  onChange,
  onStart = null,
  onEnd = null,
  disabled = false,
}) {
  return (
    <label
      className={["block", disabled ? "opacity-50" : ""]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted">{label}</span>

        <span className="min-w-12 text-right text-xs font-semibold text-ink">
          {value}
          {suffix}
        </span>
      </div>

      <input
        type="range"
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onBlur={onEnd}
        className="h-1.5 w-full cursor-pointer accent-action disabled:cursor-not-allowed"
      />
    </label>
  );
}

function LayerNameField({ layer, renameLayer }) {
  const [name, setName] = useState(layer.name);

  const [source, setSource] = useState({ id: layer.id, name: layer.name });
  if (source.id !== layer.id || source.name !== layer.name) {
    setSource({ id: layer.id, name: layer.name });
    setName(layer.name);
  }

  const commitName = useCallback(() => {
    const cleanedName = name.trim();

    if (!cleanedName) {
      setName(layer.name);

      return;
    }

    if (cleanedName !== layer.name) {
      renameLayer(layer.id, cleanedName);
    }
  }, [name, layer.id, layer.name, renameLayer]);

  return (
    <input
      value={name}
      onChange={(event) => {
        setName(event.target.value);
      }}
      onBlur={commitName}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }

        if (event.key === "Escape") {
          setName(layer.name);

          event.currentTarget.blur();
        }
      }}
      onClick={(event) => {
        event.stopPropagation();
      }}
      className="min-w-0 flex-1 border-none bg-transparent text-xs font-semibold text-ink outline-none"
    />
  );
}

function DocumentNameField({ documentData, setDocumentName }) {
  const [name, setName] = useState(documentData.name);

  const [source, setSource] = useState({ id: documentData.id, name: documentData.name });
  if (source.id !== documentData.id || source.name !== documentData.name) {
    setSource({ id: documentData.id, name: documentData.name });
    setName(documentData.name);
  }

  const commitName = useCallback(() => {
    const cleanedName = name.trim();

    if (!cleanedName) {
      setName(documentData.name);

      return;
    }

    if (cleanedName !== documentData.name) {
      setDocumentName(cleanedName);
    }
  }, [name, documentData.name, setDocumentName]);

  return (
    <input
      value={name}
      onChange={(event) => {
        setName(event.target.value);
      }}
      onBlur={commitName}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }

        if (event.key === "Escape") {
          setName(documentData.name);

          event.currentTarget.blur();
        }
      }}
      className="h-7 w-full min-w-0 truncate rounded-md border border-transparent bg-transparent px-1 text-base font-semibold text-ink outline-none hover:border-line focus:border-line focus:bg-surface md:text-sm"
      aria-label="Document name"
    />
  );
}

/**
 * V3 Phase 1.1 — Universal 2D multi-region colors.
 * Works with every ClothingTemplates entry, including Dress (2D-only).
 * Selection is view state only; colors persist through FashionEditor's existing bridge.
 */
function ClothingMultiRegionColourPanel({
  templateId = "", garmentObjectId = "", regions = [], disabled = false,
  onApply = null, onApplyArtwork = null, onTransferArtwork = null,
  onEditText = null, onEditPattern = null, onManageArtwork = null, artwork = {}, artworkLayers = {},
}) {
  const confirmAction = useConfirmation();
  const [selectedIds, setSelectedIds] = useState([]);
  const [artworkType, setArtworkType] = useState("image");
  const [artworkText, setArtworkText] = useState("DesignByYou");
  const [artworkTextColour, setArtworkTextColour] = useState("#111111");
  const [newTextStyle, setNewTextStyle] = useState(DEFAULT_GARMENT_TEXT_STYLE);
  const [editingTextRegion, setEditingTextRegion] = useState("");
  const [editingPatternRegion, setEditingPatternRegion] = useState("");
  const [editingPatternId, setEditingPatternId] = useState("");
  const [patternBusy, setPatternBusy] = useState(false);
  const [editingTextId, setEditingTextId] = useState("");
  const [applyingArtwork, setApplyingArtwork] = useState(false);
  const batchInputRef = useRef(null);
  const [paintColour, setPaintColour] = useState("#111111");
  const [transferSource, setTransferSource] = useState("");
  const [transferLayer, setTransferLayer] = useState("all");
  const [artworkClipboard, setArtworkClipboard] = useState(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupRegion, setCleanupRegion] = useState("");
  const [cleanupLayerId, setCleanupLayerId] = useState("");

  // A newly selected garment starts without stale selections from the previous garment.
  useEffect(() => {
    setSelectedIds([]);
    setPaintColour("#111111");
    setTransferSource("");
    setTransferLayer("all");
    setArtworkClipboard(null);
    setCleanupRegion("");
    setCleanupLayerId("");
  }, [templateId, garmentObjectId]);

  const validRegionIds = useMemo(
    () => new Set(regions.map((region) => region.id)), [regions],
  );
  const selected = selectedIds.filter((id) => validRegionIds.has(id));
  const selectedSet = new Set(selected);
  const groups = useMemo(() => {
    const byGroup = new Map();
    regions.forEach((region) => {
      const group = String(region.group || "other");
      if (!byGroup.has(group)) byGroup.set(group, []);
      byGroup.get(group).push(region.id);
    });
    return [...byGroup.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([id, ids]) => ({ id, ids, label: getClothingGroupLabel(id) }));
  }, [regions]);

  const choose = (ids) => setSelectedIds(
    [...new Set(ids)].filter((id) => validRegionIds.has(id)),
  );
  const toggle = (id) => {
    if (!validRegionIds.has(id)) return;
    setSelectedIds((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  };
  const doBatchArtwork = async (kind, payload) => {
    if (applyingArtwork || disabled || !selected.length || typeof onApplyArtwork !== "function") return;
    setApplyingArtwork(true);
    try { await onApplyArtwork(selected, kind, payload); }
    finally { setApplyingArtwork(false); }
  };
  const handleBatchFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await doBatchArtwork(artworkType, file);
  };
  const resolvedSource = validRegionIds.has(transferSource) ? transferSource : (regions[0]?.id || "");
  const sourceRawStack = artworkLayers[resolvedSource];
  const currentSourceStack = sourceRawStack && typeof sourceRawStack === "object"
    ? sourceRawStack : null;
  const availableSourceLayers = [
    ...getPatternLayers(currentSourceStack).map((item, i) => ({ id: item.id, name: `Fabric pattern ${i + 1}` })),
    ...(currentSourceStack?.logos || []).map((item, i) => ({ id: item.id, name: `Logo ${i + 1}` })),
    ...(currentSourceStack?.texts || []).map((item, i) => ({ id: item.id, name: `Text ${i + 1}${item.text ? `: ${item.text}` : ""}` })),
  ].filter((item) => item.id);
  const editRegion = validRegionIds.has(editingTextRegion) ? editingTextRegion : (regions[0]?.id || "");
  const editableTexts = (artworkLayers?.[editRegion]?.texts || []).filter((item) =>
    item && typeof item.text === "string" && item.text.trim());
  const currentText = editableTexts.find((item) => item.id === editingTextId) || editableTexts[0] || null;
  const saveExisting2DText = async (changes) => {
    if (!currentText || disabled || applyingArtwork || transferBusy ||
        typeof onEditText !== "function") return false;
    return onEditText(editRegion, currentText.id, changes);
  };
  const patternRegion = validRegionIds.has(editingPatternRegion) ? editingPatternRegion : (regions[0]?.id || "");
  const editablePatterns = getPatternLayers(artworkLayers?.[patternRegion]);
  const savedPattern = editablePatterns.find((item) => item.id === editingPatternId) || editablePatterns.at(-1) ||
    (artwork?.[patternRegion]?.type === "pattern" ? { id: "legacy-pattern", ...artwork[patternRegion] } : null);
  const patternTargets = selected.filter((id) => id !== patternRegion);
  const saveExisting2DPattern = async (settings) => {
    if (!savedPattern || disabled || applyingArtwork || transferBusy || patternBusy ||
        typeof onEditPattern !== "function") return false;
    setPatternBusy(true);
    try { return await onEditPattern(patternRegion, savedPattern.id, settings); }
    finally { setPatternBusy(false); }
  };
  const syncPattern2D = async () => {
    if (disabled || patternBusy || transferBusy || applyingArtwork ||
        !savedPattern || !patternTargets.length || !onTransferArtwork) return false;
    const sourceStack = artworkLayers[patternRegion] || {
      pattern: savedPattern, logos: [], texts: [],
    };
    const clipboard = createGarmentArtworkClipboard({
      templateId, garmentObjectId, sourceRegionId: patternRegion,
      stack: sourceStack, layerId: savedPattern.id,
    });
    if (!clipboard) return false;
    setPatternBusy(true);
    try { return await onTransferArtwork({clipboard, targetRegionIds: patternTargets,
      operation: "paste", mirrorX: false}); }
    finally { setPatternBusy(false); }
  };
  const canCopySource = Boolean(currentSourceStack?.pattern || currentSourceStack?.logos?.length ||
    currentSourceStack?.texts?.length || artwork[resolvedSource]?.source);
  const targetIds = selected.filter((id) => id !== artworkClipboard?.sourceRegionId);
  const mirrorPartner = getGarmentMirrorPartner(
    artworkClipboard?.sourceRegionId || resolvedSource, regions.map((r) => r.id));

  // Phase 3.5: on-screen summaries only. A saved empty stack suppresses legacy artwork.
  const cleanupRegionId = validRegionIds.has(cleanupRegion) ? cleanupRegion : (regions[0]?.id || "");
  const cleanupHasStack = Object.prototype.hasOwnProperty.call(artworkLayers || {}, cleanupRegionId);
  const cleanupSourceSummary = summarizeGarmentArtwork(artworkLayers?.[cleanupRegionId],
    cleanupHasStack ? null : artwork?.[cleanupRegionId]);
  const cleanupLayer = cleanupSourceSummary.layers.find((item) => item.id === cleanupLayerId)
    || cleanupSourceSummary.layers[0] || null;
  const selectionSummary = selected.reduce((sum, id) => {
    const saved = Object.prototype.hasOwnProperty.call(artworkLayers || {}, id);
    const current = summarizeGarmentArtwork(artworkLayers?.[id], saved ? null : artwork?.[id]);
    return { pattern: sum.pattern + current.pattern, logos: sum.logos + current.logos,
      texts: sum.texts + current.texts, total: sum.total + current.total };
  }, { pattern: 0, logos: 0, texts: 0, total: 0 });
  const allArtworkCount = regions.reduce((total, region) => {
    const saved = Object.prototype.hasOwnProperty.call(artworkLayers || {}, region.id);
    return total + summarizeGarmentArtwork(artworkLayers?.[region.id],
      saved ? null : artwork?.[region.id]).total;
  }, 0);
  const canManageArtwork = !disabled && !applyingArtwork && !transferBusy && !patternBusy &&
    !cleanupBusy && typeof onManageArtwork === "function";
  const runCleanup = async (operation, ids = selected, layerId = "") => {
    if (!canManageArtwork || !ids.length) return false;
    if (operation === "remove-layer" && !layerId) return false;
    const label = operation === "clear-patterns" ? "all fabric patterns"
      : operation === "clear-logos" ? "all logos" : operation === "clear-text" ? "all text layers"
      : operation === "remove-layer" ? "the selected artwork layer" : "all artwork";
    if (!(await confirmAction({ title:"Remove artwork?", label:"Remove artwork", description:`Remove ${label} from ${ids.length} garment region(s)? Garment colors stay unchanged. Undo is available.` }))) return false;
    setCleanupBusy(true);
    try {
      const saved = await onManageArtwork({ operation, regionIds: ids, layerId });
      if (saved) setCleanupLayerId("");
      return saved;
    } catch (error) {
      console.error("Unable to manage 2D garment artwork:", error);
      return false;
    } finally { setCleanupBusy(false); }
  };

  const copyRegionArtwork = async () => {
    if (disabled || transferBusy || !canCopySource || !resolvedSource) return;
    setTransferBusy(true);
    try {
      const { normalizeRegionArtworkStack } = await import("./Garment3DTextures");
      const hasStack = Object.prototype.hasOwnProperty.call(artworkLayers, resolvedSource);
      const sourceStack = normalizeRegionArtworkStack(artworkLayers[resolvedSource],
        hasStack ? null : artwork[resolvedSource]);
      const clipboard = createGarmentArtworkClipboard({
        templateId, garmentObjectId, sourceRegionId: resolvedSource,
        stack: sourceStack, layerId: transferLayer,
      });
      if (clipboard) setArtworkClipboard(clipboard);
    } finally { setTransferBusy(false); }
  };
  const transferArtwork = async (operation, mirrorX) => {
    if (disabled || applyingArtwork || transferBusy || !artworkClipboard || !targetIds.length ||
        typeof onTransferArtwork !== "function") return;
    if (operation === "sync" && !(await confirmAction({ title:"Replace artwork?", label:"Replace artwork", description:`Replace ALL artwork on ${targetIds.length} selected target region(s)? You can Undo this.` }))) return;
    setTransferBusy(true);
    try { await onTransferArtwork({ clipboard: artworkClipboard, targetRegionIds: targetIds, operation, mirrorX }); }
    finally { setTransferBusy(false); }
  };

  const hexValid = /^#[0-9a-f]{6}$/i.test(paintColour);
  const presets = [
    "#ffffff", "#111111", "#475569", "#ef4444", "#f97316", "#eab308",
    "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#a16207",
  ];

  return (
    <details open className="mt-4 rounded-md border border-line bg-subtle p-3">
      <summary className="cursor-pointer text-xs font-semibold text-action">
        Multi-region color editor <span className="text-[10px] font-normal text-muted">({selected.length} selected)</span>
      </summary>
      <p className="mb-3 mt-2 text-[10px] leading-relaxed text-muted">
        Select any combination of parts, then apply one color. One Apply action equals one Undo step.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Quick 2D garment selections">
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose(regions.map((r) => r.id))}>All</button>
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose(regions.filter((r) => getClothingRegionView(r) === "front").map((r) => r.id))}>Front</button>
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose(regions.filter((r) => getClothingRegionView(r) === "back").map((r) => r.id))}>Back</button>
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose([])}>Clear selection</button>
        {groups.map((group) => (
          <button key={group.id} type="button" className="rounded-md border border-line bg-surface px-2 py-1.5 text-[10px] text-muted hover:bg-subtle"
            onClick={() => choose(group.ids)}>{group.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-1.5" role="group" aria-label="Select 2D clothing regions">
        {regions.map((region) => (
          <label key={region.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-[10px] ${selectedSet.has(region.id) ? "border-line bg-subtle text-ink" : "border-line bg-surface text-muted"}`}>
            <input type="checkbox" checked={selectedSet.has(region.id)} onChange={() => toggle(region.id)}
              aria-label={`Select ${region.label}`} className="shrink-0 accent-action" />
            <span className="min-w-0 flex-1 truncate">{region.label}</span>
            <span className="text-[11px] text-muted">{CLOTHING_VIEW_LABELS[getClothingRegionView(region)] || "Other"}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 border-t border-line pt-3">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Apply color to selected parts</p>
        <div className="mb-3 grid grid-cols-6 gap-1.5">
          {presets.map((swatch) => (
            <button key={swatch} type="button" title={swatch} aria-label={`Select ${swatch}`}
              aria-pressed={paintColour.toLowerCase() === swatch}
              onClick={() => setPaintColour(swatch)}
              className={`h-7 rounded-md border-2 ${paintColour.toLowerCase() === swatch ? "border-line ring-1 ring-action" : "border-line"}`}
              style={{ backgroundColor: swatch }}/>
          ))}
        </div>
        <div className="mb-3 flex items-center gap-2">
          <input type="color" aria-label="Choose custom 2D garment color" value={hexValid ? paintColour : "#111111"}
            onChange={(event) => setPaintColour(event.target.value)} className="h-9 w-11 shrink-0 cursor-pointer rounded border border-line bg-surface"/>
          <input type="text" aria-label="2D garment color hex" maxLength={7} value={paintColour}
            onChange={(event) => setPaintColour(event.target.value)}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink"/>
        </div>
        <button type="button" disabled={disabled || !selected.length || !hexValid || typeof onApply !== "function"}
          onClick={() => onApply(selected, paintColour)}
          className="min-h-9 w-full rounded-md border border-line bg-action px-3 py-2 text-xs font-semibold text-on-action hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action">
          Apply to {selected.length} region{selected.length === 1 ? "" : "s"}
        </button>
        {disabled && <p className="mt-2 text-[10px] text-action">Unlock the garment and its layer to edit colors.</p>}
      </div>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Apply artwork to selected regions</summary>
          <p className="text-[10px] text-muted">Add a separate editable logo, text, or pattern layer to each selected garment part. Existing artwork stays intact. One Apply = one Undo.</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Batch 2D artwork type">
          {[{ id: "image", label: "Logo" }, { id: "pattern", label: "Pattern" }, { id: "text", label: "Text" }].map(({id, label}) =>
            <button type="button" key={id} aria-pressed={artworkType === id}
              onClick={() => setArtworkType(id)}
              className={`rounded-md border px-2.5 py-1.5 text-xs ${artworkType === id ? "border-line bg-action text-on-action" : "border-line bg-surface text-muted"}`}>{label}</button>)}
        </div>
        {artworkType === "text" ? <>
          <input aria-label="2D batch garment text" className="w-full rounded-md border border-line bg-surface px-2 py-2 text-xs text-ink" maxLength={60} value={artworkText} onChange={(event) => setArtworkText(event.target.value)} />
          <label className="flex items-center gap-2 text-[10px] text-muted">Text color
            <input type="color" value={artworkTextColour} onChange={(event) => setArtworkTextColour(event.target.value)} className="h-8 w-10 rounded" />
          </label>
          <GarmentTextStyleFields value={{ ...newTextStyle, color: artworkTextColour }}
            onChange={(value) => { setNewTextStyle(value); setArtworkTextColour(value.color); }}
            disabled={disabled || applyingArtwork}/>
          <button type="button" disabled={disabled || applyingArtwork || !selected.length || !artworkText.trim() || !onApplyArtwork}
            className="min-h-9 w-full rounded-md border border-line bg-action px-2 py-2 text-xs font-semibold text-on-action disabled:opacity-40"
            onClick={() => void doBatchArtwork("text", {text: artworkText,
              color: artworkTextColour, textStyle: { ...newTextStyle, color: artworkTextColour }})}>
            {applyingArtwork ? "Applying…" : `Add text to ${selected.length} regions`}
          </button>
        </> : <>
          <input ref={batchInputRef} type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(event) => void handleBatchFile(event)} />
          <button type="button" disabled={disabled || applyingArtwork || !selected.length || !onApplyArtwork}
            className="min-h-9 w-full rounded-md border border-line bg-action px-2 py-2 text-xs font-semibold text-on-action disabled:opacity-40"
            onClick={() => batchInputRef.current?.click()}>
            {applyingArtwork ? "Applying…" : `Upload ${artworkType === "pattern" ? "pattern" : "logo"} to ${selected.length} regions`}
          </button>
        </>}
        <p className="text-[10px] text-muted">New artwork remains editable per region in 3D Studio. Existing single-region 2D artwork controls are unchanged.</p>
      </details>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Existing text layers</summary>
        <p className="text-[10px] text-muted">Choose a region and one of its saved text layers. Update its content or typography without affecting other layers.</p>
        <label className="block space-y-1 text-[10px] text-muted">Region
          <select className="w-full rounded-md border border-line bg-surface p-2 text-xs" value={editRegion}
            onChange={(event) => { setEditingTextRegion(event.target.value); setEditingTextId(""); }}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        {editableTexts.length ? <>
          <label className="block space-y-1 text-[10px] text-muted">Text layer
            <select className="w-full rounded-md border border-line bg-surface p-2 text-xs"
              value={currentText?.id || ""} onChange={(event) => setEditingTextId(event.target.value)}>
              {editableTexts.map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}
            </select>
          </label>
          {currentText && <GarmentTextControls key={`${editRegion}:${currentText.id}`}
            entry={currentText} disabled={disabled || applyingArtwork || transferBusy}
            onSave={saveExisting2DText}/>}
        </> : <p className="rounded-md border border-line bg-surface p-2 text-[10px] text-muted">No editable text on this region. Add text using the artwork controls above first.</p>}
      </details>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Fabric Pattern Studio</summary>
        <p className="text-[10px] text-muted">Edit the pattern in one region or copy its saved repeat design to your selected panels above. Text and logos are retained.</p>
        <label className="block space-y-1 text-[10px] text-muted">Pattern source region
          <select className="w-full rounded-md border border-line bg-surface p-2 text-xs" value={patternRegion}
            onChange={(event) => setEditingPatternRegion(event.target.value)}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        {editablePatterns.length > 1 && <label className="block space-y-1 text-[10px] text-muted">Pattern layer
          <select value={savedPattern?.id || ""} onChange={(event) => setEditingPatternId(event.target.value)} className="w-full rounded border border-line bg-surface p-2 text-ink">
            {editablePatterns.map((item, i) => <option key={item.id} value={item.id}>Pattern {i + 1}</option>)}
          </select></label>}
        {savedPattern ? <GarmentPatternControls key={`${patternRegion}:${savedPattern.id}`}
          entry={savedPattern} disabled={disabled || applyingArtwork || transferBusy || patternBusy}
          onSave={saveExisting2DPattern} onSync={syncPattern2D}
          syncTargets={patternTargets.length}/>
          : <p className="rounded border border-line bg-surface p-2 text-[10px] text-muted">This region has no fabric pattern yet. Upload one using the multi-region artwork tools above.</p>}
      </details>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Copy / Mirror / Sync artwork</summary>
        <p className="text-[10px] text-muted">Choose the source region and layer, copy it, then use the region checkboxes above to select destinations. Paste appends; Sync replaces every destination's full artwork stack.</p>
        <label className="block space-y-1 text-[10px] text-muted">Copy from region
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={resolvedSource}
            onChange={(event) => { setTransferSource(event.target.value); setTransferLayer("all"); }}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-[10px] text-muted">Artwork to copy
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={availableSourceLayers.some((item) => item.id === transferLayer) ? transferLayer : "all"}
            onChange={(event) => setTransferLayer(event.target.value)}>
            <option value="all">All artwork in source region</option>
            {availableSourceLayers.map((layer) => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={disabled || transferBusy || !canCopySource}
          onClick={() => void copyRegionArtwork()}
          className="w-full rounded border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink disabled:opacity-40">Copy artwork</button>
        {artworkClipboard && <p className="text-[10px] text-action">Copied: {artworkClipboard.label} from {artworkClipboard.sourceRegionId}. {targetIds.length} destination(s) selected.</p>}
        {mirrorPartner && <button type="button" className="w-full rounded border border-line bg-surface px-2 py-2 text-xs text-ink"
          onClick={() => choose([mirrorPartner])}>Select opposite left/right region ({regions.find((r) => r.id === mirrorPartner)?.label})</button>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={disabled || transferBusy || !targetIds.length || !artworkClipboard || !onTransferArtwork} onClick={() => void transferArtwork("paste", false)}
            className="rounded border border-line bg-action px-2 py-2 text-xs text-on-action disabled:opacity-40">Paste to selected</button>
          <button type="button" disabled={disabled || transferBusy || !targetIds.length || !artworkClipboard || !onTransferArtwork} onClick={() => void transferArtwork("paste", true)}
            className="rounded border border-line bg-action px-2 py-2 text-xs text-on-action disabled:opacity-40">Mirror placement</button>
          <button type="button" disabled={disabled || transferBusy || !targetIds.length || artworkClipboard?.scope !== "region" || !onTransferArtwork} onClick={() => void transferArtwork("sync", false)}
            className="col-span-2 rounded border border-line bg-subtle px-2 py-2 text-xs text-action disabled:opacity-40">Sync now (replace target artwork)</button>
        </div>
        <p className="text-[10px] text-muted">Mirroring reverses horizontal position and rotation, not logo pixels or readable text. Sync is a one-time copy, not a permanent link. The source region is never overwritten.</p>
      </details>
      <details className="mt-4 space-y-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Manage &amp; clear artwork</summary>
        <p className="text-[10px] text-muted">Delete logos, text, or patterns in the selected regions above. Artwork resets never change garment colors; each confirmed change is one Undo step.</p>
        <p className="text-[10px] text-muted">Selected: {selected.length} region(s) · {selectionSummary.logos} logos · {selectionSummary.texts} text · {selectionSummary.pattern} patterns</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["clear-logos", "Clear logos", selectionSummary.logos],
            ["clear-text", "Clear text", selectionSummary.texts],
            ["clear-patterns", "Clear patterns", selectionSummary.pattern],
            ["clear-all", "Clear selected regions", selectionSummary.total],
          ].map(([operation, label, count]) =>
            <button key={operation} type="button" disabled={!canManageArtwork || !selected.length || !count}
              className="rounded border border-line bg-subtle px-2 py-2 text-xs text-action disabled:opacity-40"
              onClick={() => void runCleanup(operation)}>{label}</button>)}
        </div>
        <label className="block space-y-1 text-[10px] text-muted">Region for individual layer removal
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={cleanupRegionId}
            onChange={(event) => { setCleanupRegion(event.target.value); setCleanupLayerId(""); }}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-[10px] text-muted">Artwork layer
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={cleanupLayer?.id || ""}
            disabled={!cleanupSourceSummary.total} onChange={(event) => setCleanupLayerId(event.target.value)}>
            {!cleanupSourceSummary.total && <option value="">No artwork on this region</option>}
            {cleanupSourceSummary.layers.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <button type="button" disabled={!canManageArtwork || !cleanupLayer}
          className="w-full rounded border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action disabled:opacity-40"
          onClick={() => void runCleanup("remove-layer", [cleanupRegionId], cleanupLayer?.id)}>
          Remove selected artwork layer
        </button>
        <button type="button" disabled={!canManageArtwork || !allArtworkCount}
          className="w-full rounded border border-line bg-subtle px-3 py-2 text-xs font-bold text-ink disabled:opacity-40"
          onClick={() => void runCleanup("reset-garment", regions.map((r) => r.id))}>
          Reset all garment artwork ({allArtworkCount} layer{allArtworkCount === 1 ? "" : "s"})
        </button>
        {!onManageArtwork && <p className="text-[10px] text-action">Install the updated FashionEditor artwork management bridge.</p>}
      </details>
    </details>
  );
}

/*=========================================================
Fashion Editor
=========================================================*/

function checkFabricEdit(state,object,document=state.document) {
  const objects=object?{...state.objects,[object.id]:object}:state.objects;
  assertProjectSize({document,layers:state.layers,objects:compactImageObjects(objects),symmetry:state.symmetry},4096);
}

function FashionEditor({ guest = false }) {
  const accessDialog = useRef(null);
  const [transferError, setTransferError] = useState("");
  const [incoming] = useState(() => {
    if (guest || window.location.pathname !== CREATOR_EDITOR_ROUTE) return null;
    const trial = currentTrial();
    return trial?.tool === "editor" ? trial : null;
  });
  const requireCreator = useCallback(() => {
    if (!guest) return false;
    accessDialog.current?.showModal();
    return true;
  }, [guest]);
  useEffect(() => {
    if (!guest) return;
    const onSave = event => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      if (!accessDialog.current?.open) requireCreator();
    };
    window.addEventListener("keydown", onSave, true);
    return () => window.removeEventListener("keydown", onSave, true);
  }, [guest, requireCreator]);
  const confirmAction = useConfirmation();
  const navigate = useNavigate();

  const { projectId: routeProjectId } = useParams();

  const stageRef = useRef(null);
  const canvasPointers = useRef(new Set());
  useEffect(() => {
    const release = event => canvasPointers.current.delete(event.pointerId);
    const clear = () => canvasPointers.current.clear();
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointercancel", release, true);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointercancel", release, true);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
    };
  }, []);

  const fileInputRef = useRef(null);

  const imageFileInputRef = useRef(null);

  const imageInputModeRef = useRef({
    mode: "place",

    objectId: null,
  });

  const clothingArtworkFileInputRef = useRef(null);

  const garmentLayerRevisionRef = useRef(new Map());

  const clothingArtworkInputModeRef = useRef({
    regionId: null,

    type: CLOTHING_ARTWORK_TYPES.IMAGE,
  });

  const patternFileInputRef = useRef(null);

  const patternInputModeRef = useRef({
    mode: "place",

    objectId: null,

    objectIds: [],
  });

  const toastTimerRef = useRef(null);

  const projectLoadControllerRef = useRef(null);

  const projectSaveControllerRef = useRef(null);

  const showcaseMetadataControllerRef = useRef(null);

  const showcaseShareControllerRef = useRef(null);

  const aiFashionControllerRef = useRef(null);

  const saveInFlightRef = useRef(false);
  const preparingTool = useRef(false);

  const skipNextRouteLoadRef = useRef(null);

  const isDesktopPanel = useMediaQuery("(min-width: 1280px)");

  /*=====================================================
    Store State
    =====================================================*/

  const documentData = useFashionEditorStore((state) => state.document);

  const layers = useFashionEditorStore((state) => state.layers);

  const objects = useFashionEditorStore((state) => state.objects);

  const activeLayerId = useFashionEditorStore((state) => state.activeLayerId);

  const selectedObjectIds = useFashionEditorStore(
    (state) => state.selectedObjectIds,
  );

  const activeTool = useFashionEditorStore((state) => state.activeTool);

  const storedSymmetry = useFashionEditorStore((state) => state.symmetry);

  const symmetry = useMemo(
    () => ({
      ...createDefaultSymmetrySettings(documentData),

      ...(storedSymmetry || {}),

      mode: normaliseSymmetryMode(storedSymmetry?.mode),
    }),
    [storedSymmetry, documentData],
  );

  const brush = useFashionEditorStore((state) => state.brush);

  const fill = useFashionEditorStore(state => state.fill);
  const setFillSettings = useFashionEditorStore(state => state.setFillSettings);
  const shape = useFashionEditorStore((state) => state.shape);

  const storedTextSettings = useFashionEditorStore((state) => state.text);

  const textSettings = useMemo(
    () => ({
      ...DEFAULT_TEXT_SETTINGS,
      ...(storedTextSettings || {}),
    }),
    [storedTextSettings],
  );

  const storedImageSettings = useFashionEditorStore((state) => state.image);

  const imageSettings = useMemo(
    () => ({
      ...DEFAULT_IMAGE_SETTINGS,
      ...(storedImageSettings || {}),
    }),
    [storedImageSettings],
  );

  const storedPatternSettings = useFashionEditorStore((state) => state.pattern);

  const patternSettings = useMemo(
    () => ({
      ...DEFAULT_PATTERN_SETTINGS,
      ...(storedPatternSettings || {}),
    }),
    [storedPatternSettings],
  );

  const eraser = useFashionEditorStore((state) => state.eraser);

  const colours = useFashionEditorStore((state) => state.colors);

  const viewport = useFashionEditorStore((state) => state.viewport);

  const ui = useFashionEditorStore((state) => state.ui);

  const history = useFashionEditorStore((state) => state.history);

  const persistence = useFashionEditorStore((state) => state.persistence);
  const revision = useFashionEditorStore((state) => state.revision);

  /*=====================================================
    Store Actions
    =====================================================*/

  const setActiveTool = useFashionEditorStore((state) => state.setActiveTool);

  const newDocument = useFashionEditorStore((state) => state.newDocument);

  const setDocumentName = useFashionEditorStore(
    (state) => state.setDocumentName,
  );

  const setDocumentBackground = useFashionEditorStore(
    (state) => state.setDocumentBackground,
  );

  const getProjectData = useFashionEditorStore((state) => state.getProjectData);

  const loadProject = useFashionEditorStore((state) => state.loadProject);

  const markSaved = useFashionEditorStore((state) => state.markSaved);

  const setSaving = useFashionEditorStore((state) => state.setSaving);

  const setSaveError = useFashionEditorStore((state) => state.setSaveError);

  const undo = useFashionEditorStore((state) => state.undo);

  const redo = useFashionEditorStore((state) => state.redo);

  const setBrushSettings = useFashionEditorStore(
    (state) => state.setBrushSettings,
  );

  const setShapeSettings = useFashionEditorStore(
    (state) => state.setShapeSettings,
  );

  const setTextSettingsAction = useFashionEditorStore(
    (state) => state.setTextSettings,
  );

  const setImageSettingsAction = useFashionEditorStore(
    (state) => state.setImageSettings,
  );

  const setPatternSettingsAction = useFashionEditorStore(
    (state) => state.setPatternSettings,
  );

  const updateObject = useFashionEditorStore((state) => state.updateObject);

  const updateObjects = useFashionEditorStore((state) => state.updateObjects);

  const setEraserSize = useFashionEditorStore((state) => state.setEraserSize);

  const setEraserMode = useFashionEditorStore((state) => state.setEraserMode);

  const setPrimaryColor = useFashionEditorStore(
    (state) => state.setPrimaryColor,
  );

  const setSecondaryColor = useFashionEditorStore(
    (state) => state.setSecondaryColor,
  );

  const swapColors = useFashionEditorStore((state) => state.swapColors);

  const addLayer = useFashionEditorStore((state) => state.addLayer);

  const setActiveLayer = useFashionEditorStore((state) => state.setActiveLayer);

  const renameLayer = useFashionEditorStore((state) => state.renameLayer);

  const toggleLayerVisibility = useFashionEditorStore(
    (state) => state.toggleLayerVisibility,
  );

  const toggleLayerLock = useFashionEditorStore(
    (state) => state.toggleLayerLock,
  );

  const setLayerOpacity = useFashionEditorStore(
    (state) => state.setLayerOpacity,
  );

  const setLayerBlendMode = useFashionEditorStore(
    (state) => state.setLayerBlendMode,
  );

  const moveLayer = useFashionEditorStore((state) => state.moveLayer);

  const duplicateLayer = useFashionEditorStore((state) => state.duplicateLayer);

  const deleteLayer = useFashionEditorStore((state) => state.deleteLayer);

  const deleteObjects = useFashionEditorStore((state) => state.deleteObjects);

  const duplicateObjects = useFashionEditorStore(
    (state) => state.duplicateObjects,
  );

  const zoomIn = useFashionEditorStore((state) => state.zoomIn);

  const zoomOut = useFashionEditorStore((state) => state.zoomOut);

  const fitDocumentToViewport = useFashionEditorStore(
    (state) => state.fitDocumentToViewport,
  );

  const toggleGrid = useFashionEditorStore((state) => state.toggleGrid);

  const setUiState = useFashionEditorStore((state) => state.setUiState);

  const toggleSymmetryAction = useFashionEditorStore(
    (state) => state.toggleSymmetry,
  );

  const setSymmetrySettingsAction = useFashionEditorStore(
    (state) => state.setSymmetrySettings,
  );

  const setSymmetryModeAction = useFashionEditorStore(
    (state) => state.setSymmetryMode,
  );

  const centerSymmetryAxesAction = useFashionEditorStore(
    (state) => state.centerSymmetryAxes,
  );

  const setSymmetryToolEnabledAction = useFashionEditorStore(
    (state) => state.setSymmetryToolEnabled,
  );

  const resetSymmetrySettingsAction = useFashionEditorStore(
    (state) => state.resetSymmetrySettings,
  );

  const beginHistoryTransaction = useFashionEditorStore(
    (state) => state.beginHistoryTransaction,
  );

  const commitHistoryTransaction = useFashionEditorStore(
    (state) => state.commitHistoryTransaction,
  );

  /*=====================================================
    Local State
    =====================================================*/

  // View-only UI state. 2D artwork remains the saved source of truth.
  const [editorViewMode, setEditorViewMode] = useState("2d");

  const [panelDrawerOpen, setPanelDrawerOpen] = useState(false);

  const [focusMode, setFocusMode] = useState(false);
  const shortScreen = useMediaQuery("(min-width: 480px) and (max-height: 480px)");
  const [showOptions, setShowOptions] = useState(false);
  const cameraMemory = useRef(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Updating the desktop coordinate readout must not rerender the editor
  // on every pen sample. The drawing layer schedules its own preview frames.
  const coordinatesRef = useRef(null);
  const setPointerInformation = useCallback(info => {
    const node = coordinatesRef.current;
    if (!node) return;
    const label = info?.insideDocument
      ? `X ${Math.round(info.documentPoint.x)} Y ${Math.round(info.documentPoint.y)}`
      : "";
    if (node.textContent !== label) node.textContent = label;
  }, []);

  const [toast, setToast] = useState(null);

  const [editorError, setEditorError] = useState(null);

  const [exporting, setExporting] = useState(false);

  const [aiFashionGenerating, setAiFashionGenerating] = useState(false);

  const [aiFashionSaving, setAiFashionSaving] = useState(false);

  const [aiFashionPreviewOpen, setAiFashionPreviewOpen] = useState(false);

  const [aiReference, setAiReference] = useState("canvas");
  const [aiPreviewInstructions, setAiPreviewInstructions] = useState("");
  const [aiFashionResult, setAiFashionResult] = useState(null);

  const [aiFashionError, setAiFashionError] = useState("");

  const [imageImporting, setImageImporting] = useState(false);

  // Phase 4.3: the clothing catalog is a modal, not a narrow sidebar list.
  // This is UI state only; saved garment selection and artwork stay unchanged.
  const [garmentLibraryOpen, setGarmentLibraryOpen] = useState(false);
  const [maskImageId,setMaskImageId] = useState(null);
  const [mockup,setMockup] = useState(null);
  const [studioFront,setStudioFront]=useState(null);
  const [trimsOpen,setTrimsOpen] = useState(false);
  const [fashionDialog, setFashionDialog] = useState(null);
  const [maskGarmentId, setMaskGarmentId] = useState(null);

  const [clothingImporting, setClothingImporting] = useState(false);

  const [clothingArtworkImporting, setClothingArtworkImporting] =
    useState(false);

  const [clothingArtworkRegionId, setClothingArtworkRegionId] = useState("");

  const [patternImporting, setPatternImporting] = useState(false);

  const [cloudProjectId, setCloudProjectId] = useState(
    isPositiveProjectId(routeProjectId) ? String(routeProjectId) : null,
  );

  const [cloudProjectVersion, setCloudProjectVersion] = useState(null);

  const [projectLoading, setProjectLoading] = useState(Boolean(routeProjectId));

  const [projectSaving, setProjectSaving] = useState(false);
  const [saveConflict, setSaveConflict] = useState(false);
  const cloudCreateKey = useRef(null);
  const { user: signedInUser } = useAuth();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  const initialProjectId = useRef(routeProjectId);
  React.useLayoutEffect(() => {
    if (initialProjectId.current) return;
    if (!incoming?.project) {
      newDocument();
      return;
    }
    try {
      validateGuestProject(incoming.project);
      loadProject(incoming.project);
      useFashionEditorStore.setState(state => ({ persistence: { ...state.persistence, dirty: true } }));
    } catch {
      newDocument();
      setTransferError("We could not verify your guest design. No changes were saved.");
    } finally {
      finishTrial(incoming.id);
    }
  }, [incoming, loadProject, newDocument]);

  function continueDesign(path) {
    try {
      const project = getProjectData({ compact: true });
      validateGuestProject(project);
      const suffix = beginDesignTrial(project);
      accessDialog.current?.close();
      newDocument();
      navigate(path + suffix, { replace: true });
    } catch {
      setTransferError("Your design is still open. Check the images and keep the project under 25 MB before continuing.");
    }
  }

  const { drafts: recoveryDrafts, error: draftError, saved: markDraftSaved, discard: discardDraft, readDraft } = useDraftRecovery(useFashionEditorStore, guest ? null : signedInUser?.id);
  const [recoveringKey, setRecoveringKey] = useState(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);

  const [showcaseShareOpen, setShowcaseShareOpen] = useState(false);

  // Phase 5.1B — private designer booking, distinct from public Showcase.
  const [designerBookingOpen, setDesignerBookingOpen] = useState(false);
  const [designerBookingPreview, setDesignerBookingPreview] = useState("");

  const [showcaseSharing, setShowcaseSharing] = useState(false);

  const [showcaseUploadProgress, setShowcaseUploadProgress] = useState(0);

  const [showcaseShareError, setShowcaseShareError] = useState("");

  const [showcasePreviewDataUrl, setShowcasePreviewDataUrl] = useState("");

  const [showcaseMetadataLoading, setShowcaseMetadataLoading] = useState(false);

  const [showcaseMetadataError, setShowcaseMetadataError] = useState("");

  const [showcaseCategories, setShowcaseCategories] = useState([]);

  const [showcaseDiscovery, setShowcaseDiscovery] = useState({
    styles: [],
    garments: [],
    occasions: [],
  });

  const [showcaseShareForm, setShowcaseShareForm] = useState(() => ({
    ...INITIAL_SHOWCASE_SHARE_FORM,
    occasion_term_ids: [],
  }));

  const [showcaseTags, setShowcaseTags] = useState([]);

  const [showcaseTagInput, setShowcaseTagInput] = useState("");

  /*=====================================================
    Derived State
    =====================================================*/

  const rightPanelTab = ui.rightPanelTab || "layers";

  const activeLayer = useMemo(
    () => layers.find((layer) => layer.id === activeLayerId) || null,
    [layers, activeLayerId],
  );

  const selectedObjects = useMemo(
    () =>
      selectedObjectIds.map((objectId) => objects[objectId]).filter(Boolean),
    [selectedObjectIds, objects],
  );

  const selectedImageObject = useMemo(
    () =>
      selectedObjects.length === 1 &&
      selectedObjects[0]?.type === OBJECT_TYPES.IMAGE
        ? selectedObjects[0]
        : null,
    [selectedObjects],
  );

  const selectedImageLayer = useMemo(
    () =>
      selectedImageObject
        ? layers.find((layer) => layer.id === selectedImageObject.layerId) ||
          null
        : null,
    [layers, selectedImageObject],
  );

  const selectedImageLocked = Boolean(
    selectedImageObject &&
    (selectedImageObject.locked ||
      selectedImageObject.visible === false ||
      !selectedImageLayer ||
      selectedImageLayer.locked ||
      selectedImageLayer.visible === false),
  );

  const selectedImageFit = resolveImageFitMode(selectedImageObject);

  const selectedImageWidth = Math.max(
    1,
    numberOr(selectedImageObject?.width, 1),
  );

  const selectedImageHeight = Math.max(
    1,
    numberOr(selectedImageObject?.height, 1),
  );

  const selectedImageOpacity = Math.round(
    clamp(
      selectedImageObject?.opacity ?? selectedImageObject?.style?.opacity ?? 1,
      0,
      1,
    ) * 100,
  );

  const selectedImageCornerRadius = Math.max(
    0,
    numberOr(
      selectedImageObject?.cornerRadius ??
        selectedImageObject?.style?.cornerRadius,
      0,
    ),
  );

  const selectedImageSmoothing =
    (selectedImageObject?.imageSmoothingEnabled ??
      selectedImageObject?.style?.imageSmoothingEnabled ??
      true) !== false;

  /*
  =========================================================
  Selected Clothing Template

  Clothing templates are stored as normal IMAGE objects so
  they keep all existing selection, transform, layer, save
  and export behaviour.

  New clothing objects are identified by their metadata once
  colours are edited. Existing/default objects can also be
  recognised by the built-in template filename.
  =========================================================
  */

  const selectedClothingTemplate = useMemo(
    () => resolveClothingTemplate(selectedImageObject), [selectedImageObject],
  );

  const selectedClothingColourRegions = useMemo(
    () =>
      selectedClothingTemplate
        ? getClothingTemplateColourRegions(selectedClothingTemplate)
        : [],
    [selectedClothingTemplate],
  );

  const selectedClothingColours = useMemo(() => {
    if (!selectedClothingTemplate) {
      return {};
    }

    const defaults = getClothingTemplateDefaultColours(
      selectedClothingTemplate,
    );

    const storedColours =
      selectedImageObject?.metadata?.clothingColours &&
      typeof selectedImageObject.metadata.clothingColours === "object"
        ? selectedImageObject.metadata.clothingColours
        : {};

    return {
      ...defaults,
      ...storedColours,
    };
  }, [selectedClothingTemplate, selectedImageObject]);

  const selectedClothingEditable = Boolean(
    selectedClothingTemplate?.editableColours === true &&
    selectedClothingColourRegions.length > 0,
  );

  const selectedClothingViews = useMemo(
    () =>
      selectedClothingTemplate
        ? getClothingTemplateViews(selectedClothingTemplate)
        : [],
    [selectedClothingTemplate],
  );

  const selectedClothingDualView = Boolean(
    selectedClothingTemplate &&
    isDualViewClothingTemplate(selectedClothingTemplate),
  );

  const selectedClothingRegionsByView = useMemo(() => {
    const grouped = {
      front: [],
      back: [],
      other: [],
    };

    selectedClothingColourRegions.forEach((region) => {
      const view = getClothingRegionView(region);

      grouped[view].push(region);
    });

    return grouped;
  }, [selectedClothingColourRegions]);

  const selectedClothingRegionGroups = useMemo(() => {
    const groups = new Map();

    selectedClothingColourRegions.forEach((region) => {
      const groupId = String(region?.group || "")
        .trim()
        .toLowerCase();

      if (!groupId) {
        return;
      }

      if (!groups.has(groupId)) {
        groups.set(groupId, []);
      }

      groups.get(groupId).push(region);
    });

    return [...groups.entries()]
      .map(([id, regions]) => ({
        id,
        label: getClothingGroupLabel(id),
        regions,
      }))
      .filter((group) => group.regions.length > 1);
  }, [selectedClothingColourRegions]);

  const selectedClothingPairedRegionCount = useMemo(() => {
    const regionIds = new Set(
      selectedClothingColourRegions.map((region) => region.id),
    );

    return selectedClothingColourRegions.filter((region) => {
      if (getClothingRegionView(region) !== "front") {
        return false;
      }

      const pairedId = getPairedClothingRegionId(region.id, "back");

      return Boolean(pairedId && regionIds.has(pairedId));
    }).length;
  }, [selectedClothingColourRegions]);

  const selectedClothingArtworkRegions = useMemo(
    () =>
      selectedClothingTemplate
        ? getClothingTemplateArtworkRegions(selectedClothingTemplate)
        : [],
    [selectedClothingTemplate],
  );

  const selectedClothingArtworkEditable = Boolean(
    selectedClothingTemplate?.editableArtwork === true &&
    selectedClothingArtworkRegions.length > 0,
  );

  const selectedClothingArtwork = useMemo(() => {
    if (!selectedClothingTemplate) {
      return {};
    }

    const storedArtwork =
      selectedImageObject?.metadata?.clothingArtwork &&
      typeof selectedImageObject.metadata.clothingArtwork === "object" &&
      !Array.isArray(selectedImageObject.metadata.clothingArtwork)
        ? selectedImageObject.metadata.clothingArtwork
        : {};

    return normaliseClothingTemplateArtwork(
      selectedClothingTemplate,
      storedArtwork,
    );
  }, [selectedClothingTemplate, selectedImageObject]);

  const projectedArtwork=useMemo(()=>{
    const metadata=selectedImageObject?.metadata;
    const sides=metadata?.paintStudio?.continuous;
    if(!sides)return selectedClothingArtwork;
    const projected={...selectedClothingArtwork};
    for(const [id,entry] of Object.entries(projected)){
      const studio=metadata.clothingArtworkLayers?.[id]?.studio;
      const source=sides[id.startsWith("back")?"back":"front"];
      if(studio && studio.source===entry?.source && typeof source==="string" && source.startsWith("data:image/png;base64,"))
        projected[id]={...entry,continuous:source};
    }
    return projected;
  },[selectedImageObject,selectedClothingArtwork]);

  // Editable 3D layers are stored separately from the flattened SVG preview.
  // Existing projects without this field are migrated on the first 3D edit.
  const selectedClothingArtworkLayers = useMemo(() => {
    const source = selectedImageObject?.metadata?.clothingArtworkLayers;
    return source && typeof source === "object" && !Array.isArray(source)
      ? source
      : {};
  }, [selectedImageObject]);

  const selectedClothingArtworkRegionId = useMemo(() => {
    const requested = String(clothingArtworkRegionId || "").trim();

    if (
      requested &&
      selectedClothingArtworkRegions.some((region) => region.id === requested)
    ) {
      return requested;
    }

    return (
      selectedClothingArtworkRegions.find(
        (region) =>
          getClothingRegionView(region) === "front" &&
          ["body", "bodice", "skirt", "legs", "panels"].includes(
            String(region.group || "")
              .trim()
              .toLowerCase(),
          ),
      )?.id ||
      selectedClothingArtworkRegions.find(
        (region) => getClothingRegionView(region) === "front",
      )?.id ||
      selectedClothingArtworkRegions[0]?.id ||
      ""
    );
  }, [clothingArtworkRegionId, selectedClothingArtworkRegions]);

  const selectedClothingArtworkRegion = useMemo(
    () =>
      selectedClothingArtworkRegions.find(
        (region) => region.id === selectedClothingArtworkRegionId,
      ) || null,
    [selectedClothingArtworkRegions, selectedClothingArtworkRegionId],
  );

  const selectedClothingArtworkEntry = selectedClothingArtworkRegionId
    ? selectedClothingArtwork[selectedClothingArtworkRegionId] || null
    : null;

  const selectedClothingArtworkPairedRegionId = useMemo(() => {
    if (!selectedClothingArtworkRegion) {
      return "";
    }

    const currentView = getClothingRegionView(selectedClothingArtworkRegion);

    if (currentView !== "front" && currentView !== "back") {
      return "";
    }

    const targetView = currentView === "front" ? "back" : "front";

    const pairedId = getPairedClothingRegionId(
      selectedClothingArtworkRegion.id,
      targetView,
    );

    return selectedClothingArtworkRegions.some(
      (region) => region.id === pairedId,
    )
      ? pairedId
      : "";
  }, [selectedClothingArtworkRegion, selectedClothingArtworkRegions]);

  const selectedPatternObject = useMemo(
    () =>
      selectedObjects.length === 1 &&
      selectedObjects[0]?.type === OBJECT_TYPES.PATTERN
        ? selectedObjects[0]
        : null,
    [selectedObjects],
  );

  const selectedPatternLayer = useMemo(
    () =>
      selectedPatternObject
        ? layers.find((layer) => layer.id === selectedPatternObject.layerId) ||
          null
        : null,
    [layers, selectedPatternObject],
  );

  const selectedPatternLocked = Boolean(
    selectedPatternObject &&
    (selectedPatternObject.locked ||
      selectedPatternObject.visible === false ||
      !selectedPatternLayer ||
      selectedPatternLayer.locked ||
      selectedPatternLayer.visible === false),
  );

  const selectedPatternWidth = Math.max(
    1,
    numberOr(selectedPatternObject?.width, 1),
  );

  const selectedPatternHeight = Math.max(
    1,
    numberOr(selectedPatternObject?.height, 1),
  );

  const selectedPatternRepeat = resolvePatternRepeatMode(selectedPatternObject);

  const selectedPatternScaleX = resolvePatternScaleX(selectedPatternObject);

  const selectedPatternScaleY = resolvePatternScaleY(selectedPatternObject);

  const selectedPatternRotation = Math.round(
    numberOr(
      selectedPatternObject?.patternRotation ??
        selectedPatternObject?.style?.patternRotation,
      0,
    ),
  );

  const selectedPatternOpacity = Math.round(
    clamp(
      selectedPatternObject?.patternOpacity ??
        selectedPatternObject?.opacity ??
        selectedPatternObject?.style?.patternOpacity ??
        selectedPatternObject?.style?.opacity ??
        1,
      0,
      1,
    ) * 100,
  );

  const selectedPatternOffsetX = numberOr(
    selectedPatternObject?.patternOffsetX ??
      selectedPatternObject?.style?.patternOffsetX,
    0,
  );

  const selectedPatternOffsetY = numberOr(
    selectedPatternObject?.patternOffsetY ??
      selectedPatternObject?.style?.patternOffsetY,
    0,
  );

  const selectedPatternCornerRadius = Math.max(
    0,
    numberOr(
      selectedPatternObject?.cornerRadius ??
        selectedPatternObject?.style?.cornerRadius,
      0,
    ),
  );

  const selectedPatternSmoothing =
    (selectedPatternObject?.imageSmoothingEnabled ??
      selectedPatternObject?.style?.imageSmoothingEnabled ??
      true) !== false;

  const selectedPatternBackground = normalisePatternBackground(
    selectedPatternObject?.background ??
      selectedPatternObject?.style?.background,
  );

  const selectedShapeObjects = useMemo(
    () =>
      selectedObjects.filter((object) => object?.type === OBJECT_TYPES.SHAPE),
    [selectedObjects],
  );

  const selectedMaskedShapeIds = useMemo(
    () =>
      selectedShapeObjects
        .filter((object) => hasPatternMask(object))
        .map((object) => object.id),
    [selectedShapeObjects],
  );

  const selectedPatternMaskShape = useMemo(
    () =>
      selectedObjects.length === 1 &&
      selectedObjects[0]?.type === OBJECT_TYPES.SHAPE
        ? selectedObjects[0]
        : null,
    [selectedObjects],
  );

  const selectedPatternMaskLayer = useMemo(
    () =>
      selectedPatternMaskShape
        ? layers.find(
            (layer) => layer.id === selectedPatternMaskShape.layerId,
          ) || null
        : null,
    [layers, selectedPatternMaskShape],
  );

  const selectedPatternMaskLocked = Boolean(
    selectedPatternMaskShape &&
    (selectedPatternMaskShape.locked ||
      selectedPatternMaskShape.visible === false ||
      !selectedPatternMaskLayer ||
      selectedPatternMaskLayer.locked ||
      selectedPatternMaskLayer.visible === false),
  );

  const selectedPatternMaskActive = hasPatternMask(selectedPatternMaskShape);

  const selectedPatternMaskRepeat = resolvePatternRepeatMode(
    selectedPatternMaskShape,
  );

  const selectedPatternMaskScaleX = resolvePatternScaleX(
    selectedPatternMaskShape,
  );

  const selectedPatternMaskScaleY = resolvePatternScaleY(
    selectedPatternMaskShape,
  );

  const selectedPatternMaskRotation = Math.round(
    numberOr(
      selectedPatternMaskShape?.patternRotation ??
        selectedPatternMaskShape?.style?.patternRotation,
      0,
    ),
  );

  const selectedPatternMaskOpacity = Math.round(
    clamp(
      selectedPatternMaskShape?.patternOpacity ??
        selectedPatternMaskShape?.fillOpacity ??
        selectedPatternMaskShape?.style?.patternOpacity ??
        selectedPatternMaskShape?.style?.fillOpacity ??
        1,
      0,
      1,
    ) * 100,
  );

  const selectedPatternMaskOffsetX = numberOr(
    selectedPatternMaskShape?.patternOffsetX ??
      selectedPatternMaskShape?.style?.patternOffsetX,
    0,
  );

  const selectedPatternMaskOffsetY = numberOr(
    selectedPatternMaskShape?.patternOffsetY ??
      selectedPatternMaskShape?.style?.patternOffsetY,
    0,
  );

  const selectedPatternMaskSmoothing =
    (selectedPatternMaskShape?.imageSmoothingEnabled ??
      selectedPatternMaskShape?.style?.imageSmoothingEnabled ??
      true) !== false;

  const selectedPatternMaskBackground = normalisePatternBackground(
    selectedPatternMaskShape?.patternBackground ??
      selectedPatternMaskShape?.style?.patternBackground,
  );

  const displayedLayers = useMemo(() => [...layers].reverse(), [layers]);

  const objectCount = Object.keys(objects).length;

  const canUndo = history.past.length > 0 || Boolean(history.transaction);

  const canRedo = history.future.length > 0;

  const zoomPercentage = Math.round(viewport.zoom * 100);

  const activeToolDefinition = TOOL_DEFINITIONS.find(
    (tool) => tool.id === activeTool,
  );

  const activeBrushPreset = useMemo(
    () => getBrushPreset(brush.presetId || DEFAULT_BRUSH_PRESET_ID),
    [brush.presetId],
  );

  const activeLineStyle = useMemo(
    () => getLineStyle(shape?.dash),
    [shape?.dash],
  );

  const activeShapeType = SHAPE_TYPE_OPTIONS.some(
    (option) => option.id === shape?.shapeType,
  )
    ? shape.shapeType
    : "rectangle";

  const activeSymmetryTool =
    SYMMETRY_TOOL_OPTIONS.find(
      (option) => option.id === activeTool && option.available,
    ) || null;

  const activeSymmetryToolEnabled = activeSymmetryTool
    ? symmetry[activeSymmetryTool.settingKey] !== false
    : false;

  const symmetryModeLabel = getSymmetryModeLabel(symmetry.mode);

  const selectedShowcaseCategory = useMemo(
    () =>
      showcaseCategories.find(
        (category) => category.id === showcaseShareForm.category_id,
      ) || null,
    [showcaseCategories, showcaseShareForm.category_id],
  );

  const selectedShowcaseStyle = useMemo(
    () =>
      showcaseDiscovery.styles.find(
        (style) => style.id === showcaseShareForm.style_term_id,
      ) || null,
    [showcaseDiscovery.styles, showcaseShareForm.style_term_id],
  );

  const selectedShowcaseGarment = useMemo(
    () =>
      showcaseDiscovery.garments.find(
        (garment) => garment.id === showcaseShareForm.garment_term_id,
      ) || null,
    [showcaseDiscovery.garments, showcaseShareForm.garment_term_id],
  );

  const selectedShowcaseOccasions = useMemo(() => {
    const selectedIds = new Set(
      Array.isArray(showcaseShareForm.occasion_term_ids)
        ? showcaseShareForm.occasion_term_ids
        : [],
    );

    return showcaseDiscovery.occasions.filter((occasion) =>
      selectedIds.has(occasion.id),
    );
  }, [showcaseDiscovery.occasions, showcaseShareForm.occasion_term_ids]);

  const selectedShowcaseTermIds = useMemo(() => {
    const ids = [];

    if (selectedShowcaseStyle?.id) {
      ids.push(selectedShowcaseStyle.id);
    }

    if (selectedShowcaseGarment?.id) {
      ids.push(selectedShowcaseGarment.id);
    }

    selectedShowcaseOccasions.forEach((occasion) => {
      if (occasion?.id) {
        ids.push(occasion.id);
      }
    });

    return [...new Set(ids)];
  }, [
    selectedShowcaseStyle,
    selectedShowcaseGarment,
    selectedShowcaseOccasions,
  ]);

  const showcaseMetadataReady = Boolean(
    showcaseCategories.length > 0 &&
    showcaseDiscovery.styles.length > 0 &&
    showcaseDiscovery.garments.length > 0,
  );

  /*=====================================================
    Responsive UI Effects
    =====================================================*/

  useEffect(() => {
    if (isDesktopPanel) {
      setPanelDrawerOpen(false);
      setMobileMenuOpen(false);
    }
  }, [isDesktopPanel]);

  useEffect(() => {
    if (!panelDrawerOpen && !mobileMenuOpen && !focusMode) {
      return undefined;
    }

    const handleEscape = (event) => {
      if (event.key !== "Escape") {
        return;
      }

      if (!panelDrawerOpen && !mobileMenuOpen) {
        if (!document.querySelector('[role="dialog"], dialog[open]') && !event.target.closest?.("input, textarea, select")) setFocusMode(false);
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      setPanelDrawerOpen(false);

      setMobileMenuOpen(false);
    };

    window.addEventListener("keydown", handleEscape, true);

    return () => {
      window.removeEventListener("keydown", handleEscape, true);
    };
  }, [panelDrawerOpen, mobileMenuOpen, focusMode]);

  /*=====================================================
    Toast
    =====================================================*/

  const showToast = useCallback((message, type = "success") => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }

    setToast({
      message,
      type,
    });

    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      projectLoadControllerRef.current?.abort();
      projectSaveControllerRef.current?.abort();
      showcaseMetadataControllerRef.current?.abort();
      showcaseShareControllerRef.current?.abort();
    };
  }, []);

  /*=====================================================
    Unsaved Work Protection
    =====================================================*/

  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (!persistence.dirty) {
        return;
      }

      event.preventDefault();

      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [persistence.dirty]);

  /*=====================================================
    Document Operations
    =====================================================*/

  const confirmReplaceDocument = useCallback(() => {
    if (!persistence.dirty) {
      return true;
    }

    return window.confirm(
      "This design has unsaved changes. Continue and discard them?",
    );
  }, [persistence.dirty]);

  const fitCanvas = useCallback(() => {
    const stage = stageRef.current;

    if (!stage) {
      return;
    }

    fitDocumentToViewport(stage.width(), stage.height(), Math.min(stage.width(), stage.height()) < 480 ? 18 : 48);
  }, [fitDocumentToViewport]);

  const handleNewDocument = useCallback(() => {
    if (saveInFlightRef.current) return;
    setSaveConflict(false);
    setMobileMenuOpen(false);

    if (!confirmReplaceDocument()) {
      return;
    }

    projectLoadControllerRef.current?.abort();
    projectSaveControllerRef.current?.abort();
    newDocument();
    cloudCreateKey.current = null;
    setEditorViewMode("2d");

    setCloudProjectId(null);
    setCloudProjectVersion(null);
    setProjectLoading(false);
    setProjectSaving(false);
    if (!guest) navigate(CREATOR_EDITOR_ROUTE, {
      replace: true,
    });

    window.requestAnimationFrame(fitCanvas);

    showToast("New design created.");
  }, [guest, confirmReplaceDocument, newDocument, navigate, fitCanvas, showToast]);

  const handleOpenProject = useCallback(() => {
    if (requireCreator()) return;
    if (saveInFlightRef.current) return;
    setMobileMenuOpen(false);

    if (!confirmReplaceDocument()) {
      return;
    }

    fileInputRef.current?.click();
  }, [requireCreator, confirmReplaceDocument]);

  const handleProjectFileChange = useCallback(
    async (event) => {
      const file = event.target.files?.[0];

      event.target.value = "";

      if (!file) {
        return;
      }

      try {
        const textContent = await file.text();

        const project = JSON.parse(textContent);

        if (saveInFlightRef.current) return;
        setSaveConflict(false);
        loadProject(project);
        cloudCreateKey.current = null;
        useFashionEditorStore.setState(state => ({ persistence: { ...state.persistence, dirty: true } }));
        setEditorViewMode("2d");

        setCloudProjectId(null);
        setCloudProjectVersion(null);
        if (!guest) navigate(CREATOR_EDITOR_ROUTE, {
          replace: true,
        });

        window.requestAnimationFrame(fitCanvas);

        setEditorError(null);

        showToast("Project opened. Changes will save automatically.");
      } catch (error) {
        console.error(error);

        setEditorError(error);

        showToast("The project file could not be opened.", "error");
      }
    },
    [guest, loadProject, navigate, fitCanvas, showToast],
  );

  const handleSaveProject = useCallback(
    async (projectOverride = null, options = {}) => {
      if (guest) {
        if (!options.silent) requireCreator();
        return null;
      }
      setMobileMenuOpen(false);

      if (!navigator.onLine) {
        if (!options.silent) showToast("You are offline. Download a copy or reconnect to save to cloud.", "error");
        return null;
      }
      if (saveInFlightRef.current || projectLoading) {
        return null;
      }
      if (routeProjectId && (String(routeProjectId) !== String(cloudProjectId) || !cloudProjectVersion)) {
        showToast("Wait for this cloud project to load before saving.", "error");
        return null;
      }

      const silent = Boolean(options?.silent);

      const isProjectData =
        projectOverride &&
        typeof projectOverride === "object" &&
        projectOverride.document &&
        projectOverride.layers;

      const savedRevision = useFashionEditorStore.getState().revision;
      const project = isProjectData
        ? { ...projectOverride, objects: compactImageObjects(projectOverride.objects) }
        : getProjectData({ compact: true });
      if (options.bookingPreview) project.bookingPreview = options.bookingPreview;

      const title = String(
        project?.document?.name ||
          documentData.name ||
          "Untitled Fashion Design",
      )
        .trim()
        .slice(0, 120);

      if (!title) {
        const error = new Error("A project title is required before saving.");

        setSaveError(error);
        setEditorError(error);

        if (!silent) {
          showToast(error.message, "error");
        }

        return null;
      }

      saveInFlightRef.current = true;

      projectSaveControllerRef.current?.abort();

      const abortController = new AbortController();

      projectSaveControllerRef.current = abortController;

      setProjectSaving(true);
      setSaving?.(true);

      try {
        assertProjectSize(project);
        let response;

        if (cloudProjectId) {
          response = await API.put(
            `${CREATOR_EDITOR_ENDPOINT}/${encodeURIComponent(cloudProjectId)}`,
            {
              title,
              project_data: project,
              ...(cloudProjectVersion
                ? {
                    expected_version: cloudProjectVersion,
                  }
                : {}),
            },
            {
              signal: abortController.signal,
            },
          );
        } else {
          cloudCreateKey.current ||= globalThis.crypto.randomUUID();
          response = await API.post(
            CREATOR_EDITOR_ENDPOINT,
            {
              title,
              project_data: project,
              client_save_id: cloudCreateKey.current,
            },
            {
              signal: abortController.signal,
            },
          );
        }

        const savedRecord = extractApiRecord(response);

        const savedProjectId = String(savedRecord?.id || "").trim();

        if (!isPositiveProjectId(savedProjectId)) {
          throw new Error("The server did not return a valid project ID.");
        }

        const savedVersion = Number(savedRecord?.version);

        setCloudProjectId(savedProjectId);

        setCloudProjectVersion(
          Number.isInteger(savedVersion) && savedVersion > 0
            ? savedVersion
            : cloudProjectVersion || 1,
        );

        // A recovered create may contain an earlier revision; save current work next.
        if (!response.data?.reused) {
          markSaved(savedRevision);
          void markDraftSaved(project.document.id, savedRevision);
        }
        setSaveConflict(false);

        setEditorError(null);

        if (
          !cloudProjectId ||
          String(routeProjectId || "") !== savedProjectId
        ) {
          skipNextRouteLoadRef.current = savedProjectId;

          navigate(
            `${CREATOR_EDITOR_ROUTE}/${encodeURIComponent(savedProjectId)}`,
            {
              replace: true,
            },
          );
        }

        if (!silent) {
          showToast(
            cloudProjectId
              ? "Project saved to cloud."
              : "Cloud project created.",
          );
        }

        return savedRecord;
      } catch (error) {
        const detail = getApiErrorMessage(error, "The Fashion Editor project could not be saved.");
        const message = error?.response?.status === 413 || String(detail).includes("25 MB storage limit")
          ? "Cloud save failed. Reduce or remove large image layers to fit the 25 MB project limit."
          : detail;

        if (!message) {
          return null;
        }

        const normalizedError = new Error(message);

        normalizedError.status = error?.response?.status;
        setSaveConflict(error?.response?.status === 409);

        setSaveError(normalizedError);
        setEditorError(normalizedError);

        if (!silent) {
          showToast(message, "error");
        }

        return null;
      } finally {
        projectSaveControllerRef.current = null;
        saveInFlightRef.current = false;
        setProjectSaving(false);
        setSaving?.(false);
      }
    },
    [
      guest, requireCreator,
      projectLoading,
      getProjectData,
      documentData.name,
      cloudProjectId,
      cloudProjectVersion,
      routeProjectId,
      setSaving,
      setSaveError,
      markSaved,
      markDraftSaved,
      navigate,
      showToast,
    ],
  );

  /*=====================================================
    Phase 5.1B — Book an approved Designer from Fashion Editor
    =====================================================*/

  useCloudAutosave({
    dirty: persistence.dirty, revision, saving: projectSaving,
    isInteracting: () => canvasPointers.current.size > 0,
    blocked: !!history.transaction || guest || !online || projectLoading || saveConflict || Boolean(routeProjectId && (String(routeProjectId) !== String(cloudProjectId) || !cloudProjectVersion)),
    failed: Boolean(persistence.error), onSave: handleSaveProject,
  });
  const cloudSaveLabel = guest ? "Guest · Not saved" : !online ? "Offline" : projectLoading ? "Loading" : projectSaving ? "Saving..."
    : saveConflict ? "Save conflict" : persistence.error ? "Save failed"
    : persistence.dirty ? "Changes pending" : cloudProjectId ? "Saved to cloud" : "Autosave on";
  const restoreDraft = async (row) => {
    if (row.owner !== signedInUser?.id || saveInFlightRef.current || recoveringKey || projectLoading) return;
    const before = useFashionEditorStore.getState();
    setRecoveringKey(row.key);
    let project;
    try {
      project = await readDraft(row);
    } finally {
      setRecoveringKey(null);
    }
    if (!project) return;
    const current = useFashionEditorStore.getState();
    if (saveInFlightRef.current || current.document !== before.document || current.revision !== before.revision) {
      showToast("Your design changed. Review it and try recovery again.", "error");
      return;
    }
    if (!confirmReplaceDocument()) return;
    projectLoadControllerRef.current?.abort();
    const recovered = { ...project, document: { ...project.document } };
    recovered.document.id = globalThis.crypto.randomUUID();
    recovered.document.name = (recovered.document.name || "Untitled design") + " (recovered)";
    loadProject(recovered);
    useFashionEditorStore.setState(state => ({ persistence: { ...state.persistence, dirty: true } }));
    cloudCreateKey.current = null;
    setCloudProjectId(null);
    setCloudProjectVersion(null);
    setProjectLoading(false);
    setSaveConflict(false);
    setRecoveryOpen(false);
    navigate(CREATOR_EDITOR_ROUTE, { replace: true });
    window.requestAnimationFrame(fitCanvas);
    showToast("Draft recovered as a separate copy. The original draft remains until you remove it.");
  };
  const handleOpenProjects = async () => {
    if (requireCreator()) return;
    if (saveInFlightRef.current) return;
    if (useFashionEditorStore.getState().persistence.dirty) {
      const saved = await handleSaveProject(null, { silent: true });
      if (!saved || useFashionEditorStore.getState().persistence.dirty) {
        showToast(useFashionEditorStore.getState().persistence.error ||
          "Your latest changes aren't saved yet. Retry or download a copy before leaving.", "error");
        return;
      }
    }
    navigate("/creator/projects");
  };

  const handleCloseDesignerBooking = useCallback(() => {
    setDesignerBookingOpen(false);
    setDesignerBookingPreview("");
  }, []);

  // Reconcile redirected Stripe payments using the existing backend verifier.
  // Do not infer payment success from URL parameters or client-side state.
  const stripeReturnHandledRef = useRef(false);
  useEffect(() => {
    if (guest || stripeReturnHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const bookingId = params.get("editor_booking_id");
    if (!bookingId || !/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(bookingId)) return;
    if (!params.has("payment_intent") && !params.has("payment_intent_client_secret")) return;
    stripeReturnHandledRef.current = true;
    API.post("/p2p-bookings/verify-escrow", { bookingId })
      .then(() => {
        showToast("Booking payment verified. Your design is attached privately.");
        const url = new URL(window.location.href);
        ["editor_booking_id", "payment_intent", "payment_intent_client_secret", "redirect_status"].forEach((key) => url.searchParams.delete(key));
        window.history.replaceState(window.history.state, "", url.toString());
      })
      .catch((error) => {
        showToast(getApiErrorMessage(error, "Could not verify the booking payment. Open your bookings to check its status."), "error");
      });
  }, [guest, showToast]);

  const handleDownloadProject = useCallback(() => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);

    try {
      const project = getProjectData({ compact: true });

      const filename = `${createSafeFilename(
        project.document?.name,
      )}.fashion.json`;

      downloadTextFile(filename, JSON.stringify(project, null, 2));

      showToast("Project file downloaded.");
    } catch (error) {
      console.error(error);

      setEditorError(error);

      showToast("Project file could not be downloaded.", "error");
    }
  }, [requireCreator, getProjectData, showToast]);

  const handleOpenCreatorShowcase = useCallback(() => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);

    if (persistence.dirty) {
      const confirmed = window.confirm(
        "This design has unsaved changes. Leave the Fashion Editor and open the Creator Showcase?",
      );

      if (!confirmed) {
        return;
      }
    }

    navigate(CREATOR_SHOWCASE_ROUTE);
  }, [requireCreator, persistence.dirty, navigate]);

  /*=====================================================
    Cloud Project Loading
    =====================================================*/

  useEffect(() => {
    const requestedProjectId = String(routeProjectId || "").trim();

    if (!requestedProjectId) {
      setProjectLoading(false);
      return undefined;
    }

    if (!isPositiveProjectId(requestedProjectId)) {
      const error = new Error("The Fashion Editor project ID is invalid.");

      setEditorError(error);
      setProjectLoading(false);
      showToast(error.message, "error");

      return undefined;
    }

    if (skipNextRouteLoadRef.current === requestedProjectId) {
      skipNextRouteLoadRef.current = null;
      setProjectLoading(false);
      return undefined;
    }

    projectLoadControllerRef.current?.abort();

    const abortController = new AbortController();

    projectLoadControllerRef.current = abortController;

    let active = true;

    const loadCloudProject = async () => {
      setProjectLoading(true);
      setEditorError(null);

      try {
        const response = await API.get(
          `${CREATOR_EDITOR_ENDPOINT}/${encodeURIComponent(requestedProjectId)}`,
          {
            signal: abortController.signal,
          },
        );

        if (!active || abortController.signal.aborted) {
          return;
        }

        const projectRecord = extractApiRecord(response);

        const projectData = parseStoredProjectData(projectRecord?.project_data);

        if (!projectData) {
          throw new Error("The saved project contains invalid editor data.");
        }

        loadProject(projectData);
        setSaveConflict(false);
        setEditorViewMode("2d");

        setCloudProjectId(String(projectRecord.id));

        const loadedVersion = Number(projectRecord.version);

        setCloudProjectVersion(
          Number.isInteger(loadedVersion) && loadedVersion > 0
            ? loadedVersion
            : 1,
        );

        window.requestAnimationFrame(fitCanvas);

        showToast("Cloud project loaded.");
      } catch (error) {
        if (!active || abortController.signal.aborted) {
          return;
        }

        const message = getApiErrorMessage(
          error,
          "The Fashion Editor project could not be loaded.",
        );

        if (!message) {
          return;
        }

        const normalizedError = new Error(message);

        setEditorError(normalizedError);
        showToast(message, "error");
      } finally {
        if (active) {
          setProjectLoading(false);
        }
      }
    };

    void loadCloudProject();

    return () => {
      active = false;
      abortController.abort();
    };
  }, [routeProjectId, loadProject, fitCanvas, showToast]);

  /*=====================================================
    AI Fashion Request Cleanup
    =====================================================*/

  useEffect(() => {
    return () => {
      aiFashionControllerRef.current?.abort();
    };
  }, []);

  /*=====================================================
    PNG Export
    =====================================================*/

  const captureStagePngDataUrl = useCallback(
    ({ pixelRatio = 1, asBlob = false } = {}) => {
      const stage = stageRef.current;

      if (!stage) {
        throw new Error("The editor canvas is not ready.");
      }

      const backgroundLayer = stage.findOne(".fashion-editor-background-layer");

      const artworkLayer = stage.findOne(".fashion-editor-artwork-layer");

      const interactionLayer = stage.findOne(
        ".fashion-editor-interaction-layer",
      );

      const transformer = stage.findOne(
        ".fashion-editor-selection-transformer",
      );

      const backgroundGroup = getFirstChild(backgroundLayer);

      const artworkGroup = getFirstChild(artworkLayer);

      const originalStageSize = {
        width: stage.width(),
        height: stage.height(),
      };

      const originalBackgroundTransform = backgroundGroup
        ? {
            x: backgroundGroup.x(),
            y: backgroundGroup.y(),
            scaleX: backgroundGroup.scaleX(),
            scaleY: backgroundGroup.scaleY(),
          }
        : null;

      const originalArtworkTransform = artworkGroup
        ? {
            x: artworkGroup.x(),
            y: artworkGroup.y(),
            scaleX: artworkGroup.scaleX(),
            scaleY: artworkGroup.scaleY(),
          }
        : null;

      const guides = backgroundGroup?.findOne(".fashion-editor-document-guides");
      const guidesWereVisible = guides?.visible();
      const interactionWasVisible = interactionLayer?.visible?.() ?? true;

      const transformerWasVisible = transformer?.visible?.() ?? false;

      try {
        guides?.visible(false);
        interactionLayer?.visible(false);

        transformer?.visible(false);

        backgroundGroup?.setAttrs({
          x: 0,
          y: 0,
          scaleX: 1,
          scaleY: 1,
        });

        artworkGroup?.setAttrs({
          x: 0,
          y: 0,
          scaleX: 1,
          scaleY: 1,
        });

        stage.size({
          width: documentData.width,
          height: documentData.height,
        });

        stage.batchDraw();

        const bounds = {
          x: 0,
          y: 0,
          width: documentData.width,
          height: documentData.height,
          pixelRatio,
        };
        if (asBlob) return previewPng(stage.toCanvas(bounds));
        return stage.toDataURL({ ...bounds, mimeType: "image/png", quality: 1 });
      } finally {
        if (originalBackgroundTransform) {
          backgroundGroup?.setAttrs(originalBackgroundTransform);
        }

        if (originalArtworkTransform) {
          artworkGroup?.setAttrs(originalArtworkTransform);
        }

        guides?.visible(guidesWereVisible);
        interactionLayer?.visible(interactionWasVisible);

        transformer?.visible(transformerWasVisible);

        stage.size(originalStageSize);

        stage.batchDraw();
      }
    },
    [documentData.width, documentData.height],
  );

  const handleExportPng = useCallback(() => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);

    if (exporting) {
      return;
    }

    setExporting(true);

    try {
      const dataUrl = captureStagePngDataUrl({
        pixelRatio: 1,
      });

      downloadDataUrl(`${createSafeFilename(documentData.name)}.png`, dataUrl);

      showToast("PNG exported.");
    } catch (error) {
      console.error(error);

      setEditorError(error);

      showToast("PNG export failed.", "error");
    } finally {
      setExporting(false);
    }
  }, [requireCreator, exporting, captureStagePngDataUrl, documentData.name, showToast]);

  /*=====================================================
    Share to Creator Showcase

    Fashion Editor owns its own Showcase publishing flow.
    It never routes through CreatorUpload.

    Workflow:

    1. Open the in-editor Share modal.
    2. Load Creator Showcase classification metadata.
    3. Save the private cloud project first.
    4. Capture a rendered preview from the current editor.
    5. POST directly to:
       /creators/editor-projects/:projectId/share
    6. Keep the Creator inside Fashion Editor.
    =====================================================*/

  const loadShowcaseMetadata = useCallback(async () => {
    showcaseMetadataControllerRef.current?.abort();

    const abortController = new AbortController();

    showcaseMetadataControllerRef.current = abortController;

    setShowcaseMetadataLoading(true);
    setShowcaseMetadataError("");

    try {
      const [categoriesResponse, discoveryResponse] = await Promise.all([
        API.get(SHOWCASE_CATEGORIES_ENDPOINT, {
          signal: abortController.signal,
        }),
        API.get(SHOWCASE_DISCOVERY_ENDPOINT, {
          signal: abortController.signal,
        }),
      ]);

      const loadedCategories =
        normalizeShowcaseCategoriesResponse(categoriesResponse);

      const loadedDiscovery =
        normalizeShowcaseDiscoveryResponse(discoveryResponse);

      if (loadedCategories.length === 0) {
        throw new Error(
          "No active creative categories are currently available.",
        );
      }

      if (
        loadedDiscovery.styles.length === 0 ||
        loadedDiscovery.garments.length === 0
      ) {
        throw new Error("Showcase discovery options are incomplete.");
      }

      setShowcaseCategories(loadedCategories);
      setShowcaseDiscovery(loadedDiscovery);

      setShowcaseShareForm((current) => {
        const categoryStillExists = loadedCategories.some(
          (category) => category.id === current.category_id,
        );

        const styleStillExists = loadedDiscovery.styles.some(
          (style) => style.id === current.style_term_id,
        );

        const garmentStillExists = loadedDiscovery.garments.some(
          (garment) => garment.id === current.garment_term_id,
        );

        const validOccasionIds = new Set(
          loadedDiscovery.occasions.map((occasion) => occasion.id),
        );

        return {
          ...current,
          category_id: categoryStillExists ? current.category_id : "",
          style_term_id: styleStillExists ? current.style_term_id : "",
          garment_term_id: garmentStillExists ? current.garment_term_id : "",
          occasion_term_ids: Array.isArray(current.occasion_term_ids)
            ? current.occasion_term_ids.filter((id) => validOccasionIds.has(id))
            : [],
        };
      });
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        "Showcase classification options could not be loaded.",
      );

      if (!message) {
        return;
      }

      setShowcaseCategories([]);
      setShowcaseDiscovery({
        styles: [],
        garments: [],
        occasions: [],
      });
      setShowcaseMetadataError(message);
    } finally {
      if (showcaseMetadataControllerRef.current === abortController) {
        showcaseMetadataControllerRef.current = null;
        setShowcaseMetadataLoading(false);
      }
    }
  }, []);

  const handleShowcaseFormChange = useCallback((field, value) => {
    setShowcaseShareForm((current) => ({
      ...current,
      [field]: value,
    }));

    setShowcaseShareError("");
  }, []);

  const handleToggleShowcaseOccasion = useCallback((occasionId) => {
    const safeId = String(occasionId || "").trim();

    if (!safeId) {
      return;
    }

    setShowcaseShareForm((current) => {
      const currentIds = Array.isArray(current.occasion_term_ids)
        ? current.occasion_term_ids
        : [];

      return {
        ...current,
        occasion_term_ids: currentIds.includes(safeId)
          ? currentIds.filter((id) => id !== safeId)
          : [...currentIds, safeId],
      };
    });

    setShowcaseShareError("");
  }, []);

  const handleAddShowcaseTag = useCallback(() => {
    const tag = normalizeShowcaseTag(showcaseTagInput);

    if (!tag) {
      setShowcaseTagInput("");
      return;
    }

    if (showcaseTags.includes(tag)) {
      setShowcaseTagInput("");
      return;
    }

    if (showcaseTags.length >= SHOWCASE_MAX_TAGS) {
      setShowcaseShareError(
        `You can add up to ${SHOWCASE_MAX_TAGS} Showcase tags.`,
      );
      return;
    }

    setShowcaseTags((current) => uniqueShowcaseTags([...current, tag]));
    setShowcaseTagInput("");
    setShowcaseShareError("");
  }, [showcaseTagInput, showcaseTags]);

  const handleShowcaseTagKeyDown = useCallback(
    (event) => {
      if (event.key === "Enter" || event.key === ",") {
        event.preventDefault();
        handleAddShowcaseTag();
        return;
      }

      if (
        event.key === "Backspace" &&
        !showcaseTagInput &&
        showcaseTags.length > 0
      ) {
        setShowcaseTags((current) => current.slice(0, -1));
      }
    },
    [handleAddShowcaseTag, showcaseTagInput, showcaseTags.length],
  );

  const captureShowcasePreviewAsset = useCallback(() => {
    const largestDocumentDimension = Math.max(
      1,
      numberOr(documentData.width, 1),
      numberOr(documentData.height, 1),
    );

    let pixelRatio = clamp(1536 / largestDocumentDimension, 0.1, 1);

    let lastFile = null;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const dataUrl = captureStagePngDataUrl({
        pixelRatio,
      });

      const file = createFileFromDataUrl(
        dataUrl,
        `${createSafeFilename(showcaseShareForm.title || documentData.name)}-showcase.png`,
      );

      lastFile = file;

      if (file.size <= SHOWCASE_PREVIEW_MAX_BYTES) {
        return {
          file,
          dataUrl,
        };
      }

      pixelRatio = Math.max(0.06, pixelRatio * 0.72);
    }

    throw new Error(
      lastFile
        ? `The Showcase preview is ${(lastFile.size / 1024 / 1024).toFixed(2)} MB. Reduce the canvas complexity and try again.`
        : "The Showcase preview could not be prepared.",
    );
  }, [
    captureStagePngDataUrl,
    documentData.width,
    documentData.height,
    documentData.name,
    showcaseShareForm.title,
  ]);

  const handleOpenShowcaseShare = useCallback(() => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);

    if (
      showcaseSharing ||
      projectLoading ||
      projectSaving ||
      saveInFlightRef.current
    ) {
      return;
    }

    if (objectCount <= 0) {
      showToast(
        "Add something to the canvas before sharing this design.",
        "error",
      );
      return;
    }

    try {
      const largestDocumentDimension = Math.max(
        1,
        numberOr(documentData.width, 1),
        numberOr(documentData.height, 1),
      );

      const previewPixelRatio = clamp(960 / largestDocumentDimension, 0.08, 1);

      const previewDataUrl = captureStagePngDataUrl({
        pixelRatio: previewPixelRatio,
      });

      setShowcasePreviewDataUrl(previewDataUrl);
    } catch (error) {
      console.error(error);
      setShowcasePreviewDataUrl("");
    }

    setShowcaseShareForm({
      ...INITIAL_SHOWCASE_SHARE_FORM,
      title: String(documentData.name || "Untitled Fashion Design")
        .trim()
        .slice(0, SHOWCASE_MAX_TITLE_LENGTH),
      occasion_term_ids: [],
      allow_remix: true,
    });

    setShowcaseTags([]);
    setShowcaseTagInput("");
    setShowcaseShareError("");
    setShowcaseUploadProgress(0);
    setShowcaseShareOpen(true);

    void loadShowcaseMetadata();
  }, [
    requireCreator,
    showcaseSharing,
    projectLoading,
    projectSaving,
    objectCount,
    documentData.width,
    documentData.height,
    documentData.name,
    captureStagePngDataUrl,
    loadShowcaseMetadata,
    showToast,
  ]);

  const handleCloseShowcaseShare = useCallback(() => {
    if (showcaseSharing) {
      return;
    }

    showcaseMetadataControllerRef.current?.abort();
    showcaseMetadataControllerRef.current = null;

    setShowcaseShareOpen(false);
    setShowcaseShareError("");
    setShowcaseUploadProgress(0);
    setShowcaseMetadataLoading(false);
    setShowcasePreviewDataUrl("");
  }, [showcaseSharing]);

  useEffect(() => {
    if (!showcaseShareOpen) {
      return undefined;
    }

    const handleEscape = (event) => {
      if (event.key !== "Escape" || showcaseSharing) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      handleCloseShowcaseShare();
    };

    window.addEventListener("keydown", handleEscape, true);

    return () => {
      window.removeEventListener("keydown", handleEscape, true);
    };
  }, [showcaseShareOpen, showcaseSharing, handleCloseShowcaseShare]);

  const handleShareToShowcase = useCallback(
    async (event) => {
      event?.preventDefault?.();

      if (
        showcaseSharing ||
        projectLoading ||
        projectSaving ||
        saveInFlightRef.current
      ) {
        return;
      }

      setShowcaseShareError("");

      if (objectCount <= 0) {
        setShowcaseShareError(
          "Add something to the canvas before sharing this design.",
        );
        return;
      }

      const title = cleanShowcaseText(showcaseShareForm.title);

      if (title.length < 2) {
        setShowcaseShareError("Title must contain at least 2 characters.");
        return;
      }

      if (title.length > SHOWCASE_MAX_TITLE_LENGTH) {
        setShowcaseShareError(
          `Title must not exceed ${SHOWCASE_MAX_TITLE_LENGTH} characters.`,
        );
        return;
      }

      const description = String(showcaseShareForm.description || "").trim();

      if (description.length < 10) {
        setShowcaseShareError(
          "Description must contain at least 10 characters.",
        );
        return;
      }

      if (description.length > SHOWCASE_MAX_DESCRIPTION_LENGTH) {
        setShowcaseShareError(
          `Description must not exceed ${SHOWCASE_MAX_DESCRIPTION_LENGTH} characters.`,
        );
        return;
      }

      if (showcaseMetadataLoading) {
        setShowcaseShareError("Showcase options are still loading.");
        return;
      }

      if (showcaseMetadataError || !showcaseMetadataReady) {
        setShowcaseShareError(
          showcaseMetadataError ||
            "Showcase classification options are currently unavailable.",
        );
        return;
      }

      const categoryId = cleanShowcaseText(showcaseShareForm.category_id);

      if (!categoryId || !selectedShowcaseCategory) {
        setShowcaseShareError("Select a creative category.");
        return;
      }

      if (!selectedShowcaseStyle) {
        setShowcaseShareError("Select a Showcase style.");
        return;
      }

      if (!selectedShowcaseGarment) {
        setShowcaseShareError("Select a garment type.");
        return;
      }

      if (selectedShowcaseTermIds.length < 2) {
        setShowcaseShareError("Select a Showcase style and garment type.");
        return;
      }

      const finalTags = uniqueShowcaseTags([...showcaseTags, showcaseTagInput]);

      setShowcaseSharing(true);
      setShowcaseUploadProgress(0);

      try {
        const savedRecord = await handleSaveProject(null, {
          silent: true,
        });

        const savedProjectId = String(savedRecord?.id || "").trim();

        if (!isPositiveProjectId(savedProjectId)) {
          throw new Error(
            "The Fashion Editor project could not be saved before sharing.",
          );
        }

        const previewAsset = captureShowcasePreviewAsset();

        if (!previewAsset?.file) {
          throw new Error("The Showcase preview could not be prepared.");
        }

        setShowcasePreviewDataUrl(previewAsset.dataUrl);

        const formData = new FormData();

        formData.append("preview", previewAsset.file);
        formData.append("title", title);
        formData.append("description", description);
        formData.append("style_category", selectedShowcaseStyle.name);
        formData.append("format", showcaseShareForm.format || "sketch");
        formData.append("category_id", categoryId);
        formData.append(
          "showcase_term_ids",
          JSON.stringify(selectedShowcaseTermIds),
        );
        formData.append("tags", JSON.stringify(finalTags));
        formData.append(
          "allow_remix",
          showcaseShareForm.allow_remix ? "true" : "false",
        );

        showcaseShareControllerRef.current?.abort();

        const abortController = new AbortController();

        showcaseShareControllerRef.current = abortController;

        await API.post(
          `${CREATOR_EDITOR_ENDPOINT}/${encodeURIComponent(savedProjectId)}/share`,
          formData,
          {
            signal: abortController.signal,
            onUploadProgress: (progressEvent) => {
              const total = Number(progressEvent.total || 0);
              const loaded = Number(progressEvent.loaded || 0);

              if (total <= 0) {
                return;
              }

              setShowcaseUploadProgress(
                Math.min(100, Math.round((loaded / total) * 100)),
              );
            },
          },
        );

        setShowcaseTags(finalTags);
        setShowcaseTagInput("");
        setShowcaseUploadProgress(100);
        setShowcaseShareError("");
        setShowcaseShareOpen(false);
        setEditorError(null);

        showToast("Design shared to the Creator Showcase.");
      } catch (error) {
        const message = getApiErrorMessage(
          error,
          "This Fashion Editor design could not be shared to the Showcase.",
        );

        if (!message) {
          return;
        }

        console.error(error);
        setShowcaseUploadProgress(0);
        setShowcaseShareError(message);
        showToast("Showcase share failed.", "error");
      } finally {
        showcaseShareControllerRef.current = null;
        setShowcaseSharing(false);
      }
    },
    [
      showcaseSharing,
      projectLoading,
      projectSaving,
      objectCount,
      showcaseShareForm,
      showcaseMetadataLoading,
      showcaseMetadataError,
      showcaseMetadataReady,
      selectedShowcaseCategory,
      selectedShowcaseStyle,
      selectedShowcaseGarment,
      selectedShowcaseTermIds,
      showcaseTags,
      showcaseTagInput,
      handleSaveProject,
      captureShowcasePreviewAsset,
      showToast,
    ],
  );


  const handleOpenDesignerBooking = useCallback(() => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);
    if (projectLoading || projectSaving || saveInFlightRef.current || showcaseSharing) return;
    if (objectCount <= 0) {
      showToast("Create or add a design before booking a designer.", "error");
      return;
    }
    try {
      const dimension = Math.max(1, numberOr(documentData.width, 1), numberOr(documentData.height, 1));
      setDesignerBookingPreview(captureStagePngDataUrl({ pixelRatio: clamp(760 / dimension, 0.08, 1) }));
    } catch {
      // A preview is optional; the authoritative design is saved as project JSON.
      setDesignerBookingPreview("");
    }
    setDesignerBookingOpen(true);
  }, [requireCreator, projectLoading, projectSaving, showcaseSharing, objectCount, showToast, documentData.width, documentData.height, captureStagePngDataUrl]);

  async function openImageStudio(){
    if(!selectedImageObject || selectedImageLocked)return;
    const item=selectedImageObject;
    const initial=item.metadata?.paintStudio;
    const template=selectedClothingTemplate || CLOTHING_TEMPLATES.find(t=>t.id===initial?.templateId);
    const linked=Boolean(selectedClothingTemplate);
    const layout=template?{id:template.id,svg:createClothingTemplateSvg(template),linked,
      regions:getClothingTemplateArtworkRegions(template)}:null;
    let source=initial?.kind?undefined:initial?.base || item.src || item.dataUrl || item.source || item.imageSource || item.asset?.dataUrl;
    if(linked){
      try{
        const stacks=item.metadata?.clothingArtworkLayers||{};
        const artwork={...selectedClothingArtwork};
        const {flattenRegionArtworkStack}=await import("./Garment3DTextures");
        // Rebuild the unpainted board from current colours and artwork. Reopening
        // must not burn the last paint pass into the base a second time.
        for(const {id} of layout.regions){
          if(!stacks[id]?.studio)continue;
          const base=await flattenRegionArtworkStack(template.id,id,{...stacks[id],studio:null});
          if(base)artwork[id]=base;
          else delete artwork[id];
        }
        layout.removed=(initial?.panelIds||[]).filter(id=>!stacks[id]?.studio);
        source=createClothingTemplatePreview(template,selectedClothingColours,artwork);
        if(!source)throw new Error();
        if(useFashionEditorStore.getState().objects[item.id]!==item)return;
      }catch{return showToast("Could not prepare the garment panels. Try again.","error");}
    }
    setMockup({source,layout,initial,kind:initial?.kind,placing:false,objectId:item.id});
  }

  async function openDesignWorkspace(useImage=false){
    if (requireCreator()) return;
    try{
      if(!objectCount)return showToast("Add a garment or image first.");
      const image=useImage?selectedImageObject:null;
      const front=image?(image.src||image.dataUrl||image.source||image.imageSource||image.asset?.dataUrl):
        captureStagePngDataUrl({pixelRatio:Math.min(1,1536/Math.max(documentData.width,documentData.height))});
      if(!front)throw new Error();
      const revision=useFashionEditorStore.getState().revision;
      const template=image && (selectedClothingTemplate || CLOTHING_TEMPLATES.find(t=>t.id===image.metadata?.paintStudio?.templateId));
      const views=template?await splitBoard(front,createClothingTemplateSvg(template)):{front};
      setStudioFront({...views,designId:["editor",documentData.id,image?.id||"canvas",revision].join("-")});
      setMobileMenuOpen(false);
    }catch{showToast("Wait for the design to load and try again.","error");}
  }

  const handleOpenCreativeTool = async (destination, sourceImage, modelBlob) => {
    if (requireCreator()) return;
    if (preparingTool.current) return;
    if (projectLoading || projectSaving || saveInFlightRef.current) return showToast("Please wait for the project to finish loading or saving.");
    if (!signedInUser?.id) {
      showToast("Please sign in to use creator tools.", "error");
      return;
    }
    preparingTool.current = true;
    try {
      const snapshot = useFashionEditorStore.getState();
      const dimension = Math.max(1, numberOr(documentData.width, 1), numberOr(documentData.height, 1));
      // Selection handles do not define export scope. Keep all visible artwork
      // unless the 3D viewer provided an explicit render or model.
      const modelOnly = destination === "image-to-3d" && modelBlob;
      const capture = sourceImage || (modelOnly ? null : captureStagePngDataUrl({
        pixelRatio: Math.min(1536 / dimension, 1), asBlob:true,
      }));
      showToast("Preparing your design…");
      const [image,saved] = await Promise.all([capture,
        snapshot.persistence.dirty ? handleSaveProject(null,{silent:true}) : true]);
      const changed = () => {
        const live = useFashionEditorStore.getState();
        return !stageRef.current || live.document.id!==snapshot.document.id ||
          live.revision!==snapshot.revision || live.persistence.dirty;
      };
      if (!saved || changed()) {
        showToast(useFashionEditorStore.getState().persistence.error ||
          "The design changed or could not be saved. Retry to send the latest version.", "error");
        return;
      }
      const handoff = modelOnly
        ? prepareModelHandoff(modelBlob, signedInUser.id)
        : await prepareHandoff(image, signedInUser.id, destination, destination === "virtual-try-on" ? modelBlob : null);
      if (changed()) return showToast("The design changed. Retry to send the latest version.", "error");
      navigate(toolPath(destination), { state: { handoff } });
    } catch {
      showToast("Could not prepare your design. Check that the canvas is ready and try again.", "error");
    } finally {
      preparingTool.current = false;
    }
  };

  /*=====================================================
    AI Realistic Fashion Preview
    =====================================================*/

  const handleGenerateAiFashionPreview = useCallback(async () => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);

    if (aiFashionGenerating || aiFashionControllerRef.current) {
      setAiFashionPreviewOpen(true);
      return;
    }

    if (objectCount <= 0) {
      const message =
        "Add a sketch, drawing, image or clothing template before generating an AI preview.";

      setAiFashionPreviewOpen(true);
      setAiFashionError(message);
      showToast(message, "error");
      return;
    }

    const abortController = new AbortController();

    aiFashionControllerRef.current = abortController;

    setAiFashionPreviewOpen(true);
    setAiFashionGenerating(true);
    setAiFashionError("");

    try {
      // Garment-only uses the template board. Full sketch includes visible drawing layers.

      let previewImage;

      let inputMode = "canvas";

      if (aiReference === "garment" && selectedClothingTemplate) {
        const cleanClothingSource = createClothingTemplatePreview(
          selectedClothingTemplate,
          selectedClothingColours,
          selectedClothingArtwork,
        );

        if (cleanClothingSource) {
          previewImage = await rasterizeImageSourceToPng(
            cleanClothingSource,
            {
              maxDimension: AI_FASHION_CAPTURE_MAX_DIMENSION,
              background: "#ffffff",
            },
          );

          inputMode = "clean-garment";
        }
      }

      if (!previewImage) {
        const largestDocumentDimension = Math.max(
          numberOr(documentData.width, 1),
          numberOr(documentData.height, 1),
        );

        previewImage = await captureStagePngDataUrl({
          pixelRatio: Math.min(1, AI_FASHION_CAPTURE_MAX_DIMENSION / largestDocumentDimension),
          asBlob: true,
        });
      }

      const garmentType =
        selectedClothingTemplate?.label || "fashion garment or accessory";

      const view = selectedClothingDualView ? "front-back" : "front";

      const designNotes = selectedClothingDualView
        ? AI_FASHION_DUAL_VIEW_NOTES
        : selectedClothingTemplate
          ? AI_FASHION_CLOTHING_NOTES
          : AI_FASHION_DEFAULT_NOTES;

      const response = await API.post(
        AI_FASHION_ENDPOINT,
        fashionPreviewForm(previewImage, {
          garmentType,
          material: "",
          style: AI_FASHION_DEFAULT_STYLE,
          designNotes,
          creatorInstructions: aiPreviewInstructions.trim(),
          view,
          background: "studio",
          preserveGraphics: true,
          preserveText: true,
          aspectRatio: "1:1",
          outputFormat: "png",
        }),
        {
          signal: abortController.signal,
          timeout: 150000,
        },
      );

      const generatedData = response?.data?.data;

      const generatedImageUrl = String(generatedData?.image?.url || "").trim();

      if (!generatedImageUrl) {
        throw new Error(
          "The AI provider completed the request but did not return an image.",
        );
      }

      setAiFashionResult({
        requestId: generatedData?.requestId || null,
        model: generatedData?.model || null,
        imageUrl: generatedImageUrl,
        width: numberOr(generatedData?.image?.width, null),
        height: numberOr(generatedData?.image?.height, null),
        garmentType: generatedData?.garmentType || garmentType,
        view: generatedData?.view || view,
        inputMode,
      });

      setAiFashionError("");
      setEditorError(null);

      showToast(
        inputMode === "clean-garment"
          ? "AI preview generated from the clean garment design."
          : "AI realistic fashion preview generated.",
      );
    } catch (error) {
      const message = error?.response?.status === 413
        ? "AI Preview could not upload this image. Try a smaller canvas or the garment-only view."
        : getApiErrorMessage(error, "The AI fashion preview could not be generated.");

      if (!message) {
        return;
      }

      console.error(error);

      setAiFashionError(message);
      showToast(message, "error");
    } finally {
      if (aiFashionControllerRef.current === abortController) {
        aiFashionControllerRef.current = null;
      }

      setAiFashionGenerating(false);
    }
  }, [
    requireCreator,
    aiFashionGenerating,
    aiPreviewInstructions,
    aiReference,
    objectCount,
    documentData.width,
    documentData.height,
    captureStagePngDataUrl,
    selectedClothingTemplate,
    selectedClothingDualView,
    selectedClothingColours,
    selectedClothingArtwork,
    showToast,
  ]);

  const handleOpenAiFashionImage = useCallback(() => {
    if (requireCreator()) return;
    const imageUrl = String(aiFashionResult?.imageUrl || "").trim();

    if (!imageUrl) {
      return;
    }

    window.open(imageUrl, "_blank", "noopener,noreferrer");
  }, [requireCreator, aiFashionResult]);

  const handleSaveAiFashionImage = useCallback(async () => {
    if (requireCreator()) return;
    const imageUrl = String(aiFashionResult?.imageUrl || "").trim();

    if (!imageUrl || aiFashionSaving) {
      return;
    }

    setAiFashionSaving(true);

    try {
      const response = await fetch(imageUrl, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          `The generated image could not be downloaded (${response.status}).`,
        );
      }

      const blob = await response.blob();

      const mimeType = String(blob.type || "").toLowerCase();

      const extension = mimeType.includes("jpeg")
        ? "jpg"
        : mimeType.includes("webp")
          ? "webp"
          : "png";

      const objectUrl = URL.createObjectURL(blob);

      const anchor = globalThis.document.createElement("a");

      anchor.href = objectUrl;

      anchor.download = `${createSafeFilename(
        documentData.name,
      )}-ai-realistic-preview.${extension}`;

      globalThis.document.body.appendChild(anchor);

      anchor.click();
      anchor.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);

      showToast("AI image saved to your device.");
    } catch (error) {
      console.error(error);

      showToast(
        "Direct download was blocked. Opening the full image so you can save it.",
        "error",
      );

      window.open(imageUrl, "_blank", "noopener,noreferrer");
    } finally {
      setAiFashionSaving(false);
    }
  }, [requireCreator, aiFashionResult, aiFashionSaving, documentData.name, showToast]);

  const handleOpenAiFashionPreview = useCallback(() => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);
    setAiReference(selectedClothingTemplate && objectCount === 1 ? "garment" : "canvas");
    setAiFashionPreviewOpen(true);

  }, [requireCreator, selectedClothingTemplate, objectCount]);

  /*=====================================================
    Layer Helpers
    =====================================================*/

  const handleMoveLayerUp = useCallback(
    (layerId) => {
      const index = layers.findIndex((layer) => layer.id === layerId);

      if (index < 0 || index >= layers.length - 1) {
        return;
      }

      moveLayer(layerId, index + 1);
    },
    [layers, moveLayer],
  );

  const handleMoveLayerDown = useCallback(
    (layerId) => {
      const index = layers.findIndex((layer) => layer.id === layerId);

      if (index <= 0) {
        return;
      }

      moveLayer(layerId, index - 1);
    },
    [layers, moveLayer],
  );

  const handleDeleteActiveLayer = useCallback(async () => {
    if (!activeLayer || layers.length <= 1) {
      return;
    }

    const confirmed = await confirmAction({ title:"Delete this layer?", label:"Delete layer", description:`Remove "${activeLayer.name}" and all objects inside it?` });

    if (!confirmed) {
      return;
    }

    deleteLayer(activeLayer.id);
  }, [activeLayer, layers.length, deleteLayer, confirmAction]);

  const handleBrushPresetChange = useCallback(
    (presetId) => {
      const nextSettings = createBrushSettingsFromPreset(presetId, {
        ...brush,

        color: colours.primary,
      });

      setBrushSettings({ ...nextSettings, fashion: null });
    },
    [brush, colours.primary, setBrushSettings],
  );

  const handleFillColourChange = useCallback(
    (colour) => {
      if (typeof colour !== "string" || !colour) {
        return;
      }

      setFillSettings({ color: colour, fillType: "solid" });

      setPrimaryColor(colour);
    },
    [setFillSettings, setPrimaryColor],
  );

  const updateTextSettings = useCallback(
    (updates) => {
      const safeUpdates = updates && typeof updates === "object" ? updates : {};

      if (typeof setTextSettingsAction === "function") {
        setTextSettingsAction(safeUpdates);

        return;
      }

      /*
                Compatibility fallback for stores created before
                setTextSettings was added. TextTool reads state.text,
                so this keeps the UI functional immediately.
                */

      useFashionEditorStore.setState((state) => ({
        text: {
          ...DEFAULT_TEXT_SETTINGS,
          ...(state.text || {}),
          ...safeUpdates,
        },
      }));
    },
    [setTextSettingsAction],
  );

  const handleTextContentChange = useCallback(
    (value) => {
      const content = typeof value === "string" ? value : "";

      updateTextSettings({
        content,
        text: content,
        value: content,
      });
    },
    [updateTextSettings],
  );

  const handleTextColourChange = useCallback(
    (colour) => {
      if (typeof colour !== "string" || !colour) {
        return;
      }

      updateTextSettings({
        fill: colour,
        color: colour,
      });

      setPrimaryColor(colour);
    },
    [updateTextSettings, setPrimaryColor],
  );

  const updateImageSettings = useCallback(
    (updates) => {
      const safeUpdates = updates && typeof updates === "object" ? updates : {};

      if (typeof setImageSettingsAction === "function") {
        setImageSettingsAction(safeUpdates);

        return;
      }

      useFashionEditorStore.setState((state) => ({
        image: {
          ...DEFAULT_IMAGE_SETTINGS,
          ...(state.image || {}),
          ...safeUpdates,
        },
      }));
    },
    [setImageSettingsAction],
  );

  const handleChooseImage = useCallback((mode = "place", objectId = null) => {
    imageInputModeRef.current = {
      mode,
      objectId,
    };

    imageFileInputRef.current?.click();
  }, []);

  const updateSelectedImage = useCallback(
    (updates, label = "Update image") => {
      if (!selectedImageObject?.id || typeof updateObject !== "function") {
        return false;
      }

      const state = useFashionEditorStore.getState();

      const currentObject = state.objects[selectedImageObject.id];

      const currentLayer = state.layers.find(
        (layer) => layer.id === currentObject?.layerId,
      );

      if (
        !currentObject ||
        currentObject.type !== OBJECT_TYPES.IMAGE ||
        currentObject.locked ||
        currentObject.visible === false ||
        !currentLayer ||
        currentLayer.locked ||
        currentLayer.visible === false
      ) {
        return false;
      }

      const requestedUpdates =
        updates && typeof updates === "object" ? updates : {};

      if (requestedUpdates.metadata?.clothingArtworkLayers && requestedUpdates.src) {
        checkFabricEdit(state,{...currentObject,...requestedUpdates});
      }
      const nextX = numberOr(requestedUpdates.x ?? currentObject.x, 0);

      const nextY = numberOr(requestedUpdates.y ?? currentObject.y, 0);

      const nextWidth = Math.max(
        1,
        numberOr(requestedUpdates.width ?? currentObject.width, 1),
      );

      const nextHeight = Math.max(
        1,
        numberOr(requestedUpdates.height ?? currentObject.height, 1),
      );

      const nextStyle = requestedUpdates.style
        ? {
            ...(currentObject.style || {}),
            ...requestedUpdates.style,
          }
        : currentObject.style;

      const nextGeometry = {
        ...(currentObject.geometry || {}),

        x: nextX,

        y: nextY,

        width: nextWidth,

        height: nextHeight,

        left: nextX,

        top: nextY,

        right: nextX + nextWidth,

        bottom: nextY + nextHeight,

        center: {
          x: nextX + nextWidth / 2,

          y: nextY + nextHeight / 2,
        },

        aspectRatio: nextWidth / Math.max(1, nextHeight),

        boundingBox: {
          ...(currentObject.geometry?.boundingBox || {}),

          x: nextX,

          y: nextY,

          width: nextWidth,

          height: nextHeight,

          minX: nextX,

          minY: nextY,

          maxX: nextX + nextWidth,

          maxY: nextY + nextHeight,
        },
      };

      updateObject(
        currentObject.id,
        {
          ...requestedUpdates,

          ...(nextStyle
            ? {
                style: nextStyle,
              }
            : {}),

          geometry: nextGeometry,

          updatedAt: new Date().toISOString(),
        },
        label,
      );

      return true;
    },
    [selectedImageObject?.id, updateObject],
  );

  const handleSelectedImageFitChange = useCallback(
    (fit) => {
      const safeFit = ["contain", "cover", "fill"].includes(fit)
        ? fit
        : "contain";

      const preserveAspectRatio = safeFit !== "fill";

      updateSelectedImage(
        {
          fit: safeFit,

          imageFit: safeFit,

          objectFit: safeFit,

          preserveAspectRatio,

          style: {
            fit: safeFit,

            imageFit: safeFit,

            objectFit: safeFit,

            preserveAspectRatio,
          },
        },
        "Change image fit",
      );
    },
    [updateSelectedImage],
  );

  const handleSelectedImageDimensionChange = useCallback(
    (dimension, requestedValue) => {
      if (!selectedImageObject) {
        return;
      }

      const value = clamp(requestedValue, 1, 100000);

      const currentWidth = Math.max(1, numberOr(selectedImageObject.width, 1));

      const currentHeight = Math.max(
        1,
        numberOr(selectedImageObject.height, 1),
      );

      const naturalWidth = Math.max(
        1,
        numberOr(
          selectedImageObject.naturalWidth ||
            selectedImageObject.metadata?.originalWidth,
          currentWidth,
        ),
      );

      const naturalHeight = Math.max(
        1,
        numberOr(
          selectedImageObject.naturalHeight ||
            selectedImageObject.metadata?.originalHeight,
          currentHeight,
        ),
      );

      const ratio = naturalWidth / naturalHeight;

      const preserve =
        selectedImageFit !== "fill" &&
        selectedImageObject.preserveAspectRatio !== false;

      const updates =
        dimension === "width"
          ? {
              width: value,

              ...(preserve
                ? {
                    height: value / ratio,
                  }
                : {}),
            }
          : {
              height: value,

              ...(preserve
                ? {
                    width: value * ratio,
                  }
                : {}),
            };

      updateSelectedImage(updates, "Resize image");
    },
    [selectedImageObject, selectedImageFit, updateSelectedImage],
  );

  const handleResetSelectedImageSize = useCallback(() => {
    if (!selectedImageObject) {
      return;
    }

    const naturalWidth = Math.max(
      1,
      numberOr(
        selectedImageObject.naturalWidth ||
          selectedImageObject.metadata?.originalWidth,
        selectedImageWidth,
      ),
    );

    const naturalHeight = Math.max(
      1,
      numberOr(
        selectedImageObject.naturalHeight ||
          selectedImageObject.metadata?.originalHeight,
        selectedImageHeight,
      ),
    );

    updateSelectedImage(
      {
        width: naturalWidth,

        height: naturalHeight,
      },
      "Reset image size",
    );
  }, [
    selectedImageObject,
    selectedImageWidth,
    selectedImageHeight,
    updateSelectedImage,
  ]);

  const handleFitSelectedImageToDocument = useCallback(() => {
    if (!selectedImageObject) {
      return;
    }

    const naturalWidth = Math.max(
      1,
      numberOr(
        selectedImageObject.naturalWidth ||
          selectedImageObject.metadata?.originalWidth,
        selectedImageWidth,
      ),
    );

    const naturalHeight = Math.max(
      1,
      numberOr(
        selectedImageObject.naturalHeight ||
          selectedImageObject.metadata?.originalHeight,
        selectedImageHeight,
      ),
    );

    const maximumWidth = Math.max(1, numberOr(documentData.width, 1200) * 0.8);

    const maximumHeight = Math.max(
      1,
      numberOr(documentData.height, 1600) * 0.8,
    );

    const scale = Math.min(
      maximumWidth / naturalWidth,

      maximumHeight / naturalHeight,
    );

    const width = naturalWidth * scale;

    const height = naturalHeight * scale;

    updateSelectedImage(
      {
        x: (documentData.width - width) / 2,

        y: (documentData.height - height) / 2,

        width,

        height,

        fit: "contain",

        imageFit: "contain",

        objectFit: "contain",

        preserveAspectRatio: true,

        style: {
          fit: "contain",

          imageFit: "contain",

          objectFit: "contain",

          preserveAspectRatio: true,
        },
      },
      "Fit image to document",
    );
  }, [
    selectedImageObject,
    selectedImageWidth,
    selectedImageHeight,
    documentData.width,
    documentData.height,
    updateSelectedImage,
  ]);

  const importImageFile = useCallback(
    async (file, operation = null) => {
      if (!file) return;
      const inputMode = operation || { ...imageInputModeRef.current };

      imageInputModeRef.current = {
        mode: "place",

        objectId: null,
      };

      setImageImporting(true);

      try {
        const asset = await loadImageAsset(file);

        if (inputMode.mode === "replace" && inputMode.objectId) {
          const state = useFashionEditorStore.getState();

          const currentObject = state.objects[inputMode.objectId];

          const currentLayer = state.layers.find(
            (layer) => layer.id === currentObject?.layerId,
          );

          if (
            !currentObject ||
            currentObject.type !== OBJECT_TYPES.IMAGE ||
            currentObject.locked ||
            !currentLayer ||
            currentLayer.locked
          ) {
            throw new Error("The selected image cannot be replaced.");
          }

          if (operation?.fabricMask) checkFabricEdit(state,{
            ...currentObject,src:asset.dataUrl,source:asset.dataUrl,dataUrl:asset.dataUrl,imageSource:asset.dataUrl,
            metadata:{...currentObject.metadata,fabricMask:operation.fabricMask},
          });
          updateObject(
            currentObject.id,
            {
              src: asset.dataUrl,

              source: asset.dataUrl,

              dataUrl: asset.dataUrl,

              imageSource: asset.dataUrl,

              assetId: asset.id,

              fileName: asset.fileName,

              mimeType: asset.mimeType,

              fileSize: asset.fileSize,

              naturalWidth: asset.naturalWidth,

              naturalHeight: asset.naturalHeight,

              aspectRatio: asset.aspectRatio,

              metadata: {
                ...(currentObject.metadata || {}),
                paintStudio: operation?.mockup || null,
                fabricMask: operation?.fabricMask || null,

                originalFileName: asset.fileName,

                originalMimeType: asset.mimeType,

                originalWidth: asset.naturalWidth,

                originalHeight: asset.naturalHeight,

                importedAt: asset.importedAt,

                replacedAt: new Date().toISOString(),
              },

              updatedAt: new Date().toISOString(),
            },
            operation?.mockup ? "Edit paint layers" : operation ? "Apply image fabric" : "Replace image",
          );

          showToast(operation?.mockup ? "Artwork applied." : operation ? "Fabric applied." : "Image replaced.");

          return;
        }

        if(operation?.placement?.fabricMask) checkFabricEdit(useFashionEditorStore.getState(),{
          id:"__new_mask_copy__",type:"image",src:asset.dataUrl,metadata:{fabricMask:operation.placement.fabricMask},
        });
        await ImageTool.queueAsset(operation?.placement ? { ...asset, ...operation.placement } : asset);

        setActiveTool(EDITOR_TOOLS.IMAGE);

        setUiState({
          rightPanelTab: "properties",
        });

        showToast("Image ready. Click the canvas to place it.");
      } catch (error) {
        if (operation) throw error;
        console.error(error);

        setEditorError(error);

        showToast(
          error?.message || "The image could not be imported.",
          "error",
        );
      } finally {
        setImageImporting(false);
      }
    },
    [updateObject, setActiveTool, setUiState, showToast],
  );

  useToolHandoff(file => {
    imageInputModeRef.current = { mode: "place", objectId: null };
    importImageFile(file);
  }, !guest && !projectLoading);

  function handleImageFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    importImageFile(file);
  }

  const handleChooseClothingTemplate = useCallback(
    async (template) => {
      if (
        clothingImporting ||
        !template ||
        !activeLayer ||
        activeLayer.locked ||
        activeLayer.visible === false
      ) {
        return false;
      }

      setClothingImporting(true);

      try {
        const file = createClothingTemplateFile(template);

        const asset = await loadImageAsset(file);

        await ClothingTool.queueAsset(asset);

        setActiveTool(EDITOR_TOOLS.CLOTHING);

        setUiState({
          rightPanelTab: "properties",
        });

        showToast(
          `${template.label} front + back ready. Click the canvas to place it.`,
        );

        return true;
      } catch (error) {
        console.error(error);

        setEditorError(error);

        showToast(
          error?.message || "The clothing template could not be loaded.",
          "error",
        );

        return false;
      } finally {
        setClothingImporting(false);
      }
    },
    [clothingImporting, activeLayer, setActiveTool, setUiState, showToast],
  );

  /*
  =========================================================
  Selected Clothing Colour Editing
  =========================================================
  */

  const applySelectedClothingColours = useCallback(
    (requestedColours, label = "Change clothing colours") => {
      if (
        !selectedImageObject ||
        selectedImageLocked ||
        !selectedClothingTemplate ||
        !selectedClothingEditable
      ) {
        return false;
      }

      const defaults = getClothingTemplateDefaultColours(
        selectedClothingTemplate,
      );
      const liveObject = useFashionEditorStore.getState().objects[selectedImageObject.id] || selectedImageObject;
      const liveMetadata = liveObject.metadata || {};
      const liveColours = { ...selectedClothingColours, ...(liveMetadata.clothingColours || {}) };
      const liveArtwork = normaliseClothingTemplateArtwork(selectedClothingTemplate, liveMetadata.clothingArtwork);

      const requested =
        requestedColours &&
        typeof requestedColours === "object" &&
        !Array.isArray(requestedColours)
          ? requestedColours
          : {};

      /*
      Persist only colour keys defined by the current template.
      This also cleans legacy single-view keys when an older
      project is edited with the dual-view templates.
      */

      const nextColours = selectedClothingColourRegions.reduce(
        (result, region) => {
          const regionId = region.id;

          result[regionId] =
            requested[regionId] ||
            liveColours[regionId] ||
            defaults[regionId] ||
            "#ffffff";

          return result;
        },
        {},
      );

      const nextDataUrl = createClothingTemplatePreview(
        selectedClothingTemplate,
        nextColours,
        liveArtwork,
      );

      if (!nextDataUrl) {
        showToast("The clothing colours could not be updated.", "error");

        return false;
      }

      const clothingMetadata =
        createClothingTemplateMetadata(
          selectedClothingTemplate,
          nextColours,
          liveArtwork,
        ) || {};

      updateSelectedImage(
        {
          src: nextDataUrl,

          source: nextDataUrl,

          dataUrl: nextDataUrl,

          imageSource: nextDataUrl,

          fileName: selectedClothingTemplate.fileName,

          mimeType: "image/svg+xml",

          metadata: {
            ...liveMetadata,

            ...clothingMetadata,

            clothingColours: nextColours,

            clothingDualView: selectedClothingTemplate.dualView === true,

            clothingViews: selectedClothingViews,

            clothingUpdatedAt: new Date().toISOString(),
          },
        },
        label,
      );

      return true;
    },
    [selectedImageObject, selectedImageLocked, selectedClothingTemplate, selectedClothingEditable, selectedClothingColourRegions, updateSelectedImage, selectedClothingViews, selectedClothingColours, showToast],
  );

  const handleSelectedClothingColourChange = useCallback(
    (regionId, colour) => {
      if (
        !selectedClothingEditable ||
        selectedImageLocked ||
        typeof regionId !== "string" ||
        !/^#[0-9a-f]{6}$/i.test(String(colour || ""))
      ) {
        return false;
      }

      const region = selectedClothingColourRegions.find(
        (item) => item.id === regionId,
      );

      if (!region) {
        return false;
      }

      const safeColour = String(colour).toLowerCase();

      const changed = applySelectedClothingColours(
        {
          [regionId]: safeColour,
        },
        `Change ${region.label} colour`,
      );

      if (changed) {
        setPrimaryColor(safeColour);
      }
      return Boolean(changed);
    },
    [
      selectedClothingEditable,
      selectedImageLocked,
      selectedClothingColourRegions,
      applySelectedClothingColours,
      setPrimaryColor,
    ],
  );

  // V3 Phase 1.1: the same multi-region color operation works in 2D and 3D.
  // Reuses the existing 2D preview and metadata persistence bridge.
  const handleMultiRegionClothingColourChange = useCallback(
    (regionIds, colour) => {
      const hex = String(colour || "").trim().toLowerCase();
      if (
        !selectedClothingEditable ||
        selectedImageLocked ||
        !Array.isArray(regionIds) ||
        !/^#[0-9a-f]{6}$/.test(hex)
      ) {
        return false;
      }

      const allowed = new Set(selectedClothingColourRegions.map((region) => region.id));
      const updates = {};
      for (const regionId of new Set(regionIds)) {
        if (typeof regionId === "string" && allowed.has(regionId)) {
          updates[regionId] = hex;
        }
      }
      const count = Object.keys(updates).length;
      if (!count) return false;

      const changed = applySelectedClothingColours(
        updates,
        `Color ${count} garment region${count === 1 ? "" : "s"}`,
      );
      if (changed) setPrimaryColor(hex);
      return changed;
    },
    [selectedClothingEditable, selectedImageLocked, selectedClothingColourRegions,
      applySelectedClothingColours, setPrimaryColor],
  );

  const handleMatchSelectedClothingGroup = useCallback(
    (groupId) => {
      if (!selectedClothingEditable) {
        return;
      }

      const normalizedGroupId = String(groupId || "")
        .trim()
        .toLowerCase();

      const groupRegions = selectedClothingColourRegions.filter(
        (region) =>
          String(region?.group || "")
            .trim()
            .toLowerCase() === normalizedGroupId,
      );

      if (groupRegions.length < 2) {
        return;
      }

      const sourceRegion =
        groupRegions.find(
          (region) => getClothingRegionView(region) === "front",
        ) || groupRegions[0];

      const sourceColour =
        selectedClothingColours[sourceRegion.id] || "#ffffff";

      const updates = groupRegions.reduce((result, region) => {
        result[region.id] = sourceColour;

        return result;
      }, {});

      applySelectedClothingColours(
        updates,
        `Match ${getClothingGroupLabel(normalizedGroupId)} colours`,
      );
    },
    [
      selectedClothingEditable,
      selectedClothingColourRegions,
      selectedClothingColours,
      applySelectedClothingColours,
    ],
  );

  const handleCopySelectedClothingView = useCallback(
    (sourceView, targetView) => {
      if (!selectedClothingEditable || sourceView === targetView) {
        return;
      }

      const normalizedSource = String(sourceView || "")
        .trim()
        .toLowerCase();

      const normalizedTarget = String(targetView || "")
        .trim()
        .toLowerCase();

      if (
        !["front", "back"].includes(normalizedSource) ||
        !["front", "back"].includes(normalizedTarget)
      ) {
        return;
      }

      const regionIds = new Set(
        selectedClothingColourRegions.map((region) => region.id),
      );

      const updates = {};

      selectedClothingColourRegions.forEach((region) => {
        if (getClothingRegionView(region) !== normalizedSource) {
          return;
        }

        const pairedId = getPairedClothingRegionId(region.id, normalizedTarget);

        if (!pairedId || !regionIds.has(pairedId)) {
          return;
        }

        updates[pairedId] = selectedClothingColours[region.id] || "#ffffff";
      });

      if (Object.keys(updates).length === 0) {
        showToast(
          `No matching ${normalizedTarget} regions are available for this garment.`,
          "error",
        );

        return;
      }

      applySelectedClothingColours(
        updates,
        `Copy ${CLOTHING_VIEW_LABELS[normalizedSource]} colours to ${CLOTHING_VIEW_LABELS[normalizedTarget]}`,
      );
    },
    [
      selectedClothingEditable,
      selectedClothingColourRegions,
      selectedClothingColours,
      applySelectedClothingColours,
      showToast,
    ],
  );

  const handleApplyPrimaryToSelectedClothingView = useCallback(
    (view) => {
      if (!selectedClothingEditable) {
        return;
      }

      const normalizedView = String(view || "")
        .trim()
        .toLowerCase();

      if (!["front", "back"].includes(normalizedView)) {
        return;
      }

      const viewRegions = selectedClothingColourRegions.filter(
        (region) => getClothingRegionView(region) === normalizedView,
      );

      if (viewRegions.length === 0) {
        return;
      }

      const primaryColour = /^#[0-9a-f]{6}$/i.test(
        String(colours.primary || ""),
      )
        ? String(colours.primary).toLowerCase()
        : "#111111";

      const updates = viewRegions.reduce((result, region) => {
        result[region.id] = primaryColour;

        return result;
      }, {});

      applySelectedClothingColours(
        updates,
        `Apply primary colour to ${CLOTHING_VIEW_LABELS[normalizedView]}`,
      );
    },
    [
      selectedClothingEditable,
      selectedClothingColourRegions,
      colours.primary,
      applySelectedClothingColours,
    ],
  );

  const handleResetSelectedClothingColours = useCallback(() => {
    if (!selectedClothingEditable || !selectedClothingTemplate) {
      return;
    }

    applySelectedClothingColours(
      getClothingTemplateDefaultColours(selectedClothingTemplate),
      "Reset clothing colours",
    );
  }, [
    selectedClothingEditable,
    selectedClothingTemplate,
    applySelectedClothingColours,
  ]);

  /*
  =========================================================
  Selected Clothing Region Artwork
  =========================================================

  Clothing artwork remains inside the garment IMAGE object.
  The SVG template clips graphics and patterns to the chosen
  construction region, so existing canvas transforms, cloud
  persistence and PNG export continue to work normally.
  =========================================================
  */

  const applySelectedClothingArtwork = useCallback(
    (
      requestedArtwork,
      label = "Update garment artwork",
      layerUpdate = null,
    ) => {
      if (
        !selectedImageObject ||
        selectedImageLocked ||
        !selectedClothingTemplate ||
        !selectedClothingArtworkEditable
      ) {
        return false;
      }

      const liveObject =
        useFashionEditorStore.getState().objects[selectedImageObject.id] ||
        selectedImageObject;
      const liveMetadata = liveObject.metadata || {};
      const safeColours = layerUpdate?.regionId
        ? {
            ...selectedClothingColours,
            ...(liveMetadata.clothingColours || {}),
          }
        : selectedClothingColours;
      const liveArtwork = normaliseClothingTemplateArtwork(
        selectedClothingTemplate,
        liveMetadata.clothingArtwork,
      );
      const requested = layerUpdate?.regionId
        ? { ...liveArtwork }
        : requestedArtwork;
      if (layerUpdate?.regionId) {
        if (requestedArtwork[layerUpdate.regionId]) {
          requested[layerUpdate.regionId] =
            requestedArtwork[layerUpdate.regionId];
        } else {
          delete requested[layerUpdate.regionId];
        }
      }
      const nextArtwork = normaliseClothingTemplateArtwork(
        selectedClothingTemplate,
        requested,
      );

      const nextDataUrl = createClothingTemplatePreview(
        selectedClothingTemplate,
        safeColours,
        nextArtwork,
      );

      if (!nextDataUrl) {
        showToast("The garment artwork could not be updated.", "error");

        return false;
      }

      const previousLayerData = liveMetadata.clothingArtworkLayers;
      const nextLayerData = {
        ...(previousLayerData &&
        typeof previousLayerData === "object" &&
        !Array.isArray(previousLayerData)
          ? previousLayerData
          : {}),
      };

      // 2D legacy controls replace only the edited region, not every region's
      // layered artwork. 3D layer edits specify the exact layer stack to retain.
      const allRegionIds = new Set([
        ...Object.keys(liveArtwork),
        ...Object.keys(nextArtwork),
      ]);
      for (const regionId of allRegionIds) {
        if (layerUpdate?.regionId === regionId) continue;
        const oldEntry = liveArtwork[regionId] || null;
        const newEntry = nextArtwork[regionId] || null;
        const fields = [
          "source",
          "type",
          "scale",
          "rotation",
          "offsetX",
          "offsetY",
          "opacity",
          "fit",
        ];
        if (fields.some((key) => oldEntry?.[key] !== newEntry?.[key])) {
          delete nextLayerData[regionId];
        }
      }
      if (layerUpdate?.regionId) {
        nextLayerData[layerUpdate.regionId] = layerUpdate.stack;
      }

      const replacedLayerRegions = Object.keys(previousLayerData || {}).filter(
        (regionId) =>
          !Object.prototype.hasOwnProperty.call(nextLayerData, regionId),
      );
      if (replacedLayerRegions.length > 0 && !layerUpdate?.regionId) {
        const proceed = window.confirm(
          "This 2D artwork control will replace the flattened artwork and remove separately editable 3D pattern/logo/text layers on this region. Continue? To keep your layers, edit them in 3D instead.",
        );
        if (!proceed) return false;
      }

      const clothingMetadata =
        createClothingTemplateMetadata(
          selectedClothingTemplate,
          safeColours,
          nextArtwork,
        ) || {};

      updateSelectedImage(
        {
          src: nextDataUrl,

          source: nextDataUrl,

          dataUrl: nextDataUrl,

          imageSource: nextDataUrl,

          fileName: selectedClothingTemplate.fileName,

          mimeType: "image/svg+xml",

          metadata: {
            ...liveMetadata,

            ...clothingMetadata,

            clothingColours: safeColours,

            clothingArtwork: nextArtwork,

            clothingArtworkLayers: nextLayerData,

            clothingDualView: selectedClothingTemplate.dualView === true,

            clothingViews: selectedClothingViews,

            clothingUpdatedAt: new Date().toISOString(),
          },
        },
        label,
      );

      return true;
    },
    [selectedImageObject, selectedImageLocked, selectedClothingTemplate, selectedClothingArtworkEditable, selectedClothingColours, selectedClothingViews, updateSelectedImage, showToast],
  );

  /*=====================================================
    3D garment layers — non-destructive pattern + logos + text

    metadata.clothingArtworkLayers retains editable entries. The existing
    metadata.clothingArtwork remains one flattened transparent overlay per
    region, so the 2D SVG, cloud saves, local projects and PNG exports work.
    =====================================================*/

  const handle3DArtworkChange = useCallback(
    async (regionId, incomingStack, label = "Edit 3D garment layers") => {
      if (
        !selectedImageObject ||
        !selectedClothingArtworkEditable ||
        selectedImageLocked ||
        !selectedClothingArtworkRegions.some((region) => region.id === regionId)
      )
        return false;

      const originalObjectId = selectedImageObject.id;
      const jobKey = `${originalObjectId}:${regionId}`;
      const version = (garmentLayerRevisionRef.current.get(jobKey) || 0) + 1;
      garmentLayerRevisionRef.current.set(jobKey, version);
      try {
        const { flattenRegionArtworkStack, normalizeRegionArtworkStack } =
          await import("./Garment3DTextures");
        const currentStack = selectedClothingArtworkLayers[regionId];
        const normalized = normalizeRegionArtworkStack(
          incomingStack,
          currentStack ? null : selectedClothingArtwork[regionId],
        );
        const flattened = await flattenRegionArtworkStack(
          selectedClothingTemplate?.id || "tshirt",
          regionId,
          normalized,
        );
        if (garmentLayerRevisionRef.current.get(jobKey) !== version)
          return false;
        const liveSelection =
          useFashionEditorStore.getState().selectedObjectIds;
        if (
          liveSelection.length !== 1 ||
          liveSelection[0] !== originalObjectId
        ) {
          showToast(
            "Selected garment changed. Artwork edit was not applied.",
            "error",
          );
          return false;
        }
        const nextArtwork = { ...selectedClothingArtwork };
        if (flattened) nextArtwork[regionId] = flattened;
        else delete nextArtwork[regionId];
        return applySelectedClothingArtwork(nextArtwork, label, {
          regionId,
          stack: normalized,
        });
      } catch (error) {
        console.error("3D garment layer update failed:", error);
        showToast(
          error?.message || "Could not update garment artwork layers.",
          "error",
        );
        return false;
      }
    },
    [
      selectedImageObject,
      selectedClothingArtworkEditable,
      selectedImageLocked,
      selectedClothingArtworkRegions,
      selectedClothingTemplate?.id,
      selectedClothingArtworkLayers,
      selectedClothingArtwork,
      applySelectedClothingArtwork,
      showToast,
    ],
  );

  /* Phase 3.3 — update one existing saved text layer without changing its ID
     or the other region artwork. Uses the same 2D+3D flatten/save bridge. */
  const handleEditGarmentText = useCallback(async (regionId, textLayerId, changes) => {
    if (!selectedImageObject?.id || selectedImageLocked || !selectedClothingArtworkEditable ||
        !selectedClothingArtworkRegions.some((region) => region.id === regionId)) return false;
    const { normalizeRegionArtworkStack, createTextArtwork } = await import("./Garment3DTextures");
    const previous = selectedClothingArtworkLayers[regionId];
    const hasStack = Object.prototype.hasOwnProperty.call(selectedClothingArtworkLayers, regionId);
    const stack = normalizeRegionArtworkStack(previous,
      hasStack ? null : selectedClothingArtwork[regionId]);
    const entry = stack.texts.find((item) => item.id === textLayerId);
    if (!entry || typeof entry.text !== "string") return false;
    const updated = restyleGarmentTextLayer(entry, changes, createTextArtwork);
    if (!updated) return false;
    return handle3DArtworkChange(regionId, {
      ...stack, texts: stack.texts.map((item) =>
        item.id === textLayerId ? updated : item),
    }, "Edit existing 2D garment text typography");
  }, [selectedImageObject?.id, selectedImageLocked, selectedClothingArtworkEditable,
    selectedClothingArtworkRegions, selectedClothingArtworkLayers,
    selectedClothingArtwork, handle3DArtworkChange]);

  /*=====================================================
    Phase 3.1 — Apply an image, pattern or text to several regions
    in a SINGLE history action, for both 2D and 3D templates.

    Every target gets a separate editable layer ID. The source image
    is imported/sanitized once with our existing secure image loader.
    We do not mutate cached stacks or overwrite unrelated regions.
    =====================================================*/
  const handleMultiRegionArtworkApply = useCallback(
    async (requestedIds, kind, payload) => {
      if (
        !selectedImageObject?.id ||
        selectedImageLocked ||
        !selectedClothingArtworkEditable ||
        !selectedClothingTemplate ||
        !Array.isArray(requestedIds) ||
        !["image", "pattern", "text", "studio"].includes(kind)
      ) return false;

      const validIds = new Set(selectedClothingArtworkRegions.map((item) => item.id));
      const regionIds = [...new Set(requestedIds)].filter((id) => validIds.has(id));
      if (!regionIds.length) return false;
      const originalId = selectedImageObject.id;
      const templateId = selectedClothingTemplate.id;

      // Reserve a revision of every region before any asynchronous work.
      // This prevents an older batch from replacing a more recent single edit.
      const revisions = regionIds.map((regionId) => {
        const key = `${originalId}:${regionId}`;
        const version = (garmentLayerRevisionRef.current.get(key) || 0) + 1;
        garmentLayerRevisionRef.current.set(key, version);
        return [key, version];
      });
      const isCurrent = () => revisions.every(([key, version]) =>
        garmentLayerRevisionRef.current.get(key) === version);

      try {
        const { normalizeRegionArtworkStack, flattenRegionArtworkStack, createTextArtwork } =
          await import("./Garment3DTextures");
        let source = "";
        let textContent = undefined;
        if (kind === "text") {
          textContent = String(payload?.text || "").replace(/[\r\n\t]+/g, " ")
            .replace(/\s+/g, " ").trim().slice(0, 60);
          if (!textContent) return false;
          source = createTextArtwork(textContent,
            { ...(payload?.textStyle || {}), color: payload?.color || payload?.textStyle?.color || "#111111" });
          if (!source) throw new Error("Unable to generate the garment text image.");
        } else if (kind === "studio") {
          if(!payload?.state || !payload.panels || originalId!==payload.objectId)return false;
        } else if (kind === "pattern" && payload?.maskPanels) {
          if (payload.objectId !== originalId) return false;
        } else if (kind === "pattern" && payload?.panels && payload.tile) {
          source = payload.tile;
        } else {
          if (!payload) return false;
          const asset = await loadImageAsset(payload);
          source = asset.dataUrl;
        }

        // The user could change garment or edit another region during import.
        const liveState = useFashionEditorStore.getState();
        if (!isCurrent() ||
            liveState.selectedObjectIds.length !== 1 ||
            liveState.selectedObjectIds[0] !== originalId) return false;
        const liveObject = liveState.objects[originalId];
        const layer = liveState.layers.find((item) => item.id === liveObject?.layerId);
        if (!liveObject || liveObject.locked || liveObject.visible === false ||
            !layer || layer.locked || layer.visible === false ||
            resolveClothingTemplate(liveObject)?.id !== templateId) return false;

        const metadata = liveObject.metadata || {};
        const existingLayers = metadata.clothingArtworkLayers || {};
        const existingArtwork = normaliseClothingTemplateArtwork(
          selectedClothingTemplate, metadata.clothingArtwork || {});
        const nextLayers = { ...existingLayers };
        const updates = [];
        for (const regionId of regionIds) {
          const hasExistingStack = Object.prototype.hasOwnProperty.call(existingLayers, regionId);
          const stack = normalizeRegionArtworkStack(existingLayers[regionId],
            hasExistingStack ? null : existingArtwork[regionId]);
          if(kind==="studio"){
            if(!payload.panels[regionId] && !stack.studio)continue;
            const next={...stack,studio:payload.panels[regionId]||null};
            nextLayers[regionId]=next;
            updates.push([regionId,next]);
            continue;
          }
          if (kind==="pattern" && payload?.maskPanels) {
            const next=replaceMasks(stack,payload.maskPanels[regionId]);
            if(getPatternLayers(next).length>24) throw new Error("A panel can have up to 24 patterns.");
            nextLayers[regionId]=next;
            updates.push([regionId,next]);
            continue;
          }
          if (kind === "pattern" && getPatternLayers(stack).length >= 24) {
            throw new Error(`The ${regionId} region already has 24 patterns.`);
          }
          if (kind === "image" && stack.logos.length >= 24) {
            throw new Error(`The ${regionId} region already has 24 logos.`);
          }
          if (kind === "text" && stack.texts.length >= 24) {
            throw new Error(`The ${regionId} region already has 24 text layers.`);
          }
          const newEntry = {
            id: globalThis.crypto?.randomUUID?.() ||
              `art-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            type: kind === "pattern" ? "pattern" : "image",
            source,
            ...(kind === "text" ? { text: textContent, textStyle: {
              ...DEFAULT_GARMENT_TEXT_STYLE, ...(payload?.textStyle || {}),
              color: payload?.color || payload?.textStyle?.color || "#111111",
            } } : {}),
            scale: kind === "pattern" ? 1 : 0.45,
            rotation: 0, offsetX: 0, offsetY: 0, opacity: 1,
            fit: kind === "pattern" ? "cover" : "contain",
            ...payload?.panels?.[regionId],
          };
          const next = kind === "pattern"
            ? withPatternLayers(stack, [...getPatternLayers(stack), newEntry])
            : kind === "image"
              ? { ...stack, logos: [...stack.logos, newEntry] }
              : { ...stack, texts: [...stack.texts, newEntry] };
          nextLayers[regionId] = next;
          updates.push([regionId, next]);
        }

        const flattenedEntries = [];
        for(const [regionId,stack] of updates){
          flattenedEntries.push([regionId,await flattenRegionArtworkStack(templateId,regionId,stack)]);
        }
        if (!isCurrent()) return false;
        const beforeCommit = useFashionEditorStore.getState();
        if (beforeCommit.selectedObjectIds.length !== 1 ||
            beforeCommit.selectedObjectIds[0] !== originalId ||
            beforeCommit.objects[originalId] !== liveObject) return false;

        const nextArtwork = { ...existingArtwork };
        for (const [regionId, flattened] of flattenedEntries) {
          if (flattened) nextArtwork[regionId] = flattened;
          else delete nextArtwork[regionId];
        }
        const safeColours = {
          ...selectedClothingColours,
          ...(metadata.clothingColours || {}),
        };
        const nextDataUrl = createClothingTemplatePreview(
          selectedClothingTemplate, safeColours, nextArtwork);
        if (!nextDataUrl) throw new Error("Unable to update the garment preview.");
        const clothingMetadata = createClothingTemplateMetadata(
          selectedClothingTemplate, safeColours, nextArtwork) || {};
        const saved = updateSelectedImage({
          src: nextDataUrl, source: nextDataUrl, dataUrl: nextDataUrl,
          imageSource: nextDataUrl,
          fileName: selectedClothingTemplate.fileName,
          mimeType: "image/svg+xml",
          metadata: {
            ...metadata, ...clothingMetadata,
            ...(kind==="studio"?{paintStudio:payload.state}:{}),
            clothingColours: safeColours,
            clothingArtwork: nextArtwork,
            clothingArtworkLayers: nextLayers,
            clothingDualView: selectedClothingTemplate.dualView === true,
            clothingViews: selectedClothingViews,
            clothingUpdatedAt: new Date().toISOString(),
          },
        }, `Apply ${kind === "image" ? "logo" : kind} to ${regionIds.length} garment regions`);
        if (saved) showToast(kind==="studio"?"Paint saved on the garment.":`${kind === "image" ? "Logo" : kind === "text" ? "Text" : "Pattern"} applied to ${regionIds.length} regions. You can edit each one separately.`);
        return saved;
      } catch (error) {
        console.error("Multi-region garment artwork failed:", error);
        showToast(error?.message || "Unable to apply artwork to selected regions.", "error");
        return false;
      }
    },
    [selectedImageObject?.id, selectedImageLocked, selectedClothingArtworkEditable,
      selectedClothingArtworkRegions, selectedClothingTemplate,
      selectedClothingColours, selectedClothingViews, updateSelectedImage, showToast],
  );

  /*=====================================================
    Phase 3.4 — Update one saved fabric pattern without changing its source,
    layer ID, graphic/text neighbors, or the existing project schema.
    The Phase 3.3 artwork callback owns the single Undo/Redo history entry.
    =====================================================*/
  const handleEditGarmentPattern = useCallback(async (regionId, patternId, settings) => {
    if (!selectedImageObject?.id || selectedImageLocked ||
        !selectedClothingArtworkEditable ||
        !selectedClothingArtworkRegions.some((region) => region.id === regionId)) return false;
    const { normalizeRegionArtworkStack } = await import("./Garment3DTextures");
    const liveObject = useFashionEditorStore.getState().objects[selectedImageObject.id];
    if (!liveObject) return false;
    const layerMap = liveObject.metadata?.clothingArtworkLayers || {};
    const artMap = liveObject.metadata?.clothingArtwork || {};
    const hasStack = Object.prototype.hasOwnProperty.call(layerMap, regionId);
    const current = normalizeRegionArtworkStack(layerMap[regionId],
      hasStack ? null : artMap[regionId]);
    if (!getPatternLayers(current).some((item) => item.id === patternId)) return false;
    return handle3DArtworkChange(regionId,
      withPatternLayers(current, getPatternLayers(current).map((item) => item.id === patternId ? { ...item, ...settings } : item)),
      "Edit garment fabric pattern settings");
  }, [selectedImageObject?.id, selectedImageLocked,
    selectedClothingArtworkEditable, selectedClothingArtworkRegions, handle3DArtworkChange]);

  /*=====================================================
    Phase 3.5 — Atomic artwork cleanup for both 2D and 3D.
    Only the affected region artwork stacks and their flattened images change.
    No metadata.clothingColours changes, no project schema changes.
    =====================================================*/
  const handleManageGarmentArtwork = useCallback(async (
    { operation, regionIds, layerId = "" } = {},
  ) => {
    const accepted = new Set(["remove-layer", "clear-logos", "clear-text",
      "clear-patterns", "clear-all", "reset-garment"]);
    if (!accepted.has(operation) || !selectedImageObject?.id || selectedImageLocked ||
        !selectedClothingArtworkEditable || !selectedClothingTemplate) return false;
    const allowed = new Set(selectedClothingArtworkRegions.map((r) => r.id));
    if (!Array.isArray(regionIds)) return false;
    const ids = operation === "reset-garment" ? [...allowed]
      : [...new Set(regionIds)].filter((id) => allowed.has(id));
    if (!ids.length || (operation === "remove-layer" &&
        (ids.length !== 1 || typeof layerId !== "string" || !layerId))) return false;

    const objectId = selectedImageObject.id;
    const templateId = selectedClothingTemplate.id;
    const versions = ids.map((id) => {
      const key = `${objectId}:${id}`;
      const version = (garmentLayerRevisionRef.current.get(key) || 0) + 1;
      garmentLayerRevisionRef.current.set(key, version);
      return [key, version];
    });
    const isCurrent = () => versions.every(([key, version]) =>
      garmentLayerRevisionRef.current.get(key) === version);
    try {
      const { normalizeRegionArtworkStack, flattenRegionArtworkStack } =
        await import("./Garment3DTextures");
      const currentState = useFashionEditorStore.getState();
      if (!isCurrent() || currentState.selectedObjectIds.length !== 1 ||
          currentState.selectedObjectIds[0] !== objectId) return false;
      const liveObject = currentState.objects[objectId];
      const liveLayer = currentState.layers.find((item) => item.id === liveObject?.layerId);
      if (!liveObject || liveObject.type !== OBJECT_TYPES.IMAGE ||
          liveObject.locked || liveObject.visible === false ||
          !liveLayer || liveLayer.locked || liveLayer.visible === false ||
          resolveClothingTemplate(liveObject)?.id !== templateId) return false;
      const metadata = liveObject.metadata || {};
      const oldLayers = metadata.clothingArtworkLayers &&
        typeof metadata.clothingArtworkLayers === "object" &&
        !Array.isArray(metadata.clothingArtworkLayers)
          ? metadata.clothingArtworkLayers : {};
      const oldArtwork = normaliseClothingTemplateArtwork(
        selectedClothingTemplate, metadata.clothingArtwork || {});
      const nextLayers = { ...oldLayers };
      const prepared = [];
      let removedCount = 0;
      for (const id of ids) {
        const hadSavedStack = Object.prototype.hasOwnProperty.call(oldLayers, id);
        const oldStack = normalizeRegionArtworkStack(oldLayers[id],
          hadSavedStack ? null : oldArtwork[id]);
        const result = cleanGarmentRegionStack(oldStack, operation, layerId);
        if (!result.changed) continue;
        nextLayers[id] = result.stack;
        removedCount += result.removed;
        prepared.push([id, result.stack]);
      }
      if (!removedCount) {
        showToast("No matching artwork was found in the selected region(s).");
        return false;
      }
      const flattened = await Promise.all(prepared.map(async ([id, stack]) =>
        [id, await flattenRegionArtworkStack(templateId, id, stack)]));
      if (!isCurrent()) return false;
      const latest = useFashionEditorStore.getState();
      if (latest.selectedObjectIds.length !== 1 || latest.selectedObjectIds[0] !== objectId ||
          latest.objects[objectId] !== liveObject) return false;
      const nextArtwork = { ...oldArtwork };
      for (const [id, result] of flattened) {
        if (result) nextArtwork[id] = result;
        else delete nextArtwork[id];
      }
      const safeColours = {
        ...selectedClothingColours,
        ...(metadata.clothingColours || {}),
      };
      const preview = createClothingTemplatePreview(selectedClothingTemplate,
        safeColours, nextArtwork);
      if (!preview) throw new Error("Could not rebuild the cleaned garment preview.");
      const clothingMetadata = createClothingTemplateMetadata(
        selectedClothingTemplate, safeColours, nextArtwork) || {};
      const description = operation === "remove-layer" ? "Remove artwork layer"
        : operation === "clear-logos" ? "Clear garment logos"
        : operation === "clear-text" ? "Clear garment text"
        : operation === "clear-patterns" ? "Clear garment patterns"
        : operation === "reset-garment" ? "Reset all garment artwork"
        : "Clear selected garment artwork";
      const saved = updateSelectedImage({
        src: preview, source: preview, dataUrl: preview, imageSource: preview,
        fileName: selectedClothingTemplate.fileName, mimeType: "image/svg+xml",
        metadata: {
          ...metadata, ...clothingMetadata,
          clothingColours: safeColours,
          clothingArtwork: nextArtwork,
          clothingArtworkLayers: nextLayers,
          clothingDualView: selectedClothingTemplate.dualView === true,
          clothingViews: selectedClothingViews,
          clothingUpdatedAt: new Date().toISOString(),
        },
      }, `${description} (${removedCount} layer${removedCount === 1 ? "" : "s"})`);
      if (saved) showToast(`Removed ${removedCount} artwork layer${removedCount === 1 ? "" : "s"}. Garment colors were preserved. Undo once to restore.`);
      return saved;
    } catch (error) {
      console.error("Phase 3.5 garment cleanup failed:", error);
      showToast(error?.message || "Unable to clear garment artwork.", "error");
      return false;
    }
  }, [selectedImageObject?.id, selectedImageLocked, selectedClothingArtworkEditable,
    selectedClothingTemplate, selectedClothingArtworkRegions,
    selectedClothingColours, selectedClothingViews, updateSelectedImage, showToast]);

  /*=====================================================
    Phase 3.2 — Atomic region-to-region artwork transfer.
    Copy snapshots are validated against the selected garment; all targets
    render first, then one updateSelectedImage records ONE Undo entry.
    =====================================================*/
  const handleRegionArtworkTransfer = useCallback(
    async ({ clipboard, targetRegionIds, operation = "paste", mirrorX = false } = {}) => {
      if (!clipboard || !selectedImageObject?.id || selectedImageLocked ||
          !selectedClothingArtworkEditable || !selectedClothingTemplate ||
          clipboard.templateId !== selectedClothingTemplate.id ||
          clipboard.garmentObjectId !== selectedImageObject.id ||
          !Array.isArray(targetRegionIds) ||
          !["paste", "sync"].includes(operation)) return false;

      const validRegions = new Set(selectedClothingArtworkRegions.map((region) => region.id));
      if (!validRegions.has(clipboard.sourceRegionId)) return false;
      const destinations = [...new Set(targetRegionIds)]
        .filter((id) => validRegions.has(id) && id !== clipboard.sourceRegionId);
      if (!destinations.length) return false;
      const originalId = selectedImageObject.id;
      const templateId = selectedClothingTemplate.id;
      const revisions = destinations.map((regionId) => {
        const key = `${originalId}:${regionId}`;
        const version = (garmentLayerRevisionRef.current.get(key) || 0) + 1;
        garmentLayerRevisionRef.current.set(key, version);
        return [key, version];
      });
      const current = () => revisions.every(([key, version]) =>
        garmentLayerRevisionRef.current.get(key) === version);
      try {
        const { normalizeRegionArtworkStack, flattenRegionArtworkStack } =
          await import("./Garment3DTextures");
        // Never rely on clipboard data as already sanitized.
        const safeClipboard = {
          ...clipboard,
          stack: normalizeRegionArtworkStack(clipboard.stack),
        };
        const state = useFashionEditorStore.getState();
        if (!current() || state.selectedObjectIds.length !== 1 ||
            state.selectedObjectIds[0] !== originalId) return false;
        const liveObject = state.objects[originalId];
        const layer = state.layers.find((item) => item.id === liveObject?.layerId);
        if (!liveObject || liveObject.locked || liveObject.visible === false ||
            !layer || layer.locked || layer.visible === false ||
            resolveClothingTemplate(liveObject)?.id !== templateId) return false;
        const metadata = liveObject.metadata || {};
        const oldLayers = metadata.clothingArtworkLayers || {};
        const oldArtwork = normaliseClothingTemplateArtwork(
          selectedClothingTemplate, metadata.clothingArtwork || {});
        const sourceBox = selectedClothingArtworkRegions.find((r) =>
          r.id === clipboard.sourceRegionId)?.artworkBox;
        if (!sourceBox) throw new Error("The source region has no artwork box.");
        const nextLayers = { ...oldLayers };
        const prepared = [];
        // Validate every target (including layer limits) BEFORE any saved update.
        for (const regionId of destinations) {
          const hasStack = Object.prototype.hasOwnProperty.call(oldLayers, regionId);
          const base = normalizeRegionArtworkStack(oldLayers[regionId],
            hasStack ? null : oldArtwork[regionId]);
          const box = selectedClothingArtworkRegions.find((r) => r.id === regionId)?.artworkBox;
          if (!box) throw new Error(`Missing artwork bounds for ${regionId}.`);
          const next = applyGarmentArtworkTransfer({
            clipboard: safeClipboard, targetStack: base,
            sourceBox, targetBox: box, operation, mirrorX,
          });
          nextLayers[regionId] = next;
          prepared.push([regionId, next]);
        }
        const flattened = await Promise.all(prepared.map(async ([id, stack]) =>
          [id, await flattenRegionArtworkStack(templateId, id, stack)]));
        if (!current()) return false;
        const latest = useFashionEditorStore.getState();
        if (latest.selectedObjectIds.length !== 1 ||
            latest.selectedObjectIds[0] !== originalId ||
            latest.objects[originalId] !== liveObject) return false;
        const nextArtwork = { ...oldArtwork };
        for (const [id, result] of flattened) {
          if (result) nextArtwork[id] = result;
          else delete nextArtwork[id];
        }
        const safeColours = {
          ...selectedClothingColours,
          ...(metadata.clothingColours || {}),
        };
        const preview = createClothingTemplatePreview(selectedClothingTemplate,
          safeColours, nextArtwork);
        if (!preview) throw new Error("Unable to update the garment preview.");
        const clothingMetadata = createClothingTemplateMetadata(
          selectedClothingTemplate, safeColours, nextArtwork) || {};
        const saved = updateSelectedImage({
          src: preview, source: preview, dataUrl: preview, imageSource: preview,
          fileName: selectedClothingTemplate.fileName, mimeType: "image/svg+xml",
          metadata: {
            ...metadata, ...clothingMetadata, clothingColours: safeColours,
            clothingArtwork: nextArtwork, clothingArtworkLayers: nextLayers,
            clothingDualView: selectedClothingTemplate.dualView === true,
            clothingViews: selectedClothingViews,
            clothingUpdatedAt: new Date().toISOString(),
          },
        }, `${operation === "sync" ? "Sync" : mirrorX ? "Mirror paste" : "Paste"} garment artwork to ${destinations.length} regions`);
        if (saved) showToast(`${operation === "sync" ? "Synced" : "Pasted"} artwork to ${destinations.length} regions. Undo once to revert.`);
        return saved;
      } catch (error) {
        console.error("Garment artwork transfer failed:", error);
        showToast(error?.message || "Cannot transfer artwork to the selected regions.", "error");
        return false;
      }
    },
    [selectedImageObject?.id, selectedImageLocked, selectedClothingArtworkEditable,
      selectedClothingTemplate, selectedClothingArtworkRegions, selectedClothingColours,
      selectedClothingViews, updateSelectedImage, showToast],
  );

  const handle3DArtworkUpload = useCallback(
    async (regionId, type, file) => {
      if (
        !file ||
        !selectedImageObject ||
        !selectedClothingArtworkEditable ||
        selectedImageLocked ||
        !selectedClothingArtworkRegions.some((region) => region.id === regionId)
      )
        return false;

      const originalObjectId = selectedImageObject.id;
      const jobKey = `${originalObjectId}:${regionId}`;
      const version = (garmentLayerRevisionRef.current.get(jobKey) || 0) + 1;
      garmentLayerRevisionRef.current.set(jobKey, version);
      try {
        // Keep the established ImageTool size checks and SVG sanitization.
        const asset = await loadImageAsset(file);
        const liveState = useFashionEditorStore.getState();
        if (
          liveState.selectedObjectIds.length !== 1 ||
          liveState.selectedObjectIds[0] !== originalObjectId
        ) {
          showToast(
            "Selected garment changed during upload. Please retry.",
            "error",
          );
          return false;
        }
        // Read current metadata AFTER awaiting the file, avoiding outdated
        // stacks when several images have been added to the same region.
        const liveObject = liveState.objects[originalObjectId];
        const rawLayers = liveObject?.metadata?.clothingArtworkLayers || {};
        const rawArtwork = liveObject?.metadata?.clothingArtwork || {};
        const { flattenRegionArtworkStack, normalizeRegionArtworkStack } =
          await import("./Garment3DTextures");
        const stack = normalizeRegionArtworkStack(
          rawLayers[regionId],
          Object.hasOwn(rawLayers, regionId) ? null : rawArtwork[regionId],
        );
        const isPattern = type === CLOTHING_ARTWORK_TYPES.PATTERN;
        if (isPattern && getPatternLayers(stack).length >= 24) {
          showToast("This garment region supports up to 24 pattern layers.", "error");
          return false;
        }
        if (!isPattern && stack.logos.length >= 24) {
          showToast(
            "This garment region supports up to 24 logo layers.",
            "error",
          );
          return false;
        }
        const entry = {
          id:
            globalThis.crypto?.randomUUID?.() ||
            `art-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          type: isPattern ? "pattern" : "image",
          source: asset.dataUrl,
          scale: isPattern ? 1 : 0.45,
          rotation: 0,
          offsetX: 0,
          offsetY: 0,
          opacity: 1,
          fit: isPattern ? "cover" : "contain",
        };
        const nextStack = isPattern
          ? withPatternLayers(stack, [...getPatternLayers(stack), entry])
          : { ...stack, logos: [...stack.logos, entry] };
        const flattened = await flattenRegionArtworkStack(
          selectedClothingTemplate?.id || "tshirt",
          regionId,
          nextStack,
        );
        if (garmentLayerRevisionRef.current.get(jobKey) !== version)
          return false;
        const selectedNow = useFashionEditorStore.getState().selectedObjectIds;
        if (selectedNow.length !== 1 || selectedNow[0] !== originalObjectId)
          return false;
        const nextArtwork = { ...rawArtwork };
        if (flattened) nextArtwork[regionId] = flattened;
        else delete nextArtwork[regionId];
        const saved = applySelectedClothingArtwork(
          nextArtwork,
          `Add 3D ${isPattern ? "fabric pattern" : "logo/image"} to ${regionId}`,
          { regionId, stack: nextStack },
        );
        if (saved)
          showToast(
            `${isPattern ? "Pattern" : "Logo"} added without replacing other layers.`,
          );
        return saved;
      } catch (error) {
        console.error("3D garment layer upload failed:", error);
        showToast(
          error?.message || "Could not upload the garment artwork.",
          "error",
        );
        return false;
      }
    },
    [
      selectedImageObject,
      selectedClothingArtworkEditable,
      selectedImageLocked,
      selectedClothingArtworkRegions,
      selectedClothingTemplate?.id,
      applySelectedClothingArtwork,
      showToast,
    ],
  );

  const handleChooseClothingArtwork = useCallback(
    (type) => {
      if (
        !selectedClothingArtworkEditable ||
        !selectedClothingArtworkRegionId ||
        selectedImageLocked ||
        clothingArtworkImporting
      ) {
        return;
      }

      const safeType =
        type === CLOTHING_ARTWORK_TYPES.PATTERN
          ? CLOTHING_ARTWORK_TYPES.PATTERN
          : CLOTHING_ARTWORK_TYPES.IMAGE;

      clothingArtworkInputModeRef.current = {
        regionId: selectedClothingArtworkRegionId,

        type: safeType,
      };

      clothingArtworkFileInputRef.current?.click();
    },
    [
      selectedClothingArtworkEditable,
      selectedClothingArtworkRegionId,
      selectedImageLocked,
      clothingArtworkImporting,
    ],
  );

  const handleClothingArtworkFileChange = useCallback(
    async (event) => {
      const file = event.target.files?.[0] || null;

      event.target.value = "";

      if (!file) {
        return;
      }

      const inputMode = {
        ...clothingArtworkInputModeRef.current,
      };

      clothingArtworkInputModeRef.current = {
        regionId: null,

        type: CLOTHING_ARTWORK_TYPES.IMAGE,
      };

      if (
        !selectedClothingTemplate ||
        !selectedClothingArtworkEditable ||
        !inputMode.regionId ||
        !selectedClothingArtworkRegions.some(
          (region) => region.id === inputMode.regionId,
        )
      ) {
        showToast("Choose a valid garment region first.", "error");

        return;
      }

      setClothingArtworkImporting(true);

      try {
        // Use the layered artwork bridge so adding a graphic preserves existing
        // artwork, including layers created in the 3D editor.
        const changed = await handle3DArtworkUpload(inputMode.regionId, inputMode.type, file);

        if (changed) {
          setClothingArtworkRegionId(inputMode.regionId);

        }
      } catch (error) {
        console.error(error);

        setEditorError(error);

        showToast(
          error?.message || "The garment artwork could not be imported.",
          "error",
        );
      } finally {
        setClothingArtworkImporting(false);
      }
    },
    [
      selectedClothingTemplate,
      selectedClothingArtworkEditable,
      selectedClothingArtworkRegions,
      handle3DArtworkUpload,
      showToast,
    ],
  );

  const handleSelectedClothingArtworkSettingChange = useCallback(
    (key, value) => {
      if (
        !selectedClothingArtworkEntry ||
        !selectedClothingArtworkRegionId ||
        selectedImageLocked
      ) {
        return;
      }

      const updates = {};

      if (key === "scale") {
        updates.scale = clamp(value, 0.05, 12);
      } else if (key === "rotation") {
        updates.rotation = clamp(value, -3600, 3600);
      } else if (key === "offsetX") {
        updates.offsetX = clamp(value, -2000, 2000);
      } else if (key === "offsetY") {
        updates.offsetY = clamp(value, -2000, 2000);
      } else if (key === "opacity") {
        updates.opacity = clamp(value, 0, 1);
      } else if (key === "fit") {
        updates.fit = ["contain", "cover", "fill"].includes(value)
          ? value
          : "contain";
      } else if (key === "type") {
        updates.type =
          value === CLOTHING_ARTWORK_TYPES.PATTERN
            ? CLOTHING_ARTWORK_TYPES.PATTERN
            : CLOTHING_ARTWORK_TYPES.IMAGE;
      } else {
        return;
      }

      const nextArtwork = {
        ...selectedClothingArtwork,

        [selectedClothingArtworkRegionId]: {
          ...selectedClothingArtworkEntry,
          ...updates,
        },
      };

      applySelectedClothingArtwork(
        nextArtwork,
        `Adjust ${selectedClothingArtworkRegion?.label || "garment"} artwork`,
      );
    },
    [
      selectedClothingArtworkEntry,
      selectedClothingArtworkRegionId,
      selectedClothingArtworkRegion,
      selectedClothingArtwork,
      selectedImageLocked,
      applySelectedClothingArtwork,
    ],
  );

  const handleResetSelectedClothingArtworkTransform = useCallback(() => {
    if (
      !selectedClothingArtworkEntry ||
      !selectedClothingArtworkRegionId ||
      selectedImageLocked
    ) {
      return;
    }

    const nextArtwork = {
      ...selectedClothingArtwork,

      [selectedClothingArtworkRegionId]: {
        ...selectedClothingArtworkEntry,

        scale: 1,

        rotation: 0,

        offsetX: 0,

        offsetY: 0,

        opacity: 1,

        fit:
          selectedClothingArtworkEntry.type === CLOTHING_ARTWORK_TYPES.PATTERN
            ? "cover"
            : "contain",
      },
    };

    applySelectedClothingArtwork(
      nextArtwork,
      `Reset ${selectedClothingArtworkRegion?.label || "garment"} artwork`,
    );
  }, [
    selectedClothingArtworkEntry,
    selectedClothingArtworkRegionId,
    selectedClothingArtworkRegion,
    selectedClothingArtwork,
    selectedImageLocked,
    applySelectedClothingArtwork,
  ]);

  const handleRemoveSelectedClothingArtwork = useCallback(() => {
    if (
      !selectedClothingArtworkEntry ||
      !selectedClothingArtworkRegionId ||
      selectedImageLocked
    ) {
      return;
    }

    const nextArtwork = {
      ...selectedClothingArtwork,
    };

    delete nextArtwork[selectedClothingArtworkRegionId];

    const changed = applySelectedClothingArtwork(
      nextArtwork,
      `Remove ${selectedClothingArtworkRegion?.label || "garment"} artwork`,
    );

    if (changed) {
      showToast("Artwork removed from garment region.");
    }
  }, [
    selectedClothingArtworkEntry,
    selectedClothingArtworkRegionId,
    selectedClothingArtworkRegion,
    selectedClothingArtwork,
    selectedImageLocked,
    applySelectedClothingArtwork,
    showToast,
  ]);

  const handleCopySelectedClothingArtworkToPairedRegion = useCallback(() => {
    if (
      !selectedClothingArtworkEntry ||
      !selectedClothingArtworkPairedRegionId ||
      selectedImageLocked
    ) {
      return;
    }

    const pairedRegion =
      selectedClothingArtworkRegions.find(
        (region) => region.id === selectedClothingArtworkPairedRegionId,
      ) || null;

    const nextArtwork = {
      ...selectedClothingArtwork,

      [selectedClothingArtworkPairedRegionId]: {
        ...selectedClothingArtworkEntry,
      },
    };

    const changed = applySelectedClothingArtwork(
      nextArtwork,
      `Copy artwork to ${pairedRegion?.label || "paired garment region"}`,
    );

    if (changed) {
      showToast(`Artwork copied to ${pairedRegion?.label || "paired region"}.`);
    }
  }, [
    selectedClothingArtworkEntry,
    selectedClothingArtworkPairedRegionId,
    selectedClothingArtworkRegions,
    selectedClothingArtwork,
    selectedImageLocked,
    applySelectedClothingArtwork,
    showToast,
  ]);

  const updatePatternSettings = useCallback(
    (updates) => {
      const safeUpdates = updates && typeof updates === "object" ? updates : {};

      if (typeof setPatternSettingsAction === "function") {
        setPatternSettingsAction(safeUpdates);

        return;
      }

      useFashionEditorStore.setState((state) => ({
        pattern: {
          ...DEFAULT_PATTERN_SETTINGS,
          ...(state.pattern || {}),
          ...safeUpdates,
        },
      }));
    },
    [setPatternSettingsAction],
  );

  const handleChoosePattern = useCallback(
    (mode = "place", objectId = null, objectIds = []) => {
      patternInputModeRef.current = {
        mode,
        objectId,

        objectIds: Array.isArray(objectIds) ? [...objectIds] : [],
      };

      patternFileInputRef.current?.click();
    },
    [],
  );

  const updateSelectedPattern = useCallback(
    (updates, label = "Update pattern") => {
      if (!selectedPatternObject?.id || typeof updateObject !== "function") {
        return false;
      }

      const state = useFashionEditorStore.getState();

      const currentObject = state.objects[selectedPatternObject.id];

      const currentLayer = state.layers.find(
        (layer) => layer.id === currentObject?.layerId,
      );

      if (
        !currentObject ||
        currentObject.type !== OBJECT_TYPES.PATTERN ||
        currentObject.locked ||
        currentObject.visible === false ||
        !currentLayer ||
        currentLayer.locked ||
        currentLayer.visible === false
      ) {
        return false;
      }

      const requestedUpdates =
        updates && typeof updates === "object" ? updates : {};

      const nextX = numberOr(requestedUpdates.x ?? currentObject.x, 0);

      const nextY = numberOr(requestedUpdates.y ?? currentObject.y, 0);

      const nextWidth = Math.max(
        1,
        numberOr(requestedUpdates.width ?? currentObject.width, 1),
      );

      const nextHeight = Math.max(
        1,
        numberOr(requestedUpdates.height ?? currentObject.height, 1),
      );

      const nextStyle = requestedUpdates.style
        ? {
            ...(currentObject.style || {}),
            ...requestedUpdates.style,
          }
        : currentObject.style;

      const nextGeometry = {
        ...(currentObject.geometry || {}),

        x: nextX,

        y: nextY,

        width: nextWidth,

        height: nextHeight,

        left: nextX,

        top: nextY,

        right: nextX + nextWidth,

        bottom: nextY + nextHeight,

        center: {
          x: nextX + nextWidth / 2,

          y: nextY + nextHeight / 2,
        },

        aspectRatio: nextWidth / Math.max(1, nextHeight),

        boundingBox: {
          ...(currentObject.geometry?.boundingBox || {}),

          x: nextX,

          y: nextY,

          width: nextWidth,

          height: nextHeight,

          minX: nextX,

          minY: nextY,

          maxX: nextX + nextWidth,

          maxY: nextY + nextHeight,
        },
      };

      updateObject(
        currentObject.id,
        {
          ...requestedUpdates,

          ...(nextStyle
            ? {
                style: nextStyle,
              }
            : {}),

          geometry: nextGeometry,

          updatedAt: new Date().toISOString(),
        },
        label,
      );

      return true;
    },
    [selectedPatternObject?.id, updateObject],
  );

  const handleSelectedPatternDimensionChange = useCallback(
    (dimension, requestedValue) => {
      const value = clamp(requestedValue, 1, 100000);

      updateSelectedPattern(
        {
          [dimension]: value,
        },
        "Resize pattern",
      );
    },
    [updateSelectedPattern],
  );

  const handleSelectedPatternRepeatChange = useCallback(
    (repeat) => {
      const safeRepeat = PATTERN_REPEAT_OPTIONS.some(
        (option) => option.value === repeat,
      )
        ? repeat
        : PATTERN_REPEAT_MODES.REPEAT;

      updateSelectedPattern(
        {
          repeat: safeRepeat,

          repeatMode: safeRepeat,

          patternRepeat: safeRepeat,

          style: {
            repeat: safeRepeat,

            repeatMode: safeRepeat,

            patternRepeat: safeRepeat,
          },
        },
        "Change pattern repeat",
      );
    },
    [updateSelectedPattern],
  );

  const handleFitSelectedPatternToDocument = useCallback(() => {
    updateSelectedPattern(
      {
        x: 0,

        y: 0,

        width: Math.max(1, numberOr(documentData.width, 1200)),

        height: Math.max(1, numberOr(documentData.height, 1600)),
      },
      "Fit pattern to document",
    );
  }, [documentData.width, documentData.height, updateSelectedPattern]);

  const resolveCurrentPatternMaskSettings = useCallback(() => {
    const repeat = resolvePatternRepeatMode(patternSettings);

    const scale = clamp(patternSettings.scale ?? 1, 0.02, 50);

    return {
      repeat,

      scale,

      scaleX: clamp(patternSettings.scaleX ?? scale, 0.02, 50),

      scaleY: clamp(patternSettings.scaleY ?? scale, 0.02, 50),

      rotation: numberOr(patternSettings.rotation, 0),

      opacity: clamp(patternSettings.opacity, 0, 1),

      offsetX: numberOr(patternSettings.offsetX, 0),

      offsetY: numberOr(patternSettings.offsetY, 0),

      imageSmoothingEnabled: patternSettings.imageSmoothingEnabled !== false,

      background: normalisePatternBackground(patternSettings.background),
    };
  }, [patternSettings]);

  const applyPatternMaskAssetToObjects = useCallback(
    (asset, requestedObjectIds, label = "Apply pattern to shape") => {
      const state = useFashionEditorStore.getState();

      const editableShapeIds = [
        ...new Set(
          (Array.isArray(requestedObjectIds) ? requestedObjectIds : []).filter(
            Boolean,
          ),
        ),
      ].filter((objectId) => {
        const object = state.objects[objectId];

        const layer = state.layers.find((item) => item.id === object?.layerId);

        return Boolean(
          object &&
          object.type === OBJECT_TYPES.SHAPE &&
          object.closed !== false &&
          object.visible !== false &&
          !object.locked &&
          layer &&
          layer.visible !== false &&
          !layer.locked,
        );
      });

      if (editableShapeIds.length === 0) {
        throw new Error("Select at least one unlocked closed shape.");
      }

      const settings = resolveCurrentPatternMaskSettings();

      if (typeof updateObjects === "function") {
        updateObjects(
          editableShapeIds,
          (currentObject) =>
            createPatternMaskUpdates(currentObject, asset, settings),
          label,
        );
      } else {
        beginHistoryTransaction?.(label);

        try {
          editableShapeIds.forEach((objectId) => {
            const currentObject =
              useFashionEditorStore.getState().objects[objectId];

            if (!currentObject) {
              return;
            }

            updateObject?.(
              objectId,
              createPatternMaskUpdates(currentObject, asset, settings),
              label,
            );
          });

          commitHistoryTransaction?.();
        } catch (error) {
          useFashionEditorStore.getState().cancelHistoryTransaction?.();

          throw error;
        }
      }

      return editableShapeIds;
    },
    [
      resolveCurrentPatternMaskSettings,
      updateObjects,
      updateObject,
      beginHistoryTransaction,
      commitHistoryTransaction,
    ],
  );

  const removePatternMasksFromObjects = useCallback(
    (requestedObjectIds, label = "Remove pattern from shape") => {
      const state = useFashionEditorStore.getState();

      const removableIds = [
        ...new Set(
          (Array.isArray(requestedObjectIds) ? requestedObjectIds : []).filter(
            Boolean,
          ),
        ),
      ].filter((objectId) => {
        const object = state.objects[objectId];

        const layer = state.layers.find((item) => item.id === object?.layerId);

        return Boolean(
          object &&
          object.type === OBJECT_TYPES.SHAPE &&
          hasPatternMask(object) &&
          object.visible !== false &&
          !object.locked &&
          layer &&
          layer.visible !== false &&
          !layer.locked,
        );
      });

      if (removableIds.length === 0) {
        return [];
      }

      if (typeof updateObjects === "function") {
        updateObjects(
          removableIds,
          (currentObject) => createPatternMaskRemovalUpdates(currentObject),
          label,
        );
      } else {
        beginHistoryTransaction?.(label);

        try {
          removableIds.forEach((objectId) => {
            const currentObject =
              useFashionEditorStore.getState().objects[objectId];

            if (!currentObject) {
              return;
            }

            updateObject?.(
              objectId,
              createPatternMaskRemovalUpdates(currentObject),
              label,
            );
          });

          commitHistoryTransaction?.();
        } catch (error) {
          useFashionEditorStore.getState().cancelHistoryTransaction?.();

          throw error;
        }
      }

      return removableIds;
    },
    [
      updateObjects,
      updateObject,
      beginHistoryTransaction,
      commitHistoryTransaction,
    ],
  );

  const updateSelectedPatternMask = useCallback(
    (updates, label = "Update shape pattern") => {
      if (
        !selectedPatternMaskShape?.id ||
        !selectedPatternMaskActive ||
        typeof updateObject !== "function"
      ) {
        return false;
      }

      const state = useFashionEditorStore.getState();

      const currentObject = state.objects[selectedPatternMaskShape.id];

      const currentLayer = state.layers.find(
        (layer) => layer.id === currentObject?.layerId,
      );

      if (
        !currentObject ||
        currentObject.type !== OBJECT_TYPES.SHAPE ||
        currentObject.locked ||
        currentObject.visible === false ||
        !currentLayer ||
        currentLayer.locked ||
        currentLayer.visible === false
      ) {
        return false;
      }

      const requestedUpdates =
        updates && typeof updates === "object" ? updates : {};

      const nextStyle = requestedUpdates.style
        ? {
            ...(currentObject.style || {}),
            ...requestedUpdates.style,
          }
        : currentObject.style;

      updateObject(
        currentObject.id,
        {
          ...requestedUpdates,

          ...(nextStyle
            ? {
                style: nextStyle,
              }
            : {}),

          updatedAt: new Date().toISOString(),
        },
        label,
      );

      return true;
    },
    [selectedPatternMaskShape?.id, selectedPatternMaskActive, updateObject],
  );

  const handlePatternFileChange = useCallback(
    async (event) => {
      const file = event.target.files?.[0] || null;

      event.target.value = "";

      if (!file) {
        return;
      }

      const inputMode = {
        ...patternInputModeRef.current,
      };

      patternInputModeRef.current = {
        mode: "place",

        objectId: null,

        objectIds: [],
      };

      setPatternImporting(true);

      try {
        const asset = await loadPatternAsset(file);

        if (inputMode.mode === "mask-selection") {
          const targetIds = inputMode.objectIds?.length
            ? inputMode.objectIds
            : selectedObjectIds;

          const appliedIds = applyPatternMaskAssetToObjects(
            asset,
            targetIds,
            "Apply pattern to shape",
          );

          setActiveTool(EDITOR_TOOLS.SELECT);

          setUiState({
            rightPanelTab: "properties",
          });

          showToast(
            `Pattern applied to ${appliedIds.length} shape${appliedIds.length === 1 ? "" : "s"}.`,
          );

          return;
        }

        if (inputMode.mode === "mask") {
          await PatternMaskTool.queueAsset(asset);

          setActiveTool(EDITOR_TOOLS.PATTERN_MASK);

          setUiState({
            rightPanelTab: "properties",
          });

          showToast("Pattern ready. Click a closed shape to apply it.");

          return;
        }

        if (inputMode.mode === "replace" && inputMode.objectId) {
          const state = useFashionEditorStore.getState();

          const currentObject = state.objects[inputMode.objectId];

          const currentLayer = state.layers.find(
            (layer) => layer.id === currentObject?.layerId,
          );

          if (
            !currentObject ||
            currentObject.type !== OBJECT_TYPES.PATTERN ||
            currentObject.locked ||
            currentObject.visible === false ||
            !currentLayer ||
            currentLayer.locked ||
            currentLayer.visible === false
          ) {
            throw new Error("The selected pattern cannot be replaced.");
          }

          const scaleX = resolvePatternScaleX(currentObject);

          const scaleY = resolvePatternScaleY(currentObject);

          updateObject(
            currentObject.id,
            {
              src: asset.dataUrl,

              source: asset.dataUrl,

              dataUrl: asset.dataUrl,

              patternSource: asset.dataUrl,

              imageSource: asset.dataUrl,

              assetId: asset.id,

              fileName: asset.fileName,

              mimeType: asset.mimeType,

              fileSize: asset.fileSize,

              naturalWidth: asset.naturalWidth,

              naturalHeight: asset.naturalHeight,

              aspectRatio: asset.aspectRatio,

              tileWidth: asset.naturalWidth * scaleX,

              tileHeight: asset.naturalHeight * scaleY,

              style: {
                ...(currentObject.style || {}),

                tileWidth: asset.naturalWidth * scaleX,

                tileHeight: asset.naturalHeight * scaleY,
              },

              metadata: {
                ...(currentObject.metadata || {}),

                originalFileName: asset.fileName,

                originalMimeType: asset.mimeType,

                originalWidth: asset.naturalWidth,

                originalHeight: asset.naturalHeight,

                importedAt: asset.importedAt,

                replacedAt: new Date().toISOString(),
              },

              updatedAt: new Date().toISOString(),
            },
            "Replace pattern",
          );

          showToast("Pattern texture replaced.");

          return;
        }

        await PatternTool.queueAsset(asset);

        setActiveTool(EDITOR_TOOLS.PATTERN);

        setUiState({
          rightPanelTab: "properties",
        });

        showToast("Pattern ready. Drag on the canvas to place it.");
      } catch (error) {
        console.error(error);

        setEditorError(error);

        showToast(
          error?.message || "The pattern could not be imported.",
          "error",
        );
      } finally {
        setPatternImporting(false);
      }
    },
    [
      selectedObjectIds,
      applyPatternMaskAssetToObjects,
      updateObject,
      setActiveTool,
      setUiState,
      showToast,
    ],
  );

  /*=====================================================
    Symmetry
    =====================================================*/

  const updateSymmetrySettings = useCallback(
    (updates) => {
      const safeUpdates = updates && typeof updates === "object" ? updates : {};

      if (typeof setSymmetrySettingsAction === "function") {
        setSymmetrySettingsAction(safeUpdates);

        return;
      }

      /*
                Compatibility fallback for stores created before
                the symmetry actions were added.
                */

      useFashionEditorStore.setState((state) => ({
        symmetry: {
          ...createDefaultSymmetrySettings(state.document),

          ...(state.symmetry || {}),

          ...safeUpdates,

          mode: normaliseSymmetryMode(safeUpdates.mode ?? state.symmetry?.mode),
        },
      }));
    },
    [setSymmetrySettingsAction],
  );

  const handleToggleSymmetry = useCallback(() => {
    if (typeof toggleSymmetryAction === "function") {
      toggleSymmetryAction();

      return;
    }

    updateSymmetrySettings({
      enabled: !symmetry.enabled,
    });
  }, [toggleSymmetryAction, updateSymmetrySettings, symmetry.enabled]);

  const handleSetSymmetryMode = useCallback(
    (mode) => {
      const safeMode = normaliseSymmetryMode(mode);

      if (typeof setSymmetryModeAction === "function") {
        setSymmetryModeAction(safeMode);

        return;
      }

      updateSymmetrySettings({
        mode: safeMode,
      });
    },
    [setSymmetryModeAction, updateSymmetrySettings],
  );

  const handleCenterSymmetryAxes = useCallback(() => {
    if (typeof centerSymmetryAxesAction === "function") {
      centerSymmetryAxesAction();

      return;
    }

    updateSymmetrySettings({
      axisX: Math.max(1, numberOr(documentData.width, 1200)) / 2,

      axisY: Math.max(1, numberOr(documentData.height, 1600)) / 2,
    });
  }, [
    centerSymmetryAxesAction,
    updateSymmetrySettings,
    documentData.width,
    documentData.height,
  ]);

  const handleSetSymmetryToolEnabled = useCallback(
    (toolId, enabled) => {
      const toolDefinition = SYMMETRY_TOOL_OPTIONS.find(
        (option) => option.id === toolId,
      );

      if (!toolDefinition || !toolDefinition.available) {
        return;
      }

      if (typeof setSymmetryToolEnabledAction === "function") {
        setSymmetryToolEnabledAction(toolId, Boolean(enabled));

        return;
      }

      updateSymmetrySettings({
        [toolDefinition.settingKey]: Boolean(enabled),
      });
    },
    [setSymmetryToolEnabledAction, updateSymmetrySettings],
  );

  const handleResetSymmetry = useCallback(() => {
    if (typeof resetSymmetrySettingsAction === "function") {
      resetSymmetrySettingsAction();

      return;
    }

    useFashionEditorStore.setState((state) => ({
      symmetry: createDefaultSymmetrySettings(state.document),
    }));
  }, [resetSymmetrySettingsAction]);

  const openToolProperties = useCallback(() => {
    setUiState({
      rightPanelTab: "properties",

      rightPanelOpen: true,
    });

    if (!isDesktopPanel) {
      setPanelDrawerOpen(true);
    }
  }, [setUiState, isDesktopPanel]);

  // Open the layer manager directly, even when the Properties tab
  // was most recently used for symmetry or brush settings.
  const openLayersPanel = useCallback(() => {
    setMobileMenuOpen(false);
    setUiState({
      rightPanelTab: "layers",
      rightPanelOpen: true,
    });

    if (!isDesktopPanel) {
      setPanelDrawerOpen(true);
    }
  }, [setUiState, isDesktopPanel]);

  // Both desktop and mobile toolbar buttons use this handler. Clicking
  // Clothing opens the full modal even when Clothing is already active.
  const handleEditorToolSelection = useCallback((toolId) => {
    if (toolId === EDITOR_TOOLS.PATTERN_MASK) {
      const uploaded = obj => obj?.type === OBJECT_TYPES.IMAGE && !resolveClothingTemplate(obj);
      const available = Object.values(objects).filter(obj=>obj?.type === OBJECT_TYPES.IMAGE &&
        !obj.locked && obj.visible !== false && layers.some(layer=>layer.id===obj.layerId && !layer.locked && layer.visible!==false));
      const target = selectedImageObject || (!selectedObjects.length && available.length===1 ? available[0] : null);
      if (uploaded(target)) {
        if (selectedImageLocked || !available.includes(target)) return showToast("Unlock the image to edit its fabric.");
        if (!selectedImageObject) useFashionEditorStore.getState().selectObjects([target.id]);
        setPanelDrawerOpen(false);
        setMobileMenuOpen(false);
        setMaskImageId(target.id);
        return;
      }
      if (!selectedObjects.length && available.length>1 && available.some(uploaded)) {
        setActiveTool(EDITOR_TOOLS.SELECT);
        return showToast("Select an image or garment, then tap Pattern Mask.");
      }
      let garment = selectedClothingArtworkEditable ? selectedImageObject : null;
      if (!selectedObjects.length) {
        const candidates = Object.values(objects).filter(obj => obj?.type === OBJECT_TYPES.IMAGE &&
          resolveClothingTemplate(obj)?.editableArtwork && !obj.locked && obj.visible !== false &&
          layers.some(layer => layer.id === obj.layerId && !layer.locked && layer.visible !== false));
        if (candidates.length === 1) {
          garment = candidates[0];
          useFashionEditorStore.getState().selectObjects([garment.id]);
        } else if (candidates.length > 1) return showToast("Select one garment first, then tap Pattern Mask.");
        else if (!Object.keys(objects).length) {
          setGarmentLibraryOpen(true);
          showToast("Place a garment on the canvas, then tap Pattern Mask.");
          return;
        }
      }
      if (garment) {
        if (selectedImageLocked) return showToast("Unlock the garment to edit its fabric.");
        setPanelDrawerOpen(false);
        setMobileMenuOpen(false);
        setMaskGarmentId(garment.id);
        return;
      }
    }
    setActiveTool(toolId);
    if (toolId === EDITOR_TOOLS.CLOTHING) {
      setPanelDrawerOpen(false);
      setMobileMenuOpen(false);
      setGarmentLibraryOpen(true);
    } else {
      setGarmentLibraryOpen(false);
    }
  }, [setActiveTool, selectedClothingArtworkEditable, selectedImageObject, selectedImageLocked,
    selectedObjects, objects, layers, showToast]);

  const customId = isCustomFabric(brush.fashion?.id) ? brush.fashion.id : null;
  const fashionBrush = customId ? documentData.fabricBrushes?.find(item=>item.id===customId)
    : fashionPreset(brush.fashion?.id);
  // Undoing an import or switching projects must not leave an invisible brush active.
  useEffect(()=>{
    if (customId && !fashionBrush) setBrushSettings({fashion:null});
  },[customId,fashionBrush,setBrushSettings]);
  const selectedStroke = selectedObjects.length === 1 && selectedObjects[0]?.type === OBJECT_TYPES.BRUSH &&
    fashionPreset(selectedObjects[0]?.fashion?.id) ? selectedObjects[0] : null;
  function openFashionBrushes(stroke = null) {
    setPanelDrawerOpen(false);
    setTrimsOpen(false);
    setFashionDialog({
      target: stroke?.id,
      initial: stroke ? {
        ...stroke.fashion, color: stroke.color, size: stroke.strokeWidth, opacity: stroke.strokeOpacity,
      } : fashionBrush ? {
        ...brush.fashion, color: colours.primary, size: brush.size, opacity: brush.opacity,
      } : {},
    });
  }
  function applyFashionBrush({id, name, color, size, spacing, opacity, straight}, fabric) {
    if (fabric) {
      const state = useFashionEditorStore.getState();
      if (!state.document.fabricBrushes?.some(item=>item.id===id)) {
        try {
          checkFabricEdit(state,null,{...state.document,fabricBrushes:[fabric,...(state.document.fabricBrushes||[])]});
        } catch(error) { return showToast(error.message,"error"); }
        state.addFabricBrush(fabric);
      }
      if (!useFashionEditorStore.getState().document.fabricBrushes?.some(item=>item.id===id)) {
        return showToast("Could not add this fabric. Try another image.", "error");
      }
      color = colours.primary;
    }
    const fashion = {id, name, spacing, straight};
    if (fashionDialog.target) {
      const stroke = objects[fashionDialog.target];
      if (!stroke || !updateObject(stroke.id, {
        fashion, name, color, size, strokeWidth:size, strokeOpacity:opacity,
        style: {...stroke.style, color, stroke:color, fill:color, strokeWidth:size, opacity},
      }, "Edit fashion stroke")) return showToast("Unlock this stroke and its layer to edit.", "error");
    } else {
      setPrimaryColor(color);
      setBrushSettings({
        ...createBrushSettingsFromPreset("technical-pen", {color}),
        fashion, color, size, opacity, minimumSize:3, maximumSize:fashionPreset(id).group==="Trims" ? 100 : 300,
      });
      handleEditorToolSelection(EDITOR_TOOLS.BRUSH);
    }
    setFashionDialog(null);
  }

  const handleToolShortcut = useCallback((key) => {
    const tool = TOOL_DEFINITIONS.find(item => item.enabled && item.shortcut.toLowerCase() === key);
    if (!tool) return false;
    handleEditorToolSelection(tool.id);
    return true;
  }, [handleEditorToolSelection]);

  const closeGarmentLibrary = useCallback(() => {
    setGarmentLibraryOpen(false);
  }, []);

  /*=====================================================
    Right Panel Content
    =====================================================*/

  const rightPanelContent = (
    <>
      <div className="sticky top-0 z-10 flex h-12 shrink-0 items-center border-b border-line bg-surface">
        <button
          type="button"
          onClick={() => {
            setUiState({
              rightPanelTab: "layers",
            });
          }}
          className={[
            "h-full flex-1 border-b-2 text-[10px] font-bold uppercase tracking-[0.16em] transition",
            rightPanelTab === "layers"
              ? "border-line text-ink"
              : "border-transparent text-muted hover:text-muted",
          ].join(" ")}
        >
          Layers
        </button>

        <button
          type="button"
          onClick={() => {
            setUiState({
              rightPanelTab: "properties",
            });
          }}
          className={[
            "h-full flex-1 border-b-2 text-[10px] font-bold uppercase tracking-[0.16em] transition",
            rightPanelTab === "properties"
              ? "border-line text-ink"
              : "border-transparent text-muted hover:text-muted",
          ].join(" ")}
        >
          Properties
        </button>

        {!isDesktopPanel && (
          <button
            type="button"
            onClick={() => {
              setPanelDrawerOpen(false);
            }}
            aria-label="Close panel"
            title="Close panel"
            className="mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-lg text-muted hover:bg-subtle"
          >
            ×
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {rightPanelTab === "layers" && (
          <>
            <PanelSection
              title="Layers"
              action={
                <button
                  type="button"
                  onClick={() => addLayer()}
                  className="rounded-md bg-action px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-on-action hover:bg-action hover:text-on-action"
                >
                  + Add
                </button>
              }
            >
              <div className="space-y-2">
                {displayedLayers.map((layer) => {
                  const actualIndex = layers.findIndex(
                    (item) => item.id === layer.id,
                  );

                  const active = layer.id === activeLayerId;

                  return (
                    <div
                      key={layer.id}
                      onClick={() => {
                        setActiveLayer(layer.id);
                      }}
                      className={[
                        "cursor-pointer rounded-md border p-2 transition",
                        active
                          ? "border-line bg-subtle"
                          : "border-line bg-surface hover:border-line",
                      ].join(" ")}
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title={layer.visible ? "Hide layer" : "Show layer"}
                          onClick={(event) => {
                            event.stopPropagation();

                            toggleLayerVisibility(layer.id);
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-xs text-muted hover:bg-subtle"
                        >
                          {layer.visible ? "◉" : "○"}
                        </button>

                        <LayerNameField
                          layer={layer}
                          renameLayer={renameLayer}
                        />

                        <button
                          type="button"
                          title={layer.locked ? "Unlock layer" : "Lock layer"}
                          onClick={(event) => {
                            event.stopPropagation();

                            toggleLayerLock(layer.id);
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-xs text-muted hover:bg-subtle"
                        >
                          {layer.locked ? "■" : "□"}
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between pl-11 text-[10px] text-muted">
                        <span>
                          {layer.objectIds.length} object
                          {layer.objectIds.length === 1 ? "" : "s"}
                        </span>

                        <span>{Math.round(layer.opacity * 100)}%</span>
                      </div>

                      {active && (
                        <div className="mt-3 grid grid-cols-4 gap-1.5">
                          <button
                            type="button"
                            disabled={actualIndex >= layers.length - 1}
                            onClick={(event) => {
                              event.stopPropagation();

                              handleMoveLayerUp(layer.id);
                            }}
                            className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-muted hover:bg-subtle disabled:opacity-30"
                          >
                            Up
                          </button>

                          <button
                            type="button"
                            disabled={actualIndex <= 0}
                            onClick={(event) => {
                              event.stopPropagation();

                              handleMoveLayerDown(layer.id);
                            }}
                            className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-muted hover:bg-subtle disabled:opacity-30"
                          >
                            Down
                          </button>

                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();

                              duplicateLayer(layer.id);
                            }}
                            className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-muted hover:bg-subtle"
                          >
                            Copy
                          </button>

                          <button
                            type="button"
                            disabled={layers.length <= 1}
                            onClick={(event) => {
                              event.stopPropagation();

                              handleDeleteActiveLayer();
                            }}
                            className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-action hover:bg-surface disabled:opacity-30"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </PanelSection>

            {activeLayer && (
              <PanelSection title="Layer Settings">
                <div className="space-y-5">
                  <SliderField
                    label="Opacity"
                    value={Math.round(activeLayer.opacity * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onStart={() => {
                      beginHistoryTransaction("Change layer opacity");
                    }}
                    onEnd={() => {
                      commitHistoryTransaction();
                    }}
                    onChange={(value) => {
                      setLayerOpacity(activeLayer.id, value / 100);
                    }}
                  />

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Blend mode
                    </span>

                    <select
                      value={activeLayer.blendMode}
                      onChange={(event) => {
                        setLayerBlendMode(activeLayer.id, event.target.value);
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {BLEND_MODES.map((blendMode) => (
                        <option key={blendMode} value={blendMode}>
                          {blendMode}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </PanelSection>
            )}
          </>
        )}

        {rightPanelTab === "properties" && (
          <>


            {activeTool === EDITOR_TOOLS.PEN && <PanelSection title="Pen"><PenControls /></PanelSection>}
            {activeTool === EDITOR_TOOLS.PENCIL && (
              <PanelSection title="Pencil">
                <div className="space-y-5">
                  <SliderField
                    label="Size"
                    value={brush.size}
                    minimum={0.25}
                    maximum={100}
                    step={0.25}
                    suffix="px"
                    onChange={(value) => {
                      setBrushSettings({
                        size: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Opacity"
                    value={Math.round(brush.opacity * 100)}
                    minimum={1}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <SliderField
                    label="Smoothing"
                    value={Math.round(brush.smoothing * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        smoothing: value / 100,
                      });
                    }}
                  />

                  <SliderField
                    label="Streamline"
                    value={Math.round(brush.streamline * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        streamline: value / 100,
                      });
                    }}
                  />

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Pressure enabled
                    <input
                      type="checkbox"
                      checked={brush.pressureEnabled}
                      onChange={(event) => {
                        setBrushSettings({
                          pressureEnabled: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Simulate pressure
                    <input
                      type="checkbox"
                      checked={brush.simulatePressure}
                      onChange={(event) => {
                        setBrushSettings({
                          simulatePressure: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.BRUSH && (
              <PanelSection title="Professional Brush">
                <div className="space-y-5">
                  <button type="button" className="min-h-11 w-full rounded-lg border border-line bg-subtle text-sm font-semibold"
                    onClick={()=>openFashionBrushes()}>Fashion brushes{fashionBrush ? " · "+fashionBrush.name : ""}</button>
                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Brush preset
                    </span>

                    <select
                      value={fashionBrush ? "fashion" : activeBrushPreset?.id || DEFAULT_BRUSH_PRESET_ID}
                      onChange={(event) => {
                        handleBrushPresetChange(event.target.value);
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {fashionBrush && <option value="fashion">{fashionBrush.name}</option>}
                      {BRUSH_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {!fashionBrush && activeBrushPreset && (
                    <div className="rounded-md border border-line bg-subtle p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink">
                            {activeBrushPreset.name}
                          </p>

                          <p className="mt-1 text-[10px] leading-relaxed text-muted">
                            {activeBrushPreset.description}
                          </p>
                        </div>

                        <span className="shrink-0 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-action">
                          {activeBrushPreset.renderMode}
                        </span>
                      </div>

                      <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                        {activeBrushPreset.category}
                      </p>
                    </div>
                  )}

                  <div>
                    <p className="mb-2 text-xs font-medium text-muted">
                      Presets
                    </p>

                    <div className="grid grid-cols-2 gap-2">
                      {BRUSH_PRESETS.map((preset) => {
                        const selected = !fashionBrush && preset.id === activeBrushPreset?.id;

                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              handleBrushPresetChange(preset.id);
                            }}
                            className={[
                              "min-h-9 rounded-md border px-3 py-2 text-left transition",
                              selected
                                ? "border-line bg-action text-on-action"
                                : "border-line bg-surface text-muted hover:border-line hover:bg-subtle",
                            ].join(" ")}
                          >
                            <span className="block text-[11px] font-semibold">
                              {preset.name}
                            </span>

                            <span
                              className={[
                                "mt-1 block text-[11px] uppercase tracking-wide",
                                selected ? "text-action" : "text-muted",
                              ].join(" ")}
                            >
                              {preset.renderMode}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <SliderField
                    label="Size"
                    value={numberOr(brush.size, activeBrushPreset?.size || 4)}
                    minimum={numberOr(brush.minimumSize, 0.25)}
                    maximum={numberOr(brush.maximumSize, 300)}
                    step={0.25}
                    suffix="px"
                    onChange={(value) => {
                      setBrushSettings({
                        size: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Opacity"
                    value={Math.round(numberOr(brush.opacity, 1) * 100)}
                    minimum={1}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <SliderField
                    label="Flow"
                    value={Math.round(numberOr(brush.flow, 1) * 100)}
                    minimum={1}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        flow: value / 100,
                      });
                    }}
                  />

                  <SliderField
                    label="Smoothing"
                    value={Math.round(numberOr(brush.smoothing, 0.5) * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        smoothing: value / 100,
                      });
                    }}
                  />

                  <SliderField
                    label="Streamline"
                    value={Math.round(numberOr(brush.streamline, 0.5) * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        streamline: value / 100,
                      });
                    }}
                  />

                  <SliderField
                    label="Thinning"
                    value={Math.round(numberOr(brush.thinning, 0) * 100)}
                    minimum={-100}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setBrushSettings({
                        thinning: value / 100,
                      });
                    }}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Start taper
                      </span>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={numberOr(brush.taperStart, 0)}
                        onChange={(event) => {
                          setBrushSettings({
                            taperStart: Math.max(
                              0,
                              Number(event.target.value) || 0,
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        End taper
                      </span>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={numberOr(brush.taperEnd, 0)}
                        onChange={(event) => {
                          setBrushSettings({
                            taperEnd: Math.max(
                              0,
                              Number(event.target.value) || 0,
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>
                  </div>

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Pressure enabled
                    <input
                      type="checkbox"
                      checked={brush.pressureEnabled !== false}
                      onChange={(event) => {
                        setBrushSettings({
                          pressureEnabled: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Simulate pressure
                    <input
                      type="checkbox"
                      checked={brush.simulatePressure !== false}
                      onChange={(event) => {
                        setBrushSettings({
                          simulatePressure: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.SHAPE && (
              <PanelSection title="Shape">
                <div className="space-y-5">
                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Shape type
                    </span>

                    <select
                      value={activeShapeType}
                      onChange={(event) => {
                        const nextShapeType = event.target.value;

                        setShapeSettings({
                          shapeType: nextShapeType,
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {SHAPE_TYPE_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Stroke colour
                      </span>

                      <input
                        type="color"
                        value={shape?.stroke || colours.primary}
                        onChange={(event) => {
                          const nextColour = event.target.value;

                          setShapeSettings({
                            stroke: nextColour,
                          });

                          setPrimaryColor(nextColour);
                        }}
                        className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Fill mode
                      </span>

                      <select
                        value={shape?.fillType || "none"}
                        onChange={(event) => {
                          setShapeSettings({
                            fillType: event.target.value,
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      >
                        <option value="none">No fill</option>

                        <option value="solid">Solid</option>
                      </select>
                    </label>
                  </div>

                  <SliderField
                    label="Stroke width"
                    value={numberOr(shape?.strokeWidth, 3)}
                    minimum={0}
                    maximum={200}
                    step={0.25}
                    suffix="px"
                    onChange={(value) => {
                      setShapeSettings({
                        strokeWidth: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Stroke opacity"
                    value={Math.round(numberOr(shape?.strokeOpacity, 1) * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setShapeSettings({
                        strokeOpacity: value / 100,
                      });
                    }}
                  />

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Border style
                    </span>

                    <select
                      value={activeLineStyle.id}
                      onChange={(event) => {
                        const selectedStyle =
                          LINE_STYLE_OPTIONS.find(
                            (option) => option.id === event.target.value,
                          ) || LINE_STYLE_OPTIONS[0];

                        setShapeSettings({
                          dash: [...selectedStyle.dash],
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {LINE_STYLE_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {shape?.fillType === "solid" && (
                    <>
                      <label className="block">
                        <span className="mb-2 block text-xs font-medium text-muted">
                          Fill colour
                        </span>

                        <input
                          type="color"
                          value={shape?.fill || colours.secondary}
                          onChange={(event) => {
                            const nextColour = event.target.value;

                            setShapeSettings({
                              fill: nextColour,
                            });

                            setSecondaryColor(nextColour);
                          }}
                          className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                        />
                      </label>

                      <SliderField
                        label="Fill opacity"
                        value={Math.round(
                          numberOr(shape?.fillOpacity, 1) * 100,
                        )}
                        minimum={0}
                        maximum={100}
                        suffix="%"
                        onChange={(value) => {
                          setShapeSettings({
                            fillOpacity: value / 100,
                          });
                        }}
                      />
                    </>
                  )}

                  {activeShapeType === "rectangle" && (
                    <SliderField
                      label="Corner radius"
                      value={numberOr(shape?.cornerRadius, 0)}
                      minimum={0}
                      maximum={200}
                      step={1}
                      suffix="px"
                      onChange={(value) => {
                        setShapeSettings({
                          cornerRadius: value,
                        });
                      }}
                    />
                  )}

                  {activeShapeType === "polygon" && (
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Polygon sides
                      </span>

                      <input
                        type="number"
                        min="3"
                        max="32"
                        step="1"
                        value={Math.max(
                          3,
                          Math.min(32, numberOr(shape?.sides, 5)),
                        )}
                        onChange={(event) => {
                          setShapeSettings({
                            sides: Math.max(
                              3,
                              Math.min(32, Number(event.target.value) || 5),
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>
                  )}

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Keep equal proportions
                    <input
                      type="checkbox"
                      checked={shape?.keepAspectRatio === true}
                      onChange={(event) => {
                        setShapeSettings({
                          keepAspectRatio: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>

                  <div className="rounded-md border border-line bg-surface p-3">
                    <p className="text-xs font-semibold text-ink">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!shape?.drawFromCenter}
                        onChange={e => setShapeSettings({ drawFromCenter: e.target.checked })} /> Draw from center</label>
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Hold Shift for equal proportions. Hold Alt to draw outward
                      from the starting point.
                    </p>
                  </div>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.CLOTHING && (
              <PanelSection title="Clothing">
                <div className="space-y-3">
                  <p className="text-xs leading-5 text-muted">
                    Browse the complete garment catalog to select a 2D/3D clothing template.
                  </p>
                  <button
                    type="button"
                    onClick={() => setGarmentLibraryOpen(true)}
                    className="flex min-h-9 w-full items-center justify-center rounded-md bg-action px-4 py-3 text-xs font-bold text-on-action transition hover:bg-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action hover:text-on-action"
                  >
                    Browse garment library ({CLOTHING_TEMPLATES.length})
                  </button>
                  <p className="text-[10px] leading-4 text-muted">
                    Select a garment in the modal, choose Place on canvas, then click the canvas once to insert it.
                  </p>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.LINE && (
              <PanelSection title="Line">
                <div className="space-y-5">
                  <SliderField
                    label="Width"
                    value={numberOr(shape?.strokeWidth, 3)}
                    minimum={0.25}
                    maximum={200}
                    step={0.25}
                    suffix="px"
                    onChange={(value) => {
                      setShapeSettings({
                        strokeWidth: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Opacity"
                    value={Math.round(numberOr(shape?.strokeOpacity, 1) * 100)}
                    minimum={1}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setShapeSettings({
                        strokeOpacity: value / 100,
                      });
                    }}
                  />

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Line style
                    </span>

                    <select
                      value={activeLineStyle.id}
                      onChange={(event) => {
                        const selectedStyle =
                          LINE_STYLE_OPTIONS.find(
                            (option) => option.id === event.target.value,
                          ) || LINE_STYLE_OPTIONS[0];

                        setShapeSettings({
                          dash: [...selectedStyle.dash],
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {LINE_STYLE_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Line cap
                    </span>

                    <select
                      value={shape?.lineCap || "round"}
                      onChange={(event) => {
                        setShapeSettings({
                          lineCap: event.target.value,

                          lineJoin:
                            event.target.value === "round" ? "round" : "miter",
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {LINE_CAP_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Line colour
                    </span>

                    <input
                      type="color"
                      value={colours.primary}
                      onChange={(event) => {
                        setPrimaryColor(event.target.value);
                      }}
                      className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                    />
                  </label>

                  <div className="rounded-md border border-line bg-surface p-3">
                    <p className="text-xs font-semibold text-ink">
                      <label className="flex items-center gap-2"><input type="checkbox" checked={!!shape?.snapLineAngle}
                        onChange={e => setShapeSettings({ snapLineAngle: e.target.checked })} /> Snap to 15°</label>
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Hold Shift while dragging to snap the line to 15-degree
                      increments.
                    </p>
                  </div>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.FILL && (
              <PanelSection title="Fill Tool">
                <div className="space-y-5">
                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Fill colour
                    </span>

                    <input
                      type="color"
                      value={fill.color}
                      onChange={(event) => {
                        handleFillColourChange(event.target.value);
                      }}
                      className="h-12 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                    />
                  </label>

                  <SliderField
                    label="Fill opacity"
                    value={Math.round(numberOr(fill.opacity, 1) * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      setFillSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <div>
                    <p className="mb-2 text-xs font-medium text-muted">
                      Quick colours
                    </p>

                    <div className="grid grid-cols-8 gap-2">
                      {DEFAULT_COLOURS.map((colour) => (
                        <button
                          key={`fill-${colour}`}
                          type="button"
                          title={colour}
                          onClick={() => {
                            handleFillColourChange(colour);
                          }}
                          className={[
                            "aspect-square min-h-7 rounded-md border-2 transition hover:scale-110",
                            (fill.color) === colour
                              ? "border-action"
                              : "border-line",
                          ].join(" ")}
                          style={{
                            background: colour,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        handleFillColourChange(colours.primary);
                      }}
                      className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle"
                    >
                      Use primary
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        handleFillColourChange(colours.secondary);
                      }}
                      className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle"
                    >
                      Use secondary
                    </button>
                  </div>

                  <div className="rounded-md border border-line bg-subtle p-3">
                    <p className="text-xs font-semibold text-action">
                      How to use
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Click a closed shape to apply this colour. Hold Alt while
                      clicking to remove its fill. Locked or hidden objects are
                      not changed.
                    </p>
                  </div>

                  <p className="text-[10px] leading-relaxed text-muted">
                    The Fill tool works with rectangles, ellipses, circles,
                    triangles and polygons. Brush and line objects are ignored.
                  </p>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.TEXT && (
              <PanelSection title="Text Tool">
                <div className="space-y-5">
                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Text content
                    </span>

                    <textarea
                      rows={4}
                      value={textSettings.content}
                      onChange={(event) => {
                        handleTextContentChange(event.target.value);
                      }}
                      placeholder="Enter text"
                      className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-sm leading-relaxed text-ink outline-none placeholder:text-muted focus:border-line"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Font family
                    </span>

                    <select
                      value={textSettings.fontFamily}
                      onChange={(event) => {
                        updateTextSettings({
                          fontFamily: event.target.value,
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {TEXT_FONT_OPTIONS.map((fontFamily) => (
                        <option key={fontFamily} value={fontFamily}>
                          {fontFamily}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Font size
                      </span>

                      <input
                        type="number"
                        min="1"
                        max="1000"
                        step="1"
                        value={textSettings.fontSize}
                        onChange={(event) => {
                          updateTextSettings({
                            fontSize: Math.max(
                              1,
                              Math.min(1000, Number(event.target.value) || 1),
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Font weight
                      </span>

                      <select
                        value={textSettings.fontWeight}
                        onChange={(event) => {
                          updateTextSettings({
                            fontWeight: Number(event.target.value),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      >
                        {TEXT_WEIGHT_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      aria-pressed={textSettings.fontWeight >= 600}
                      onClick={() => {
                        updateTextSettings({
                          fontWeight:
                            textSettings.fontWeight >= 600 ? 400 : 700,
                        });
                      }}
                      className={[
                        "min-h-9 rounded-md border px-3 py-2 text-xs font-bold transition",
                        textSettings.fontWeight >= 600
                          ? "border-line bg-action text-on-action"
                          : "border-line bg-surface text-muted hover:bg-subtle",
                      ].join(" ")}
                    >
                      Bold
                    </button>

                    <button
                      type="button"
                      aria-pressed={textSettings.fontStyle === "italic"}
                      onClick={() => {
                        updateTextSettings({
                          fontStyle:
                            textSettings.fontStyle === "italic"
                              ? "normal"
                              : "italic",
                        });
                      }}
                      className={[
                        "min-h-9 rounded-md border px-3 py-2 text-xs italic transition",
                        textSettings.fontStyle === "italic"
                          ? "border-line bg-action text-on-action"
                          : "border-line bg-surface text-muted hover:bg-subtle",
                      ].join(" ")}
                    >
                      Italic
                    </button>

                    <button
                      type="button"
                      aria-pressed={textSettings.textDecoration === "underline"}
                      onClick={() => {
                        updateTextSettings({
                          textDecoration:
                            textSettings.textDecoration === "underline"
                              ? ""
                              : "underline",
                        });
                      }}
                      className={[
                        "min-h-9 rounded-md border px-3 py-2 text-xs underline transition",
                        textSettings.textDecoration === "underline"
                          ? "border-line bg-action text-on-action"
                          : "border-line bg-surface text-muted hover:bg-subtle",
                      ].join(" ")}
                    >
                      Underline
                    </button>
                  </div>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Text colour
                    </span>

                    <input
                      type="color"
                      value={textSettings.fill}
                      onChange={(event) => {
                        handleTextColourChange(event.target.value);
                      }}
                      className="h-12 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                    />
                  </label>

                  <SliderField
                    label="Opacity"
                    value={Math.round(numberOr(textSettings.opacity, 1) * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      updateTextSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <div>
                    <p className="mb-2 text-xs font-medium text-muted">
                      Horizontal alignment
                    </p>

                    <div className="grid grid-cols-4 gap-2">
                      {TEXT_ALIGN_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            updateTextSettings({
                              align: option.value,
                            });
                          }}
                          className={[
                            "min-h-9 rounded-md border px-2 py-2 text-[10px] font-semibold transition",
                            textSettings.align === option.value
                              ? "border-line bg-action text-on-action"
                              : "border-line bg-surface text-muted hover:bg-subtle",
                          ].join(" ")}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Vertical alignment
                    </span>

                    <select
                      value={textSettings.verticalAlign}
                      onChange={(event) => {
                        updateTextSettings({
                          verticalAlign: event.target.value,
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {TEXT_VERTICAL_ALIGN_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <SliderField
                    label="Line height"
                    value={numberOr(textSettings.lineHeight, 1.2)}
                    minimum={0.5}
                    maximum={4}
                    step={0.05}
                    suffix=""
                    onChange={(value) => {
                      updateTextSettings({
                        lineHeight: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Letter spacing"
                    value={numberOr(textSettings.letterSpacing, 0)}
                    minimum={-10}
                    maximum={100}
                    step={0.5}
                    suffix="px"
                    onChange={(value) => {
                      updateTextSettings({
                        letterSpacing: value,
                      });
                    }}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Box width
                      </span>

                      <input
                        type="number"
                        min="20"
                        max="10000"
                        step="1"
                        value={textSettings.width}
                        onChange={(event) => {
                          updateTextSettings({
                            width: Math.max(
                              20,
                              Number(event.target.value) || 20,
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Box height
                      </span>

                      <input
                        type="number"
                        min="20"
                        max="10000"
                        step="1"
                        value={textSettings.height}
                        onChange={(event) => {
                          updateTextSettings({
                            height: Math.max(
                              20,
                              Number(event.target.value) || 20,
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Wrapping
                      </span>

                      <select
                        value={textSettings.wrap}
                        onChange={(event) => {
                          updateTextSettings({
                            wrap: event.target.value,
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      >
                        <option value="word">Word</option>

                        <option value="char">Character</option>

                        <option value="none">None</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Padding
                      </span>

                      <input
                        type="number"
                        min="0"
                        max="500"
                        step="1"
                        value={textSettings.padding}
                        onChange={(event) => {
                          updateTextSettings({
                            padding: Math.max(
                              0,
                              Number(event.target.value) || 0,
                            ),
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium text-muted">
                      Quick colours
                    </p>

                    <div className="grid grid-cols-8 gap-2">
                      {DEFAULT_COLOURS.map((colour) => (
                        <button
                          key={`text-${colour}`}
                          type="button"
                          title={colour}
                          onClick={() => {
                            handleTextColourChange(colour);
                          }}
                          className={[
                            "aspect-square min-h-7 rounded-md border-2 transition hover:scale-110",
                            textSettings.fill === colour
                              ? "border-line"
                              : "border-line",
                          ].join(" ")}
                          style={{
                            background: colour,
                          }}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="rounded-md border border-line bg-subtle p-3">
                    <p className="text-xs font-semibold text-action">
                      How to place text
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Click the canvas to place a default text box, or drag to
                      create a custom-sized text box.
                    </p>
                  </div>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.IMAGE && (
              <PanelSection title="Image Tool">
                <div className="space-y-5">
                  <button
                    type="button"
                    disabled={
                      imageImporting ||
                      !activeLayer ||
                      activeLayer.locked ||
                      activeLayer.visible === false
                    }
                    onClick={() => {
                      handleChooseImage("place");
                    }}
                    className="min-h-9 w-full rounded-md bg-action px-4 py-3 text-sm font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
                  >
                    {imageImporting ? "Loading image…" : "Choose Image"}
                  </button>

                  <SliderField
                    label="Import opacity"
                    value={Math.round(clamp(imageSettings.opacity, 0, 1) * 100)}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      updateImageSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <div className="rounded-md border border-line bg-subtle p-3">
                    <p className="text-xs font-semibold text-action">
                      Placement workflow
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Choose an image here, then click the canvas to place it.
                      You can also click the canvas first and choose a file from
                      the picker.
                    </p>
                  </div>

                  <p className="text-[10px] leading-relaxed text-muted">
                    Supported formats: PNG, JPG, JPEG, WebP and SVG. Large
                    images are scaled to fit the document while keeping their
                    original proportions.
                  </p>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.PATTERN_MASK && (
              <PanelSection title="Pattern Mask">
                <div className="space-y-5">
                  <button
                    type="button"
                    disabled={patternImporting}
                    onClick={() => {
                      handleChoosePattern("mask");
                    }}
                    className="min-h-9 w-full rounded-md bg-action px-4 py-3 text-sm font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
                  >
                    {patternImporting
                      ? "Loading fabric…"
                      : "Choose Fabric Texture"}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={
                        patternImporting || selectedShapeObjects.length === 0
                      }
                      onClick={() => {
                        handleChoosePattern(
                          "mask-selection",
                          null,
                          selectedShapeObjects.map((object) => object.id),
                        );
                      }}
                      className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Apply Selected
                    </button>

                    <button
                      type="button"
                      disabled={selectedMaskedShapeIds.length === 0}
                      onClick={() => {
                        const removedIds = removePatternMasksFromObjects(
                          selectedMaskedShapeIds,
                        );

                        if (removedIds.length > 0) {
                          showToast(
                            `Pattern removed from ${removedIds.length} shape${removedIds.length === 1 ? "" : "s"}.`,
                          );
                        }
                      }}
                      className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Remove Selected
                    </button>
                  </div>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Repeat mode
                    </span>

                    <select
                      value={resolvePatternRepeatMode(patternSettings)}
                      onChange={(event) => {
                        const repeat = event.target.value;

                        updatePatternSettings({
                          repeat,
                          repeatMode: repeat,
                          patternRepeat: repeat,
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {PATTERN_REPEAT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <SliderField
                    label="Pattern scale"
                    value={Math.round(
                      clamp(patternSettings.scale, 0.02, 5) * 100,
                    )}
                    minimum={2}
                    maximum={500}
                    suffix="%"
                    onChange={(value) => {
                      const scale = value / 100;

                      updatePatternSettings({
                        scale,
                        scaleX: scale,
                        scaleY: scale,
                      });
                    }}
                  />

                  <SliderField
                    label="Rotation"
                    value={Math.round(numberOr(patternSettings.rotation, 0))}
                    minimum={0}
                    maximum={360}
                    suffix="°"
                    onChange={(value) => {
                      updatePatternSettings({
                        rotation: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Opacity"
                    value={Math.round(
                      clamp(patternSettings.opacity, 0, 1) * 100,
                    )}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      updatePatternSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Offset X
                      </span>

                      <input
                        type="number"
                        step="1"
                        value={numberOr(patternSettings.offsetX, 0)}
                        onChange={(event) => {
                          updatePatternSettings({
                            offsetX: Number(event.target.value) || 0,
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Offset Y
                      </span>

                      <input
                        type="number"
                        step="1"
                        value={numberOr(patternSettings.offsetY, 0)}
                        onChange={(event) => {
                          updatePatternSettings({
                            offsetY: Number(event.target.value) || 0,
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>
                  </div>

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Smooth fabric
                    <input
                      type="checkbox"
                      checked={patternSettings.imageSmoothingEnabled !== false}
                      onChange={(event) => {
                        updatePatternSettings({
                          imageSmoothingEnabled: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>

                  <div className="rounded-md border border-line bg-subtle p-3">
                    <p className="text-xs font-semibold text-action">
                      Apply inside a closed shape
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Choose a fabric, then click a rectangle, circle, ellipse,
                      triangle or polygon. Alt-click a patterned shape to remove
                      its texture.
                    </p>
                  </div>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.PATTERN && (
              <PanelSection title="Pattern Tool">
                <div className="space-y-5">
                  <button
                    type="button"
                    disabled={
                      patternImporting ||
                      !activeLayer ||
                      activeLayer.locked ||
                      activeLayer.visible === false
                    }
                    onClick={() => {
                      handleChoosePattern("place");
                    }}
                    className="min-h-9 w-full rounded-md bg-action px-4 py-3 text-sm font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
                  >
                    {patternImporting ? "Loading pattern…" : "Choose Pattern"}
                  </button>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Repeat mode
                    </span>

                    <select
                      value={resolvePatternRepeatMode(patternSettings)}
                      onChange={(event) => {
                        const repeat = event.target.value;

                        updatePatternSettings({
                          repeat,
                          repeatMode: repeat,
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {PATTERN_REPEAT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <SliderField
                    label="Scale"
                    value={Math.round(
                      clamp(patternSettings.scale, 0.02, 50) * 100,
                    )}
                    minimum={2}
                    maximum={500}
                    suffix="%"
                    onChange={(value) => {
                      const scale = value / 100;

                      updatePatternSettings({
                        scale,
                        scaleX: scale,
                        scaleY: scale,
                      });
                    }}
                  />

                  <SliderField
                    label="Rotation"
                    value={Math.round(numberOr(patternSettings.rotation, 0))}
                    minimum={0}
                    maximum={360}
                    suffix="°"
                    onChange={(value) => {
                      updatePatternSettings({
                        rotation: value,
                      });
                    }}
                  />

                  <SliderField
                    label="Opacity"
                    value={Math.round(
                      clamp(patternSettings.opacity, 0, 1) * 100,
                    )}
                    minimum={0}
                    maximum={100}
                    suffix="%"
                    onChange={(value) => {
                      updatePatternSettings({
                        opacity: value / 100,
                      });
                    }}
                  />

                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Offset X
                      </span>

                      <input
                        type="number"
                        step="1"
                        value={numberOr(patternSettings.offsetX, 0)}
                        onChange={(event) => {
                          updatePatternSettings({
                            offsetX: Number(event.target.value) || 0,
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium text-muted">
                        Offset Y
                      </span>

                      <input
                        type="number"
                        step="1"
                        value={numberOr(patternSettings.offsetY, 0)}
                        onChange={(event) => {
                          updatePatternSettings({
                            offsetY: Number(event.target.value) || 0,
                          });
                        }}
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                      />
                    </label>
                  </div>

                  <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                    Smooth pattern
                    <input
                      type="checkbox"
                      checked={patternSettings.imageSmoothingEnabled !== false}
                      onChange={(event) => {
                        updatePatternSettings({
                          imageSmoothingEnabled: event.target.checked,
                        });
                      }}
                      className="h-5 w-5 accent-action"
                    />
                  </label>

                  <div className="rounded-md border border-line bg-subtle p-3">
                    <p className="text-xs font-semibold text-action">
                      Placement workflow
                    </p>

                    <p className="mt-1 text-[10px] leading-relaxed text-muted">
                      Choose a texture, then drag on the canvas to create the
                      pattern area. Hold Shift for a square or Alt to draw from
                      the centre.
                    </p>
                  </div>

                  <p className="text-[10px] leading-relaxed text-muted">
                    Supported formats: PNG, JPG, JPEG and WebP.
                  </p>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.ERASER && (
              <PanelSection title="Precision Eraser">
                <div className="space-y-5">
                  <SliderField
                    label="Eraser Size"
                    value={eraser.size}
                    minimum={eraser.minimumSize}
                    maximum={eraser.maximumSize}
                    suffix="px"
                    onChange={setEraserSize}
                  />

                  <div className="space-y-3">
                    <p className="text-xs font-medium text-muted">
                      Eraser Mode
                    </p>

                    <button
                      type="button"
                      onClick={() => {
                        setEraserMode("precision");
                      }}
                      aria-pressed={eraser.mode === "precision"}
                      className={[
                        "min-h-9 w-full rounded-md border",
                        "px-3 py-2 text-xs font-semibold",
                        "transition",

                        eraser.mode === "precision"
                          ? "border-line bg-action text-on-action"
                          : "border-line bg-surface text-muted",
                      ].join(" ")}
                    >
                      Precision Eraser
                    </button>

                    <p className="text-[10px] leading-relaxed text-muted">
                      Drag the eraser over vector strokes to remove affected
                      sections while preserving the remaining parts of the
                      drawing.
                    </p>

                    <p className="text-[10px] leading-relaxed text-muted">
                      Erasing is limited to the active, unlocked layer. Raster
                      images and stamp brushes are not supported.
                    </p>
                  </div>
                </div>
              </PanelSection>
            )}

            {activeTool === EDITOR_TOOLS.SELECT && (
              <PanelSection title="Selection">
                {selectedObjects.length > 0 ? (
                  <div className="space-y-4">
                    <div className="rounded-md border border-line bg-surface p-3">
                      <p className="text-sm font-semibold text-ink">
                        {selectedObjects.length} selected
                      </p>

                      <p className="mt-1 text-[10px] text-muted">
                        Drag to move. Use the handles to resize or rotate.
                      </p>
                    </div>

                    {selectedObjects.length === 1 && (
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="rounded-md bg-surface p-3">
                          <span className="block text-[11px] uppercase tracking-wide text-muted">
                            X
                          </span>

                          <strong>
                            {Math.round(numberOr(selectedObjects[0].x))}
                          </strong>
                        </div>

                        <div className="rounded-md bg-surface p-3">
                          <span className="block text-[11px] uppercase tracking-wide text-muted">
                            Y
                          </span>

                          <strong>
                            {Math.round(numberOr(selectedObjects[0].y))}
                          </strong>
                        </div>

                        <div className="rounded-md bg-surface p-3">
                          <span className="block text-[11px] uppercase tracking-wide text-muted">
                            Rotation
                          </span>

                          <strong>
                            {Math.round(numberOr(selectedObjects[0].rotation))}°
                          </strong>
                        </div>

                        <div className="rounded-md bg-surface p-3">
                          <span className="block text-[11px] uppercase tracking-wide text-muted">
                            Type
                          </span>

                          <strong className="capitalize">
                            {selectedObjects[0].type}
                          </strong>
                        </div>
                      </div>
                    )}

                    {selectedImageObject && (
                      <div className="space-y-5 rounded-md border border-line bg-surface p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">
                              {selectedImageObject.fileName ||
                                selectedImageObject.name ||
                                "Imported image"}
                            </p>

                            <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">
                              {Math.round(
                                numberOr(
                                  selectedImageObject.naturalWidth,
                                  selectedImageWidth,
                                ),
                              )}
                              ×
                              {Math.round(
                                numberOr(
                                  selectedImageObject.naturalHeight,
                                  selectedImageHeight,
                                ),
                              )}
                              px source
                            </p>
                          </div>

                          {selectedImageLocked && (
                            <span className="shrink-0 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-action">
                              Locked
                            </span>
                          )}
                        </div>

                        {selectedClothingEditable && (
                          <div className="rounded-md border border-line bg-subtle p-3">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-action">
                                  {selectedClothingTemplate.label} Design
                                </p>

                                <p className="mt-1 text-[10px] leading-relaxed text-muted">
                                  {selectedClothingTemplate.description ||
                                    "Edit each garment construction region independently."}
                                </p>
                              </div>

                              <span className="shrink-0 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-action">
                                {selectedClothingDualView
                                  ? "Front + Back"
                                  : "Editable"}
                              </span>
                            </div>

                            {selectedClothingDualView && (
                              <div className="mt-4 grid grid-cols-2 gap-2">
                                <div className="rounded-md border border-line bg-subtle p-2">
                                  <span className="block text-[11px] font-bold uppercase tracking-[0.15em] text-muted">
                                    Front View
                                  </span>

                                  <span className="mt-1 block text-xs font-semibold text-ink">
                                    {selectedClothingRegionsByView.front.length}{" "}
                                    editable regions
                                  </span>
                                </div>

                                <div className="rounded-md border border-line bg-subtle p-2">
                                  <span className="block text-[11px] font-bold uppercase tracking-[0.15em] text-muted">
                                    Back View
                                  </span>

                                  <span className="mt-1 block text-xs font-semibold text-ink">
                                    {selectedClothingRegionsByView.back.length}{" "}
                                    editable regions
                                  </span>
                                </div>
                              </div>
                            )}

                            {selectedClothingArtworkEditable && <button type="button" disabled={selectedImageLocked}
                              className="mb-3 flex w-full items-center justify-center gap-2 rounded-md border border-line px-3 py-2 text-sm font-semibold hover:bg-subtle"
                              onClick={() => handleEditorToolSelection(EDITOR_TOOLS.PATTERN_MASK)}>
                              <Scan size={16}/> Pattern Mask
                            </button>}
                            <ClothingMultiRegionColourPanel
                              key={selectedImageObject?.id || selectedClothingTemplate.id}
                              templateId={selectedClothingTemplate.id}
                              garmentObjectId={selectedImageObject?.id || ""}
                              regions={selectedClothingColourRegions}
                              disabled={selectedImageLocked}
                              onApply={handleMultiRegionClothingColourChange}
                              onApplyArtwork={handleMultiRegionArtworkApply}
                              onTransferArtwork={handleRegionArtworkTransfer}
                              onEditText={handleEditGarmentText}
                              onEditPattern={handleEditGarmentPattern}
                              onManageArtwork={handleManageGarmentArtwork}
                              artwork={selectedClothingArtwork}
                              artworkLayers={selectedClothingArtworkLayers}
                            />

                            {selectedClothingDualView && (
                              <div className="mt-3 grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={
                                    selectedImageLocked ||
                                    selectedClothingRegionsByView.front
                                      .length === 0
                                  }
                                  onClick={() => {
                                    handleApplyPrimaryToSelectedClothingView(
                                      "front",
                                    );
                                  }}
                                  className="min-h-9 rounded-md border border-line bg-subtle px-2 py-2 text-[10px] font-semibold text-action transition hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Primary → Front
                                </button>

                                <button
                                  type="button"
                                  disabled={
                                    selectedImageLocked ||
                                    selectedClothingRegionsByView.back
                                      .length === 0
                                  }
                                  onClick={() => {
                                    handleApplyPrimaryToSelectedClothingView(
                                      "back",
                                    );
                                  }}
                                  className="min-h-9 rounded-md border border-line bg-subtle px-2 py-2 text-[10px] font-semibold text-action transition hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Primary → Back
                                </button>

                                <button
                                  type="button"
                                  disabled={
                                    selectedImageLocked ||
                                    selectedClothingPairedRegionCount === 0
                                  }
                                  onClick={() => {
                                    handleCopySelectedClothingView(
                                      "front",
                                      "back",
                                    );
                                  }}
                                  className="min-h-9 rounded-md border border-line bg-surface px-2 py-2 text-[10px] font-semibold text-muted transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Copy Front → Back
                                </button>

                                <button
                                  type="button"
                                  disabled={
                                    selectedImageLocked ||
                                    selectedClothingPairedRegionCount === 0
                                  }
                                  onClick={() => {
                                    handleCopySelectedClothingView(
                                      "back",
                                      "front",
                                    );
                                  }}
                                  className="min-h-9 rounded-md border border-line bg-surface px-2 py-2 text-[10px] font-semibold text-muted transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Copy Back → Front
                                </button>
                              </div>
                            )}

                            {["front", "back", "other"].map((view) => {
                              const viewRegions =
                                selectedClothingRegionsByView[view] || [];

                              if (viewRegions.length === 0) {
                                return null;
                              }

                              return (
                                <div
                                  key={view}
                                  className="mt-4 rounded-md border border-line bg-subtle p-3"
                                >
                                  <div className="mb-3 flex items-center justify-between gap-3">
                                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">
                                      {CLOTHING_VIEW_LABELS[view] || "Other"}{" "}
                                      Regions
                                    </p>

                                    <span className="rounded-md border border-line bg-surface px-2 py-1 text-[11px] font-bold text-muted">
                                      {viewRegions.length}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2">
                                    {viewRegions.map((region) => {
                                      const regionColour =
                                        selectedClothingColours[region.id] ||
                                        "#ffffff";

                                      return (
                                        <label
                                          key={region.id}
                                          className="block rounded-md border border-line bg-subtle p-2"
                                        >
                                          <span className="mb-2 block min-h-[24px] text-[10px] font-semibold leading-tight text-muted">
                                            {region.label}
                                          </span>

                                          <div className="flex items-center gap-2">
                                            <input
                                              type="color"
                                              value={regionColour}
                                              disabled={selectedImageLocked}
                                              onChange={(event) => {
                                                handleSelectedClothingColourChange(
                                                  region.id,
                                                  event.target.value,
                                                );
                                              }}
                                              className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-line bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-50"
                                            />

                                            <span className="min-w-0 truncate font-mono text-[11px] uppercase text-muted">
                                              {regionColour}
                                            </span>
                                          </div>

                                          {region.group && (
                                            <span className="mt-2 block truncate text-[11px] font-semibold uppercase tracking-wide text-muted">
                                              {getClothingGroupLabel(
                                                region.group,
                                              )}
                                            </span>
                                          )}
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}

                            {selectedClothingRegionGroups.length > 0 && (
                              <div className="mt-4">
                                <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-muted">
                                  Match Construction Parts
                                </p>

                                <div className="grid grid-cols-2 gap-2">
                                  {selectedClothingRegionGroups.map((group) => (
                                    <button
                                      key={group.id}
                                      type="button"
                                      disabled={selectedImageLocked}
                                      onClick={() => {
                                        handleMatchSelectedClothingGroup(
                                          group.id,
                                        );
                                      }}
                                      className="min-h-9 rounded-md border border-line bg-surface px-2 py-2 text-[10px] font-semibold text-muted transition hover:border-line hover:bg-subtle hover:text-action disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      Match {group.label}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={selectedImageLocked}
                              onClick={handleResetSelectedClothingColours}
                              className="mt-4 min-h-9 w-full rounded-md border border-line bg-surface px-3 py-2 text-[10px] font-semibold text-muted transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Reset All Garment Colours
                            </button>

                            {selectedClothingArtworkEditable && (
                              <div className="mt-5 rounded-md border border-line bg-subtle p-3">
                                <div className="flex items-start justify-between gap-3">
                                  <div>
                                    <p className="text-xs font-semibold text-action">
                                      Region Artwork
                                    </p>

                                    <p className="mt-1 text-[11px] leading-relaxed text-muted">
                                      Add a logo, graphic or repeating fabric
                                      pattern. Artwork is clipped to the
                                      selected garment construction region.
                                    </p>
                                  </div>

                                  <span className="shrink-0 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-action">
                                    Clipped
                                  </span>
                                </div>

                                <label className="mt-4 block">
                                  <span className="mb-2 block text-[10px] font-semibold uppercase tracking-wide text-muted">
                                    Artwork Region
                                  </span>

                                  <select
                                    value={selectedClothingArtworkRegionId}
                                    disabled={
                                      selectedImageLocked ||
                                      selectedClothingArtworkRegions.length ===
                                        0
                                    }
                                    onChange={(event) => {
                                      setClothingArtworkRegionId(
                                        event.target.value,
                                      );
                                    }}
                                    className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    {selectedClothingArtworkRegions.map(
                                      (region) => (
                                        <option
                                          key={region.id}
                                          value={region.id}
                                        >
                                          {CLOTHING_VIEW_LABELS[
                                            getClothingRegionView(region)
                                          ] || "Other"}{" "}
                                          — {region.label}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </label>

                                {selectedClothingArtworkRegion && (
                                  <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-line bg-subtle p-2.5">
                                    <div className="min-w-0">
                                      <span className="block truncate text-[10px] font-semibold text-ink">
                                        {selectedClothingArtworkRegion.label}
                                      </span>

                                      <span className="mt-0.5 block text-[11px] font-bold uppercase tracking-wide text-muted">
                                        {getClothingGroupLabel(
                                          selectedClothingArtworkRegion.group,
                                        )}
                                      </span>
                                    </div>

                                    <span
                                      className={[
                                        "shrink-0 rounded-md border px-2 py-1 text-[11px] font-bold uppercase tracking-wide",
                                        selectedClothingArtworkEntry
                                          ? "border-line bg-subtle text-action"
                                          : "border-line bg-surface text-muted",
                                      ].join(" ")}
                                    >
                                      {selectedClothingArtworkEntry
                                        ? CLOTHING_ARTWORK_TYPE_LABELS[
                                            selectedClothingArtworkEntry.type
                                          ] || "Artwork"
                                        : "Empty"}
                                    </span>
                                  </div>
                                )}

                                <div className="mt-3 grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    disabled={
                                      selectedImageLocked ||
                                      clothingArtworkImporting ||
                                      !selectedClothingArtworkRegionId
                                    }
                                    onClick={() => {
                                      handleChooseClothingArtwork(
                                        CLOTHING_ARTWORK_TYPES.IMAGE,
                                      );
                                    }}
                                    className="min-h-9 rounded-md bg-action px-3 py-2 text-xs font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
                                  >
                                    {clothingArtworkImporting
                                      ? "Loading…"
                                      : selectedClothingArtworkEntry?.type ===
                                          CLOTHING_ARTWORK_TYPES.IMAGE
                                        ? "Replace Graphic"
                                        : "Add Graphic"}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={
                                      selectedImageLocked ||
                                      clothingArtworkImporting ||
                                      !selectedClothingArtworkRegionId
                                    }
                                    onClick={() => {
                                      handleChooseClothingArtwork(
                                        CLOTHING_ARTWORK_TYPES.PATTERN,
                                      );
                                    }}
                                    className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-bold text-action transition hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    {clothingArtworkImporting
                                      ? "Loading…"
                                      : selectedClothingArtworkEntry?.type ===
                                          CLOTHING_ARTWORK_TYPES.PATTERN
                                        ? "Replace Pattern"
                                        : "Add Pattern"}
                                  </button>
                                </div>

                                {selectedClothingArtworkEntry && (
                                  <div className="mt-4 space-y-4">
                                    <div className="overflow-hidden rounded-md border border-line bg-surface p-2">
                                      <div className="flex h-28 items-center justify-center overflow-hidden rounded-md bg-subtle">
                                        <img
                                          src={
                                            selectedClothingArtworkEntry.source
                                          }
                                          alt={`${selectedClothingArtworkRegion?.label || "Garment"} artwork`}
                                          className="h-full w-full object-contain"
                                          draggable={false}
                                        />
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        type="button"
                                        aria-pressed={
                                          selectedClothingArtworkEntry.type ===
                                          CLOTHING_ARTWORK_TYPES.IMAGE
                                        }
                                        disabled={selectedImageLocked}
                                        onClick={() => {
                                          handleSelectedClothingArtworkSettingChange(
                                            "type",
                                            CLOTHING_ARTWORK_TYPES.IMAGE,
                                          );
                                        }}
                                        className={[
                                          "min-h-9 rounded-md border px-2 py-2 text-[10px] font-semibold transition",
                                          selectedClothingArtworkEntry.type ===
                                          CLOTHING_ARTWORK_TYPES.IMAGE
                                            ? "border-line bg-subtle text-action"
                                            : "border-line bg-surface text-muted hover:border-line",
                                        ].join(" ")}
                                      >
                                        Single Graphic
                                      </button>

                                      <button
                                        type="button"
                                        aria-pressed={
                                          selectedClothingArtworkEntry.type ===
                                          CLOTHING_ARTWORK_TYPES.PATTERN
                                        }
                                        disabled={selectedImageLocked}
                                        onClick={() => {
                                          handleSelectedClothingArtworkSettingChange(
                                            "type",
                                            CLOTHING_ARTWORK_TYPES.PATTERN,
                                          );
                                        }}
                                        className={[
                                          "min-h-9 rounded-md border px-2 py-2 text-[10px] font-semibold transition",
                                          selectedClothingArtworkEntry.type ===
                                          CLOTHING_ARTWORK_TYPES.PATTERN
                                            ? "border-line bg-subtle text-action"
                                            : "border-line bg-surface text-muted hover:border-line",
                                        ].join(" ")}
                                      >
                                        Repeat Pattern
                                      </button>
                                    </div>

                                    <label className="block">
                                      <span className="mb-2 block text-[10px] font-semibold text-muted">
                                        Fit inside region
                                      </span>

                                      <select
                                        value={
                                          selectedClothingArtworkEntry.fit ||
                                          "contain"
                                        }
                                        disabled={selectedImageLocked}
                                        onChange={(event) => {
                                          handleSelectedClothingArtworkSettingChange(
                                            "fit",
                                            event.target.value,
                                          );
                                        }}
                                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        {CLOTHING_ARTWORK_FIT_OPTIONS.map(
                                          (option) => (
                                            <option
                                              key={option.value}
                                              value={option.value}
                                            >
                                              {option.label}
                                            </option>
                                          ),
                                        )}
                                      </select>
                                    </label>

                                    <SliderField
                                      label={
                                        selectedClothingArtworkEntry.type ===
                                        CLOTHING_ARTWORK_TYPES.PATTERN
                                          ? "Pattern Scale"
                                          : "Graphic Scale"
                                      }
                                      value={Math.round(
                                        clamp(
                                          selectedClothingArtworkEntry.scale,
                                          0.05,
                                          12,
                                        ) * 100,
                                      )}
                                      minimum={5}
                                      maximum={600}
                                      suffix="%"
                                      disabled={selectedImageLocked}
                                      onStart={() => {
                                        beginHistoryTransaction(
                                          "Scale garment artwork",
                                        );
                                      }}
                                      onEnd={() => {
                                        commitHistoryTransaction();
                                      }}
                                      onChange={(value) => {
                                        handleSelectedClothingArtworkSettingChange(
                                          "scale",
                                          value / 100,
                                        );
                                      }}
                                    />

                                    <SliderField
                                      label="Rotation"
                                      value={Math.round(
                                        numberOr(
                                          selectedClothingArtworkEntry.rotation,
                                          0,
                                        ),
                                      )}
                                      minimum={-180}
                                      maximum={180}
                                      suffix="°"
                                      disabled={selectedImageLocked}
                                      onStart={() => {
                                        beginHistoryTransaction(
                                          "Rotate garment artwork",
                                        );
                                      }}
                                      onEnd={() => {
                                        commitHistoryTransaction();
                                      }}
                                      onChange={(value) => {
                                        handleSelectedClothingArtworkSettingChange(
                                          "rotation",
                                          value,
                                        );
                                      }}
                                    />

                                    <SliderField
                                      label="Opacity"
                                      value={Math.round(
                                        clamp(
                                          selectedClothingArtworkEntry.opacity,
                                          0,
                                          1,
                                        ) * 100,
                                      )}
                                      minimum={0}
                                      maximum={100}
                                      suffix="%"
                                      disabled={selectedImageLocked}
                                      onStart={() => {
                                        beginHistoryTransaction(
                                          "Change garment artwork opacity",
                                        );
                                      }}
                                      onEnd={() => {
                                        commitHistoryTransaction();
                                      }}
                                      onChange={(value) => {
                                        handleSelectedClothingArtworkSettingChange(
                                          "opacity",
                                          value / 100,
                                        );
                                      }}
                                    />

                                    <div className="grid grid-cols-2 gap-3">
                                      <label className="block">
                                        <span className="mb-2 block text-[10px] font-semibold text-muted">
                                          Position X
                                        </span>

                                        <input
                                          type="number"
                                          step="1"
                                          min="-2000"
                                          max="2000"
                                          value={Math.round(
                                            numberOr(
                                              selectedClothingArtworkEntry.offsetX,
                                              0,
                                            ),
                                          )}
                                          disabled={selectedImageLocked}
                                          onChange={(event) => {
                                            handleSelectedClothingArtworkSettingChange(
                                              "offsetX",
                                              Number(event.target.value) || 0,
                                            );
                                          }}
                                          className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                                        />
                                      </label>

                                      <label className="block">
                                        <span className="mb-2 block text-[10px] font-semibold text-muted">
                                          Position Y
                                        </span>

                                        <input
                                          type="number"
                                          step="1"
                                          min="-2000"
                                          max="2000"
                                          value={Math.round(
                                            numberOr(
                                              selectedClothingArtworkEntry.offsetY,
                                              0,
                                            ),
                                          )}
                                          disabled={selectedImageLocked}
                                          onChange={(event) => {
                                            handleSelectedClothingArtworkSettingChange(
                                              "offsetY",
                                              Number(event.target.value) || 0,
                                            );
                                          }}
                                          className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                                        />
                                      </label>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2">
                                      <button
                                        type="button"
                                        disabled={selectedImageLocked}
                                        onClick={
                                          handleResetSelectedClothingArtworkTransform
                                        }
                                        className="min-h-9 rounded-md border border-line bg-surface px-2 py-2 text-[10px] font-semibold text-muted transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                      >
                                        Reset Placement
                                      </button>

                                      <button
                                        type="button"
                                        disabled={
                                          selectedImageLocked ||
                                          !selectedClothingArtworkPairedRegionId
                                        }
                                        onClick={
                                          handleCopySelectedClothingArtworkToPairedRegion
                                        }
                                        className="min-h-9 rounded-md border border-line bg-subtle px-2 py-2 text-[10px] font-semibold text-action transition hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                      >
                                        Copy to Paired Side
                                      </button>
                                    </div>

                                    <button
                                      type="button"
                                      disabled={selectedImageLocked}
                                      onClick={
                                        handleRemoveSelectedClothingArtwork
                                      }
                                      className="min-h-9 w-full rounded-md border border-line bg-subtle px-3 py-2 text-[10px] font-semibold text-action transition hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      Remove Artwork From Region
                                    </button>
                                  </div>
                                )}

                                {!selectedClothingArtworkEntry && (
                                  <p className="mt-3 rounded-md border border-line bg-subtle p-2.5 text-[11px] leading-relaxed text-muted">
                                    This region has no artwork yet. Add a
                                    graphic for logos/prints, or add a pattern
                                    for repeating fabric-style artwork.
                                  </p>
                                )}
                              </div>
                            )}

                            <p className="mt-3 text-[11px] leading-relaxed text-muted">
                              Front and back stay inside one movable image
                              object. Colour and region-artwork changes
                              regenerate the SVG only, so the garment keeps its
                              position, size, rotation, layer, cloud save state
                              and export behaviour.
                            </p>
                          </div>
                        )}

                        <label className="block">
                          <span className="mb-2 block text-xs font-medium text-muted">
                            Image fit
                          </span>

                          <select
                            value={selectedImageFit}
                            disabled={selectedImageLocked}
                            onChange={(event) => {
                              handleSelectedImageFitChange(event.target.value);
                            }}
                            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {IMAGE_FIT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <SliderField
                          label="Opacity"
                          value={selectedImageOpacity}
                          minimum={0}
                          maximum={100}
                          suffix="%"
                          disabled={selectedImageLocked}
                          onStart={() => {
                            beginHistoryTransaction("Change image opacity");
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            const opacity = value / 100;

                            updateSelectedImage(
                              {
                                opacity,

                                style: {
                                  opacity,
                                },
                              },
                              "Change image opacity",
                            );
                          }}
                        />

                        <SliderField
                          label="Corner radius"
                          value={Math.round(selectedImageCornerRadius)}
                          minimum={0}
                          maximum={Math.max(
                            0,
                            Math.round(
                              Math.min(
                                selectedImageWidth,
                                selectedImageHeight,
                              ) / 2,
                            ),
                          )}
                          suffix="px"
                          disabled={selectedImageLocked}
                          onStart={() => {
                            beginHistoryTransaction(
                              "Change image corner radius",
                            );
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            updateSelectedImage(
                              {
                                cornerRadius: value,

                                style: {
                                  cornerRadius: value,
                                },
                              },
                              "Change image corner radius",
                            );
                          }}
                        />

                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Width
                            </span>

                            <input
                              type="number"
                              min="1"
                              max="100000"
                              step="1"
                              value={Math.round(selectedImageWidth)}
                              disabled={selectedImageLocked}
                              onChange={(event) => {
                                handleSelectedImageDimensionChange(
                                  "width",
                                  Number(event.target.value),
                                );
                              }}
                              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>

                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Height
                            </span>

                            <input
                              type="number"
                              min="1"
                              max="100000"
                              step="1"
                              value={Math.round(selectedImageHeight)}
                              disabled={selectedImageLocked}
                              onChange={(event) => {
                                handleSelectedImageDimensionChange(
                                  "height",
                                  Number(event.target.value),
                                );
                              }}
                              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>
                        </div>

                        <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                          Smooth image
                          <input
                            type="checkbox"
                            checked={selectedImageSmoothing}
                            disabled={selectedImageLocked}
                            onChange={(event) => {
                              const enabled = event.target.checked;

                              updateSelectedImage(
                                {
                                  imageSmoothingEnabled: enabled,

                                  style: {
                                    imageSmoothingEnabled: enabled,
                                  },
                                },
                                "Change image smoothing",
                              );
                            }}
                            className="h-5 w-5 accent-action disabled:cursor-not-allowed"
                          />
                        </label>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={selectedImageLocked || imageImporting}
                            onClick={() => {
                              handleChooseImage(
                                "replace",
                                selectedImageObject.id,
                              );
                            }}
                            className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Replace
                          </button>

                          <button
                            type="button"
                            disabled={selectedImageLocked}
                            onClick={handleResetSelectedImageSize}
                            className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Original Size
                          </button>

                          <button
                            type="button"
                            disabled={selectedImageLocked}
                            onClick={handleFitSelectedImageToDocument}
                            className="col-span-2 min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Fit to Document
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedPatternMaskShape && (
                      <div className="space-y-5 rounded-md border border-line bg-surface p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">
                              {selectedPatternMaskShape.name ||
                                "Selected shape"}
                            </p>

                            <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">
                              Shape pattern mask
                            </p>
                          </div>

                          <span
                            className={[
                              "shrink-0 rounded-md border px-2 py-1 text-[11px] font-bold uppercase tracking-wide",
                              selectedPatternMaskLocked
                                ? "border-line bg-subtle text-action"
                                : selectedPatternMaskActive
                                  ? "border-line bg-subtle text-action"
                                  : "border-line bg-surface text-muted",
                            ].join(" ")}
                          >
                            {selectedPatternMaskLocked
                              ? "Locked"
                              : selectedPatternMaskActive
                                ? "Active"
                                : "No Pattern"}
                          </span>
                        </div>

                        {!selectedPatternMaskActive ? (
                          <button
                            type="button"
                            disabled={
                              selectedPatternMaskLocked || patternImporting
                            }
                            onClick={() => {
                              handleChoosePattern("mask-selection", null, [
                                selectedPatternMaskShape.id,
                              ]);
                            }}
                            className="min-h-9 w-full rounded-md bg-action px-3 py-2 text-xs font-bold text-on-action hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
                          >
                            Apply Fabric Texture
                          </button>
                        ) : (
                          <>
                            <label className="block">
                              <span className="mb-2 block text-xs font-medium text-muted">
                                Repeat mode
                              </span>

                              <select
                                value={selectedPatternMaskRepeat}
                                disabled={selectedPatternMaskLocked}
                                onChange={(event) => {
                                  const repeat = event.target.value;

                                  updateSelectedPatternMask(
                                    {
                                      repeat,
                                      repeatMode: repeat,
                                      patternRepeat: repeat,

                                      style: {
                                        repeat,
                                        repeatMode: repeat,
                                        patternRepeat: repeat,
                                      },
                                    },
                                    "Change shape pattern repeat",
                                  );
                                }}
                                className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {PATTERN_REPEAT_OPTIONS.map((option) => (
                                  <option
                                    key={option.value}
                                    value={option.value}
                                  >
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <SliderField
                              label="Opacity"
                              value={selectedPatternMaskOpacity}
                              minimum={0}
                              maximum={100}
                              suffix="%"
                              disabled={selectedPatternMaskLocked}
                              onStart={() => {
                                beginHistoryTransaction(
                                  "Change shape pattern opacity",
                                );
                              }}
                              onEnd={() => {
                                commitHistoryTransaction();
                              }}
                              onChange={(value) => {
                                const opacity = value / 100;

                                updateSelectedPatternMask(
                                  {
                                    patternOpacity: opacity,
                                    fillOpacity: opacity,

                                    style: {
                                      patternOpacity: opacity,
                                      fillOpacity: opacity,
                                    },
                                  },
                                  "Change shape pattern opacity",
                                );
                              }}
                            />

                            <SliderField
                              label="Scale X"
                              value={Math.round(
                                selectedPatternMaskScaleX * 100,
                              )}
                              minimum={2}
                              maximum={500}
                              suffix="%"
                              disabled={selectedPatternMaskLocked}
                              onChange={(value) => {
                                const scaleX = value / 100;

                                updateSelectedPatternMask(
                                  {
                                    patternScaleX: scaleX,

                                    style: {
                                      patternScaleX: scaleX,
                                    },
                                  },
                                  "Change shape pattern scale",
                                );
                              }}
                            />

                            <SliderField
                              label="Scale Y"
                              value={Math.round(
                                selectedPatternMaskScaleY * 100,
                              )}
                              minimum={2}
                              maximum={500}
                              suffix="%"
                              disabled={selectedPatternMaskLocked}
                              onChange={(value) => {
                                const scaleY = value / 100;

                                updateSelectedPatternMask(
                                  {
                                    patternScaleY: scaleY,

                                    style: {
                                      patternScaleY: scaleY,
                                    },
                                  },
                                  "Change shape pattern scale",
                                );
                              }}
                            />

                            <SliderField
                              label="Rotation"
                              value={selectedPatternMaskRotation}
                              minimum={0}
                              maximum={360}
                              suffix="°"
                              disabled={selectedPatternMaskLocked}
                              onChange={(value) => {
                                updateSelectedPatternMask(
                                  {
                                    patternRotation: value,

                                    style: {
                                      patternRotation: value,
                                    },
                                  },
                                  "Rotate shape pattern",
                                );
                              }}
                            />

                            <div className="grid grid-cols-2 gap-3">
                              <label className="block">
                                <span className="mb-2 block text-xs font-medium text-muted">
                                  Offset X
                                </span>

                                <input
                                  type="number"
                                  step="1"
                                  value={selectedPatternMaskOffsetX}
                                  disabled={selectedPatternMaskLocked}
                                  onChange={(event) => {
                                    const value =
                                      Number(event.target.value) || 0;

                                    updateSelectedPatternMask(
                                      {
                                        patternOffsetX: value,

                                        style: {
                                          patternOffsetX: value,
                                        },
                                      },
                                      "Move shape pattern",
                                    );
                                  }}
                                  className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                                />
                              </label>

                              <label className="block">
                                <span className="mb-2 block text-xs font-medium text-muted">
                                  Offset Y
                                </span>

                                <input
                                  type="number"
                                  step="1"
                                  value={selectedPatternMaskOffsetY}
                                  disabled={selectedPatternMaskLocked}
                                  onChange={(event) => {
                                    const value =
                                      Number(event.target.value) || 0;

                                    updateSelectedPatternMask(
                                      {
                                        patternOffsetY: value,

                                        style: {
                                          patternOffsetY: value,
                                        },
                                      },
                                      "Move shape pattern",
                                    );
                                  }}
                                  className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                                />
                              </label>
                            </div>

                            <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                              Smooth fabric
                              <input
                                type="checkbox"
                                checked={selectedPatternMaskSmoothing}
                                disabled={selectedPatternMaskLocked}
                                onChange={(event) => {
                                  const enabled = event.target.checked;

                                  updateSelectedPatternMask(
                                    {
                                      imageSmoothingEnabled: enabled,

                                      style: {
                                        imageSmoothingEnabled: enabled,
                                      },
                                    },
                                    "Change shape pattern smoothing",
                                  );
                                }}
                                className="h-5 w-5 accent-action disabled:cursor-not-allowed"
                              />
                            </label>

                            <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                              Transparent background
                              <input
                                type="checkbox"
                                checked={
                                  selectedPatternMaskBackground ===
                                  "transparent"
                                }
                                disabled={selectedPatternMaskLocked}
                                onChange={(event) => {
                                  const background = event.target.checked
                                    ? "transparent"
                                    : "#ffffff";

                                  updateSelectedPatternMask(
                                    {
                                      patternBackground: background,

                                      style: {
                                        patternBackground: background,
                                      },
                                    },
                                    "Change shape pattern background",
                                  );
                                }}
                                className="h-5 w-5 accent-action disabled:cursor-not-allowed"
                              />
                            </label>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={
                                  selectedPatternMaskLocked || patternImporting
                                }
                                onClick={() => {
                                  handleChoosePattern("mask-selection", null, [
                                    selectedPatternMaskShape.id,
                                  ]);
                                }}
                                className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Replace Fabric
                              </button>

                              <button
                                type="button"
                                disabled={selectedPatternMaskLocked}
                                onClick={() => {
                                  const removedIds =
                                    removePatternMasksFromObjects([
                                      selectedPatternMaskShape.id,
                                    ]);

                                  if (removedIds.length > 0) {
                                    showToast("Pattern removed from shape.");
                                  }
                                }}
                                className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                Remove Pattern
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {selectedPatternObject && (
                      <div className="space-y-5 rounded-md border border-line bg-surface p-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-ink">
                              {selectedPatternObject.fileName ||
                                selectedPatternObject.name ||
                                "Imported pattern"}
                            </p>

                            <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">
                              Pattern texture
                            </p>
                          </div>

                          {selectedPatternLocked && (
                            <span className="shrink-0 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-action">
                              Locked
                            </span>
                          )}
                        </div>

                        <label className="block">
                          <span className="mb-2 block text-xs font-medium text-muted">
                            Repeat mode
                          </span>

                          <select
                            value={selectedPatternRepeat}
                            disabled={selectedPatternLocked}
                            onChange={(event) => {
                              handleSelectedPatternRepeatChange(
                                event.target.value,
                              );
                            }}
                            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {PATTERN_REPEAT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <SliderField
                          label="Opacity"
                          value={selectedPatternOpacity}
                          minimum={0}
                          maximum={100}
                          suffix="%"
                          disabled={selectedPatternLocked}
                          onStart={() => {
                            beginHistoryTransaction("Change pattern opacity");
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            const opacity = value / 100;

                            updateSelectedPattern(
                              {
                                opacity,

                                patternOpacity: opacity,

                                style: {
                                  opacity,

                                  patternOpacity: opacity,
                                },
                              },
                              "Change pattern opacity",
                            );
                          }}
                        />

                        <SliderField
                          label="Scale X"
                          value={Math.round(selectedPatternScaleX * 100)}
                          minimum={2}
                          maximum={500}
                          suffix="%"
                          disabled={selectedPatternLocked}
                          onStart={() => {
                            beginHistoryTransaction("Change pattern scale");
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            const scaleX = value / 100;

                            updateSelectedPattern(
                              {
                                patternScaleX: scaleX,

                                tileWidth:
                                  numberOr(
                                    selectedPatternObject.naturalWidth,
                                    128,
                                  ) * scaleX,

                                style: {
                                  patternScaleX: scaleX,

                                  tileWidth:
                                    numberOr(
                                      selectedPatternObject.naturalWidth,
                                      128,
                                    ) * scaleX,
                                },
                              },
                              "Change pattern scale",
                            );
                          }}
                        />

                        <SliderField
                          label="Scale Y"
                          value={Math.round(selectedPatternScaleY * 100)}
                          minimum={2}
                          maximum={500}
                          suffix="%"
                          disabled={selectedPatternLocked}
                          onStart={() => {
                            beginHistoryTransaction("Change pattern scale");
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            const scaleY = value / 100;

                            updateSelectedPattern(
                              {
                                patternScaleY: scaleY,

                                tileHeight:
                                  numberOr(
                                    selectedPatternObject.naturalHeight,
                                    128,
                                  ) * scaleY,

                                style: {
                                  patternScaleY: scaleY,

                                  tileHeight:
                                    numberOr(
                                      selectedPatternObject.naturalHeight,
                                      128,
                                    ) * scaleY,
                                },
                              },
                              "Change pattern scale",
                            );
                          }}
                        />

                        <SliderField
                          label="Pattern rotation"
                          value={selectedPatternRotation}
                          minimum={0}
                          maximum={360}
                          suffix="°"
                          disabled={selectedPatternLocked}
                          onStart={() => {
                            beginHistoryTransaction("Rotate pattern");
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            updateSelectedPattern(
                              {
                                patternRotation: value,

                                style: {
                                  patternRotation: value,
                                },
                              },
                              "Rotate pattern",
                            );
                          }}
                        />

                        <SliderField
                          label="Corner radius"
                          value={Math.round(selectedPatternCornerRadius)}
                          minimum={0}
                          maximum={Math.max(
                            0,
                            Math.round(
                              Math.min(
                                selectedPatternWidth,
                                selectedPatternHeight,
                              ) / 2,
                            ),
                          )}
                          suffix="px"
                          disabled={selectedPatternLocked}
                          onStart={() => {
                            beginHistoryTransaction(
                              "Change pattern corner radius",
                            );
                          }}
                          onEnd={() => {
                            commitHistoryTransaction();
                          }}
                          onChange={(value) => {
                            updateSelectedPattern(
                              {
                                cornerRadius: value,

                                style: {
                                  cornerRadius: value,
                                },
                              },
                              "Change pattern corner radius",
                            );
                          }}
                        />

                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Width
                            </span>

                            <input
                              type="number"
                              min="1"
                              max="100000"
                              step="1"
                              value={Math.round(selectedPatternWidth)}
                              disabled={selectedPatternLocked}
                              onChange={(event) => {
                                handleSelectedPatternDimensionChange(
                                  "width",
                                  Number(event.target.value),
                                );
                              }}
                              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>

                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Height
                            </span>

                            <input
                              type="number"
                              min="1"
                              max="100000"
                              step="1"
                              value={Math.round(selectedPatternHeight)}
                              disabled={selectedPatternLocked}
                              onChange={(event) => {
                                handleSelectedPatternDimensionChange(
                                  "height",
                                  Number(event.target.value),
                                );
                              }}
                              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Offset X
                            </span>

                            <input
                              type="number"
                              step="1"
                              value={selectedPatternOffsetX}
                              disabled={selectedPatternLocked}
                              onChange={(event) => {
                                const value = Number(event.target.value) || 0;

                                updateSelectedPattern(
                                  {
                                    patternOffsetX: value,

                                    style: {
                                      patternOffsetX: value,
                                    },
                                  },
                                  "Move pattern texture",
                                );
                              }}
                              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>

                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Offset Y
                            </span>

                            <input
                              type="number"
                              step="1"
                              value={selectedPatternOffsetY}
                              disabled={selectedPatternLocked}
                              onChange={(event) => {
                                const value = Number(event.target.value) || 0;

                                updateSelectedPattern(
                                  {
                                    patternOffsetY: value,

                                    style: {
                                      patternOffsetY: value,
                                    },
                                  },
                                  "Move pattern texture",
                                );
                              }}
                              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>
                        </div>

                        <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                          Smooth pattern
                          <input
                            type="checkbox"
                            checked={selectedPatternSmoothing}
                            disabled={selectedPatternLocked}
                            onChange={(event) => {
                              const enabled = event.target.checked;

                              updateSelectedPattern(
                                {
                                  imageSmoothingEnabled: enabled,

                                  style: {
                                    imageSmoothingEnabled: enabled,
                                  },
                                },
                                "Change pattern smoothing",
                              );
                            }}
                            className="h-5 w-5 accent-action disabled:cursor-not-allowed"
                          />
                        </label>

                        <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
                          Transparent background
                          <input
                            type="checkbox"
                            checked={
                              selectedPatternBackground === "transparent"
                            }
                            disabled={selectedPatternLocked}
                            onChange={(event) => {
                              const background = event.target.checked
                                ? "transparent"
                                : "#ffffff";

                              updateSelectedPattern(
                                {
                                  background,

                                  style: {
                                    background,
                                  },
                                },
                                "Change pattern background",
                              );
                            }}
                            className="h-5 w-5 accent-action disabled:cursor-not-allowed"
                          />
                        </label>

                        {selectedPatternBackground !== "transparent" && (
                          <label className="block">
                            <span className="mb-2 block text-xs font-medium text-muted">
                              Background colour
                            </span>

                            <input
                              type="color"
                              value={
                                /^#[0-9a-f]{6}$/i.test(
                                  selectedPatternBackground,
                                )
                                  ? selectedPatternBackground
                                  : "#ffffff"
                              }
                              disabled={selectedPatternLocked}
                              onChange={(event) => {
                                const background = event.target.value;

                                updateSelectedPattern(
                                  {
                                    background,

                                    style: {
                                      background,
                                    },
                                  },
                                  "Change pattern background",
                                );
                              }}
                              className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </label>
                        )}

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={selectedPatternLocked || patternImporting}
                            onClick={() => {
                              handleChoosePattern(
                                "replace",
                                selectedPatternObject.id,
                              );
                            }}
                            className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Replace Texture
                          </button>

                          <button
                            type="button"
                            disabled={selectedPatternLocked}
                            onClick={handleFitSelectedPatternToDocument}
                            className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Fit to Document
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          duplicateObjects(selectedObjectIds);
                        }}
                        className="min-h-9 rounded-md bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:bg-subtle"
                      >
                        Duplicate
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          deleteObjects(selectedObjectIds);
                        }}
                        className="min-h-9 rounded-md bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-surface"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs leading-relaxed text-muted">
                    Click an object or drag a selection rectangle across several
                    objects.
                  </p>
                )}
              </PanelSection>
            )}

            <PanelSection
              title="Symmetry"
              action={
                <button
                  type="button"
                  onClick={handleToggleSymmetry}
                  aria-pressed={Boolean(symmetry.enabled)}
                  className={[
                    "rounded-md border px-3 py-1 text-[10px] font-bold uppercase tracking-wide transition",
                    symmetry.enabled
                      ? "border-line bg-action text-on-action"
                      : "border-line bg-surface text-muted hover:border-line hover:text-ink",
                  ].join(" ")}
                >
                  {symmetry.enabled ? "On" : "Off"}
                </button>
              }
            >
              {symmetry.enabled && <div className="space-y-4">
                <div>
                  <span className="mb-2 block text-xs font-medium text-muted">
                    Mirror mode
                  </span>

                  <div className="grid grid-cols-3 gap-2">
                    {SYMMETRY_MODE_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          handleSetSymmetryMode(option.value);
                        }}
                        aria-pressed={symmetry.mode === option.value}
                        className={[
                          "min-h-9 rounded-md border px-2 py-2 text-[10px] font-bold uppercase tracking-wide transition",
                          symmetry.mode === option.value
                            ? "border-line bg-subtle text-action"
                            : "border-line bg-surface text-muted hover:border-line hover:text-ink",
                        ].join(" ")}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(symmetry.mode === "vertical" ||
                  symmetry.mode === "four-way") && (
                  <SliderField
                    label="Vertical axis"
                    value={Math.round(
                      clamp(symmetry.axisX, 0, documentData.width),
                    )}
                    minimum={0}
                    maximum={Math.max(1, numberOr(documentData.width, 1200))}
                    step={1}
                    suffix="px"
                    onChange={(value) => {
                      updateSymmetrySettings({
                        axisX: value,
                      });
                    }}
                  />
                )}

                {(symmetry.mode === "horizontal" ||
                  symmetry.mode === "four-way") && (
                  <SliderField
                    label="Horizontal axis"
                    value={Math.round(
                      clamp(symmetry.axisY, 0, documentData.height),
                    )}
                    minimum={0}
                    maximum={Math.max(1, numberOr(documentData.height, 1600))}
                    step={1}
                    suffix="px"
                    onChange={(value) => {
                      updateSymmetrySettings({
                        axisY: value,
                      });
                    }}
                  />
                )}

                <button
                  type="button"
                  onClick={handleCenterSymmetryAxes}
                  className="min-h-9 w-full rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle"
                >
                  Center symmetry axes
                </button>

                <div className="space-y-2">
                  <label className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2">
                    <span className="text-xs font-medium text-muted">
                      Show guide
                    </span>

                    <input
                      type="checkbox"
                      checked={symmetry.showGuide !== false}
                      onChange={(event) => {
                        updateSymmetrySettings({
                          showGuide: event.target.checked,
                        });
                      }}
                      className="h-4 w-4 accent-action"
                    />
                  </label>

                  <label className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2">
                    <span className="text-xs font-medium text-muted">
                      Snap near axis
                    </span>

                    <input
                      type="checkbox"
                      checked={symmetry.snapToAxis === true}
                      onChange={(event) => {
                        updateSymmetrySettings({
                          snapToAxis: event.target.checked,
                        });
                      }}
                      className="h-4 w-4 accent-action"
                    />
                  </label>

                  <label className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2">
                    <span className="text-xs font-medium text-muted">
                      Link mirrored copies
                    </span>

                    <input
                      type="checkbox"
                      checked={symmetry.linkedMirrors === true}
                      onChange={(event) => {
                        updateSymmetrySettings({
                          linkedMirrors: event.target.checked,
                        });
                      }}
                      className="h-4 w-4 accent-action"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-[1fr_72px] items-center gap-3">
                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Guide colour
                    </span>

                    <input
                      type="color"
                      value={
                        symmetry.guideColor || DEFAULT_SYMMETRY_GUIDE_COLOUR
                      }
                      onChange={(event) => {
                        updateSymmetrySettings({
                          guideColor: event.target.value,
                        });
                      }}
                      className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-2 block text-xs font-medium text-muted">
                      Opacity
                    </span>

                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={Math.round(
                        clamp(symmetry.guideOpacity, 0, 1) * 100,
                      )}
                      onChange={(event) => {
                        updateSymmetrySettings({
                          guideOpacity: clamp(
                            Number(event.target.value) / 100,
                            0,
                            1,
                          ),
                        });
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
                    />
                  </label>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-medium text-muted">
                    Mirrored tools
                  </span>

                  <div className="grid grid-cols-2 gap-2">
                    {SYMMETRY_TOOL_OPTIONS.map((option) => {
                      const available = option.available;

                      const enabled = symmetry[option.settingKey] !== false;

                      return (
                        <button
                          key={option.id}
                          type="button"
                          disabled={!available}
                          onClick={() => {
                            handleSetSymmetryToolEnabled(option.id, !enabled);
                          }}
                          aria-pressed={available && enabled}
                          title={
                            available
                              ? `Toggle ${option.label} symmetry`
                              : "Mirrored erasing will be added when EraserTool is integrated."
                          }
                          className={[
                            "min-h-9 rounded-md border px-3 py-2 text-xs font-semibold transition",
                            available && enabled
                              ? "border-line bg-subtle text-action"
                              : "border-line bg-surface text-muted",
                            available
                              ? "hover:border-line hover:text-ink"
                              : "cursor-not-allowed opacity-40",
                          ].join(" ")}
                        >
                          {option.label}
                          {!available ? " · Next" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>

                  <button
                    type="button"
                    onClick={handleResetSymmetry}
                    className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-muted hover:border-line hover:text-ink"
                  >
                    Reset
                  </button>
                </div>

                <p className="rounded-md border border-line bg-subtle p-3 text-[10px] leading-relaxed text-muted">
                  Symmetry currently works with Pencil, Brush, Line and Shape.
                  Turn it on, choose a mode, then draw on the canvas.
                </p>
              </div>}
            </PanelSection>

            <PanelSection title="Colours">
              <div className="space-y-4">
                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                  <label>
                    <span className="mb-1.5 block text-[10px] uppercase tracking-wide text-muted">
                      Primary
                    </span>

                    <input
                      type="color"
                      value={colours.primary}
                      onChange={(event) => {
                        setPrimaryColor(event.target.value);
                      }}
                      className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={swapColors}
                    title="Swap colours"
                    className="mb-0.5 h-9 w-11 rounded-md border border-line bg-surface text-muted hover:bg-subtle"
                  >
                    ↔
                  </button>

                  <label>
                    <span className="mb-1.5 block text-[10px] uppercase tracking-wide text-muted">
                      Secondary
                    </span>

                    <input
                      type="color"
                      value={colours.secondary}
                      onChange={(event) => {
                        setSecondaryColor(event.target.value);
                      }}
                      className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-8 gap-2">
                  {DEFAULT_COLOURS.map((colour) => (
                    <button
                      key={colour}
                      type="button"
                      title={colour}
                      onClick={() => {
                        setPrimaryColor(colour);
                      }}
                      className={[
                        "aspect-square min-h-7 rounded-md border-2 transition hover:scale-110",
                        colours.primary === colour
                          ? "border-line"
                          : "border-line",
                      ].join(" ")}
                      style={{
                        background: colour,
                      }}
                    />
                  ))}
                </div>

                {colours.recent.length > 0 && (
                  <div>
                    <p className="mb-2 text-[10px] uppercase tracking-wide text-muted">
                      Recent
                    </p>

                    <div className="flex flex-wrap gap-2">
                      {colours.recent.slice(0, 12).map((colour) => (
                        <button
                          key={colour}
                          type="button"
                          onClick={() => {
                            setPrimaryColor(colour);
                          }}
                          className="h-8 w-8 rounded-md border border-line"
                          style={{
                            background: colour,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </PanelSection>

            <PanelSection title="Document">
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-md bg-surface p-3">
                    <span className="block text-[11px] uppercase tracking-wide text-muted">
                      Width
                    </span>

                    <strong>{documentData.width}px</strong>
                  </div>

                  <div className="rounded-md bg-surface p-3">
                    <span className="block text-[11px] uppercase tracking-wide text-muted">
                      Height
                    </span>

                    <strong>{documentData.height}px</strong>
                  </div>
                </div>

                <label className="block">
                  <span className="mb-2 block text-xs font-medium text-muted">
                    Background
                  </span>

                  <input
                    type="color"
                    value={documentData.background}
                    onChange={(event) => {
                      setDocumentBackground(event.target.value);
                    }}
                    className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1"
                  />
                </label>
              </div>
            </PanelSection>
          </>
        )}
      </div>
    </>
  );

  /*=====================================================
    Render
    =====================================================*/

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-surface text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
      {guest && <>
        {!focusMode && <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-subtle px-3 text-xs">
          <a className="py-3 underline" href="/">Home</a>
          <span>Guest editor<span className="hidden sm:inline"> · Sign in to save, download or share</span></span>
          <button type="button" className="min-h-11 font-bold text-action" onClick={requireCreator}>Sign in</button>
        </div>}
        <dialog onClose={() => setTransferError("")} ref={accessDialog} role="dialog" aria-modal="true" aria-labelledby="guest-access-title"
          className="m-auto w-[min(92vw,400px)] rounded-2xl border border-line bg-surface p-6 text-ink backdrop:bg-black/60">
          {transferError && <p role="alert">{transferError}</p>}
          <h2 id="guest-access-title" className="text-xl font-bold">Keep your design</h2>
          <p className="my-4 text-sm text-muted">Sign in with a creator account to save, export, share or use AI tools. Keep this tab open and finish signing in within an hour to continue your design.</p>
          <button type="button" className="min-h-11 w-full rounded-lg bg-action font-semibold text-on-action" onClick={() => continueDesign("/login")}>Sign in</button>
          <button type="button" className="mt-2 min-h-11 w-full rounded-lg border border-line font-semibold" onClick={() => continueDesign("/register")}>Create account</button>
          <button type="button" className="mt-1 min-h-11 w-full text-sm" onClick={() => accessDialog.current.close()}>Continue as guest</button>
        </dialog>
      </>}
      {!guest && transferError && <p role="alert" className="p-3 text-sm">{transferError}</p>}
      {draftError && <div role="alert" className="shrink-0 bg-subtle p-3 text-sm text-action">{draftError}</div>}
      {recoveryDrafts.length > 0 && <div className="shrink-0 border-b border-line bg-surface px-2 text-sm">
        <button type="button" className="min-h-11 underline" aria-expanded={recoveryOpen} onClick={() => setRecoveryOpen(value => !value)}>
          {recoveryDrafts.length} browser draft{recoveryDrafts.length === 1 ? "" : "s"} available — {recoveryOpen ? "hide" : "review"}
        </button>
        {recoveryOpen && <div className="max-h-[min(30dvh,12rem)] overflow-y-auto overscroll-contain p-2">
          <p className="mb-2 text-muted">These drafts are stored on this browser. Recovery creates a separate cloud project when online.</p>
          {recoveryDrafts.map(row => <div key={row.key} className="flex flex-wrap items-center gap-3 border-t border-line py-2">
            <span className="min-w-0 flex-1 break-words">{row.name || "Untitled design"} · {new Date(row.updatedAt).toLocaleString()}</span>
            <button type="button" disabled={projectSaving || projectLoading || !!recoveringKey} className="min-h-11 rounded bg-surface px-3 py-2 text-ink disabled:opacity-50" onClick={() => restoreDraft(row)}>{recoveringKey === row.key ? "Opening..." : "Recover copy"}</button>
            <button type="button" className="min-h-11 px-3 py-2 underline" disabled={!!recoveringKey} onClick={() => confirmAction({ title:"Remove this browser draft?", label:"Remove draft", description:"This permanently removes the recovery copy stored in this browser." }, () => discardDraft(row))}>Remove</button>
          </div>)}
        </div>}
      </div>}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.fashion.json,application/json"
        onChange={handleProjectFileChange}
        className="hidden"
      />

      <input
        ref={imageFileInputRef}
        type="file"
        accept={IMAGE_FILE_ACCEPT}
        onChange={handleImageFileChange}
        className="hidden"
      />

      <input
        ref={clothingArtworkFileInputRef}
        type="file"
        accept={IMAGE_FILE_ACCEPT}
        onChange={handleClothingArtworkFileChange}
        className="hidden"
      />

      <input
        ref={patternFileInputRef}
        type="file"
        accept={PATTERN_FILE_ACCEPT}
        onChange={handlePatternFileChange}
        className="hidden"
      />

      {projectLoading && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-subtle p-4">
          <div className="flex min-w-[260px] flex-col items-center rounded-md border border-line bg-surface p-4 text-center">
            <span className="h-10 w-10 animate-spin rounded-full border-2 border-line border-t-action" />

            <p className="mt-5 text-sm font-semibold text-ink">
              Loading cloud project
            </p>

            <p className="mt-2 text-xs leading-5 text-muted">
              Restoring layers, objects and editor settings…
            </p>
          </div>
        </div>
      )}

      {/* Header */}

      {!focusMode && <header className="relative z-[70] flex h-14 shrink-0 items-center gap-1 border-b border-line bg-surface px-1 sm:gap-2 sm:px-3 [&_button]:min-h-11">
        <button type="button" onClick={handleOpenCreatorShowcase} title="Open Creator Showcase" className="hidden shrink-0 rounded-md px-2 text-xs font-semibold hover:bg-subtle md:block">Showcase</button>
        <button type="button" onClick={handleOpenProjects} disabled={projectLoading || projectSaving} className="hidden shrink-0 rounded-md px-2 text-xs hover:bg-subtle lg:block">My projects</button>
        <div className="min-w-0 flex-1">
          <DocumentNameField documentData={documentData} setDocumentName={setDocumentName} />
          <div className="flex items-center gap-1 px-1 text-[11px] text-muted">
            <span role="status" className="truncate" title={cloudSaveLabel}>{cloudSaveLabel}</span>
            {saveConflict && online ? <button type="button" className="!min-h-0 shrink-0 underline" onClick={handleDownloadProject}>Get copy</button>
              : persistence.error && online && !projectSaving && !projectLoading && <button type="button" className="!min-h-0 shrink-0 underline" onClick={() => handleSaveProject()}>Retry</button>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 md:gap-2">
          {shortScreen && editorViewMode === "2d" && <HeaderButton title="Toggle tool options" active={showOptions} onClick={() => setShowOptions(value => !value)}>Options</HeaderButton>}
          <HeaderButton
            onClick={() => handleSaveProject()}
            disabled={projectLoading || projectSaving || !online}
            title="Save this design to My Projects"
            className="min-w-11"
          >
            <span className="lg:hidden">{projectSaving ? "..." : "Save"}</span>
            <span className="hidden lg:inline">{projectSaving ? "Saving..." : "Save to My Projects"}</span>
          </HeaderButton>
          {signedInUser?.role === "creator" && <details className="relative hidden sm:block">
            <summary className="flex h-11 cursor-pointer list-none items-center rounded-md border border-line bg-subtle px-3 text-xs font-semibold text-ink">AI tools</summary>
            <div className="absolute right-0 top-full z-[90] mt-2 w-48 rounded-md border border-line bg-surface p-1 shadow-lg">
              <button type="button" className="block min-h-11 w-full rounded-md px-3 text-left text-sm font-bold hover:bg-subtle" onClick={()=>openDesignWorkspace()}>Design workspace</button>
              {EDITOR_AI_TOOLS.map(([key, label]) =>
                <button key={key} type="button" disabled={projectLoading || projectSaving} onClick={() => handleOpenCreativeTool(key)} className="block min-h-10 w-full rounded-md px-3 text-left text-sm text-ink hover:bg-subtle disabled:opacity-40">{label}</button>)}
            </div>
          </details>}
          <div className="hidden items-center gap-1.5 xl:flex">
            <HeaderButton
              onClick={handleOpenShowcaseShare}
              disabled={
                projectLoading ||
                projectSaving ||
                showcaseSharing ||
                objectCount <= 0
              }
              title="Open the in-editor Share to Showcase panel"
            >
              {showcaseSharing ? "Sharing…" : "Share"}
            </HeaderButton>

            <HeaderButton
              onClick={handleOpenDesignerBooking}
              disabled={projectLoading || projectSaving || showcaseSharing || objectCount <= 0}
              title="Save the current private design and book an approved designer"
              className="border-line bg-subtle text-ink hover:bg-action hover:text-on-action"
            >
              Book a Designer
            </HeaderButton>

            <HeaderButton
              onClick={handleOpenAiFashionPreview}
              disabled={projectLoading}
              active={aiFashionPreviewOpen}
              title="Turn the current editor design into a realistic AI fashion image"
            >
              {aiFashionGenerating ? "AI Generating…" : "AI Preview"}
            </HeaderButton>
          </div>

          <HeaderButton
            onClick={undo}
            disabled={!canUndo}
            title="Undo"
            className="w-11 px-0"
          >
            <Undo2 size={16} aria-hidden="true" />
          </HeaderButton>

          <HeaderButton
            onClick={redo}
            disabled={!canRedo}
            title="Redo"
            className="w-11 px-0"
          >
            <Redo2 size={16} aria-hidden="true" />
          </HeaderButton>

          <HeaderButton
            onClick={openLayersPanel}
            active={
              rightPanelTab === "layers" &&
              (isDesktopPanel ? ui.rightPanelOpen !== false : panelDrawerOpen)
            }
            title="Open the Layers panel"
            display="hidden md:inline-flex"
          >
            Layers
          </HeaderButton>

          <HeaderButton
            onClick={() => {
              if (isDesktopPanel) {
                setUiState({
                  rightPanelOpen: !ui.rightPanelOpen,
                });
              } else {
                setPanelDrawerOpen(true);
              }
            }}
            active={
              isDesktopPanel ? ui.rightPanelOpen !== false : panelDrawerOpen
            }
            title="Layers and properties"
            display="hidden sm:inline-flex"
          >
            {isDesktopPanel && ui.rightPanelOpen !== false ? "Hide panel" : "Show panel"}
          </HeaderButton>

          <HeaderButton
            onClick={() => {
              setMobileMenuOpen((value) => !value);
            }}
            active={mobileMenuOpen}
            title="File menu"
            className="min-w-11 px-2"
          >
            File
          </HeaderButton>
        </div>

        {mobileMenuOpen && (
          <>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => {
                setMobileMenuOpen(false);
              }}
              className="fixed inset-0 z-[80] cursor-default bg-black/40"
            />

            <div
              role="region"
              aria-label="Fashion Editor file menu"
              className="fixed right-2 top-[calc(3.5rem+6px)] z-[90] max-h-[calc(100dvh-4.5rem)] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-md border border-line bg-surface p-2 shadow-lg [&_button]:min-h-11"
            >
              <details className="mb-1 border-b border-line text-sm">
                <summary className="cursor-pointer px-3 py-3 font-semibold">Quick guide</summary>
                <ol className="mb-3 list-decimal space-y-2 pl-7 pr-2 text-xs leading-5 text-muted">
                  <li>Choose Garment, pick a template, then tap the canvas to place it.</li>
                  <li>Select the garment and open Pattern Mask. Choose a region, draw an outline or cover the whole garment.</li>
                  <li>Choose a fabric, adjust its size and rotation, then tap Apply fabric.</li>
                  <li>Use two fingers to zoom and pan. Choose Fit to bring the full design back into view.</li>
                  <li>Use 3D for supported garments. Save to My Projects before sharing or booking.</li>
                </ol>
              </details>
              <button type="button" onClick={handleOpenCreatorShowcase} className="w-full rounded-md px-3 text-left text-sm hover:bg-subtle md:hidden">Showcase</button>
              {signedInUser?.role === "creator" && <div className="border-b border-line pb-1 sm:hidden">
                <button type="button" className="min-h-11 w-full px-3 text-left text-sm font-bold" onClick={()=>openDesignWorkspace()}>Design workspace</button>
                {EDITOR_AI_TOOLS.map(([key, label]) => <button key={key} type="button" disabled={projectLoading || projectSaving} onClick={() => { setMobileMenuOpen(false); handleOpenCreativeTool(key); }} className="w-full rounded-md px-3 text-left text-sm hover:bg-subtle">{label}</button>)}
              </div>}
              <button type="button" onClick={handleOpenProjects} disabled={projectLoading || projectSaving}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm hover:bg-subtle lg:hidden">My projects</button>
              <button
                type="button"
                disabled={projectLoading}
                onClick={handleNewDocument}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle"
              >
                New project
              </button>

              <button
                type="button"
                disabled={projectLoading}
                onClick={handleOpenProject}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle"
              >
                Open project file
              </button>

              <button
                type="button"
                disabled={projectLoading || projectSaving}
                onClick={() => handleSaveProject()}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle disabled:opacity-40"
              >
                {projectSaving
                  ? "Saving…"
                  : "Save to My Projects"}
              </button>

              <button
                type="button"
                disabled={
                  projectLoading ||
                  projectSaving ||
                  showcaseSharing ||
                  objectCount <= 0
                }
                onClick={handleOpenShowcaseShare}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle disabled:opacity-40"
              >
                {showcaseSharing ? "Sharing to Showcase…" : "Share to Showcase"}
              </button>

              <button
                type="button"
                onClick={handleOpenDesignerBooking}
                disabled={projectLoading || projectSaving || showcaseSharing || objectCount <= 0}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle disabled:opacity-40"
              >
                Book a Designer
              </button>

              <button
                type="button"
                onClick={handleDownloadProject}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle"
              >
                Download project file
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={handleExportPng}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle disabled:opacity-40"
              >
                {exporting ? "Exporting PNG…" : "Export PNG"}
              </button>

              <button
                type="button"
                disabled={projectLoading}
                onClick={handleOpenAiFashionPreview}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle disabled:opacity-40"
              >
                {aiFashionGenerating
                  ? "View AI generation…"
                  : aiFashionResult?.imageUrl
                    ? "View AI Preview"
                    : "AI Preview"}
              </button>

              <div className="my-1 h-px bg-subtle sm:hidden" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);

                  setPanelDrawerOpen(true);
                }}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle sm:hidden"
              >
                Layers and properties
              </button>
            </div>
          </>
        )}
      </header>}

      {/* Tool options */}

      {!focusMode && editorViewMode === "2d" && (!shortScreen || showOptions) && <div role="region" aria-label="Tool options" className="flex h-12 shrink-0 items-center gap-3 overflow-x-auto [&_button]:min-h-11 overscroll-x-contain border-b border-line bg-surface px-3 sm:gap-4 sm:px-4">
        <div className="shrink-0 text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
          {activeToolDefinition?.label || activeTool}
        </div>

        <div className="h-5 w-px shrink-0 bg-subtle" />

        {activeTool === EDITOR_TOOLS.BRUSH && <button type="button" onClick={()=>openFashionBrushes()}
          className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action">
          {fashionBrush ? fashionBrush.name+" · Adjust" : "Fashion brushes"}</button>}
        {selectedStroke && <button type="button" onClick={()=>openFashionBrushes(selectedStroke)}
          className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action">Edit stroke</button>}
        {selectedImageObject && !selectedImageLocked &&
          <button type="button" className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action"
            onClick={openImageStudio}>
            Paint &amp; Liquify
          </button>}
        {selectedImageObject && signedInUser?.role==="creator" && <button type="button"
          onClick={()=>openDesignWorkspace(true)} className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action">Design workspace</button>}
        {activeSymmetryTool && (
          <>
            <HeaderButton
              onClick={handleToggleSymmetry}
              active={Boolean(symmetry.enabled && activeSymmetryToolEnabled)}
              title={`Toggle ${activeSymmetryTool.label} symmetry`}
            >
              {symmetry.enabled ? "Mirror On" : "Mirror Off"}
            </HeaderButton>

            {symmetry.enabled && <>
              <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
                Mode
                <select
                  value={symmetry.mode}
                  onChange={(event) => {
                    handleSetSymmetryMode(event.target.value);
                  }}
                  className="h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
                >
                  {SYMMETRY_MODE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <HeaderButton
                onClick={() => {
                  updateSymmetrySettings({
                    showGuide: symmetry.showGuide === false,
                  });
                }}
                active={symmetry.showGuide !== false}
                title="Show or hide symmetry guide"
                display="hidden sm:inline-flex"
              >
                Guide
              </HeaderButton>
            </>}

            <div className="h-5 w-px shrink-0 bg-subtle" />
          </>
        )}

        {activeTool === EDITOR_TOOLS.PENCIL && (
          <>
            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Size
              <input
                type="range"
                min="0.25"
                max="100"
                step="0.25"
                value={brush.size}
                onChange={(event) => {
                  setBrushSettings({
                    size: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action sm:w-28"
              />
              <span className="min-w-10 font-semibold text-ink">
                {brush.size}px
              </span>
            </label>

            <label className="hidden shrink-0 items-center gap-2 text-xs text-muted sm:flex">
              Opacity
              <input
                type="range"
                min="0.01"
                max="1"
                step="0.01"
                value={brush.opacity}
                onChange={(event) => {
                  setBrushSettings({
                    opacity: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(brush.opacity * 100)}%
              </span>
            </label>
          </>
        )}

        {activeTool === EDITOR_TOOLS.BRUSH && (
          <>
            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Preset
              <select
                value={fashionBrush ? "fashion" : activeBrushPreset?.id || DEFAULT_BRUSH_PRESET_ID}
                onChange={(event) => {
                  handleBrushPresetChange(event.target.value);
                }}
                className="h-9 max-w-44 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line sm:max-w-52"
              >
                {fashionBrush && <option value="fashion">{fashionBrush.name}</option>}
                {BRUSH_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Size
              <input
                type="range"
                min={numberOr(brush.minimumSize, 0.25)}
                max={numberOr(brush.maximumSize, 300)}
                step="0.25"
                value={numberOr(brush.size, activeBrushPreset?.size || 4)}
                onChange={(event) => {
                  setBrushSettings({
                    size: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action sm:w-28"
              />
              <span className="min-w-10 font-semibold text-ink">
                {numberOr(brush.size, activeBrushPreset?.size || 4)}
                px
              </span>
            </label>

            <label className="hidden shrink-0 items-center gap-2 text-xs text-muted md:flex">
              Opacity
              <input
                type="range"
                min="0.01"
                max="1"
                step="0.01"
                value={numberOr(brush.opacity, 1)}
                onChange={(event) => {
                  setBrushSettings({
                    opacity: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(numberOr(brush.opacity, 1) * 100)}%
              </span>
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted lg:inline-flex">
              {fashionBrush ? (brush.fashion.straight ? "Straight" : "Freehand") : activeBrushPreset?.renderMode || brush.renderMode || "line"}
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.PEN && <PenControls />}
        {activeTool === EDITOR_TOOLS.SHAPE && (
          <>
            <label className="flex shrink-0 items-center gap-1 text-xs"><input type="checkbox" checked={!!shape?.drawFromCenter} onChange={e => setShapeSettings({ drawFromCenter: e.target.checked })} /> From center</label>
            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Shape
              <select
                value={activeShapeType}
                onChange={(event) => {
                  setShapeSettings({
                    shapeType: event.target.value,
                  });
                }}
                className="h-9 rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
              >
                {SHAPE_TYPE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Stroke
              <input
                type="range"
                min="0"
                max="100"
                step="0.25"
                value={numberOr(shape?.strokeWidth, 3)}
                onChange={(event) => {
                  setShapeSettings({
                    strokeWidth: Number(event.target.value),
                  });
                }}
                className="w-20 accent-action sm:w-24"
              />
              <span className="min-w-11 font-semibold text-ink">
                {numberOr(shape?.strokeWidth, 3)}
                px
              </span>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Fill
              <select
                value={shape?.fillType || "none"}
                onChange={(event) => {
                  setShapeSettings({
                    fillType: event.target.value,
                  });
                }}
                className="h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              >
                <option value="none">None</option>

                <option value="solid">Solid</option>
              </select>
            </label>

            {activeShapeType === "polygon" && (
              <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
                Sides
                <input
                  type="number"
                  min="3"
                  max="32"
                  step="1"
                  value={Math.max(3, Math.min(32, numberOr(shape?.sides, 5)))}
                  onChange={(event) => {
                    setShapeSettings({
                      sides: Math.max(
                        3,
                        Math.min(32, Number(event.target.value) || 5),
                      ),
                    });
                  }}
                  className="h-9 w-16 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
                />
              </label>
            )}

            {activeShapeType === "rectangle" && (
              <label className="hidden shrink-0 items-center gap-2 text-xs text-muted lg:flex">
                Radius
                <input
                  type="number"
                  min="0"
                  max="200"
                  step="1"
                  value={numberOr(shape?.cornerRadius, 0)}
                  onChange={(event) => {
                    setShapeSettings({
                      cornerRadius: Math.max(
                        0,
                        Number(event.target.value) || 0,
                      ),
                    });
                  }}
                  className="h-9 w-20 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
                />
              </label>
            )}

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              Shift: equal · Alt: center
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.LINE && (
          <>
            <label className="flex shrink-0 items-center gap-1 text-xs"><input type="checkbox" checked={!!shape?.snapLineAngle} onChange={e => setShapeSettings({ snapLineAngle: e.target.checked })} /> Snap to 15°</label>
            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Width
              <input
                type="range"
                min="0.25"
                max="200"
                step="0.25"
                value={numberOr(shape?.strokeWidth, 3)}
                onChange={(event) => {
                  setShapeSettings({
                    strokeWidth: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action sm:w-28"
              />
              <span className="min-w-12 font-semibold text-ink">
                {numberOr(shape?.strokeWidth, 3)}
                px
              </span>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Style
              <select
                value={activeLineStyle.id}
                onChange={(event) => {
                  const selectedStyle =
                    LINE_STYLE_OPTIONS.find(
                      (option) => option.id === event.target.value,
                    ) || LINE_STYLE_OPTIONS[0];

                  setShapeSettings({
                    dash: [...selectedStyle.dash],
                  });
                }}
                className="h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              >
                {LINE_STYLE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="hidden shrink-0 items-center gap-2 text-xs text-muted md:flex">
              Opacity
              <input
                type="range"
                min="0.01"
                max="1"
                step="0.01"
                value={numberOr(shape?.strokeOpacity, 1)}
                onChange={(event) => {
                  setShapeSettings({
                    strokeOpacity: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(numberOr(shape?.strokeOpacity, 1) * 100)}%
              </span>
            </label>

            <label className="hidden shrink-0 items-center gap-2 text-xs text-muted lg:flex">
              Cap
              <select
                value={shape?.lineCap || "round"}
                onChange={(event) => {
                  setShapeSettings({
                    lineCap: event.target.value,

                    lineJoin:
                      event.target.value === "round" ? "round" : "miter",
                  });
                }}
                className="h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              >
                {LINE_CAP_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              Hold Shift to snap
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.FILL && (
          <>
            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Colour
              <input
                type="color"
                value={fill.color}
                onChange={(event) => {
                  handleFillColourChange(event.target.value);
                }}
                className="h-9 w-12 cursor-pointer rounded-md border border-line bg-surface p-1"
              />
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Opacity
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={numberOr(fill.opacity, 1)}
                onChange={(event) => {
                  setFillSettings({
                    opacity: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action sm:w-28"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(numberOr(fill.opacity, 1) * 100)}%
              </span>
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted md:inline-flex">
              Click shape to fill
            </span>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              Alt + click: remove
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.TEXT && (
          <>
            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Text
              <input
                type="text"
                value={textSettings.content}
                onChange={(event) => {
                  handleTextContentChange(event.target.value);
                }}
                placeholder="Enter text"
                className="h-9 w-40 rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none placeholder:text-muted focus:border-line sm:w-52"
              />
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Font
              <select
                value={textSettings.fontFamily}
                onChange={(event) => {
                  updateTextSettings({
                    fontFamily: event.target.value,
                  });
                }}
                className="h-9 max-w-40 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              >
                {TEXT_FONT_OPTIONS.map((fontFamily) => (
                  <option key={fontFamily} value={fontFamily}>
                    {fontFamily}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Size
              <input
                type="number"
                min="1"
                max="1000"
                step="1"
                value={textSettings.fontSize}
                onChange={(event) => {
                  updateTextSettings({
                    fontSize: Math.max(
                      1,
                      Math.min(1000, Number(event.target.value) || 1),
                    ),
                  });
                }}
                className="h-9 w-20 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              />
            </label>

            <button
              type="button"
              aria-pressed={textSettings.fontWeight >= 600}
              onClick={() => {
                updateTextSettings({
                  fontWeight: textSettings.fontWeight >= 600 ? 400 : 700,
                });
              }}
              className={[
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition",
                textSettings.fontWeight >= 600
                  ? "border-line bg-action text-on-action"
                  : "border-line bg-surface text-muted hover:bg-subtle",
              ].join(" ")}
              title="Bold"
            >
              B
            </button>

            <button
              type="button"
              aria-pressed={textSettings.fontStyle === "italic"}
              onClick={() => {
                updateTextSettings({
                  fontStyle:
                    textSettings.fontStyle === "italic" ? "normal" : "italic",
                });
              }}
              className={[
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-md border text-xs font-semibold italic transition",
                textSettings.fontStyle === "italic"
                  ? "border-line bg-action text-on-action"
                  : "border-line bg-surface text-muted hover:bg-subtle",
              ].join(" ")}
              title="Italic"
            >
              I
            </button>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Colour
              <input
                type="color"
                value={textSettings.fill}
                onChange={(event) => {
                  handleTextColourChange(event.target.value);
                }}
                className="h-9 w-12 cursor-pointer rounded-md border border-line bg-surface p-1"
              />
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              Click or drag to place
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.IMAGE && (
          <>
            <button
              type="button"
              disabled={
                imageImporting ||
                !activeLayer ||
                activeLayer.locked ||
                activeLayer.visible === false
              }
              onClick={() => {
                handleChooseImage("place");
              }}
              className="h-9 shrink-0 rounded-md bg-action px-3 text-xs font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
            >
              {imageImporting ? "Loading…" : "Choose Image"}
            </button>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Opacity
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={clamp(imageSettings.opacity, 0, 1)}
                onChange={(event) => {
                  updateImageSettings({
                    opacity: Number(event.target.value),
                  });
                }}
                className="w-24 accent-action sm:w-28"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(clamp(imageSettings.opacity, 0, 1) * 100)}%
              </span>
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted md:inline-flex">
              Choose, then click to place
            </span>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              PNG · JPG · WebP · SVG
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.PATTERN_MASK && (
          <>
            <button
              type="button"
              disabled={patternImporting}
              onClick={() => {
                handleChoosePattern("mask");
              }}
              className="h-9 shrink-0 rounded-md bg-action px-3 text-xs font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
            >
              {patternImporting ? "Loading…" : "Choose Fabric"}
            </button>

            <button
              type="button"
              disabled={patternImporting || selectedShapeObjects.length === 0}
              onClick={() => {
                handleChoosePattern(
                  "mask-selection",
                  null,
                  selectedShapeObjects.map((object) => object.id),
                );
              }}
              className="h-9 shrink-0 rounded-md border border-line bg-subtle px-3 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
            >
              Apply Selected
            </button>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Repeat
              <select
                value={resolvePatternRepeatMode(patternSettings)}
                onChange={(event) => {
                  const repeat = event.target.value;

                  updatePatternSettings({
                    repeat,
                    repeatMode: repeat,
                    patternRepeat: repeat,
                  });
                }}
                className="h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              >
                {PATTERN_REPEAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Scale
              <input
                type="range"
                min="0.02"
                max="5"
                step="0.01"
                value={clamp(patternSettings.scale, 0.02, 5)}
                onChange={(event) => {
                  const scale = Number(event.target.value);

                  updatePatternSettings({
                    scale,
                    scaleX: scale,
                    scaleY: scale,
                  });
                }}
                className="w-20 accent-action sm:w-24"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(clamp(patternSettings.scale, 0.02, 5) * 100)}%
              </span>
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              Click shape · Alt-click removes
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.PATTERN && (
          <>
            <button
              type="button"
              disabled={
                patternImporting ||
                !activeLayer ||
                activeLayer.locked ||
                activeLayer.visible === false
              }
              onClick={() => {
                handleChoosePattern("place");
              }}
              className="h-9 shrink-0 rounded-md bg-action px-3 text-xs font-bold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
            >
              {patternImporting ? "Loading…" : "Choose Pattern"}
            </button>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Repeat
              <select
                value={resolvePatternRepeatMode(patternSettings)}
                onChange={(event) => {
                  const repeat = event.target.value;

                  updatePatternSettings({
                    repeat,
                    repeatMode: repeat,
                  });
                }}
                className="h-9 rounded-md border border-line bg-surface px-2 text-xs text-ink outline-none focus:border-line"
              >
                {PATTERN_REPEAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
              Scale
              <input
                type="range"
                min="0.02"
                max="5"
                step="0.01"
                value={clamp(patternSettings.scale, 0.02, 5)}
                onChange={(event) => {
                  const scale = Number(event.target.value);

                  updatePatternSettings({
                    scale,
                    scaleX: scale,
                    scaleY: scale,
                  });
                }}
                className="w-20 accent-action sm:w-24"
              />
              <span className="min-w-10 font-semibold text-ink">
                {Math.round(clamp(patternSettings.scale, 0.02, 5) * 100)}%
              </span>
            </label>

            <label className="hidden shrink-0 items-center gap-2 text-xs text-muted lg:flex">
              Opacity
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={clamp(patternSettings.opacity, 0, 1)}
                onChange={(event) => {
                  updatePatternSettings({
                    opacity: Number(event.target.value),
                  });
                }}
                className="w-20 accent-action"
              />
            </label>

            <span className="hidden shrink-0 rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-muted xl:inline-flex">
              Drag to create pattern area
            </span>
          </>
        )}

        {activeTool === EDITOR_TOOLS.ERASER && (
          <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
            Size
            <input
              type="range"
              min={eraser.minimumSize}
              max={eraser.maximumSize}
              step="1"
              value={eraser.size}
              onChange={(event) => {
                setEraserSize(Number(event.target.value));
              }}
              className="w-28 accent-action sm:w-40"
            />
            <span className="min-w-12 font-semibold text-ink">
              {eraser.size}px
            </span>
          </label>
        )}

        {activeTool === EDITOR_TOOLS.SELECT && (
          <span className="shrink-0 text-xs text-muted">
            {selectedObjectIds.length > 0
              ? `${selectedObjectIds.length} selected`
              : "Tap or drag to select"}
          </span>
        )}

        {activeTool === EDITOR_TOOLS.PAN && (
          <span className="shrink-0 text-xs text-muted">
            Drag to pan. Pinch with two fingers to zoom.
          </span>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <HeaderButton
            onClick={toggleGrid}
            active={ui.showGrid}
            title="Toggle grid"
            display="hidden sm:inline-flex"
          >
            Grid
          </HeaderButton>

          <HeaderButton
            onClick={() => zoomOut()}
            title="Zoom out"
            className="w-9 px-0"
          >
            −
          </HeaderButton>

          <span className="min-w-11 text-center text-xs font-semibold text-muted">
            {zoomPercentage}%
          </span>

          <HeaderButton
            onClick={() => zoomIn()}
            title="Zoom in"
            className="w-9 px-0"
          >
            +
          </HeaderButton>

        </div>
      </div>}

      {/* Workspace */}

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* Tablet/Desktop toolbar */}

        {!focusMode && editorViewMode === "2d" && ui.leftPanelOpen !== false && (
          <aside aria-label="Drawing tools" className="hidden w-36 shrink-0 flex-col items-center gap-0.5 overflow-x-hidden overflow-y-auto border-r border-line bg-surface p-1.5 md:flex">
            <button type="button" className="min-h-11 w-full shrink-0 rounded-md bg-action text-xs font-semibold text-on-action" onClick={()=>openFashionBrushes()}>Fashion brushes</button>
            <button type="button" className="min-h-10 w-full shrink-0 rounded-md border border-line bg-subtle text-xs font-semibold" onClick={()=>setTrimsOpen(true)}>Accessories</button>
            {TOOL_DEFINITIONS.map((tool) => (
              <ToolButton
                key={tool.id}
                tool={tool}
                active={activeTool === tool.id}
                onClick={handleEditorToolSelection}
              />
            ))}

            <div className="my-1 h-px w-10 bg-subtle" />

            <div className="relative h-12 w-12 shrink-0">
              <button
                type="button"
                title="Primary colour"
                onClick={() => {
                  setUiState({
                    rightPanelTab: "properties",
                  });

                  if (!isDesktopPanel) {
                    setPanelDrawerOpen(true);
                  }
                }}
                className="absolute left-0 top-0 h-8 w-8 rounded-md border-2 border-line"
                style={{
                  background: colours.primary,
                }}
              />

              <button
                type="button"
                title="Secondary colour"
                onClick={() => {
                  setUiState({
                    rightPanelTab: "properties",
                  });

                  if (!isDesktopPanel) {
                    setPanelDrawerOpen(true);
                  }
                }}
                className="absolute bottom-0 right-0 h-8 w-8 rounded-md border-2 border-line"
                style={{
                  background: colours.secondary,
                }}
              />

              <button
                type="button"
                onClick={swapColors}
                title="Swap colours"
                className="absolute bottom-0 left-0 text-[10px] font-bold text-muted hover:text-ink"
              >
                <ArrowLeftRight size={14} aria-hidden="true" />
              </button>
            </div>
          </aside>
        )}

        {/* 2D / 3D workspace. Keep the 2D canvas mounted beneath 3D so
            cloud saves, artwork capture and existing tools remain intact. */}
        <section className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-subtle">
          <div className="flex h-12 shrink-0 items-center justify-between gap-1 border-b border-line bg-surface px-1 sm:px-3 [&_button]:min-h-11">
            {focusMode ? <div className="flex gap-1">
              <HeaderButton onClick={undo} disabled={!canUndo} title="Undo" className="w-11 px-0"><Undo2 size={16}/></HeaderButton>
              <HeaderButton onClick={redo} disabled={!canRedo} title="Redo" className="w-11 px-0"><Redo2 size={16}/></HeaderButton>
            </div> : editorViewMode === "2d" && !objectCount && !projectLoading ? (
              <button type="button" onClick={() => handleEditorToolSelection(EDITOR_TOOLS.CLOTHING)}
                className="inline-flex min-w-0 items-center gap-1 rounded-md border border-line px-1 text-xs font-semibold hover:bg-subtle">
                <Shirt size={16} aria-hidden="true" /><span className="min-[380px]:hidden">Garment</span><span className="hidden min-[380px]:inline">Add a garment</span>
              </button>
            ) : editorViewMode === "2d" ? (
              <button type="button" onClick={openToolProperties}
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-subtle">
                <SlidersHorizontal size={16} aria-hidden="true" /> Tool settings
              </button>
            ) : <span className="text-xs text-muted">Garment studio</span>}
            <div
              className="flex shrink-0 gap-1 rounded-md bg-surface [&_button]:min-w-11"
              role="group"
              aria-label="Fashion Editor viewing mode"
            >
              <button
                type="button"
                aria-pressed={editorViewMode === "2d"}
                onClick={() => setEditorViewMode("2d")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  editorViewMode === "2d"
                    ? "bg-action text-on-action"
                    : "text-muted hover:bg-subtle"
                }`}
              >
                2D<span className="hidden sm:inline"> canvas</span>
              </button>
              <button
                type="button"
                aria-pressed={editorViewMode === "3d"}
                onPointerEnter={prepare3D}
                onFocus={prepare3D}
                onClick={() => setEditorViewMode("3d")}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  editorViewMode === "3d"
                    ? "bg-action text-on-action"
                    : "text-muted hover:bg-subtle"
                }`}
              >
                3D<span className="hidden sm:inline"> view</span>
              </button>
              {editorViewMode === "2d" && <HeaderButton onClick={fitCanvas} title="Fit document">Fit</HeaderButton>}
              <HeaderButton title={focusMode ? "Exit focus mode" : "Focus mode"} active={focusMode} onClick={() => setFocusMode(value => !value)}>
                {focusMode ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}
              </HeaderButton>
            </div>
          </div>

          <div className="relative min-h-0 flex-1"
            onPointerDownCapture={event => canvasPointers.current.add(event.pointerId)}
            onLostPointerCapture={event => canvasPointers.current.delete(event.pointerId)}>
            <EditorCanvas
              ref={stageRef}
              className="h-full w-full"
              minimumHeight={0}
              autoFit={editorViewMode === "2d"}
              onPointerPositionChange={setPointerInformation}
              onToolShortcut={handleToolShortcut}
              onSaveRequested={handleSaveProject}
              onError={(error) => {
                console.error(error);
                setEditorError(error);
                showToast("An editor error occurred.", "error");
              }}
            />

            {editorViewMode === "3d" && (
              <div className="fixed inset-0 z-[100] h-dvh bg-surface lg:absolute lg:z-20 lg:h-auto">
                <React.Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-xs text-muted">
                      Preparing the 3D studio…
                    </div>
                  }
                >
                  <Garment3DViewer
                    cameraMemory={cameraMemory}
                    canTryOn={signedInUser?.role === "creator"}
                    onOpenCreativeTool={signedInUser?.role === "creator" ? handleOpenCreativeTool : null}
                    onUndo={undo} onRedo={redo} canUndo={canUndo} canRedo={canRedo}
                    onExit={() => setEditorViewMode("2d")}
                    templateId={selectedClothingTemplate?.id || ""}
                    colours={selectedClothingColours}
                    artwork={projectedArtwork}
                    artworkLayers={selectedClothingArtworkLayers}
                    onColourChange={handleSelectedClothingColourChange}
                    onMultiRegionColourChange={handleMultiRegionClothingColourChange}
                    onArtworkChange={handle3DArtworkChange}
                    onArtworkUpload={handle3DArtworkUpload}
                    onPaintStudio={openImageStudio}
                    shape={selectedImageObject?.metadata?.meshPulls}
                    onShapeChange={meshPulls=>{
                      const item=useFashionEditorStore.getState().objects[selectedImageObject?.id];
                      if(item)updateSelectedImage({metadata:{...item.metadata,meshPulls,
                        clothingUpdatedAt:new Date().toISOString()}},meshPulls.length?"Reshape 3D garment":"Reset garment shape");
                    }}
                    onMultiRegionArtworkApply={handleMultiRegionArtworkApply}
                    onArtworkTransfer={handleRegionArtworkTransfer}
                    onManageArtwork={handleManageGarmentArtwork}
                    garmentObjectId={selectedImageObject?.id || ""}
                    disabled={selectedImageLocked || !selectedClothingEditable}
                    onError={(error) => {
                      console.error("3D garment viewer error:", error);
                      showToast("Unable to load the 3D garment.", "error");
                    }}
                  />
                </React.Suspense>
              </div>
            )}
          </div>
        </section>

        {/* Desktop right panel */}

        {!focusMode && editorViewMode !== "3d" && isDesktopPanel && ui.rightPanelOpen !== false && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-line bg-surface">
            {rightPanelContent}
          </aside>
        )}
      </main>

      {/* Mobile bottom toolbar */}

      {editorViewMode !== "3d" && <nav aria-label="Canvas tools" className="shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid grid-cols-4 min-[520px]:grid-cols-8 gap-0.5 p-1 text-xs font-semibold leading-tight [&_button]:min-w-0">
          {MOBILE_PRIMARY_TOOLS.map(tool => (
            <button key={tool.id} type="button" aria-pressed={activeTool === tool.id}
              onClick={() => handleEditorToolSelection(tool.id)}
              className="min-h-11 rounded-md text-muted hover:bg-subtle aria-pressed:bg-action aria-pressed:text-on-action"
              title={tool.id === EDITOR_TOOLS.PAN ? "Drag to move the canvas. Pinch to zoom." : tool.label}>
              {tool.label}
            </button>
          ))}
          <button type="button" aria-label="Fashion brushes and accessories" aria-haspopup="dialog"
            onClick={()=>openFashionBrushes()} className="min-h-11 rounded-md text-action hover:bg-subtle">Brushes</button>
          <button type="button" onClick={openLayersPanel} className="min-h-11 rounded-md text-muted hover:bg-subtle">Layers</button>
          <select aria-label="More drawing tools" value={MOBILE_EXTRA_TOOLS.some(tool => tool.id === activeTool) ? activeTool : ""}
            onChange={event => handleEditorToolSelection(event.target.value)}
            className="min-h-11 min-w-0 rounded-md border border-line bg-surface text-[11px] text-ink">
            <option value="" disabled>More</option>
            {MOBILE_EXTRA_TOOLS.map(tool => <option key={tool.id} value={tool.id} disabled={!tool.enabled}>{tool.label}</option>)}
          </select>
        </div>
      </nav>}

      {/* Status bar */}

      {!focusMode && editorViewMode === "2d" && <footer className="hidden h-7 shrink-0 items-center justify-between gap-4 overflow-hidden border-t border-line bg-surface px-3 text-[10px] text-muted lg:flex">
        <div className="flex min-w-0 items-center gap-4">
          <span className="truncate">
            Tool:{" "}
            <strong className="text-muted">
              {activeToolDefinition?.label || activeTool}
            </strong>
          </span>

          <span>
            Objects: <strong className="text-muted">{objectCount}</strong>
          </span>

          <span className="hidden lg:inline">
            Layer:{" "}
            <strong className="text-muted">
              {activeLayer?.name || "None"}
            </strong>
          </span>

          <span
            className={symmetry.enabled ? "text-action" : "text-muted"}
          >
            Mirror:{" "}
            <strong>{symmetry.enabled ? symmetryModeLabel : "Off"}</strong>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-4">
          <span ref={coordinatesRef} className="hidden lg:inline empty:!hidden" />

          <span>{zoomPercentage}%</span>

          <span
            className={
              projectSaving
                ? "text-action"
                : persistence.dirty
                  ? "text-action"
                  : "text-action"
            }
          >
            {cloudSaveLabel}
          </span>
        </div>
      </footer>}

      {/* Phase 5.1B: private booking; independent of Showcase sharing. */}
      {!guest && designerBookingOpen && <React.Suspense fallback={toolFallback}><FashionEditorBookingModal
        open={designerBookingOpen}
        onClose={handleCloseDesignerBooking}
        onSaveProject={handleSaveProject}
        documentTitle={documentData.name}
        previewDataUrl={designerBookingPreview}
        onComplete={({ type }) => {
          if (type === "booking_created") showToast("Private draft saved. Pay to send your request to the designer.");
          if (type === "payment_verified") showToast("Booking paid and private design attached successfully.");
        }}
      /></React.Suspense>}

      {/* Creator Showcase share modal */}

      {showcaseShareOpen && (
        <div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/80 p-3 sm:p-4">
          <button
            type="button"
            aria-label="Close Share to Showcase"
            disabled={showcaseSharing}
            onClick={handleCloseShowcaseShare}
            className="absolute inset-0 h-full w-full cursor-default disabled:cursor-wait"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="showcase-share-title"
            className="relative z-10 flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-action">
                    Showcase
                  </span>

                  <span className="rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                    {cloudProjectId
                      ? `Private project #${cloudProjectId}`
                      : "Cloud project created on share"}
                  </span>
                </div>

                <h2
                  id="showcase-share-title"
                  className="mt-2 text-base font-bold text-ink sm:text-lg"
                >
                  Share to Creator Showcase
                </h2>

                <p className="mt-1 max-w-2xl text-[11px] leading-5 text-muted">
                  Publish a Showcase representation of this Fashion Editor
                  project. The editable source stays private in your account.
                </p>
              </div>

              <button
                type="button"
                disabled={showcaseSharing}
                onClick={handleCloseShowcaseShare}
                aria-label="Close Share to Showcase"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-lg text-muted transition hover:border-line hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleShareToShowcase}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                {showcaseShareError && (
                  <div
                    role="alert"
                    className="mb-4 rounded-md border border-line bg-subtle px-4 py-3 text-xs leading-5 text-action"
                  >
                    {showcaseShareError}
                  </div>
                )}

                {showcaseMetadataError && (
                  <div className="mb-4 flex flex-col gap-3 rounded-md border border-line bg-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-5 text-action">
                      {showcaseMetadataError}
                    </p>

                    <button
                      type="button"
                      disabled={showcaseMetadataLoading || showcaseSharing}
                      onClick={() => {
                        void loadShowcaseMetadata();
                      }}
                      className="min-h-9 shrink-0 rounded-md border border-line bg-surface px-3 text-[10px] font-bold uppercase tracking-wide text-action hover:bg-subtle disabled:opacity-40"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
                  <div className="space-y-4">
                    <div className="overflow-hidden rounded-md border border-line bg-surface">
                      <div className="flex aspect-[4/5] items-center justify-center bg-black/40 p-3">
                        {showcasePreviewDataUrl ? (
                          <img
                            src={showcasePreviewDataUrl}
                            alt="Fashion Editor Showcase preview"
                            className="max-h-full max-w-full object-contain"
                            draggable={false}
                          />
                        ) : (
                          <div className="px-4 text-center">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-subtle text-lg font-semibold text-action">
                              FV
                            </div>

                            <p className="mt-3 text-xs font-semibold text-muted">
                              Preview prepared when sharing
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-line px-3 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted">
                          Fashion Editor Preview
                        </p>

                        <p className="mt-1 text-[10px] leading-4 text-muted">
                          {documentData.width} × {documentData.height}px ·{" "}
                          {objectCount} object{objectCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-md border border-line bg-subtle p-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-action">
                        Private editable source
                      </p>

                      <p className="mt-2 text-[10px] leading-5 text-muted">
                        The Showcase receives this preview and discovery
                        metadata. Your full Fashion Editor project_data stays in
                        the private cloud project.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <label className="block">
                      <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                        Title
                      </span>

                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={SHOWCASE_MAX_TITLE_LENGTH}
                        value={showcaseShareForm.title}
                        disabled={showcaseSharing}
                        onChange={(event) => {
                          handleShowcaseFormChange("title", event.target.value);
                        }}
                        placeholder="e.g. Asymmetrical Silk Blazer"
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink outline-none placeholder:text-muted focus:border-line disabled:opacity-50"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Description
                        </span>

                        <span className="font-mono text-[11px] text-muted">
                          {showcaseShareForm.description.length}/
                          {SHOWCASE_MAX_DESCRIPTION_LENGTH}
                        </span>
                      </div>

                      <textarea
                        required
                        minLength={10}
                        maxLength={SHOWCASE_MAX_DESCRIPTION_LENGTH}
                        rows={4}
                        value={showcaseShareForm.description}
                        disabled={showcaseSharing}
                        onChange={(event) => {
                          handleShowcaseFormChange(
                            "description",
                            event.target.value,
                          );
                        }}
                        placeholder="Describe the silhouette, materials, inspiration, construction details, mood, or visual direction..."
                        className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2.5 text-sm leading-6 text-ink outline-none placeholder:text-muted focus:border-line disabled:opacity-50"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Creative Category
                        </span>

                        <select
                          value={showcaseShareForm.category_id}
                          disabled={
                            showcaseSharing ||
                            showcaseMetadataLoading ||
                            showcaseCategories.length === 0
                          }
                          onChange={(event) => {
                            handleShowcaseFormChange(
                              "category_id",
                              event.target.value,
                            );
                          }}
                          className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                        >
                          <option value="">
                            {showcaseMetadataLoading
                              ? "Loading categories…"
                              : "Select category"}
                          </option>

                          {showcaseCategories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Creative Format
                        </span>

                        <select
                          value={showcaseShareForm.format}
                          disabled={showcaseSharing}
                          onChange={(event) => {
                            handleShowcaseFormChange(
                              "format",
                              event.target.value,
                            );
                          }}
                          className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                        >
                          {SHOWCASE_FORMAT_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {selectedShowcaseCategory?.description && (
                      <p className="-mt-2 text-[11px] leading-4 text-muted">
                        {selectedShowcaseCategory.description}
                      </p>
                    )}

                    <div className="rounded-md border border-line bg-subtle p-4">
                      <div className="mb-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-action">
                          Showcase Discovery
                        </p>

                        <p className="mt-1 text-[10px] leading-4 text-muted">
                          Choose one outfit type and one garment. Occasions are
                          optional and may include more than one.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-2 block text-[10px] font-semibold text-muted">
                            Outfit type
                          </span>

                          <select
                            value={showcaseShareForm.style_term_id}
                            disabled={
                              showcaseSharing ||
                              showcaseMetadataLoading ||
                              showcaseDiscovery.styles.length === 0
                            }
                            onChange={(event) => {
                              handleShowcaseFormChange(
                                "style_term_id",
                                event.target.value,
                              );
                            }}
                            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                          >
                            <option value="">
                              {showcaseMetadataLoading
                                ? "Loading styles…"
                                : "Select outfit type"}
                            </option>

                            {showcaseDiscovery.styles.map((style) => (
                              <option key={style.id} value={style.id}>
                                {style.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="block">
                          <span className="mb-2 block text-[10px] font-semibold text-muted">
                            Garment
                          </span>

                          <select
                            value={showcaseShareForm.garment_term_id}
                            disabled={
                              showcaseSharing ||
                              showcaseMetadataLoading ||
                              showcaseDiscovery.garments.length === 0
                            }
                            onChange={(event) => {
                              handleShowcaseFormChange(
                                "garment_term_id",
                                event.target.value,
                              );
                            }}
                            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                          >
                            <option value="">
                              {showcaseMetadataLoading
                                ? "Loading garments…"
                                : "Select garment"}
                            </option>

                            {showcaseDiscovery.garments.map((garment) => (
                              <option key={garment.id} value={garment.id}>
                                {garment.emoji ? `${garment.emoji} ` : ""}
                                {garment.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {showcaseDiscovery.occasions.length > 0 && (
                        <div className="mt-4">
                          <span className="mb-2 block text-[10px] font-semibold text-muted">
                            Occasions · Optional
                          </span>

                          <div className="flex flex-wrap gap-2">
                            {showcaseDiscovery.occasions.map((occasion) => {
                              const selected =
                                showcaseShareForm.occasion_term_ids.includes(
                                  occasion.id,
                                );

                              return (
                                <button
                                  key={occasion.id}
                                  type="button"
                                  disabled={showcaseSharing}
                                  aria-pressed={selected}
                                  onClick={() => {
                                    handleToggleShowcaseOccasion(occasion.id);
                                  }}
                                  className={[
                                    "rounded-md border px-3 py-2 text-[10px] font-semibold transition disabled:opacity-40",
                                    selected
                                      ? "border-line bg-subtle text-action"
                                      : "border-line bg-surface text-muted hover:border-line hover:text-ink",
                                  ].join(" ")}
                                >
                                  {occasion.emoji ? `${occasion.emoji} ` : ""}
                                  {occasion.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Tags · Optional
                        </span>

                        <span className="text-[11px] text-muted">
                          {showcaseTags.length}/{SHOWCASE_MAX_TAGS}
                        </span>
                      </div>

                      <div className="flex min-h-11 items-center gap-2 rounded-md border border-line bg-surface px-2 focus-within:border-line">
                        <input
                          type="text"
                          maxLength={SHOWCASE_MAX_TAG_LENGTH}
                          value={showcaseTagInput}
                          disabled={
                            showcaseSharing ||
                            showcaseTags.length >= SHOWCASE_MAX_TAGS
                          }
                          onChange={(event) => {
                            setShowcaseTagInput(event.target.value);
                            setShowcaseShareError("");
                          }}
                          onKeyDown={handleShowcaseTagKeyDown}
                          placeholder="silk, layered, modern…"
                          className="h-10 min-w-0 flex-1 bg-transparent px-1 text-xs text-ink outline-none placeholder:text-muted disabled:opacity-50"
                        />

                        <button
                          type="button"
                          disabled={
                            showcaseSharing ||
                            showcaseTags.length >= SHOWCASE_MAX_TAGS ||
                            !normalizeShowcaseTag(showcaseTagInput)
                          }
                          onClick={handleAddShowcaseTag}
                          className="h-8 rounded-md bg-subtle px-3 text-[10px] font-bold text-muted hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          Add
                        </button>
                      </div>

                      <p className="mt-1.5 text-[11px] text-muted">
                        Press Enter or comma to add a tag.
                      </p>

                      {showcaseTags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {showcaseTags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-surface py-1 pl-2.5 pr-1 text-[11px] text-muted"
                            >
                              #{tag}
                              <button
                                type="button"
                                disabled={showcaseSharing}
                                onClick={() => {
                                  setShowcaseTags((current) =>
                                    current.filter((item) => item !== tag),
                                  );
                                }}
                                className="flex h-5 w-5 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-ink disabled:opacity-40"
                                aria-label={`Remove ${tag} tag`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-subtle p-4">
                      <input
                        type="checkbox"
                        checked={showcaseShareForm.allow_remix}
                        disabled={showcaseSharing}
                        onChange={(event) => {
                          handleShowcaseFormChange(
                            "allow_remix",
                            event.target.checked,
                          );
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-action"
                      />

                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-action">
                          Allow Remix
                        </span>

                        <span className="mt-1 block text-[10px] leading-5 text-muted">
                          Other Creators may make their own private editable
                          copy from the Showcase. Your original project is never
                          changed.
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-t border-line bg-subtle px-4 py-4 sm:px-5">
                {showcaseSharing && (
                  <div className="mb-3">
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                      <span>Publishing to Showcase</span>
                      <span>{showcaseUploadProgress}%</span>
                    </div>

                    <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                      <div
                        className="h-full rounded-full bg-action transition-all text-on-action"
                        style={{
                          width: `${showcaseUploadProgress}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] leading-4 text-muted">
                    Sharing saves the latest editor state first. You stay in
                    Fashion Editor after publishing.
                  </p>

                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={showcaseSharing}
                      onClick={handleCloseShowcaseShare}
                      className="min-h-9 rounded-md border border-line bg-surface px-4 text-xs font-semibold text-muted hover:border-line hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={
                        showcaseSharing ||
                        showcaseMetadataLoading ||
                        !showcaseMetadataReady
                      }
                      className="min-h-9 rounded-md bg-action px-5 text-xs font-semibold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted hover:text-on-action"
                    >
                      {showcaseSharing
                        ? showcaseUploadProgress > 0
                          ? `Sharing ${showcaseUploadProgress}%`
                          : "Saving & Sharing…"
                        : showcaseMetadataLoading
                          ? "Loading Options…"
                          : "Share to Showcase"}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* AI realistic fashion preview */}

      {aiFashionPreviewOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-3 sm:p-4">
          <button
            type="button"
            aria-label="Close AI fashion preview"
            onClick={() => {
              setAiFashionPreviewOpen(false);
            }}
            className="absolute inset-0 h-full w-full cursor-default"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-label="AI realistic fashion preview"
            className="relative z-10 flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-action">
                    AI
                  </span>

                  <h2 className="truncate text-sm font-bold text-ink sm:text-base">
                    Realistic Fashion Preview
                  </h2>
                </div>

                {selectedClothingTemplate && <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  Preview reference
                  <select className="rounded border border-line bg-surface p-1 text-ink" value={aiReference}
                    disabled={aiFashionGenerating} onChange={event => setAiReference(event.target.value)}>
                    <option value="canvas">Full sketch with visible layers</option>
                    <option value="garment">Selected garment only</option>
                  </select>
                </label>}
              </div>

              <button
                type="button"
                onClick={() => {
                  setAiFashionPreviewOpen(false);
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-lg text-muted hover:border-line hover:text-ink"
                aria-label="Close AI preview"
              >
                ×
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mb-4 space-y-2">
                <label htmlFor="fashion-preview-instructions" className="block text-sm font-semibold text-ink">
                  Style or changes <span className="font-normal text-muted">(optional)</span>
                </label>
                <textarea id="fashion-preview-instructions" rows={3} maxLength={1000}
                  value={aiPreviewInstructions} disabled={aiFashionGenerating}
                  onChange={event => setAiPreviewInstructions(event.target.value)}
                  aria-describedby="fashion-preview-help"
                  placeholder="Keep the cut and chest logo. Make the sleeves dark green and use matte denim."
                  className="block w-full resize-y rounded-md border border-line bg-canvas p-3 text-base text-ink sm:text-sm" />
                <p id="fashion-preview-help" className="text-xs text-muted">
                  Leave blank for a faithful render. Each generation uses your current design as its reference.
                </p>
                {signedInUser?.role === "creator" && <CreatorCreditBalance refreshKey={aiFashionGenerating} costLabel="10 credits per new preview" />}
                <button type="button" disabled={aiFashionGenerating || objectCount <= 0}
                  onClick={handleGenerateAiFashionPreview}
                  className="min-h-9 rounded-md bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-50">
                  {aiFashionGenerating ? "Generating…" : aiFashionResult ? "Generate again" : "Generate preview"}
                </button>
                <p className="text-xs text-muted">{objectCount <= 0 ? "Add a sketch or garment to generate a preview." :
                  signedInUser?.role === "creator" ? "Credits are reserved while processing. Failed previews are refunded. Reuse the same result within 24 hours at no extra cost." :
                  "New previews count toward your account’s 24-hour allowance."}</p>
              </div>
              {aiFashionGenerating ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-md border border-line bg-subtle p-4 text-center">
                  <span className="h-12 w-12 animate-spin rounded-full border-2 border-line border-t-action" />

                  <p className="mt-5 text-base font-bold text-ink">
                    Generating realistic fashion preview…
                  </p>

                  <p className="mt-2 max-w-lg text-xs leading-5 text-muted">
                    {selectedClothingTemplate
                      ? "The clean front + back garment board is being sent through the DesignByYou backend as the strict AI reference."
                      : "Your clean canvas capture is being sent through the DesignByYou backend as the AI reference."}{" "}
                    This may take a little while.
                  </p>
                </div>
              ) : aiFashionResult?.imageUrl ? (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_230px]">
                  <div className="overflow-hidden rounded-md border border-line bg-surface">
                    <img
                      src={aiFashionResult.imageUrl}
                      alt="AI-generated realistic fashion preview"
                      className="block max-h-[64dvh] w-full object-contain"
                    />
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="rounded-md border border-line bg-surface p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                        Generated from
                      </p>

                      <p className="mt-2 text-sm font-semibold text-ink">
                        {aiFashionResult.garmentType ||
                          selectedClothingTemplate?.label ||
                          "Fashion design"}
                      </p>

                      <dl className="mt-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted">View</dt>
                          <dd className="text-right font-semibold text-muted">
                            {aiFashionResult.view === "front-back"
                              ? "Front + Back"
                              : aiFashionResult.view === "back"
                                ? "Back"
                                : "Front"}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted">Reference</dt>
                          <dd className="text-right font-semibold text-muted">
                            {aiFashionResult.inputMode === "clean-garment"
                              ? "Clean garment board"
                              : "Canvas capture"}
                          </dd>
                        </div>

                        {aiFashionResult.width && aiFashionResult.height ? (
                          <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted">Output</dt>
                            <dd className="text-right font-semibold text-muted">
                              {aiFashionResult.width} × {aiFashionResult.height}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </div>

                    {signedInUser?.role === "creator" && <ToolBookingAction tool="Fashion Editor" src={aiFashionResult.imageUrl} />}
                    {signedInUser?.role === "creator" && aiFashionResult.imageUrl && <TryOnButton imageUrl={aiFashionResult.imageUrl}
                      className="min-h-9 rounded-md border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle" />}
                    <button
                      type="button"
                      onClick={handleOpenAiFashionImage}
                      className="flex min-h-9 items-center justify-center rounded-md bg-action px-4 text-sm font-bold text-on-action hover:bg-action hover:text-on-action"
                    >
                      Open Full Image
                    </button>

                    <button
                      type="button"
                      disabled={aiFashionSaving}
                      onClick={() => {
                        void handleSaveAiFashionImage();
                      }}
                      className="flex min-h-9 items-center justify-center rounded-md border border-line bg-subtle px-4 text-sm font-bold text-action transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {aiFashionSaving ? "Saving Image…" : "Save Image"}
                    </button>

                  </div>
                </div>
              ) : null}

              {!aiFashionGenerating && aiFashionError && (
                <p className="mt-4 rounded-md border border-line bg-subtle px-4 py-3 text-xs text-action">
                  {aiFashionError}
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Tablet/mobile panel drawer */}

      {!isDesktopPanel && panelDrawerOpen && (
        <div className="fixed inset-0 z-[95] xl:hidden">
          <button
            type="button"
            aria-label="Close panel"
            onClick={() => {
              setPanelDrawerOpen(false);
            }}
            className="absolute inset-0 h-full w-full bg-black/60"
          />

          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Editor layers and properties"
            className="absolute inset-y-0 right-0 flex w-[min(90vw,380px)] flex-col border-l border-line bg-surface"
          >
            {rightPanelContent}
          </aside>
        </div>
      )}

      <React.Suspense fallback={toolFallback}>
      {studioFront && <DesignWorkspace {...studioFront} launched={!studioFront.closed}
        onDismiss={()=>setStudioFront(old=>({...old,closed:true}))}/>}
      {mockup && <MockupStudio {...mockup} onClose={()=>setMockup(null)} onApply={async (file,state,panels)=>{
        if(mockup.layout?.linked){
          const saved=await handleMultiRegionArtworkApply(mockup.layout.regions.map(r=>r.id),"studio",
            {objectId:mockup.objectId,state,panels});
          if(!saved)throw new Error("Unable to update this garment. Check the selected layer and try again.");
          return;
        }
        if(mockup.objectId) return importImageFile(file,{mode:"replace",objectId:mockup.objectId,mockup:state});
        if(!activeLayer || activeLayer.locked || activeLayer.visible===false) throw new Error("Choose a visible, unlocked layer.");
        await importImageFile(file,{mode:"place",placement:{
          paintStudio:state,
          placementWidth:documentData.width*.8,placementHeight:documentData.height*.8,
        }});
      }}/>}
      {maskImageId && selectedImageObject?.id === maskImageId && <ImageFabricDialog
        saved={selectedImageObject.metadata?.fabricMask}
        placeCopy={Boolean(selectedImageObject.metadata?.paintStudio)}
        source={selectedImageObject.src || selectedImageObject.dataUrl || selectedImageObject.source || selectedImageObject.imageSource || selectedImageObject.asset?.dataUrl}
        onClose={()=>setMaskImageId(null)}
        onApply={(file,fabricMask)=>importImageFile(file,selectedImageObject.metadata?.paintStudio?
          {mode:"place",placement:{fabricMask,placementWidth:selectedImageObject.width,placementHeight:selectedImageObject.height}}:
          {mode:"replace",objectId:maskImageId,fabricMask})}/>}
      {fashionDialog && <FashionBrushDialog fabrics={documentData.fabricBrushes} initial={fashionDialog.initial} editing={Boolean(fashionDialog.target)}
        onTrims={()=>{setFashionDialog(null);setTrimsOpen(true);}}
        onApply={applyFashionBrush} onClose={()=>setFashionDialog(null)}/>}
      {trimsOpen && <TrimsDialog
        onBrushes={()=>openFashionBrushes()}
        regions={selectedClothingArtworkEditable && !selectedImageLocked ? selectedClothingArtworkRegions : []}
        onClose={()=>setTrimsOpen(false)}
        onInsert={async (file,region)=>{
          if (region) {
            if (!await handle3DArtworkUpload(region,"image",file)) throw new Error("Choose an unlocked garment panel.");
          } else {
            if (!activeLayer || activeLayer.locked || activeLayer.visible===false) throw new Error("Choose a visible, unlocked layer.");
            const width = selectedImageObject?.width || documentData.width;
            const height = selectedImageObject?.height || documentData.height;
            await importImageFile(file,{mode:"place",placement:{
              placementWidth: Math.max(24,width*.16),
              placementHeight: Math.max(24,height*.56),
            }});
          }
        }}/>}
      {maskGarmentId && maskGarmentId === selectedImageObject?.id && selectedClothingArtworkEditable &&
        <GarmentMaskDialog objectId={maskGarmentId} stacks={selectedClothingArtworkLayers} template={selectedClothingTemplate} regions={selectedClothingArtworkRegions}
          colours={selectedClothingColours} artwork={selectedClothingArtwork}
          onApply={handleMultiRegionArtworkApply} onClose={() => setMaskGarmentId(null)} />}
      {garmentLibraryOpen && <GarmentTemplateBrowser
        open={garmentLibraryOpen}
        onMockup={kind=>{closeGarmentLibrary();setMockup({kind});}}
        onClose={closeGarmentLibrary}
        templates={CLOTHING_TEMPLATES}
        currentTemplateId={selectedClothingTemplate?.id || null}
        importing={clothingImporting}
        canInsert={Boolean(activeLayer && !activeLayer.locked && activeLayer.visible !== false)}
        onChoose={handleChooseClothingTemplate}
      />}
      </React.Suspense>

      {/* Toast */}

      {toast && (
        <div
          className={[
            "fixed bottom-24 right-3 z-[100] max-w-[calc(100vw-24px)] rounded-md border px-4 py-3 text-sm font-semibold sm:bottom-10 sm:right-5 sm:max-w-sm",
            toast.type === "error"
              ? "border-line bg-surface text-action"
              : "border-line bg-surface text-action",
          ].join(" ")}
        >
          {toast.message}
        </div>
      )}

      {/* Error notification */}

      {editorError && (
        <button
          type="button"
          onClick={() => {
            setEditorError(null);
          }}
          className="fixed left-3 right-3 top-20 z-[100] rounded-md border border-line bg-surface px-4 py-3 text-left text-xs text-action sm:left-1/2 sm:right-auto sm:max-w-lg sm:-translate-x-1/2"
        >
          <strong className="block">Editor error</strong>

          <span className="mt-1 block opacity-80">
            {editorError.message || String(editorError)}
          </span>

          <span className="mt-2 block text-[10px] opacity-60">
            Tap to dismiss
          </span>
        </button>
      )}
    </div>
  );
}

/*=========================================================
Export
=========================================================*/

const MemoizedFashionEditor = memo(FashionEditor);

MemoizedFashionEditor.displayName = "FashionEditor";

export default MemoizedFashionEditor;
