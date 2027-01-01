import { BookOpen, FolderOpen, Save, Download, FileText, Blend, Layers, Copy, Sparkles, SwatchBook, Scissors, MousePointer2, PenTool as PenIcon, Pencil, Eraser, Hand, Paintbrush, Minus, Shapes, Shirt, PaintBucket, Type, Image as ImageIcon, Grid2X2, Scan, CircleDot } from "lucide-react";
import { CLOTHING_ARTWORK_TYPES } from "../templates/ClothingTemplates";
import { PATTERN_REPEAT_MODES } from "../tools/PatternTool";
import { EDITOR_TOOLS } from "../useFashionEditorStore";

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

const accessoryTools=Object.entries({
  Button:"Buttons",Zipper:"Zippers",Stitch:"Stitches",Stud:"Studs",Ruffle:"Ruffles",
  Lacing:"Lacing & belts",Chain:"Chains",Shoes:"Footwear",Jewellery:"Jewellery",Decorations:"Decorations"
}).map(([kind,label])=>({id:"trim-"+kind,label,icon:CircleDot,enabled:true}));
const SHORTCUT_TOOLS = [
  ...accessoryTools,
  ...TOOL_DEFINITIONS,
  ...[
    ["open-builder","Garment builder",Scissors],["open-library","Design library",BookOpen],
    ["open-fabrics","Fabric library",SwatchBook],["open-clone","Clone Stamp",Copy],
    ["open-cutout","Select & Crop",Scissors],["open-glitter","Glitter & Crystals",Sparkles],
    ["open-inspiration","Inspiration Studio",Sparkles],["open-shading","Shading",Paintbrush],
    ["open-blend","Blend modes",Blend],["open-layers","Manage layers",Layers],
    ["open-projects","My projects",FolderOpen],["save-project","Save project",Save],
    ["export-png","Export PNG",Download],["open-pack","Technical pack",FileText]
  ].map(([id,label,icon])=>({id,label,icon,enabled:true})),
  {id:"open-trims",label:"Accessories",icon:CircleDot,enabled:true},
  {id:"open-brushes",label:"Fashion brushes",icon:Paintbrush,enabled:true},
];
const MOBILE_PRIMARY_TOOLS = [
  { id: EDITOR_TOOLS.SELECT, label: "Select" },
  { id: EDITOR_TOOLS.PENCIL, label: "Draw" },
  { id: EDITOR_TOOLS.CLOTHING, label: "Garment" },
];

const EXTRA_GROUPS = [
  ["Draw",Pencil,["select","pencil","pen","brush","open-brushes","eraser","line","shape","fill","text","pan"]],
  ["Clothing",Shirt,["clothing","open-builder","open-library"]],
  ["Fabrics",SwatchBook,["open-fabrics","pattern","pattern-mask"]],
  ["Accessories",CircleDot,["open-trims",...accessoryTools.map(t=>t.id)]],
  ["Images",ImageIcon,["image","open-cutout","open-clone","open-inspiration"]],
  ["Effects",Sparkles,["open-glitter","open-shading","open-blend"]],
  ["Layers",Layers,["open-layers"]],
  ["Projects",FolderOpen,["open-projects","save-project","export-png","open-pack"]]
].map(([name,icon,ids])=>({name,icon,tools:ids.map(id=>SHORTCUT_TOOLS.find(tool=>tool.id===id))}));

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

export {
  DEFAULT_COLOURS,
  CLOTHING_VIEW_LABELS,
  CLOTHING_GROUP_LABELS,
  CLOTHING_ARTWORK_FIT_OPTIONS,
  CLOTHING_ARTWORK_TYPE_LABELS,
  AI_FASHION_ENDPOINT,
  AI_FASHION_DEFAULT_STYLE,
  AI_FASHION_DEFAULT_NOTES,
  AI_FASHION_CLOTHING_NOTES,
  AI_FASHION_DUAL_VIEW_NOTES,
  AI_FASHION_CAPTURE_MAX_DIMENSION,
  LINE_STYLE_OPTIONS,
  LINE_CAP_OPTIONS,
  SHAPE_TYPE_OPTIONS,
  TEXT_FONT_OPTIONS,
  TEXT_WEIGHT_OPTIONS,
  TEXT_ALIGN_OPTIONS,
  TEXT_VERTICAL_ALIGN_OPTIONS,
  DEFAULT_TEXT_SETTINGS,
  IMAGE_FIT_OPTIONS,
  DEFAULT_IMAGE_SETTINGS,
  PATTERN_REPEAT_OPTIONS,
  DEFAULT_PATTERN_SETTINGS,
  SHOWCASE_DISCOVERY_ENDPOINT,
  SHOWCASE_PREVIEW_MAX_BYTES,
  SHOWCASE_MAX_TITLE_LENGTH,
  SHOWCASE_MAX_DESCRIPTION_LENGTH,
  SHOWCASE_MAX_TAG_LENGTH,
  SHOWCASE_MAX_TAGS,
  SHOWCASE_FORMAT_OPTIONS,
  INITIAL_SHOWCASE_SHARE_FORM,
  TOOL_DEFINITIONS,
  EDITOR_AI_TOOLS,
  SHORTCUT_TOOLS,
  MOBILE_PRIMARY_TOOLS,
  EXTRA_GROUPS,
  SYMMETRY_MODE_OPTIONS,
  SYMMETRY_TOOL_OPTIONS,
  DEFAULT_SYMMETRY_GUIDE_COLOUR
};
