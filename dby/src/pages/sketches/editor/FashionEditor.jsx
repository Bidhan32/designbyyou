import {
  DEFAULT_COLOURS,
  CLOTHING_VIEW_LABELS,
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
} from "./editorOptions";
import {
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
} from "./editorHelpers";
import {
  HeaderButton,
  ToolButton,
  OutlineControls,
  PenControls,
  PanelSection,
  SliderField,
  LayerNameField,
  DocumentNameField
} from "./EditorControls";

import "./CanvasToolbar.css";
import MoreCanvasTools from "./MoreCanvasTools";
import {blendName,commitBlend} from "./blendPreview.js";
import DesignComparison from "./DesignComparison";
import useDesignComparison from "./useDesignComparison";
import useEditorShortcuts from "./useEditorShortcuts";
import GuideTip from "../../../components/GuideTip";
import {nextAttempt,useGuidePreferences} from "../../../components/guidePreferences";
import { validateGuestProject } from "./guestProject";
import { beginDesignTrial, claimedEditorTrial, finishTrial, unclaimedDesign } from "../../../guestTrial";
import { useConfirmation } from "../../../components/ConfirmationProvider";
import { fashionPreviewForm, previewPng } from "../../../components/fashionPreview";
import { prepareHandoff, prepareModelHandoff, toolPath, useToolHandoff } from "../../../components/toolHandoff";
/*
=========================================================
FashionVision Professional Editor
Responsive Main Fashion Editor
Version 3.7.0 — Creator Showcase Share
=========================================================
*/

import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { getGarment3DConfig } from "../templates/GarmentTemplateRegistry";
import {canPlaceHardware,validHardware} from "./hardwareRules";
import { PenTool as PenIcon, Minus, Shirt, Maximize2, Minimize2, Scan, Undo2, Redo2, ArrowLeftRight, SlidersHorizontal, CircleDot, Plus } from "lucide-react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import API from "/src/api/axios";

import EditorCanvas from "./EditorCanvas";
import ContextActions from "./ContextActions";
import {BrushBoundary,useBoundaryPreference} from "./BrushBoundary";
import LayerItems,{SelectionActions} from "./LayerItems";
import {accessoryLabel} from "./accessoryCatalog";
import {ArrowLeft} from "lucide-react";
import { Eye, EyeOff, LockKeyhole, LockKeyholeOpen, CornerDownRight } from "lucide-react";

import { samplesArtwork, shapedShade } from "../brushes/ShadingBrush";
import useCloudAutosave from "./useCloudAutosave";
import useDraftRecovery from "./useDraftRecovery";
import { useAuth } from "../../../context/AuthContext.helpers.js";


import {splitBoard} from "./paintSelection";
import { assertProjectSize } from "./fabricStorage";
import { replaceMasks } from "./garmentMaskLayers";
import { editorMaterials } from "../../Creator/editorPackMaterials";
import { isCustomFabric } from "../brushes/CustomFabric";
import { fashionPreset } from "../brushes/StampBrush";
import { edgeStroke, garmentEdges } from "./garmentEdges.js";
import { illustrationScale } from "./illustrationScene.js";
import { cleanGarmentRegionStack } from "./GarmentArtworkCleanup";
import { DEFAULT_GARMENT_TEXT_STYLE, restyleGarmentTextLayer } from "./GarmentTextArtwork";

import ImageTool, {
  IMAGE_FILE_ACCEPT,
  createImageObject,
  loadImageAsset,
} from "../tools/ImageTool";

import ClothingTool from "../tools/ClothingTool";

import { CLOTHING_TEMPLATES, CLOTHING_ARTWORK_TYPES, createClothingTemplateFile, createClothingTemplatePreview, createClothingTemplateSvg, createClothingTemplateMetadata, getClothingTemplateColourRegions, getClothingTemplateDefaultColours, getClothingTemplateViews, getClothingTemplateArtworkRegions, isDualViewClothingTemplate, normaliseClothingTemplateArtwork } from "../templates/ClothingTemplates";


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

import { applyGarmentArtworkTransfer } from "./GarmentArtworkTransfer";
import { getPatternLayers, withPatternLayers } from "./GarmentPatternLayers";

// Keep optional studios and checkout out of the first drawing session.
const GarmentTemplateBrowser = React.lazy(() => import("./GarmentTemplateBrowser"));
const GarmentBuilder = React.lazy(() => import("./GarmentBuilder"));
const FashionEditorBookingModal = React.lazy(() => import("./FashionEditorBookingModal"));
const EditorShowcaseDialog = React.lazy(() => import("./EditorShowcaseDialog"));
const EditorPreviewDialog = React.lazy(() => import("./EditorPreviewDialog"));
import {preparePhoto} from "../tools/smartPhotoMask.js";
import {ruffleOptions,ruffleById} from "../brushes/Ruffles.js";
import {trimRecipe,canCommitTrim} from "./trimRecipe.js";
import {waistBand} from "../brushes/GarmentLaces.js";
const TrimsDialog = React.lazy(() => import("./TrimsDialog"));
const MockupStudio = React.lazy(() => import("./MockupStudio"));
const IllustrationLibrary = React.lazy(() => import("./IllustrationLibrary"));
const InspirationStudio = React.lazy(() => import("./InspirationStudio"));
const CloneStamp = React.lazy(() => import("./CloneStamp"));
const LayerBlendDialog = React.lazy(() => import("./LayerBlendDialog"));
const DesignLibrary = React.lazy(() => import("./DesignLibrary"));
const DesignWorkspace = React.lazy(() => import("../../Creator/DesignWorkspace"));
const FashionBrushDialog = React.lazy(() => import("./FashionBrushDialog"));
const GarmentSketchDialog = React.lazy(() => import("./GarmentSketchDialog"));
const ImageFabricDialog = React.lazy(() => import("./ImageFabricDialog"));
const GarmentMaskDialog = React.lazy(() => import("./GarmentMaskDialog"));
const toolFallback = <div role="status" className="fixed inset-x-0 bottom-20 z-[150] mx-auto w-fit rounded-lg bg-surface px-4 py-3 text-sm text-ink shadow-lg">Opening tool...</div>;
function prepare3D() {
  if (!navigator.connection?.saveData) void import("./Garment3DViewer").catch(() => {});
}
const EditorGuide = React.lazy(() => import("./EditorGuide"));
const Garment3DViewer = React.lazy(() => import("./Garment3DViewer"));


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

/**
 * V3 Phase 1.1 — Universal 2D multi-region colors.
 * Works with every ClothingTemplates entry, including Dress (2D-only).
 * Selection is view state only; colors persist through FashionEditor's existing bridge.
 */
import ClothingMultiRegionColourPanel from "./ClothingMultiRegionColourPanel";

/*=========================================================
Fashion Editor
=========================================================*/

function checkFabricEdit(state,object,document=state.document) {
  const objects=object?{...state.objects,[object.id]:object}:state.objects;
  assertProjectSize({document,layers:state.layers,objects:compactImageObjects(objects),symmetry:state.symmetry},4096);
}

function FashionEditor({ guest = false, designer = false }) {
  const editorEndpoint = designer ? "/designer/editor-projects" : "/creators/editor-projects";
  const editorRoute = designer ? "/designer/fashion-editor" : "/creator/fashion-editor";
  const showcaseRoute = designer ? "/designer/explore" : "/creator/showcase";
  const categoriesEndpoint = designer ? "/designer/studio/categories" : "/creators/studio/categories";
  const accessDialog = useRef(null);
  const { user: signedInUser } = useAuth();
  const [transferError, setTransferError] = useState("");
  const [incoming] = useState(() => {
    if (guest) return !signedInUser && window.location.pathname === "/try/fashion-editor" ? unclaimedDesign() : null;
    if (window.location.pathname !== editorRoute ||
        signedInUser?.role !== (designer ? "designer" : "creator")) return null;
    return claimedEditorTrial(signedInUser);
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

  const hasToolRail = useMediaQuery("(min-width: 48rem)");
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
  const [illustrating, setIllustrating] = useState(true);
  const [figurePicker, setFigurePicker] = useState(false);
  const [inspiration,setInspiration]=useState(null);
  const [cloneScene,setCloneScene]=useState(null);
  const [blendSession,setBlendSession]=useState(null);
  const [libraryOpen,setLibraryOpen]=useState(false);
  const [board,setBoard]=useState([]);
  const [pin,setPin]=useState(null);
  const [pinRight,setPinRight]=useState(false);
  useEffect(()=>{
    setBoard([]);setPin(null);setInspiration(null);
    setCloneScene(null);
    setBlendSession(null);
    setLibraryOpen(false);
  },[documentData.id,signedInUser?.id]);
  const figure = useMemo(() => Object.values(objects).find(item =>
    item.metadata?.croquis?.guideId === item.id), [objects]);
  const illustrationActive = illustrating && figure && editorViewMode === "2d";

  const [panelDrawerOpen, setPanelDrawerOpen] = useState(false);
  const locationGuide=useLocation().state?.editorGuide;
  const [initialGuide,setInitialGuide]=useState(()=>typeof locationGuide==="string"?locationGuide:null);
  const [guideOpen,setGuideOpen]=useState(Boolean(initialGuide));
  const [suggestion,suggest]=useState(null);
  const attempts=useRef(null);
  const openGuide=()=>{
    suggest(null);
    attempts.current=null;
    setMobileMenuOpen(false);
    setPanelDrawerOpen(false);
    setGuideOpen(true);
  };

  const [focusMode, setFocusMode] = useState(false);
  const shortcuts=useEditorShortcuts(signedInUser,guest,SHORTCUT_TOOLS);
  const {remember,value:{penOnly,floating}}=shortcuts;
  const [fingerHint,setFingerHint]=useState(false);
  useEffect(()=>{
    if(!fingerHint)return;
    const timer=setTimeout(()=>setFingerHint(false),6000);
    return ()=>clearTimeout(timer);
  },[fingerHint]);
  const compactTools = useMediaQuery("(max-width: 1023px), (max-height: 480px)");
  const [showOptions, setShowOptions] = useState(false);
  const optionsTrigger = useRef(null);
  const optionsPanel = useRef(null);
  const closeOptions = () => {
    setShowOptions(false);
    optionsTrigger.current?.focus({preventScroll:true});
  };
  useEffect(() => {
    if (!showOptions) return;
    if (!compactTools || editorViewMode !== "2d" || guideOpen) {
      setShowOptions(false);
      return;
    }
    optionsPanel.current?.focus({preventScroll:true});
    const outside = event => {
      if (!optionsPanel.current?.contains(event.target) && !optionsTrigger.current?.contains(event.target)) {
        setShowOptions(false);
      }
    };
    const escape = event => {
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      event.stopPropagation();
      closeOptions();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [showOptions, compactTools, editorViewMode, guideOpen]);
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
  const [builder, setBuilder] = useState(null);
  const [traceImageId,setTraceImageId] = useState(null);
  const [maskImageId,setMaskImageId] = useState(null);
  const [mockup,setMockup] = useState(null);
  const [studioFront,setStudioFront]=useState(null);
  const [trimsOpen,setTrimsOpen] = useState(false);
  const [pinRequest,setPinRequest]=useState(null);
  useEffect(()=>{if(editorViewMode==="2d")setPinRequest(null);},[editorViewMode]);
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

  const [sourceRecord,setSourceRecord]=useState(null);
  const original=!designer && !guest && sourceRecord?.projectId===cloudProjectId
    ? sourceRecord?.original : null;
  const [cloudProjectVersion, setCloudProjectVersion] = useState(null);

  const [projectLoading, setProjectLoading] = useState(Boolean(routeProjectId));

  const [projectSaving, setProjectSaving] = useState(false);
  const [saveConflict, setSaveConflict] = useState(false);
  const cloudCreateKey = useRef(null);
  const guideRole=guest?"guest":designer?"designer":"creator";
  const fabricOwner=!guest&&signedInUser?.id?guideRole+":"+signedInUser.id:null;
  const guidePrefs=useGuidePreferences(guideRole,signedInUser?.id,"editor");
  function undoWithTip(){
    undo();
    if(guideOpen || guidePrefs.muted || focusMode)return;
    if(![EDITOR_TOOLS.BRUSH,EDITOR_TOOLS.PENCIL,EDITOR_TOOLS.ERASER].includes(activeTool)){
      attempts.current=null;
      return;
    }
    const id=activeTool===EDITOR_TOOLS.BRUSH?"paint":"draw";
    attempts.current=nextAttempt(attempts.current,activeTool,Date.now());
    if(attempts.current.count===3 && guidePrefs.allowed(id)){
      suggest({id,text:id==="paint"?"Try adjusting brush size and spacing.":"Need help with drawing, erasing or zooming?"});
    }
  }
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
      if (guest) accessDialog.current?.showModal();
    } finally {
      finishTrial(incoming.id);
    }
  }, [guest, incoming, loadProject, newDocument]);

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

  const selectedAccessory=selectedObjects.length===1?accessoryLabel(selectedObjects[0]):null;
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

  const packViews = useMemo(() => {
    const views=[];
    for(const layer of layers)for(const id of layer.objectIds){
      const image = objects[id];
      if (image?.type !== "image" || typeof image.metadata?.technicalPackView !== "string") continue;
      views.push({id, layerId:layer.id, name:layer.name || image.metadata.technicalPackView,
        hidden:layer.visible === false || image.visible === false, locked:layer.locked || image.locked});
    }
    return views;
  }, [layers, objects]);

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

  const objectCount = useMemo(() => Object.keys(objects).length, [objects]);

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
    if (blendSession || (!panelDrawerOpen && !mobileMenuOpen && !focusMode)) {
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
  }, [panelDrawerOpen, mobileMenuOpen, focusMode, blendSession]);

  /*=====================================================
    Toast
    =====================================================*/

  const showToast = useCallback((message, type = "success", undoEntry = null) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }

    setToast({
      message,
      type,
      undoEntry,
    });

    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, undoEntry ? 5500 : 2800);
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
    if (!guest) navigate(editorRoute, {
      replace: true,
    });

    window.requestAnimationFrame(fitCanvas);

    showToast("New design created.");
  }, [confirmReplaceDocument, newDocument, guest, navigate, editorRoute, fitCanvas, showToast]);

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
        if (!guest) navigate(editorRoute, {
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
    [loadProject, guest, navigate, editorRoute, fitCanvas, showToast],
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
            `${editorEndpoint}/${encodeURIComponent(cloudProjectId)}`,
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
            editorEndpoint,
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
            `${editorRoute}/${encodeURIComponent(savedProjectId)}`,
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

        // A retry can recover a previous create, without saving the current canvas.
        // Keep that project ID for the next versioned save, but never book it yet.
        if (options.bookingPreview && response.data?.reused) {
          throw new Error("Recovered an earlier project save. Retry to attach your latest design.");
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

        if (options.bookingPreview) throw normalizedError;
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
    [guest, projectLoading, routeProjectId, cloudProjectId, cloudProjectVersion, getProjectData, documentData.name, setSaving, requireCreator, showToast, setSaveError, editorEndpoint, markSaved, markDraftSaved, navigate, editorRoute],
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
    navigate(editorRoute, { replace: true });
    window.requestAnimationFrame(fitCanvas);
    showToast("Draft recovered as a separate copy. The original draft remains until you remove it.");
  };
  async function goBack(){
    if(editorViewMode==="3d"){setEditorViewMode("2d");return;}
    if(panelDrawerOpen||showOptions||mobileMenuOpen){
      setPanelDrawerOpen(false);setShowOptions(false);setMobileMenuOpen(false);return;
    }
    if(projectLoading||saveInFlightRef.current)return;
    const current=useFashionEditorStore.getState;
    if(current().history.transaction)return showToast("Finish your current edit first.","info");
    if(current().persistence.dirty){
      if(guest){
        if(!await confirmAction({title:"Leave the editor?",description:"This guest design has unsaved changes. Leaving will discard them.",label:"Leave without saving"}))return;
      }else if(!await handleSaveProject(null,{silent:true})||current().persistence.dirty){
        return showToast("Your changes could not be saved. Retry or download a copy before leaving.","error");
      }
    }
    if(window.history.state?.idx>0)navigate(-1);
    else navigate(guest?"/":designer?"/designer/projects":"/creator/projects");
  }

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
    navigate(designer ? "/designer/projects" : "/creator/projects");
  };

  const handleCloseDesignerBooking = useCallback(() => {
    setDesignerBookingOpen(false);
    setDesignerBookingPreview("");
  }, []);

  // Reconcile redirected Stripe payments using the existing backend verifier.
  // Do not infer payment success from URL parameters or client-side state.
  const stripeReturnHandledRef = useRef(false);
  useEffect(() => {
    if (designer || guest || stripeReturnHandledRef.current) return;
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
  }, [designer, guest, showToast]);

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
        "This design has unsaved changes. Leave the Fashion Editor?",
      );

      if (!confirmed) {
        return;
      }
    }

    navigate(showcaseRoute);
  }, [requireCreator, persistence.dirty, navigate, showcaseRoute]);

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
          `${editorEndpoint}/${encodeURIComponent(requestedProjectId)}`,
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

        setSourceRecord({projectId:String(projectRecord.id),original:projectRecord.original});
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
  }, [routeProjectId, loadProject, fitCanvas, showToast, editorEndpoint]);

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

  function captureArtwork(excludeId,maxEdge=960){
    const stage=stageRef.current;
    const artwork=stage?.findOne(".fashion-editor-artwork-group");
    if(!artwork)throw Error("Wait for the drawing to load.");
    const {width,height}=documentData;
    const scale=artwork.scaleX();
    const editing=excludeId ? objects[excludeId] : null;
    const original=editing && artwork.findOne(node=>node.id()===editing.id);
    const handles=stage.findOne(".fashion-editor-selection-transformer");
    const hidden=[handles,original].filter(node=>node?.visible());
    try{
      hidden.forEach(node=>node.hide());
      // Render a bounded copy directly from the artwork without resizing
      // the main stage or capturing the user's selection and grid.
      const image=artwork.toCanvas({x:artwork.x(),y:artwork.y(),width:width*scale,height:height*scale,
        pixelRatio:maxEdge/(Math.max(width,height)*scale)});
      return {image,width,height,background:documentData.background,
        existing:editing && {x:editing.x,y:editing.y,width:editing.width,height:editing.height},
        transform:editing && {rotation:editing.rotation,scaleX:editing.scaleX,scaleY:editing.scaleY,
          skewX:editing.skewX,skewY:editing.skewY,offsetX:editing.offsetX,offsetY:editing.offsetY}};
    }finally{
      hidden.forEach(node=>node.show());
    }
  }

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

  const highResScale=illustrationScale(documentData.width,documentData.height);
  const handleExportPng = useCallback((highResolution=false) => {
    if (requireCreator()) return;
    setMobileMenuOpen(false);

    if (exporting) {
      return;
    }

    setExporting(true);

    try {
      const scale=highResolution===true ? highResScale : 1;
      const dataUrl = captureStagePngDataUrl({ pixelRatio:scale });
      if(!dataUrl?.startsWith("data:image/png")) throw Error("PNG export was too large.");
      downloadDataUrl(`${createSafeFilename(documentData.name)}${scale>1?"-hd":""}.png`, dataUrl);

      showToast("PNG exported.");
    } catch (error) {
      console.error(error);

      setEditorError(error);

      showToast("PNG export failed.", "error");
    } finally {
      setExporting(false);
    }
  }, [requireCreator, exporting, captureStagePngDataUrl, documentData.name, showToast, highResScale]);

  /*=====================================================
    Share to Showcase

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
        API.get(categoriesEndpoint, {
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
  }, [categoriesEndpoint]);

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
          `${editorEndpoint}/${encodeURIComponent(savedProjectId)}/share`,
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

        showToast("Design shared to Showcase.");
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
    [showcaseSharing, projectLoading, projectSaving, objectCount, showcaseShareForm.title, showcaseShareForm.description, showcaseShareForm.category_id, showcaseShareForm.format, showcaseShareForm.allow_remix, showcaseMetadataLoading, showcaseMetadataError, showcaseMetadataReady, selectedShowcaseCategory, selectedShowcaseStyle, selectedShowcaseGarment, selectedShowcaseTermIds, showcaseTags, showcaseTagInput, handleSaveProject, captureShowcasePreviewAsset, editorEndpoint, showToast],
  );


  const handleOpenDesignerBooking = useCallback(() => {
    if (designer || requireCreator()) return;
    setMobileMenuOpen(false);
    if (original?.unavailable) {
      showToast("The original publication is unavailable. You can still edit and save your copy.","error");
      return;
    }
    if (projectLoading || projectSaving || saveInFlightRef.current || showcaseSharing) return;
    if (objectCount <= 0) {
      showToast("Create or add a design before booking a designer.", "error");
      return;
    }
    try {
      const dimension = Math.max(1, numberOr(documentData.width, 1), numberOr(documentData.height, 1));
      const preview=captureStagePngDataUrl({ pixelRatio: Math.min(1024 / dimension, 1) });
      setDesignerBookingPreview(preview?.startsWith("data:image/png;base64,") ? preview : "");
    } catch {
      setDesignerBookingPreview("");
    }
    setDesignerBookingOpen(true);
  }, [original, designer, requireCreator, projectLoading, projectSaving, showcaseSharing, objectCount, showToast, documentData.width, documentData.height, captureStagePngDataUrl]);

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

  async function openDesignWorkspace(useImage=false,startInPack=false){
    if (designer || requireCreator()) return;
    try{
      if(!objectCount)return showToast("Add a garment or image first.");
      const image=useImage?selectedImageObject:null;
      const front=image?(image.src||image.dataUrl||image.source||image.imageSource||image.asset?.dataUrl):
        captureStagePngDataUrl({pixelRatio:Math.min(1,1536/Math.max(documentData.width,documentData.height))});
      if(!front)throw new Error();
      const revision=useFashionEditorStore.getState().revision;
      const template=image && (selectedClothingTemplate || CLOTHING_TEMPLATES.find(t=>t.id===image.metadata?.paintStudio?.templateId));
      const views=template?await splitBoard(front,createClothingTemplateSvg(template)):{front};
      const materialSource=editorMaterials(objects,layers,documentData.fabricBrushes,image);
      setStudioFront({...views,materialSource,startInPack,designId:["editor",documentData.id,image?.id||"canvas",revision].join("-")});
      setMobileMenuOpen(false);
    }catch{showToast("Wait for the design to load and try again.","error");}
  }

  const handleOpenCreativeTool = async (destination, sourceImage, modelBlob) => {
    if (designer || requireCreator()) return;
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
    if (designer || requireCreator()) return;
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
  }, [designer, requireCreator, aiFashionGenerating, objectCount, showToast, aiReference, selectedClothingTemplate, selectedClothingDualView, aiPreviewInstructions, selectedClothingColours, selectedClothingArtwork, documentData.width, documentData.height, captureStagePngDataUrl]);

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
    if (designer || requireCreator()) return;
    setMobileMenuOpen(false);
    setAiReference(selectedClothingTemplate && objectCount === 1 ? "garment" : "canvas");
    setAiFashionPreviewOpen(true);

  }, [designer, requireCreator, selectedClothingTemplate, objectCount]);

  /*=====================================================
    Layer Helpers
    =====================================================*/

  const handleMoveLayerUp = useCallback(
    (layerId) => {
      const index = layers.findIndex((layer) => layer.id === layerId);

      if (index < 0 || index >= layers.length - 1) {
        return;
      }

      if (!moveLayer(layerId, index + 1)) showToast("Keep clipped paint above its base layer.","info");
    },
    [layers, moveLayer, showToast],
  );

  const handleMoveLayerDown = useCallback(
    (layerId) => {
      const index = layers.findIndex((layer) => layer.id === layerId);

      if (index <= 0) {
        return;
      }

      if (!moveLayer(layerId, index - 1)) showToast("Keep clipped paint above its base layer.","info");
    },
    [layers, moveLayer, showToast],
  );

  function deleted(message){
    showToast(message,"success",useFashionEditorStore.getState().history.past.at(-1));
  }
  async function removeItems(ids=selectedObjectIds,clear=false){
    const current=useFashionEditorStore.getState;
    const state=current();
    if(!ids.length||state.history.transaction)return;
    const unlocked=new Set(state.layers.filter(l=>!l.locked).map(l=>l.id));
    const targets=ids.filter(id=>unlocked.has(state.objects[id]?.layerId)&&!state.objects[id].locked);
    if(!targets.length)return showToast("Unlock the object and its layer first.","info");
    const linked=state.layers.some(l=>l.clipObjectId&&targets.includes(l.clipObjectId));
    const label=clear?"Clear layer":"Delete "+targets.length+" item"+(targets.length===1?"":"s");
    if(clear||ids.length>1||linked){
      if(!await confirmAction({title:label+"?",label,description:
        (clear?"Remove all unlocked items from this layer?":"Remove the selected artwork?")+
        (targets.length<ids.length?" Locked items will stay.":"")+
        (linked?" Clipped layers will be unlinked and hidden.":"")}))return;
    }
    if(current().document!==state.document||current().history.transaction)return;
    if(deleteObjects(targets,label))deleted(targets.length===1?"Item deleted.":targets.length+" items deleted.");
  }
  async function handleDeleteActiveLayer(){
    if(!activeLayer||activeLayer.locked)return;
    if(layers.length===1)return removeItems(activeLayer.objectIds,true);
    if(activeLayer.objectIds.some(id=>objects[id]?.locked))return showToast("Unlock the items in this layer first.","info");
    const linked=layers.some(item=>item.clipTo===activeLayer.id);
    if(!await confirmAction({title:"Delete this layer?",label:"Delete layer",
      description:`Remove "${activeLayer.name}" and all objects inside it?`+
        (linked?" Clipped layers will be unlinked and hidden. Their artwork will be kept.":"")}))return;
    const state=useFashionEditorStore.getState();
    if(state.document===documentData&&!state.history.transaction&&deleteLayer(activeLayer.id))deleted("Layer deleted.");
  }

  function selectLayerItem(item,multi){
    setActiveTool(EDITOR_TOOLS.SELECT);
    setActiveLayer(item.layerId);
    const state=useFashionEditorStore.getState();
    if(multi)state.toggleObjectSelection(item.id);
    else {state.selectObjects([item.id]);setPanelDrawerOpen(false);}
  }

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

      setFillSettings({ color: colour, fillType: "solid", mode: "solid" });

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

          if(operation?.maskTarget && (currentObject!==operation.maskTarget || currentLayer.visible===false ||
            currentObject.visible===false || state.document.id!==operation.projectId))
            throw Error("The image changed. Reopen Pattern Mask to edit the current version.");
          if(operation?.trimRecipe&&!canCommitTrim(state,operation.target))throw Error("The trim changed. Reopen it before applying edits.");
          if(operation?.illustrationAccessory?.footwear &&
            (currentLayer.visible===false || currentObject.visible===false ||
              currentObject.metadata?.illustrationAccessory!==operation.originalShoe))
            throw Error("The shoes changed. Reopen them before applying edits.");
          if (operation?.fabricMask) checkFabricEdit(state,{
            ...currentObject,src:asset.dataUrl,source:asset.dataUrl,dataUrl:asset.dataUrl,imageSource:asset.dataUrl,
            metadata:{...currentObject.metadata,fabricMask:operation.fabricMask},
          });
          const changed=updateObject(
            currentObject.id,
            {
              ...(operation?.illustrationAccessory?.footwear && operation.shoeBounds),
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
                illustrationAccessory: operation?.illustrationAccessory || null,
                trimKey:operation?.trimKey||null,
                trimRecipe:operation?.trimRecipe||null,
                inspiration: null,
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
            operation?.illustrationAccessory || operation?.trimRecipe ? "Edit accessory" : operation?.mockup ? "Edit paint layers" : operation ? "Apply image fabric" : "Replace image",
          );

          if(operation?.maskTarget && !changed)
            throw Error("The fabric edit could not be applied. Check the layer and try again.");
          if((operation?.trimRecipe || operation?.illustrationAccessory?.footwear)&&!changed)
            throw Error("Could not update this accessory. Check its layer and try again.");
          showToast(operation?.illustrationAccessory || operation?.trimRecipe ? "Accessory updated." : operation?.mockup ? "Artwork applied." : operation ? "Fabric applied." : "Image replaced.");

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
    async (template, colours = null) => {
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
        const file = createClothingTemplateFile(template, colours);

        const image = await loadImageAsset(file);
        const asset = template.recipe
          ? {...image, modularGarment:createClothingTemplateMetadata(template,colours)}
          : image;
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
    async (regionId, type, file, recipe=null, replaceId=null) => {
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
        if(recipe&&!canCommitTrim(liveState,selectedImageObject))return false;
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
        if (replaceId&&!stack.logos.some(logo=>logo.id===replaceId&&logo.trimRecipe))return false;
        if (!replaceId && !isPattern && stack.logos.length >= 24) {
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
          ...(recipe&&{trimRecipe:recipe}),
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
          : { ...stack, logos: replaceId?stack.logos.map(logo=>logo.id===replaceId?
              {...logo,source:entry.source,trimRecipe:recipe}:logo):[...stack.logos, entry] };
        const flattened = await flattenRegionArtworkStack(
          selectedClothingTemplate?.id || "tshirt",
          regionId,
          nextStack,
        );
        if (garmentLayerRevisionRef.current.get(jobKey) !== version)
          return false;
        const latest=useFashionEditorStore.getState();
        const selectedNow = latest.selectedObjectIds;
        if (selectedNow.length !== 1 || selectedNow[0] !== originalObjectId)
          return false;
        if(recipe&&!canCommitTrim(latest,liveObject))return false;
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
            replaceId?"Accessory updated.":`${isPattern ? "Pattern" : "Logo"} added without replacing other layers.`,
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
    if(isDesktopPanel)setFocusMode(false);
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
    if(isDesktopPanel)setFocusMode(false);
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
    suggest(null);
    remember(toolId);
    const blocked=(message,id)=>{
      showToast(message);
      suggest({id,text:id==="layers"?"Learn how to unlock a layer before editing.":"See how to apply fabric to a selected area."});
    };
    if (toolId === EDITOR_TOOLS.PATTERN_MASK) {
      const uploaded = obj => obj?.type === OBJECT_TYPES.IMAGE && !resolveClothingTemplate(obj);
      const available = Object.values(objects).filter(obj=>obj?.type === OBJECT_TYPES.IMAGE &&
        !obj.locked && obj.visible !== false && layers.some(layer=>layer.id===obj.layerId && !layer.locked && layer.visible!==false));
      const target = selectedImageObject || (!selectedObjects.length && available.length===1 ? available[0] : null);
      if (uploaded(target)) {
        if (selectedImageLocked || !available.includes(target)) return blocked("Unlock the image to edit its fabric.","layers");
        if (!selectedImageObject) useFashionEditorStore.getState().selectObjects([target.id]);
        setPanelDrawerOpen(false);
        setMobileMenuOpen(false);
        setMaskImageId(target.id);
        return;
      }
      if (!selectedObjects.length && available.length>1 && available.some(uploaded)) {
        setActiveTool(EDITOR_TOOLS.SELECT);
        return blocked("Select an image or garment, then tap Pattern Mask.","mask");
      }
      let garment = selectedClothingArtworkEditable ? selectedImageObject : null;
      if (!selectedObjects.length) {
        const candidates = Object.values(objects).filter(obj => obj?.type === OBJECT_TYPES.IMAGE &&
          resolveClothingTemplate(obj)?.editableArtwork && !obj.locked && obj.visible !== false &&
          layers.some(layer => layer.id === obj.layerId && !layer.locked && layer.visible !== false));
        if (candidates.length === 1) {
          garment = candidates[0];
          useFashionEditorStore.getState().selectObjects([garment.id]);
        } else if (candidates.length > 1) return blocked("Select one garment first, then tap Pattern Mask.","mask");
        else if (!Object.keys(objects).length) {
          setGarmentLibraryOpen(true);
          showToast("Place a garment on the canvas, then tap Pattern Mask.");
          return;
        }
      }
      if (garment) {
        if (selectedImageLocked) return blocked("Unlock the garment to edit its fabric.","layers");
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
  }, [remember, setActiveTool, selectedClothingArtworkEditable, selectedImageObject, selectedImageLocked,
    selectedObjects, objects, layers, showToast]);

  const customId = isCustomFabric(brush.fashion?.id) ? brush.fashion.id : null;
  const fashionBrush = customId ? documentData.fabricBrushes?.find(item=>item.id===customId)
    : fashionPreset(brush.fashion?.id);
  // Undoing an import or switching projects must not leave an invisible brush active.
  useEffect(()=>{
    if (customId && !fashionBrush) setBrushSettings({fashion:null});
  },[customId,fashionBrush,setBrushSettings]);
  const changeBoundary=useBoundaryPreference(setFillSettings);
  const [findingClothes,setFindingClothes]=useState(false);
  useEffect(()=>{
    setFindingClothes(false);
    if(!fill.stayInside||activeTool!==EDITOR_TOOLS.BRUSH)return;
    let live=true;
    // Warm only the top visible photo. Additional photos load on demand.
    const timer=setTimeout(()=>{
      const images=stageRef.current?.find(".fashion-editor-image-geometry")||[];
      const state=useFashionEditorStore.getState();
      for(let i=images.length-1;i>=0;i--){
        const node=images[i],root=node.findAncestor(".fashion-editor-image-object");
        const item=state.objects[root?.id()],meta=item?.metadata;
        if(!item||!node.isVisible()||!node.image()||meta?.croquis||meta?.trimKey||meta?.illustrationAccessory||meta?.panelFill)continue;
        try{
          const {pending}=preparePhoto(node.image());
          if(pending){
            setFindingClothes(true);
            pending.then(()=>{if(live)setFindingClothes(false);});
          }
        }catch{ /* The brush reports unreadable photos when tapped. */ }
        break;
      }
    },80);
    return ()=>{live=false;clearTimeout(timer);};
  },[fill.stayInside,activeTool,documentData.id]);
  const activePrint=brush.fashion?.ruffle?.fabricId;
  useEffect(()=>{
    if(activePrint&&!documentData.fabricBrushes?.some(item=>item.id===activePrint))
      setBrushSettings({fashion:null});
  },[activePrint,documentData.fabricBrushes,setBrushSettings]);
  const selectedStroke = selectedObjects.length === 1 && selectedObjects[0]?.type === OBJECT_TYPES.BRUSH &&
    fashionPreset(selectedObjects[0]?.fashion?.id) ? selectedObjects[0] : null;
  function openFashionBrushes(stroke = null, followEdge = false, settings = null) {
    remember("open-brushes");
    setPanelDrawerOpen(false);
    setTrimsOpen(false);
    setFashionDialog({
      target: stroke?.id,
      seam: stroke?.fashion?.ruffle?.path==="edge"?stroke.flatPoints:null,
      edges: !stroke && selectedClothingTemplate && !selectedImageLocked ? garmentEdges(selectedClothingTemplate) : [],
      garment: selectedImageObject,
      initial: settings ?? (followEdge && fashionBrush?.group!=="Trims" ? fashionPreset("ruffle") : stroke ? {
        ...stroke.fashion, color: stroke.color, size: stroke.strokeWidth, opacity: stroke.strokeOpacity,
      } : fashionBrush ? {
        ...brush.fashion, color: colours.primary, size: brush.size, opacity: brush.opacity,
      } : {}),
    });
  }
  function addRuffleFabric(fabric){
    const state=useFashionEditorStore.getState();
    const fabrics=state.document.fabricBrushes||[];
    const existing=fabrics.find(item=>item.src===fabric.src);
    if(existing)return existing.id;
    checkFabricEdit(state,null,{...state.document,fabricBrushes:[fabric,...fabrics]});
    state.addFabricBrush(fabric);
    if(!useFashionEditorStore.getState().document.fabricBrushes?.some(item=>item.id===fabric.id))
      throw Error("Could not save this fabric in the project.");
    return fabric.id;
  }
  function applyFashionBrush({id, name, color, size, spacing, opacity, straight, hardware, slider, weight, finish, fabricAngle=0,
    studFinish,studAccent,align,ruffle,
    blendMode="source-over", flip=false, light=id==="gloss"?"#ffffff":"#fff4dc", taper=.55,
    lightPosition=1, strength=.5, reverse=false}, fabric, panel=false, edge=null, garment=fashionDialog?.garment) {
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
    if(ruffleById(id)){
      fashion.ruffle=ruffleOptions(id,ruffle,straight);
      if(edge)fashion.ruffle.path="edge";
      else if(!fashionDialog?.target&&fashion.ruffle.path==="edge")fashion.ruffle.path="freehand";
      fashion.straight=fashion.ruffle.path==="straight";
    }
    if(id.startsWith("stud-"))Object.assign(fashion,{studFinish,studAccent,align});
    if (fashionPreset(id)?.group==="Trims") fashion.reverse=reverse;
    if (samplesArtwork(id)) {
      color=colours.primary;
      fashion.strength=strength;
    }
    else if (fashionPreset(id)?.group==="Shading") fashion.blendMode=blendMode;
    if (shapedShade(id)) Object.assign(fashion,{light,flip,taper,lightPosition});
    if (fashionPreset(id)?.group==="Fabrics") fashion.fabricAngle=fabricAngle;
    if(finish&&fashionPreset(id)?.group==="Fabrics"&&!isCustomFabric(id))fashion.finish=finish;
    if (id.startsWith("cord-") && hardware) fashion.hardware=hardware;
    if (id.startsWith("zip-")) {
      if (hardware) fashion.hardware = hardware;
      if (slider != null && id !== "zip-two") fashion.slider = slider;
    }
    if (weight != null) fashion.weight = weight;
    if(edge){
      const state=useFashionEditorStore.getState();
      const image=garment;
      if (!image || image!==state.objects[image.id] || image.locked || image.visible===false)
        throw Error("Select the garment again before applying the trim.");
      const stroke=edgeStroke(image,edge,{fashion,color,size,opacity});
      if (!state.addObject(stroke,{label:"Follow garment edge"}))
        throw Error("Unlock the garment layer to add this trim.");
      setActiveTool(EDITOR_TOOLS.SELECT);
      showToast("Trim added as a separate editable stroke.");
    } else if (fashionDialog?.target) {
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
      if (panel) {
        setFillSettings({mode:"solid",fillType:"solid",color,opacity,panelFabric:{id,name,spacing,fabricAngle,finish:fashion.finish}});
        handleEditorToolSelection(EDITOR_TOOLS.FILL);
        showToast("Tap inside a closed drawing to fill it with "+name+".");
      } else {
        setFillSettings({panelFabric:null});
        handleEditorToolSelection(EDITOR_TOOLS.BRUSH);
      }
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

  function openLibrary(){
    setMobileMenuOpen(false);
    if(requireCreator()||!signedInUser?.id)return;
    setPanelDrawerOpen(false);
    setShowOptions(false);
    setLibraryOpen(true);
  }

  const blendBlocked = editorViewMode!=="2d" ? "Switch to 2D to preview blending."
    : activeLayer?.locked || activeLayer?.visible===false ? "Show and unlock this layer to preview blending."
    : !activeLayer?.objectIds.length ? "Add artwork to preview blending." : "";

  function openBlendPreview(){
    if(blendBlocked || projectLoading)return;
    const artwork=stageRef.current?.findOne(".fashion-editor-artwork-group");
    const node=artwork?.findOne(item=>item.id()===activeLayer.id && item.hasName("fashion-editor-logical-layer"));
    if(!node?.isVisible())return showToast("Wait for the layer to load and try again.","error");
    const hasBase=layers.slice(0,layers.indexOf(activeLayer))
      .some(layer=>layer.visible!==false && layer.opacity>0 && layer.objectIds.length);
    setBlendSession({layer:activeLayer,node,capture:captureArtwork,hasBase});
  }

  function openClone(){
    setPanelDrawerOpen(false);
    setMobileMenuOpen(false);
    setShowOptions(false);
    if(!activeLayer || activeLayer.locked || activeLayer.visible===false)
      return showToast("Choose a visible, unlocked layer for the clone.","error");
    if(!objectCount)return showToast("Add a reference image or draw something to sample first.");
    try{
      const edge=Math.min(2048,Math.max(documentData.width,documentData.height));
      const scene=captureArtwork(null,edge);
      scene.image.getContext("2d").getImageData(0,0,1,1);
      const target=selectedImageObject||selectedPatternMaskShape;
      const artwork=stageRef.current.findOne(".fashion-editor-artwork-group");
      const active=artwork.findOne(item=>item.id()===activeLayer.id);
      if(active?.isVisible()){
        const scale=artwork.scaleX();
        scene.layerSource=active.toCanvas({x:artwork.x(),y:artwork.y(),
          width:scene.width*scale,height:scene.height*scale,pixelRatio:edge/(Math.max(scene.width,scene.height)*scale)});
      }
      const node=target && artwork.findOne(item=>item.id()===target.id);
      if(node?.isVisible()){
        const scale=artwork.scaleX();
        scene.selection=node.toCanvas({x:artwork.x(),y:artwork.y(),
          width:scene.width*scale,height:scene.height*scale,pixelRatio:edge/(Math.max(scene.width,scene.height)*scale)});
        scene.selection.getContext("2d").getImageData(0,0,1,1);
        scene.patternShape=Boolean(selectedPatternMaskActive);
        const geometry=node.findOne?.(".fashion-editor-image-geometry");
        const masks=target.metadata?.fabricMask?.layers?.filter(layer=>!layer.hidden);
        if(geometry && masks?.length){
          scene.maskData={layers:masks,matrix:geometry.getAbsoluteTransform(artwork).getMatrix().slice(),
            width:geometry.width(),height:geometry.height(),crop:geometry.crop(),
            naturalWidth:geometry.image().width,naturalHeight:geometry.image().height};
        }
      }
      setCloneScene({...scene,layerId:activeLayer.id,project:documentData.id});
    }catch{showToast("Could not sample this canvas. Check that your images have loaded.","error");}
  }

  function applyClone(pieces){
    const state=useFashionEditorStore.getState();
    const {project,layerId}=cloneScene;
    const layer=state.layers.find(item=>item.id===layerId);
    if(state.document.id!==project || state.document.width!==cloneScene.width ||
      state.document.height!==cloneScene.height || state.activeLayerId!==layerId ||
      !layer || layer.locked || layer.visible===false)throw Error("The canvas changed. Reopen Clone Stamp.");
    const objects={...state.objects};
    const images=pieces.map(({src,width,height,bounds},index)=>{
      const name="Clone stroke "+(index+1);
      const image=createImageObject({id:crypto.randomUUID(),layerId,bounds,
        asset:{dataUrl:src,naturalWidth:width,naturalHeight:height,mimeType:"image/png",name:name+".png"}});
      image.name=name;
      objects[image.id]=image;
      return image;
    });
    assertProjectSize({document:state.document,layers:state.layers,objects:compactImageObjects(objects),
      symmetry:state.symmetry},4096+images.length*128);
    if(!state.addObjects(images,{label:"Clone stamp",newLayerName:"Clone Stamp"}).length)
      throw Error("Could not place the clone. Check the active layer.");
    setActiveTool(EDITOR_TOOLS.SELECT);
    setCloneScene(null);
    showToast("Clone Stamp layer added. Select individual strokes to adjust them.");
  }

  function openInspiration(edit=false){
    setPanelDrawerOpen(false);
    setMobileMenuOpen(false);
    setShowOptions(false);
    setInspiration({editing:edit?selectedImageObject:null});
  }

  function useInspiration(kind,piece){
    const state=useFashionEditorStore.getState();
    if(state.document.id!==documentData.id)throw Error("Reopen Inspiration Studio for this project.");
    if(kind==="fabric"){
      const fabrics=state.document.fabricBrushes||[];
      const existing=fabrics.find(item=>item.src===piece.src);
      if(!existing){
        checkFabricEdit(state,null,{...state.document,fabricBrushes:[piece,...fabrics]});
        state.addFabricBrush(piece);
        if(!useFashionEditorStore.getState().document.fabricBrushes.some(item=>item.id===piece.id))
          throw Error("This texture could not be saved. Try a smaller selection.");
      }
      const fabric=existing||piece;
      setFashionDialog({initial:{...fashionPreset(fabric.id),name:fabric.name}});
      return;
    }
    const {src,width,height,base,settings}=piece;
    if(kind==="warp"){
      setMockup({source:src,placing:true,inspirationCopy:true});
      return;
    }
    const old=inspiration.editing;
    const layerId=old?.layerId||state.activeLayerId;
    const layer=state.layers.find(item=>item.id===layerId);
    if(!layer||layer.locked||!layer.visible)throw Error("Choose a visible, unlocked layer.");
    const metadata={inspiration:{base,settings,swatch:piece.swatch,palette:piece.palette,name:piece.name},originalWidth:width,originalHeight:height};
    if(old){
      if(state.objects[old.id]!==old||old.locked||selectedImageObject!==old)throw Error("Select the piece again.");
      const nextWidth=old.width*(width/height)/(old.naturalWidth/old.naturalHeight);
      const patch={src,source:src,dataUrl:src,imageSource:src,naturalWidth:width,naturalHeight:height,
        aspectRatio:width/height,width:nextWidth,x:old.x+(old.width-nextWidth)/2,
        metadata:{...old.metadata,...metadata}};
      checkFabricEdit(state,{...old,...patch});
      if(!updateSelectedImage(patch,"Adjust inspiration piece"))throw Error("Unlock this piece first.");
    }else{
      const scale=.6*Math.min(state.document.width/width,state.document.height/height);
      const image=createImageObject({id:crypto.randomUUID(),layerId,
        asset:{dataUrl:src,naturalWidth:width,naturalHeight:height,mimeType:"image/png",name:"Inspiration piece.png"},
        bounds:{width:width*scale,height:height*scale,x:(state.document.width-width*scale)/2,y:(state.document.height-height*scale)/2}});
      image.metadata={...image.metadata,...metadata};
      checkFabricEdit(state,image);
      if(!state.addObject(image,{label:"Add inspiration piece"}))throw Error("Could not add this piece.");
    }
    setActiveTool(EDITOR_TOOLS.SELECT);
    showToast(old?"Piece updated.":"Piece added. Select it to resize or edit its finish.");
  }

  function openBuilder(edit = false) {
    closeGarmentLibrary();
    setPanelDrawerOpen(false);
    setBuilder(edit ? {initial:{
      object:selectedImageObject, template:selectedClothingTemplate,
      colours:{...selectedImageObject.metadata?.inactivePanelColours,...selectedClothingColours},
      artwork:{...selectedImageObject.metadata?.inactivePanelArtwork,...selectedClothingArtwork},
    }} : {});
  }

  function applyBuilder(template, colours) {
    if (!builder.initial) return handleChooseClothingTemplate(template,colours);
    const current = useFashionEditorStore.getState().objects[builder.initial.object.id];
    if (current !== builder.initial.object || current !== selectedImageObject) return false;
    const previous = current.metadata || {};
    const artwork = builder.initial.artwork;
    const metadata = createClothingTemplateMetadata(template,colours,artwork);
    const src = createClothingTemplatePreview(template,metadata.clothingColours,metadata.clothingArtwork);
    if (!src) return false;
    const hidden = map => Object.fromEntries(Object.entries(map).filter(([id])=>!Object.hasOwn(template.defaultColours,id)));
    return updateSelectedImage({
      src, source:src, dataUrl:src, imageSource:src, fileName:template.fileName, mimeType:"image/svg+xml",
      metadata:{...previous,...metadata, inactivePanelArtwork:hidden(artwork), inactivePanelColours:hidden(colours),
        originalFileName:template.fileName, clothingUpdatedAt:new Date().toISOString()},
    },"Edit modular garment");
  }

  /*=====================================================
    Right Panel Content
    =====================================================*/

  const maskTarget=selectedObjects.length===1 && selectedObjects[0].layerId===activeLayerId
    && selectedObjects[0].visible!==false ? selectedObjects[0] : null;
  function createClippedPaint(objectId=null) {
    const id=useFashionEditorStore.getState().addClippedLayer(activeLayerId,objectId);
    if(!id) return showToast("Choose a visible base layer with artwork first.","info");
    setPanelDrawerOpen(false);
    if (![EDITOR_TOOLS.PENCIL,EDITOR_TOOLS.PEN,EDITOR_TOOLS.BRUSH].includes(activeTool))
      handleEditorToolSelection(EDITOR_TOOLS.PENCIL);
    showToast("Clipping is on. Paint stays inside the visible base.");
  }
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
            {selectedObjectIds.length>0&&<div className="sticky top-0 z-10 flex items-center justify-between gap-1 border-b border-line bg-surface px-3 text-xs">
              <button type="button" className="min-h-11" onClick={()=>useFashionEditorStore.getState().clearSelection()}>Deselect all</button>
              <button type="button" data-guide="delete-selection" className="min-h-11 font-semibold text-action" onClick={()=>removeItems()}>Delete selected ({selectedObjectIds.length})</button>
            </div>}
            <PanelSection
              title="Layers"
              action={
                <button
                  type="button"
                  data-guide="add-layer" onClick={() => addLayer()}
                  className="rounded-md bg-action px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-on-action hover:bg-action hover:text-on-action"
                >
                  + Add
                </button>
              }
            >
              <div className="space-y-2">
                {activeLayer && <div className="space-y-1 pb-2">
                  <button type="button" disabled={!!blendBlocked || projectLoading} aria-haspopup="dialog"
                    className="min-h-11 w-full rounded-lg border border-line text-xs font-semibold text-action disabled:opacity-50"
                    data-guide="blend" onClick={openBlendPreview}>Preview blend modes &middot; {blendName(activeLayer.blendMode)}</button>
                  {blendBlocked && <p className="text-xs text-muted">{blendBlocked}</p>}
                  {activeLayer.clipTo && <button type="button" disabled={activeLayer.locked}
                    className="min-h-11 w-full rounded-lg border border-line text-xs font-semibold text-action disabled:opacity-50"
                    onClick={()=>useFashionEditorStore.getState().setLayerClip(activeLayer.id,null)}>Release clipping mask</button>}
                  <button type="button" className="min-h-11 w-full rounded-lg border border-line px-2 text-xs font-semibold text-action hover:bg-subtle"
                    data-guide="clip-paint" onClick={()=>createClippedPaint()}>+ Clip paint to layer</button>
                  {maskTarget && <button type="button" className="min-h-11 w-full rounded-lg bg-action px-2 text-xs font-semibold text-on-action"
                    onClick={()=>createClippedPaint(maskTarget.id)}>+ Clip to selected {maskTarget.metadata?.panelFill?"panel":"object"}</button>}
                  <p className="text-xs text-muted">Paint inside visible pixels. Stack masks to narrow the area, or select one filled panel.</p>
                  {layers.indexOf(activeLayer)>0 &&
                    <label className="block pt-1 text-xs">Clip current layer to
                      <select className="mt-1 h-11 w-full rounded-lg border border-line bg-surface px-2"
                        disabled={activeLayer.locked} value={activeLayer.clipObjectId ? "__object" : activeLayer.clipTo || ""}
                        onChange={event=>useFashionEditorStore.getState().setLayerClip(activeLayer.id,event.target.value)}>
                        <option value="">No mask</option>
                        {activeLayer.clipObjectId && <option value="__object" disabled>Selected object</option>}
                        {layers.slice(0,layers.indexOf(activeLayer)).reverse().map(item=>
                          <option key={item.id} value={item.id}>{item.name}{item.visible?"":" (hidden)"}</option>)}
                      </select>
                    </label>}
                </div>}
                {displayedLayers.map((layer) => {
                  const actualIndex = layers.findIndex(
                    (item) => item.id === layer.id,
                  );

                  const active = layer.id === activeLayerId;
                  const base=layer.clipTo && layers.find(item=>item.id===layer.clipTo);

                  return (
                    <div
                      key={layer.id}
                      data-layer-id={layer.id}
                      onClick={() => {
                        setActiveLayer(layer.id);
                      }}
                      className={[
                        "cursor-pointer rounded-md border p-2 transition",
                        active
                          ? "border-action bg-subtle"
                          : "border-line bg-surface hover:border-line",
                      ].join(" ")}
                    >
                      {base && <div className="flex items-center gap-1 text-xs text-action">
                        <CornerDownRight size={14}/><span className="min-w-0 break-words">
                          Clipped to {layer.clipObjectId ? objects[layer.clipObjectId]?.name || "object" : base.name}
                          {(!base.visible || !base.opacity || (layer.clipObjectId && !objects[layer.clipObjectId]?.visible)) && " (hidden)"}
                        </span></div>}
                      <div className="flex items-center gap-1 [&_button]:size-11">
                        <button
                          type="button"
                          title={layer.visible ? "Hide layer" : "Show layer"}
                          aria-label={(layer.visible ? "Hide " : "Show ")+layer.name}
                          onClick={(event) => {
                            event.stopPropagation();

                            toggleLayerVisibility(layer.id);
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-xs text-muted hover:bg-subtle"
                        >
                          {layer.visible ? <Eye size={17}/> : <EyeOff size={17}/>}
                        </button>

                        <LayerNameField
                          layer={layer}
                          renameLayer={renameLayer}
                        />

                        <button
                          type="button"
                          title={layer.locked ? "Unlock layer" : "Lock layer"}
                          aria-label={(layer.locked ? "Unlock " : "Lock ")+layer.name}
                          onClick={(event) => {
                            event.stopPropagation();

                            toggleLayerLock(layer.id);
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-subtle text-xs text-muted hover:bg-subtle"
                        >
                          {layer.locked ? <LockKeyhole size={17}/> : <LockKeyholeOpen size={17}/>}
                        </button>
                      </div>

                      <LayerItems layer={layer} objects={objects} selected={selectedObjectIds}
                        onSelect={selectLayerItem} onDelete={removeItems}/>

                      {active && (
                        <div className="mt-3 grid grid-cols-4 gap-1.5 [&_button]:min-h-11 [&_button]:text-xs">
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
                            disabled={layer.locked||(layers.length===1&&!layer.objectIds.length)}
                            onClick={(event) => {
                              event.stopPropagation();

                              handleDeleteActiveLayer();
                            }}
                            className="min-h-9 rounded-md bg-subtle py-1.5 text-[10px] text-action hover:bg-surface disabled:opacity-30"
                          >
                            {layers.length===1?"Clear":"Delete"}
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
                      disabled={activeLayer.locked}
                      onChange={(event) => {
                        setLayerBlendMode(activeLayer.id, event.target.value);
                      }}
                      className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line"
                    >
                      {BLEND_MODES.map((blendMode) => (
                        <option key={blendMode} value={blendMode}>
                          {blendName(blendMode)}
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
                  <OutlineControls/>
                  <p className="text-xs text-muted">With Auto-close on, finish near the starting point to join the ends. Use Fill panel to colour inside.</p>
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
                  <button type="button" onClick={()=>openBuilder()} disabled={!activeLayer || activeLayer.locked || activeLayer.visible===false}
                    className="min-h-11 w-full rounded-md border border-line text-xs font-bold text-ink">
                    Garment Builder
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
                  <button type="button" aria-pressed={fill.mode==="none"}
                    className="min-h-11 w-full rounded-md border border-line text-sm aria-pressed:bg-action aria-pressed:text-on-action"
                    onClick={()=>setFillSettings({mode:fill.mode==="none"?"solid":"none"})}>
                    Clear fill {fill.mode==="none"?"on":"off"}
                  </button>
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
                      Tap a shape or a panel enclosed by Pencil, Pen or Line on the active layer.
                      Choose Clear fill or hold Alt to remove colour. Refill after reshaping an outline.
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
                {selectedAccessory&&<div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-subtle p-2 text-xs">
                  <strong className="min-w-0 break-words">{selectedAccessory.name}</strong>
                  <span className="shrink-0 text-muted">{selectedAccessory.kind}</span>
                </div>}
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

                        {!selectedClothingTemplate && <button type="button" disabled={selectedImageLocked}
                          className="min-h-11 w-full rounded-md bg-action px-3 py-2 text-sm font-semibold text-on-action disabled:opacity-50"
                          onClick={()=>handleEditorToolSelection(EDITOR_TOOLS.PATTERN_MASK)}>
                          Pattern Mask &middot; Smart regions
                        </button>}
                        {!selectedClothingTemplate && <button type="button" disabled={selectedImageLocked}
                          className="min-h-11 w-full rounded-md border border-line px-3 text-sm font-semibold disabled:opacity-50"
                          onClick={()=>{setPanelDrawerOpen(false);setTraceImageId(selectedImageObject.id);}}>
                          Convert to editable sketch
                        </button>}

                        {selectedClothingEditable && (
                          <div className="rounded-md border border-line bg-subtle p-3">
                            {selectedClothingTemplate.recipe && <button type="button" disabled={selectedImageLocked}
                              onClick={()=>openBuilder(true)}
                              className="mb-3 min-h-11 w-full rounded-md bg-action px-3 text-xs font-bold text-on-action disabled:opacity-50">
                              Edit in Garment Builder
                            </button>}
                            <button type="button" disabled={selectedImageLocked} onClick={()=>openFashionBrushes(null,true)}
                              className="mb-3 min-h-11 w-full rounded-md border border-line text-xs font-semibold">
                              Fashion brushes · Follow edge
                            </button>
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
                            <ClothingMultiRegionColourPanel getClothingGroupLabel={getClothingGroupLabel} getClothingRegionView={getClothingRegionView} CLOTHING_VIEW_LABELS={CLOTHING_VIEW_LABELS}
                              key={selectedImageObject?.id || selectedClothingTemplate.id}
                              templateId={selectedClothingTemplate.id}
                              garmentObjectId={selectedImageObject?.id || ""}
                              regions={selectedClothingColourRegions}
                              disabled={selectedImageLocked}
                              onApply={handleMultiRegionClothingColourChange}
                              uploads={documentData.fabricBrushes} fabricOwner={fabricOwner} onApplyArtwork={handleMultiRegionArtworkApply}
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
                          removeItems();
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

  function openAccessories(){
    remember("open-trims");
    setTrimsOpen(true);
  }
  const comparison=useDesignComparison({
    user:guest?null:signedInUser,documentId:documentData.id,
    projectId:cloudProjectVersion?cloudProjectId:null,
    loading:projectLoading || Boolean(routeProjectId && String(routeProjectId)!==cloudProjectId),
    capture:captureArtwork,notify:showToast,
  });
  function editSelected(){
                if(selectedStroke)return openFashionBrushes(selectedStroke);
                if(trimRecipe(selectedImageObject?.metadata?.trimRecipe))
                  return setTrimsOpen({target:selectedImageObject,recipe:selectedImageObject.metadata.trimRecipe,objectId:selectedImageObject.id});
                const accessory=selectedImageObject?.metadata?.illustrationAccessory;
                if(accessory)return setTrimsOpen({accessory,objectId:selectedImageObject.id});
                if(selectedImageObject?.metadata?.inspiration?.base)return openInspiration(true);
                openToolProperties();
  }
  const single=selectedObjects.length===1?selectedObjects[0]:null;
  const contextActions=activeTool===EDITOR_TOOLS.SELECT&&!projectLoading&&selectedObjects.length<=1&&
    <ContextActions key={single?.id||activeLayerId} item={single} layer={activeLayer}
      locked={single?.locked||layers.find(l=>l.id===single?.layerId)?.locked}
      garment={selectedClothingTemplate} accessory={selectedAccessory}
      regions={selectedClothingEditable?selectedClothingColourRegions:[]} colours={selectedClothingColours}
      patternScale={selectedPatternScaleX} patternRotation={selectedPatternRotation} fonts={TEXT_FONT_OPTIONS}
      actions={{
        edit:editSelected,properties:openToolProperties,accessories:openAccessories,layers:openLayersPanel,
        mask:()=>handleEditorToolSelection(EDITOR_TOOLS.PATTERN_MASK),
        update:patch=>updateObject(single.id,patch,"Edit selected item"),
        image:updateSelectedImage,colour:handleSelectedClothingColourChange,pattern:updateSelectedPattern,
        lock:()=>toggleLayerLock(activeLayerId),hide:()=>toggleLayerVisibility(activeLayerId),
        copyLayer:()=>duplicateLayer(activeLayerId),removeLayer:handleDeleteActiveLayer,
        inside:()=>{changeBoundary({stayInside:true,insidePhotoMode:"auto"});handleEditorToolSelection(EDITOR_TOOLS.BRUSH);
          showToast("Start a stroke inside the selected area.","info");},
        fill:()=>handleEditorToolSelection(EDITOR_TOOLS.FILL),
        fabric:()=>handleChoosePattern("mask-selection",null,[single.id]),
        points:()=>{setShapeSettings({penMode:"add"});handleEditorToolSelection(EDITOR_TOOLS.PEN);},
        blend:()=>{if(single.layerId!==activeLayerId||blendBlocked){setActiveLayer(single.layerId);openLayersPanel();}else openBlendPreview();}
      }}/>;
  const moreProps={
    groups:EXTRA_GROUPS,activeTool,tools:SHORTCUT_TOOLS,shortcuts,
    onChoose:id=>{
      if(id==="open-trims")return openAccessories();
      if(id==="open-brushes")return openFashionBrushes();
      if(id==="open-clone")return openClone();
      handleEditorToolSelection(id);
    },
    onSettings:openToolProperties,grid:ui.showGrid,toggleGrid,
    ...comparison.menu,
    compareOriginal:original?.designerId ? handleOpenDesignerBooking : null,
  };
  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-surface text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)]">
      {comparison.before && comparison.after && <DesignComparison before={comparison.before} after={comparison.after} onClose={comparison.close}/>}
      {guideOpen && <React.Suspense fallback={null}>
        <EditorGuide initialGuide={initialGuide} role={guideRole} prefs={guidePrefs}
          mode={editorViewMode} empty={objectCount===0} tools={EDITOR_TOOLS} selected={Boolean(selectedImageObject)}
          onClose={()=>{setInitialGuide(null);setGuideOpen(false);}} />
      </React.Suspense>}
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
          <p className="my-4 text-sm text-muted">Sign in as a creator or approved designer to continue editing and save your design. AI tools and booking are available to creators only.</p>
          <p className="mb-4 text-sm text-muted">Finish signing in within one hour. Keep this tab open and avoid refreshing until your design reopens.</p>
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
        <button type="button" aria-label="Back" title="Back" onClick={goBack} disabled={projectLoading||projectSaving}
          className="flex min-w-11 shrink-0 items-center justify-center gap-1 rounded-md text-xs hover:bg-subtle disabled:opacity-50">
          <ArrowLeft size={18}/><span className="hidden 2xl:inline">Back</span>
        </button>
        <button type="button" onClick={handleOpenCreatorShowcase} title={designer ? "Open Explore" : "Open Creator Showcase"} className="hidden shrink-0 rounded-md px-2 text-xs font-semibold hover:bg-subtle md:block">{designer ? "Explore" : "Showcase"}</button>
        <button type="button" data-guide="my-projects" onClick={handleOpenProjects} disabled={projectLoading || projectSaving} className="hidden shrink-0 rounded-md px-2 text-xs hover:bg-subtle lg:block">My projects</button>
        <div className="min-w-0 flex-1">
          <DocumentNameField documentData={documentData} setDocumentName={setDocumentName} />
          <div className="flex items-center gap-1 px-1 text-[11px] text-muted">
            <span role="status" className="truncate" title={cloudSaveLabel}>{cloudSaveLabel}</span>
            {saveConflict && online ? <button type="button" className="!min-h-0 shrink-0 underline" onClick={handleDownloadProject}>Get copy</button>
              : persistence.error && online && !projectSaving && !projectLoading && <button type="button" className="!min-h-0 shrink-0 underline" onClick={() => handleSaveProject()}>Retry</button>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1 md:gap-2">
          <button type="button" aria-label="Learn Fashion Editor" title="Learn Fashion Editor"
            onClick={openGuide} className="inline-flex min-w-10 items-center justify-center gap-1 rounded-lg text-xs font-semibold text-action hover:bg-subtle">
            <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full border border-current text-sm">?</span>
            <span className="hidden 2xl:inline">Learn</span>
          </button>
          <HeaderButton
            onClick={() => handleSaveProject()}
            disabled={projectLoading || projectSaving || !online}
            title="Save this design to My Projects"
            className="min-w-11"
          >
            <span className="lg:hidden">{projectSaving ? "..." : "Save"}</span>
            <span className="hidden lg:inline">{projectSaving ? "Saving..." : "Save to My Projects"}</span>
          </HeaderButton>
          {!designer && signedInUser?.role === "creator" && <details className="relative hidden sm:block">
            <summary data-guide="ai-menu" className="flex h-11 cursor-pointer list-none items-center rounded-md border border-line bg-subtle px-3 text-xs font-semibold text-ink">AI tools</summary>
            <div className="absolute right-0 top-full z-[90] mt-2 w-48 rounded-md border border-line bg-surface p-1 shadow-lg">
              <button type="button" className="block min-h-11 w-full rounded-md px-3 text-left text-sm font-bold hover:bg-subtle" data-guide="workspace" onClick={()=>openDesignWorkspace()}>Design workspace</button>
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

            {!designer && <HeaderButton
              onClick={handleOpenDesignerBooking}
              disabled={projectLoading || projectSaving || showcaseSharing || objectCount <= 0}
              title="Save the current private design and book an approved designer"
              className="border-line bg-subtle text-ink hover:bg-action hover:text-on-action"
            >
              {original?.designerId ? "Compare & book" : "Book a Designer"}
            </HeaderButton>}

            {!designer && <HeaderButton
              onClick={handleOpenAiFashionPreview}
              disabled={projectLoading}
              active={aiFashionPreviewOpen}
              title="Turn the current editor design into a realistic AI fashion image"
            >
              {aiFashionGenerating ? "AI Generating…" : "AI Preview"}
            </HeaderButton>}
          </div>

          <HeaderButton
            onClick={undoWithTip}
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
              <button type="button" data-guide="projects" onClick={handleOpenProjects} disabled={projectLoading || projectSaving}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm hover:bg-subtle lg:hidden">My projects</button>
              <button type="button" className="w-full rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle" onClick={openGuide}>Interactive guides</button>
              {editorViewMode==="2d" && <button type="button" disabled={projectLoading} data-guide="clone" onClick={openClone}
                className="min-h-11 w-full rounded-md px-3 text-left text-sm font-semibold hover:bg-subtle">Clone Stamp</button>}
              {editorViewMode==="2d" && <button type="button" data-guide="inspiration" disabled={projectLoading} onClick={()=>openInspiration()}
                className="min-h-11 w-full rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle">Inspiration Studio</button>}
              {editorViewMode==="2d" && <button type="button" data-guide="library" disabled={projectLoading} onClick={openLibrary}
                className="min-h-11 w-full rounded-md px-3 text-left text-sm font-semibold hover:bg-subtle">Design library</button>}
              {editorViewMode==="2d" && <button type="button" data-guide="upload" disabled={imageImporting || !activeLayer || activeLayer.locked || activeLayer.visible===false}
                onClick={()=>{setMobileMenuOpen(false);handleChooseImage("place");}} className="w-full rounded-md px-3 text-left text-sm hover:bg-subtle">Add image</button>}
              <details className="mb-1 border-b border-line text-sm">
                <summary className="cursor-pointer px-3 py-3 font-semibold">Quick guide</summary>
                <ol className="mb-3 list-decimal space-y-2 pl-7 pr-2 text-xs leading-5 text-muted">
                  <li>Choose Garment, pick a template, then tap the canvas to place it.</li>
                  <li>Select the garment and open Pattern Mask. Choose a region, draw an outline or cover the whole garment.</li>
                  <li>Choose a fabric, adjust its size and rotation, then tap Apply fabric.</li>
                  <li>Tap Accessories for individual details. Use Brushes to draw a row of stitches or a zipper.</li>
                  <li>Use two fingers to zoom and pan. Choose Fit to bring the full design back into view.</li>
                  <li>In Layers, tap the object count to see each item. Tap a name to select it or check several items to delete them together.</li>
                  <li>Use Undo after deleting. Back leaves the editor after saving signed-in work.</li>
                  <li>Use 3D for supported garments. Save to My Projects before sharing.</li>
                </ol>
              </details>
              <button type="button" onClick={handleOpenCreatorShowcase} className="w-full rounded-md px-3 text-left text-sm hover:bg-subtle md:hidden">{designer ? "Explore" : "Showcase"}</button>
              {!designer && signedInUser?.role === "creator" && <div className="border-b border-line pb-1 sm:hidden">
                <button type="button" className="min-h-11 w-full px-3 text-left text-sm font-bold" data-guide="workspace" onClick={()=>openDesignWorkspace()}>Design workspace</button>
                {EDITOR_AI_TOOLS.map(([key, label]) => <button key={key} type="button" disabled={projectLoading || projectSaving} onClick={() => { setMobileMenuOpen(false); handleOpenCreativeTool(key); }} className="w-full rounded-md px-3 text-left text-sm hover:bg-subtle">{label}</button>)}
              </div>}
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
                data-guide="publish" onClick={handleOpenShowcaseShare}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle disabled:opacity-40"
              >
                {showcaseSharing ? "Sharing to Showcase…" : "Share to Showcase"}
              </button>

              {!designer && <button
                type="button"
                data-guide="book-design"
                onClick={handleOpenDesignerBooking}
                disabled={projectLoading || projectSaving || showcaseSharing || objectCount <= 0}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle disabled:opacity-40"
              >
                {original?.designerId ? "Compare & book" : "Book a Designer"}
              </button>}

              <button
                type="button"
                data-guide="download" onClick={handleDownloadProject}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle"
              >
                Download project file
              </button>

              {editorViewMode==="2d" && highResScale>1 && <button type="button" disabled={exporting} onClick={()=>handleExportPng(true)}
                className="flex min-h-11 w-full items-center rounded-md px-3 py-1 text-left text-sm text-ink hover:bg-subtle">
                Export HD PNG · {Math.floor(documentData.width*highResScale)} × {Math.floor(documentData.height*highResScale)}
              </button>}
              <button
                type="button"
                disabled={exporting}
                data-guide="export" onClick={handleExportPng}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm text-ink hover:bg-subtle disabled:opacity-40"
              >
                {exporting ? "Exporting PNG…" : "Export PNG"}
              </button>

              {!designer && <button
                type="button"
                disabled={projectLoading}
                data-guide="ai" onClick={handleOpenAiFashionPreview}
                className="flex min-h-9 w-full items-center rounded-md px-3 text-left text-sm font-semibold text-action hover:bg-subtle disabled:opacity-40"
              >
                {aiFashionGenerating
                  ? "View AI generation…"
                  : aiFashionResult?.imageUrl
                    ? "View AI Preview"
                    : "AI Preview"}
              </button>}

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
      {!guideOpen && !focusMode && !compactTools && !projectLoading && editorViewMode==="2d" &&
        !mobileMenuOpen && !panelDrawerOpen && !garmentLibraryOpen && !fashionDialog && !trimsOpen &&
        (suggestion || (!objectCount && !routeProjectId)) &&
        <GuideTip prefs={guidePrefs} welcome={!suggestion} id={suggestion?.id || "garment"}
          onDismiss={()=>suggest(null)} onStart={id=>{setInitialGuide(id);openGuide();}}>
          {suggestion?.text || "New to Fashion Editor? Try placing your first garment."}
        </GuideTip>}

      {/* Tool options */}

      {editorViewMode === "2d" && (compactTools ? showOptions : !focusMode) && <div className={compactTools ? "relative z-[65] h-0 shrink-0" : "contents"}>
        <div ref={optionsPanel} id="editor-tool-options" role="region" aria-label="Tool options" tabIndex={0}
          className={compactTools ? "editor-floating-options absolute inset-x-2 top-12 max-w-lg overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface shadow-xl [&_button]:min-h-11" : "flex h-12 shrink-0 items-center border-b border-line bg-surface [&_button]:min-h-11"}>
        {compactTools && <div className="sticky top-0 z-10 flex items-center justify-between gap-1 border-b border-line bg-surface px-2 text-xs font-semibold">
          <span className="truncate">{activeToolDefinition?.label || activeTool}</span>
          <button type="button" className="shrink-0 px-2" onClick={() => {setShowOptions(false);openToolProperties();}}>Tool settings</button>
          <button type="button" className="shrink-0 px-2 text-action" onClick={closeOptions}>Done</button>
        </div>}
        <div className={compactTools ? "editor-option-fields flex min-w-0 flex-wrap items-center gap-2 p-2" : "editor-options flex h-full min-w-0 flex-1 items-center gap-3 overflow-x-auto overscroll-x-contain px-2 sm:gap-4 sm:px-4"}>
        <div className="hidden shrink-0 text-[10px] font-bold uppercase tracking-[0.18em] text-muted sm:block">
          {activeToolDefinition?.label || activeTool}
        </div>

        <div className="hidden h-5 w-px shrink-0 bg-subtle sm:block" />

        {activeTool===EDITOR_TOOLS.BRUSH && (
          <>
          <label className="flex shrink-0 items-center gap-1 text-xs font-semibold">Colour
            <input type="color" className="size-11 bg-transparent" value={colours.primary}
              onChange={e=>setPrimaryColor(e.target.value)}/>
          </label>
          <BrushBoundary fill={fill} compact={compactTools} notify={showToast} change={changeBoundary} busy={findingClothes}/>
          </>
        )}
        {(!compactTools||!single)&&contextActions}
        {packViews.length>0 && <label className="flex min-w-0 shrink-0 items-center gap-2 text-xs">
          Pack view
          <select className="h-11 max-w-[54vw] rounded-md border border-line bg-surface px-2 text-ink sm:max-w-48"
            value={packViews.find(view=>view.id===selectedImageObject?.id)?.id || ""}
            onChange={event=>{
              const view=packViews.find(item=>item.id===event.target.value);
              if(!view || view.hidden || view.locked)return;
              setActiveTool(EDITOR_TOOLS.SELECT);
              setActiveLayer(view.layerId);
              useFashionEditorStore.getState().selectObjects([view.id]);
            }}>
            <option value="" disabled>Select a layer</option>
            {packViews.map(view=><option key={view.id} value={view.id} disabled={view.hidden || view.locked}>
              {view.name}{view.hidden?" (hidden)":view.locked?" (locked)":""}
            </option>)}
          </select>
        </label>}
        <button type="button" aria-pressed={penOnly}
          title="Stylus only (palm rejection). Choose a drawing tool and use a stylus or mouse. Two fingers pan and zoom."
          onClick={()=>{
            setFingerHint(false);
            shortcuts.update({penOnly:!penOnly});
            showToast(penOnly ? "Finger drawing enabled." : "Finger drawing disabled. Draw with a stylus or mouse. Use two fingers to pan and zoom.","info");
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-line px-2 text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action">
          <PenIcon size={15} aria-hidden="true"/> Stylus only (palm rejection) {penOnly ? "On" : "Off"}
        </button>
        {activeTool === EDITOR_TOOLS.BRUSH && <button type="button" onClick={()=>openFashionBrushes()}
          className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action">
          {fashionBrush ? fashionBrush.name+" · Adjust" : "Fashion brushes"}</button>}
        {selectedStroke && <button type="button" onClick={()=>openFashionBrushes(selectedStroke)}
          className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action">Edit stroke</button>}
        {selectedImageObject?.metadata?.inspiration?.base && !selectedImageLocked &&
          <button type="button" className="min-h-11 shrink-0 rounded-md border border-line px-3 text-xs font-semibold"
            onClick={()=>openInspiration(true)}>Edit inspiration piece</button>}
        {trimRecipe(selectedImageObject?.metadata?.trimRecipe) && !selectedImageLocked &&
          <button type="button" className="shrink-0 min-h-11 rounded-lg px-2 text-xs font-semibold text-action"
            onClick={()=>setTrimsOpen({target:selectedImageObject,recipe:selectedImageObject.metadata.trimRecipe,objectId:selectedImageObject.id})}>
            Edit trim
          </button>}
        {selectedImageObject?.metadata?.illustrationAccessory && !selectedImageLocked &&
          <button type="button" className="shrink-0 min-h-10 rounded-lg px-2 text-xs font-semibold text-action"
            onClick={()=>setTrimsOpen({accessory:selectedImageObject.metadata.illustrationAccessory,objectId:selectedImageObject.id})}>
            Edit accessory
          </button>}
        {selectedImageObject && !selectedImageLocked &&
          <button type="button" className="shrink-0 rounded-lg px-2 text-xs font-semibold text-action"
            onClick={openImageStudio}>
            Paint &amp; Liquify
          </button>}
        {selectedImageObject && !selectedClothingTemplate && !selectedImageLocked &&
          <button type="button" className="min-h-11 shrink-0 rounded-lg px-2 text-xs font-semibold text-action"
            onClick={()=>{setPanelDrawerOpen(false);setTraceImageId(selectedImageObject.id);}}>
            Editable sketch
          </button>}
        {!designer && selectedImageObject && signedInUser?.role==="creator" && <button type="button"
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
            <OutlineControls/>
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

            <label className="flex min-h-11 shrink-0 items-center gap-2 text-xs text-muted">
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
              {fashionBrush ? (brush.fashion.ruffle?.path==="curve" ? "Curved" : brush.fashion.straight ? "Straight" : "Freehand") : activeBrushPreset?.renderMode || brush.renderMode || "line"}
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
            {fill.panelFabric && <button type="button" onClick={()=>setFillSettings({panelFabric:null,mode:"solid"})}
              className="min-h-10 shrink-0 rounded-md border border-line px-2 text-xs text-action">
              {fill.panelFabric.name} · Switch to solid
            </button>}
            <button type="button" className="min-h-10 shrink-0 rounded-md border border-line px-2 text-xs aria-pressed:bg-action aria-pressed:text-on-action"
              aria-pressed={fill.mode==="none"} onClick={()=>setFillSettings({mode:fill.mode==="none"?"solid":"none"})}>
              Clear fill{fill.mode==="none"?" on":""}
            </button>
            <button type="button" className="min-h-10 shrink-0 rounded-md border border-line px-2 text-xs"
              onClick={()=>handleEditorToolSelection(EDITOR_TOOLS.PENCIL)}>Draw</button>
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
              Tap inside a closed panel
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

        </div>
        <div role="group" aria-label="Canvas view" className="flex shrink-0 items-center gap-0.5 border-l border-line px-1 sm:gap-2">
          <button type="button" onClick={toggleGrid} aria-pressed={ui.showGrid} title="Toggle grid"
            className="hidden min-w-11 rounded-md border border-line text-xs font-semibold aria-pressed:bg-action aria-pressed:text-on-action md:block">Grid</button>
          <HeaderButton onClick={() => zoomOut()} title="Zoom out" className="w-11"><Minus size={16}/></HeaderButton>
          <span className="min-w-10 text-center text-xs font-semibold text-muted">{zoomPercentage}%</span>
          <HeaderButton onClick={() => zoomIn()} title="Zoom in" className="w-11"><Plus size={16}/></HeaderButton>
        </div>
        </div>
      </div>}

      {/* Workspace */}

      <main className="flex min-h-0 flex-1 overflow-hidden">
        {/* Tablet/Desktop toolbar */}

        {!focusMode && editorViewMode === "2d" && ui.leftPanelOpen !== false && (
          <aside aria-label="Drawing tools" className="hidden w-36 shrink-0 flex-col items-center gap-0.5 overflow-x-hidden overflow-y-auto border-r border-line bg-surface p-1.5 md:flex">
            <button type="button" className="min-h-11 w-full shrink-0 rounded-md bg-action text-xs font-semibold text-on-action" data-guide="brushes" onClick={()=>openFashionBrushes()}>Fashion brushes</button>
            <button type="button" disabled={projectLoading} data-guide="clone" onClick={openClone} aria-haspopup="dialog" className="min-h-11 w-full shrink-0 rounded-md border border-line text-xs font-semibold">Clone Stamp</button>
            <button type="button" disabled={projectLoading} onClick={()=>openInspiration()} className="min-h-11 w-full shrink-0 rounded-md border border-line text-xs font-semibold">Inspiration Studio</button>
            <button type="button" disabled={projectLoading} onClick={openLibrary} className="min-h-11 w-full shrink-0 rounded-md border border-line text-xs font-semibold">Design library</button>
            <button type="button" className="min-h-11 w-full shrink-0 rounded-md border border-line bg-subtle text-xs font-semibold" data-guide="accessories" aria-haspopup="dialog" onClick={openAccessories}>Accessories</button>
            {hasToolRail && <MoreCanvasTools desktop {...moreProps}/>}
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
          <div className="editor-view-strip flex h-12 shrink-0 items-center justify-between gap-1 overflow-x-auto border-b border-line bg-surface px-1 sm:px-3 [&_button]:min-h-11">
            {compactTools && editorViewMode === "2d" && <button type="button" ref={optionsTrigger}
              aria-expanded={showOptions} aria-controls={showOptions ? "editor-tool-options" : undefined}
              title="Toggle tool options" onClick={() => setShowOptions(value => !value)}
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-md border border-line px-2 text-xs font-semibold aria-expanded:bg-action aria-expanded:text-on-action">
              <SlidersHorizontal size={16} className="hidden min-[380px]:block" aria-hidden="true"/>
              {penOnly ? "Stylus only" : "Options"}
            </button>}
            {compactTools && editorViewMode==="2d" && activeTool===EDITOR_TOOLS.BRUSH &&
              <BrushBoundary quick compact fill={fill} notify={showToast} change={changeBoundary} busy={findingClothes}/>}
            {focusMode ? <div className="flex gap-1">
              <HeaderButton onClick={undoWithTip} disabled={!canUndo} title="Undo" className="w-11 px-0"><Undo2 size={16}/></HeaderButton>
              <HeaderButton onClick={redo} disabled={!canRedo} title="Redo" className="w-11 px-0"><Redo2 size={16}/></HeaderButton>
            </div> : compactTools ? null : editorViewMode === "2d" && !objectCount && !projectLoading ? (
              <button type="button" onClick={() => handleEditorToolSelection(EDITOR_TOOLS.CLOTHING)}
                className="inline-flex min-w-0 items-center gap-1 rounded-md border border-line px-1 text-xs font-semibold hover:bg-subtle">
                <Shirt size={16} aria-hidden="true" /><span className="min-[380px]:hidden">Garment</span><span className="hidden min-[380px]:inline">Add a garment</span>
              </button>
            ) : editorViewMode === "2d" ? (
              <button type="button" onClick={openToolProperties}
                className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold hover:bg-subtle">
                <SlidersHorizontal size={16} aria-hidden="true" /><span className="max-[379px]:sr-only">Tool settings</span>
              </button>
            ) : <span className="text-xs text-muted">Garment studio</span>}
            <div
              className="flex shrink-0 gap-1 rounded-md bg-surface [&_button]:min-w-11"
              role="group"
              aria-label="Fashion Editor viewing mode"
            >
              {!(focusMode && compactTools) && <>
              <button
                type="button"
                aria-pressed={editorViewMode === "2d" && !illustrationActive}
                onClick={() => { setIllustrating(false); setEditorViewMode("2d"); }}
                className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                  editorViewMode === "2d" && !illustrationActive
                    ? "bg-action text-on-action"
                    : "text-muted hover:bg-subtle"
                }`}
              >
                2D<span className="hidden sm:inline"> canvas</span>
              </button>
              <button type="button" aria-haspopup="dialog" aria-label="Fashion Illustration"
                disabled={projectLoading} aria-pressed={!!illustrationActive}
                onClick={() => setFigurePicker(true)}
                className="rounded-md px-1 text-xs font-semibold text-muted hover:bg-subtle aria-pressed:bg-action aria-pressed:text-on-action sm:px-3">
                Illustration
              </button>
              <button
                type="button"
                data-guide="3d" aria-pressed={editorViewMode === "3d"}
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
              </>}
              {editorViewMode === "2d" && <HeaderButton onClick={fitCanvas} title="Fit document">Fit</HeaderButton>}
              <HeaderButton title={focusMode ? "Exit focus mode" : "Focus mode"} active={focusMode} onClick={() => setFocusMode(value => !value)}>
                {focusMode ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}
              </HeaderButton>
            </div>
          </div>

          <div className="relative min-h-0 flex-1"
            data-guide="canvas" onPointerDownCapture={event => canvasPointers.current.add(event.pointerId)}
            onLostPointerCapture={event => canvasPointers.current.delete(event.pointerId)}>
            {penOnly && fingerHint && <div role="status" className="absolute inset-x-2 top-3 z-30 flex justify-center pointer-events-none">
              <button type="button" className="pointer-events-auto min-h-11 rounded-lg bg-action px-4 py-2 text-sm font-semibold text-on-action shadow-lg"
                onClick={()=>{shortcuts.update({penOnly:false});setFingerHint(false);showToast("Finger drawing enabled.","info");}}>
                Finger drawing is disabled. Tap to enable.
              </button>
            </div>}
            <EditorCanvas
              onFingerBlocked={()=>setFingerHint(true)}
              ref={stageRef}
              className="h-full w-full"
              minimumHeight={0}
              autoFit={editorViewMode === "2d"}
              penOnly={penOnly}
              onPointerPositionChange={setPointerInformation}
              onToolShortcut={handleToolShortcut}
              onToolHint={message => showToast(message,"info")}
              onSaveRequested={handleSaveProject}
              onDeleteRequested={()=>removeItems()}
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
                    onLearn={openGuide} cameraMemory={cameraMemory}
                    canTryOn={!designer && signedInUser?.role === "creator"}
                    onOpenCreativeTool={!designer && signedInUser?.role === "creator" ? handleOpenCreativeTool : null}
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
                    initialAccessory={pinRequest && pinRequest.objectId===selectedImageObject?.id ? pinRequest.detail : null}
                    hardware={selectedImageObject?.metadata?.hardware3D}
                    onHardwareChange={hardware3D=>{
                      const item=useFashionEditorStore.getState().objects[selectedImageObject?.id];
                      if(item)updateSelectedImage({metadata:{...item.metadata,hardware3D,
                        clothingUpdatedAt:new Date().toISOString()}},"Edit 3D hardware");
                    }}
                    shape={selectedImageObject?.metadata?.meshPulls}
                    onShapeChange={meshPulls=>{
                      const item=useFashionEditorStore.getState().objects[selectedImageObject?.id];
                      if(item)updateSelectedImage({metadata:{...item.metadata,meshPulls,
                        clothingUpdatedAt:new Date().toISOString()}},meshPulls.length?"Reshape 3D garment":"Reset garment shape");
                    }}
                    uploads={documentData.fabricBrushes} fabricOwner={fabricOwner} onMultiRegionArtworkApply={handleMultiRegionArtworkApply}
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
          {compactTools&&!focusMode&&!showOptions&&editorViewMode==="2d"&&activeTool===EDITOR_TOOLS.BRUSH&&
            <div role="group" aria-label="Quick brush settings" className="mx-auto flex w-full shrink-0 max-w-md items-center gap-2 rounded-xl border border-line bg-surface px-1 shadow-lg">
              <input aria-label="Brush colour" type="color" className="size-11 shrink-0 bg-transparent" value={colours.primary} onChange={e=>setPrimaryColor(e.target.value)}/>
              <label className="min-w-0 flex-1 text-[11px]">Size {Math.round(brush.size)}px
                <input type="range" className="block h-7 w-full accent-action" min={brush.minimumSize??0.25} max={brush.maximumSize??300} step="0.25" value={brush.size} onChange={e=>setBrushSettings({size:Number(e.target.value)})}/>
              </label>
              <label className="min-w-0 flex-1 text-[11px]">Opacity {Math.round(brush.opacity*100)}%
                <input type="range" className="block h-7 w-full accent-action" min="0.01" max="1" step="0.01" value={brush.opacity} onChange={e=>setBrushSettings({opacity:Number(e.target.value)})}/>
              </label>
              <HeaderButton title="Undo last brush edit" disabled={!canUndo} onClick={undoWithTip} className="min-h-11 w-11"><Undo2 size={18}/></HeaderButton>
              <HeaderButton title="Redo brush edit" disabled={!canRedo} onClick={redo} className="min-h-11 w-11"><Redo2 size={18}/></HeaderButton>
            </div>}
          {editorViewMode==="2d"&&activeTool===EDITOR_TOOLS.SELECT&&selectedObjects.length>0&&!projectLoading?
            <SelectionActions count={selectedObjects.length}
              blocked={selectedObjects.some(obj=>obj.locked||layers.find(l=>l.id===obj.layerId)?.locked)}
              onDelete={()=>removeItems()} onDuplicate={()=>duplicateObjects(selectedObjectIds)}
              onClear={()=>useFashionEditorStore.getState().clearSelection()}
              onLock={()=>{useFashionEditorStore.getState().setObjectFlag(selectedObjectIds,"locked",true);showToast("Locked. Unlock in Layers.","info");}}
              onEdit={editSelected} extra={compactTools||focusMode?contextActions:null}/>:
          floating && !(compactTools&&!focusMode&&!showOptions&&activeTool===EDITOR_TOOLS.BRUSH) && editorViewMode==="2d" && <div role="group" aria-label="Floating history"
            className="absolute bottom-2 right-2 z-20 flex gap-1 rounded-xl bg-surface p-1 shadow-lg">
            <HeaderButton title="Undo last edit" disabled={!canUndo} onClick={undoWithTip} className="min-h-11 w-11"><Undo2 size={18}/></HeaderButton>
            <HeaderButton title="Redo last edit" disabled={!canRedo} onClick={redo} className="min-h-11 w-11"><Redo2 size={18}/></HeaderButton>
          </div>}
        </section>

        {/* Desktop right panel */}

        {!focusMode && editorViewMode !== "3d" && isDesktopPanel && ui.rightPanelOpen !== false && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-line bg-surface">
            {rightPanelContent}
          </aside>
        )}
      </main>

      {/* Shared compact toolbar for phones and distraction-free drawing. */}
      {editorViewMode === "2d" && (focusMode || !hasToolRail || ui.leftPanelOpen===false) &&
        <nav aria-label="Canvas tools" className="@container shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto grid max-w-4xl grid-cols-4 gap-0.5 p-1 text-xs font-semibold leading-tight @min-[520px]:grid-cols-8 [&_button]:min-w-0">
            {MOBILE_PRIMARY_TOOLS.map(tool => (
              <button key={tool.id} type="button" data-tool={tool.id} aria-pressed={activeTool === tool.id}
                onClick={() => handleEditorToolSelection(tool.id)}
                className="min-h-11 rounded-md text-muted hover:bg-subtle aria-pressed:bg-action aria-pressed:text-on-action">
                {tool.label}
              </button>
            ))}
            <button type="button" data-guide="accessories" aria-haspopup="dialog" onClick={openAccessories}
              className="flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-md bg-subtle text-[11px] text-action @min-[520px]:text-[10px] @min-[660px]:text-xs">
              <CircleDot size={16} aria-hidden="true"/>Accessories
            </button>
            <button type="button" data-guide="brushes" aria-label="Fashion brushes" aria-haspopup="dialog"
              onClick={()=>openFashionBrushes()} className="min-h-11 rounded-md text-action hover:bg-subtle">Brushes</button>
            <button type="button" data-tool={EDITOR_TOOLS.PATTERN_MASK} aria-pressed={activeTool===EDITOR_TOOLS.PATTERN_MASK}
              onClick={()=>handleEditorToolSelection(EDITOR_TOOLS.PATTERN_MASK)}
              className="min-h-11 rounded-md text-muted hover:bg-subtle aria-pressed:bg-action aria-pressed:text-on-action">Pattern Mask</button>
            <button type="button" data-guide="layers" onClick={openLayersPanel} className="min-h-11 rounded-md px-1 text-muted hover:bg-subtle">
              Layers
              <span className="block truncate text-[10px] text-action">{activeLayer?.locked?"Locked · ":""}{activeLayer?.name}</span>
            </button>
            <MoreCanvasTools {...moreProps}/>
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
      {!designer && !guest && designerBookingOpen && <React.Suspense fallback={toolFallback}><FashionEditorBookingModal
        open={designerBookingOpen}
        onClose={handleCloseDesignerBooking}
        onSaveProject={handleSaveProject}
        documentTitle={documentData.name}
        original={original}
        previewDataUrl={designerBookingPreview}
        onRetryPreview={handleOpenDesignerBooking}
        onComplete={({ type }) => {
          if (type === "booking_created") showToast("Private draft saved. Pay to send your request to the designer.");
          if (type === "payment_verified") showToast("Booking paid and private design attached successfully.");
        }}
      /></React.Suspense>}

      {/* Creator Showcase share modal */}

      {showcaseShareOpen && (
        <React.Suspense fallback={toolFallback}>
          <EditorShowcaseDialog {...{
            showcaseSharing,
            handleCloseShowcaseShare,
            cloudProjectId,
            handleShareToShowcase,
            showcaseShareError,
            showcaseMetadataError,
            showcaseMetadataLoading,
            loadShowcaseMetadata,
            showcasePreviewDataUrl,
            documentData,
            objectCount,
            SHOWCASE_MAX_TITLE_LENGTH,
            showcaseShareForm,
            handleShowcaseFormChange,
            SHOWCASE_MAX_DESCRIPTION_LENGTH,
            showcaseCategories,
            SHOWCASE_FORMAT_OPTIONS,
            selectedShowcaseCategory,
            showcaseDiscovery,
            handleToggleShowcaseOccasion,
            showcaseTags,
            SHOWCASE_MAX_TAGS,
            SHOWCASE_MAX_TAG_LENGTH,
            showcaseTagInput,
            setShowcaseTagInput,
            setShowcaseShareError,
            handleShowcaseTagKeyDown,
            normalizeShowcaseTag,
            handleAddShowcaseTag,
            setShowcaseTags,
            showcaseUploadProgress,
            showcaseMetadataReady
          }} />
        </React.Suspense>
      )}

      {/* AI realistic fashion preview */}

      {!designer && aiFashionPreviewOpen && (
        <React.Suspense fallback={toolFallback}>
          <EditorPreviewDialog {...{
            setAiFashionPreviewOpen,
            selectedClothingTemplate,
            aiReference,
            aiFashionGenerating,
            setAiReference,
            aiPreviewInstructions,
            setAiPreviewInstructions,
            designer,
            signedInUser,
            objectCount,
            handleGenerateAiFashionPreview,
            aiFashionResult,
            handleOpenAiFashionImage,
            aiFashionSaving,
            handleSaveAiFashionImage,
            aiFashionError
          }} />
        </React.Suspense>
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
      {pin && !inspiration && editorViewMode==="2d" && !projectLoading &&
        <aside className={"absolute top-32 z-30 w-32 rounded-lg border border-line bg-surface p-1 shadow-xl sm:w-44 "+(pinRight?"right-3":"left-3 md:left-40")}>
          <button type="button" className="block w-full" onClick={()=>openInspiration()}>
            <img className="max-h-[25dvh] w-full object-contain" alt="Open reference board" src={pin.thumbnail}/>
          </button>
          <div className="flex justify-between text-xs">
            <button type="button" className="min-h-11 px-1" onClick={()=>setPinRight(!pinRight)}>Move</button>
            <button type="button" className="min-h-11 px-1" onClick={()=>setPin(null)}>Unpin</button>
          </div>
        </aside>}
      {libraryOpen && !guest && signedInUser?.id && !projectLoading && <DesignLibrary
        key={JSON.stringify([signedInUser.id,documentData.id,cloudProjectId])}
        owner={[designer?"designer":"creator",String(signedInUser.id)]}
        project={cloudProjectVersion&&cloudProjectId?String(cloudProjectId):null}
        restricted={!!original} selected={selectedImageObject} capture={captureArtwork}
        onClose={()=>setLibraryOpen(false)}
        onInsert={component=>{setLibraryOpen(false);setInspiration({component});}}
        onPack={!designer&&objectCount?()=>{setLibraryOpen(false);openDesignWorkspace(false,true);}:null}/>}
      {blendSession && !projectLoading && <LayerBlendDialog session={blendSession}
        onClose={()=>setBlendSession(null)}
        onApply={(mode,opacity)=>{
          if(!commitBlend(useFashionEditorStore.getState(),blendSession.layer,mode,opacity))return false;
          setBlendSession(null);
          return true;
        }}/>}
      {cloneScene && !projectLoading && <CloneStamp scene={cloneScene} onApply={applyClone} onClose={()=>setCloneScene(null)}/>}
      {inspiration && !projectLoading && <InspirationStudio board={board} editing={inspiration.editing} component={inspiration.component}
        setBoard={items=>{setBoard(items);if(!items.includes(pin))setPin(null);}}
        selected={/^data:image\/(png|jpeg|webp|avif);base64,/i.test(selectedImageObject?.src)?selectedImageObject.src:null}
        onPin={setPin} onUse={useInspiration} onColour={setPrimaryColor} onClose={()=>setInspiration(null)}/>}
      {figurePicker && !projectLoading && <IllustrationLibrary guide={figure}
        onClose={() => setFigurePicker(false)}
        onDone={() => {
          setFigurePicker(false);
          setIllustrating(true);
          setEditorViewMode("2d");
          setPanelDrawerOpen(false);
          handleEditorToolSelection(EDITOR_TOOLS.PENCIL);
          window.requestAnimationFrame(fitCanvas);
          showToast("Illustration updated. Tap Illustration to adjust the figure and guides.");
        }}/>}
      {!designer && studioFront && <DesignWorkspace {...studioFront} launched={!studioFront.closed}
        onDismiss={()=>setStudioFront(old=>({...old,closed:true}))}/>}
      {mockup && <MockupStudio {...mockup} manualOnly={designer || mockup.inspirationCopy} onClose={()=>setMockup(null)} onApply={async (file,state,panels)=>{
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
      {traceImageId && selectedImageObject?.id === traceImageId && <GarmentSketchDialog
        image={selectedImageObject} layers={layers}
        onClose={()=>setTraceImageId(null)}
        onCreate={(paths,hide)=>{
          if(!useFashionEditorStore.getState().addGarmentSketch(selectedImageObject,paths,hide))return false;
          setTraceImageId(null);
          setActiveTool(EDITOR_TOOLS.PEN);
          setShapeSettings({penMode:"add"});
          showToast("Sketch created. Drag an anchor to reshape, or tap the line to add one.");
          return true;
        }}/>}
      {maskImageId && selectedImageObject?.id === maskImageId && <ImageFabricDialog uploads={documentData.fabricBrushes} owner={fabricOwner}
        saved={selectedImageObject.metadata?.fabricMask}
        placeCopy={Boolean(selectedImageObject.metadata?.paintStudio)}
        source={selectedImageObject.src || selectedImageObject.dataUrl || selectedImageObject.source || selectedImageObject.imageSource || selectedImageObject.asset?.dataUrl}
        onClose={()=>setMaskImageId(null)}
        onApply={(file,fabricMask)=>importImageFile(file,selectedImageObject.metadata?.paintStudio?
          {mode:"place",placement:{fabricMask,placementWidth:selectedImageObject.width,placementHeight:selectedImageObject.height}}:
          {mode:"replace",objectId:maskImageId,fabricMask,maskTarget:selectedImageObject,projectId:documentData.id})}/>}
      {fashionDialog && <FashionBrushDialog seam={fashionDialog.seam} onAddFabric={addRuffleFabric} fabricOwner={fabricOwner} fabrics={documentData.fabricBrushes} initial={fashionDialog.initial} editing={Boolean(fashionDialog.target)}
        edges={fashionDialog.edges} owner={signedInUser?.id}
        onTrims={settings=>{setFashionDialog(null);setTrimsOpen(settings);}}
        onApply={applyFashionBrush} onClose={()=>setFashionDialog(null)}/>}
      {trimsOpen && <TrimsDialog fabrics={documentData.fabricBrushes} onAddFabric={addRuffleFabric}
        template={!selectedImageLocked?selectedClothingTemplate:null}
        garment={selectedImageObject}
        onStudPath={(settings,edge)=>{
          applyFashionBrush(settings,null,false,edge,selectedImageObject);
          if(!edge)showToast(ruffleById(settings.id)?"Draw on the canvas to place the ruffle.":"Draw on the canvas to place studs along your stroke.");
        }}
        key={trimsOpen.panelId||trimsOpen.objectId||(guest?"guest":guideRole+signedInUser?.id)}
        onEditPanel={(region,logo)=>setTrimsOpen({target:selectedImageObject,recipe:logo.trimRecipe,panelId:logo.id,region,objectId:selectedImageObject.id})}
        owner={!guest&&signedInUser?.id?guideRole+":"+signedInUser.id:null}
        getOutfit={()=>captureArtwork(trimsOpen.objectId)}
        figure={figure && layers.some(layer=>layer.id===figure.layerId && layer.visible!==false) ? figure : null}
        initial={trimsOpen===true ? null : trimsOpen}
        onBrushes={settings=>openFashionBrushes(null,false,settings)}
        regions={selectedClothingArtworkEditable && !selectedImageLocked ? selectedClothingArtworkRegions : []}
        onClose={()=>setTrimsOpen(false)}
        canPin={Boolean(selectedClothingTemplate && getGarment3DConfig(selectedClothingTemplate.id)?.url)}
        onInsert={async (file,region,accessory,size,position,trimKey,recipe)=>{
          if(trimsOpen.recipe){
            if(!recipe||!canCommitTrim(useFashionEditorStore.getState(),trimsOpen.target)||selectedImageLocked)
              throw Error("Select the unlocked accessory again.");
            if(trimsOpen.panelId){
              if(!await handle3DArtworkUpload(trimsOpen.region,"image",file,recipe,trimsOpen.panelId))
                throw Error("Select the garment again to edit this trim.");
              return;
            }
            return importImageFile(file,{mode:"replace",objectId:trimsOpen.objectId,target:trimsOpen.target,trimKey,trimRecipe:recipe});
          }
          if (region && accessory) {
            const panel=selectedClothingArtworkRegions.find(p=>p.id===region);
            if (!panel || !selectedImageObject || selectedImageLocked) throw new Error("Choose an unlocked garment panel.");
            if (!canPlaceHardware(validHardware(selectedImageObject.metadata?.hardware3D),"accessory"))
              throw new Error("Remove a 3D detail before adding another accessory.");
            const {id,colour,accent,mirror}=accessory;
            setPinRequest({objectId:selectedImageObject.id,detail:{kind:"accessory",style:id,colour,accent,mirror,
              panel:region,panelLabel:panel.label,angle:0,size:1,path:[]}});
            setEditorViewMode("3d");
            return;
          }
          if (trimsOpen.objectId && accessory) {
            return importImageFile(file,{mode:"replace",objectId:trimsOpen.objectId,illustrationAccessory:accessory,
              originalShoe:trimsOpen.accessory,shoeBounds:position});
          }
          if (region) {
            if (!await handle3DArtworkUpload(region,"image",file,recipe)) throw new Error("Choose an unlocked garment panel.");
          } else {
            if (!activeLayer || activeLayer.locked || activeLayer.visible===false) throw new Error("Choose a visible, unlocked layer.");
            if(accessory?.footwear && position){
              const asset=await loadImageAsset(file);
              const state=useFashionEditorStore.getState();
              if(state.document.id!==documentData.id || state.activeLayerId!==activeLayer.id)
                throw Error("The design changed. Please reopen shoe fitting.");
              const image=createImageObject({id:crypto.randomUUID(),layerId:activeLayer.id,
                asset:{...asset,illustrationAccessory:accessory},bounds:position});
              if(!state.addObject(image))throw Error("Choose a visible, unlocked layer.");
              setActiveTool(EDITOR_TOOLS.SELECT);
              showToast("Shoes added. Drag or resize to adjust.");
              return;
            }
            const width = selectedImageObject?.width || documentData.width;
            const height = selectedImageObject?.height || documentData.height;
            const edge = accessory ? Math.max(24,(figure?.height || documentData.height)*size) : null;
            await importImageFile(file,{mode:"place",placement:{
              ...(accessory && {illustrationAccessory:accessory}),
              ...(trimKey && {trimKey}),
              ...(recipe&&{trimRecipe:recipe}),
              placementWidth: edge || Math.max(24,width*(waistBand(recipe?.id) ? .52 : .16)),
              placementHeight: edge || Math.max(24,height*.56),
            }});
          }
        }}/>}
      {maskGarmentId && maskGarmentId === selectedImageObject?.id && selectedClothingArtworkEditable &&
        <GarmentMaskDialog uploads={documentData.fabricBrushes} owner={fabricOwner} objectId={maskGarmentId} stacks={selectedClothingArtworkLayers} template={selectedClothingTemplate} regions={selectedClothingArtworkRegions}
          colours={selectedClothingColours} artwork={selectedClothingArtwork}
          onApply={handleMultiRegionArtworkApply} onClose={() => setMaskGarmentId(null)} />}
      {builder && <GarmentBuilder initial={builder.initial} busy={clothingImporting}
        onClose={()=>setBuilder(null)} onApply={applyBuilder}/>}
      {garmentLibraryOpen && <GarmentTemplateBrowser
        open={garmentLibraryOpen}
        onBuild={()=>openBuilder()}
        onEditBuild={selectedClothingTemplate?.recipe && !selectedImageLocked ? ()=>openBuilder(true) : null}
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
          <span role="status">{toast.message}</span>
          {toast.undoEntry&&toast.undoEntry===history.past.at(-1)&&!history.transaction&&
            <button type="button" className="ml-3 min-h-11 px-2 underline" onClick={()=>{undo();setToast(null);}}>Undo</button>}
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
