import { createViewportQueue, touchViewport, wheelViewport } from "./touchViewport";
import { numberOr, isFinitePoint, screenPointToDocumentPoint } from "./EditorCanvas.helpers.js";
/*
=========================================================
FashionVision Professional Editor
Responsive Editor Canvas
Version 1.8.0 — Symmetry Guides and Multi-Preview
=========================================================
*/

import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {BoundaryPreview} from "./BrushBoundary";
import { Circle, Group, Layer, Line, Rect, Stage, Shape } from "react-konva";
import { paintScene } from "./illustrationScene.js";

import LayerRenderer from "../layers/LayerRenderer";
import { needsBackdrop } from "../brushes/ShadingBrush";
import ObjectRenderer from "../objects/ObjectRenderer";

import { TEXT_EDIT_REQUEST_EVENT } from "../objects/TextObject";

import { createPenTool, editablePaths, penTransform } from "../tools/PenTool";
import PencilTool from "../tools/PencilTool";
import SelectionTool from "../tools/SelectionTool";
import EraserTool from "../tools/EraserTool";
import BrushTool from "../tools/BrushTool";
import LineTool from "../tools/LineTool";
import ShapeTool from "../tools/ShapeTool";
import FillTool from "../tools/FillTool";
import TextTool from "../tools/TextTool";
import ImageTool from "../tools/ImageTool";
import ClothingTool from "../tools/ClothingTool";
import PatternTool from "../tools/PatternTool";
import PatternMaskTool from "../tools/PatternMaskTool";

import SelectionTransformer from "./SelectionTransformer";
import TextEditOverlay from "./TextEditOverlay";

import { createToolManager } from "../tools/ToolManager";

import {
  EDITOR_TOOLS,
  MAX_ZOOM,
  MIN_ZOOM,
  useFashionEditorStore,
} from "../useFashionEditorStore";

import { getSymmetryGuideLines } from "../utils/SymmetryUtils";

/*=========================================================
Constants
=========================================================*/

const DEFAULT_VIEWPORT_WIDTH = 900;

const DEFAULT_VIEWPORT_HEIGHT = 700;

const DEFAULT_WORKSPACE_COLOR = "#d9dde5";

const DEFAULT_GRID_COLOR = "#94a3b8";

const TEMPORARY_LAYER_ID = "__fashion-editor-temporary-layer__";

const RESIZE_FIT_DELAY = 60;

/*=========================================================
Numeric Helpers
=========================================================*/



function clamp(value, minimum, maximum) {
  return Math.max(
    minimum,

    Math.min(
      maximum,

      numberOr(value, minimum),
    ),
  );
}

/*=========================================================
General Helpers
=========================================================*/

function isFunction(value) {
  return typeof value === "function";
}

function assignRef(ref, value) {
  if (!ref) {
    return;
  }

  if (isFunction(ref)) {
    ref(value);

    return;
  }

  ref.current = value;
}

function isEditableElement(target) {
  if (!target) {
    return false;
  }

  const tagName = target.tagName?.toLowerCase();

  return (
    tagName === "input" ||
    tagName === "textarea" ||
    tagName === "select" ||
    target.isContentEditable === true
  );
}

function getNativeEvent(event) {
  return event?.evt || event?.nativeEvent || event || null;
}

function safelyPreventDefault(event) {
  const nativeEvent = getNativeEvent(event);

  if (
    !nativeEvent ||
    typeof nativeEvent.preventDefault !== "function" ||
    nativeEvent.cancelable === false ||
    nativeEvent.defaultPrevented === true
  ) {
    return false;
  }

  nativeEvent.preventDefault();

  return true;
}

/*
ToolManager currently attempts to call preventDefault()
for every handled input event. Browsers can deliver a
touchend event with cancelable=false. Passing that event
unchanged causes an intervention warning.

This wrapper preserves the original Konva event and native
event properties, but turns preventDefault into a safe no-op
only when the browser says the event cannot be cancelled.
*/

function createManagerSafeEvent(event) {
  const nativeEvent = getNativeEvent(event);

  if (
    !event ||
    !nativeEvent ||
    nativeEvent.cancelable !== false ||
    typeof Proxy === "undefined"
  ) {
    return event;
  }

  try {
    const safeNativeEvent = new Proxy(nativeEvent, {
      get(target, property) {
        if (property === "preventDefault") {
          return () => false;
        }

        const value = Reflect.get(target, property, target);

        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    return new Proxy(event, {
      get(target, property) {
        if (property === "evt" || property === "nativeEvent") {
          return safeNativeEvent;
        }

        const value = Reflect.get(target, property, target);

        return typeof value === "function" ? value.bind(target) : value;
      },

      set(target, property, value) {
        return Reflect.set(target, property, value, target);
      },
    });
  } catch {
    return event;
  }
}

function isTouchEvent(nativeEvent) {
  const eventType =
    typeof nativeEvent?.type === "string" ? nativeEvent.type.toLowerCase() : "";

  return Boolean(
    nativeEvent?.pointerType === "touch" ||
    eventType.startsWith("touch") ||
    nativeEvent?.touches ||
    nativeEvent?.changedTouches,
  );
}

function getPointerId(nativeEvent) {
  const directPointerId = Number(nativeEvent?.pointerId);

  if (Number.isFinite(directPointerId)) {
    return directPointerId;
  }

  const touch =
    nativeEvent?.changedTouches?.[0] || nativeEvent?.touches?.[0] || null;

  const touchIdentifier = Number(touch?.identifier);

  return Number.isFinite(touchIdentifier) ? touchIdentifier : null;
}



function clonePoint(point) {
  if (!isFinitePoint(point)) {
    return null;
  }

  return {
    x: Number(point.x),

    y: Number(point.y),
  };
}

function distanceBetweenPoints(firstPoint, secondPoint) {
  if (!isFinitePoint(firstPoint) || !isFinitePoint(secondPoint)) {
    return 0;
  }

  return Math.hypot(
    secondPoint.x - firstPoint.x,

    secondPoint.y - firstPoint.y,
  );
}

function midpoint(firstPoint, secondPoint) {
  if (!isFinitePoint(firstPoint) || !isFinitePoint(secondPoint)) {
    return null;
  }

  return {
    x: (firstPoint.x + secondPoint.x) / 2,

    y: (firstPoint.y + secondPoint.y) / 2,
  };
}

function getResponsiveFitPadding(width, height) {
  const safeWidth = Math.max(
    1,

    numberOr(width, 1),
  );

  const safeHeight = Math.max(
    1,

    numberOr(height, 1),
  );

  if (safeWidth < 480 || safeHeight < 420) {
    return 18;
  }

  if (safeWidth < 768) {
    return 28;
  }

  if (safeWidth < 1100) {
    return 40;
  }

  return 56;
}

/*=========================================================
Coordinate Conversion
=========================================================*/



function isPointInsideDocument(point, documentData) {
  if (!isFinitePoint(point) || !documentData) {
    return false;
  }

  const width = Math.max(
    1,

    numberOr(documentData.width, 1200),
  );

  const height = Math.max(
    1,

    numberOr(documentData.height, 1600),
  );

  return point.x >= 0 && point.y >= 0 && point.x <= width && point.y <= height;
}

/*=========================================================
Pointer Coordinates
=========================================================*/

function getLocalEventPoint(event, container, stage) {
  const nativeEvent = getNativeEvent(event);

  const touch =
    nativeEvent?.changedTouches?.[0] || nativeEvent?.touches?.[0] || null;

  const clientX = Number(nativeEvent?.clientX ?? touch?.clientX);

  const clientY = Number(nativeEvent?.clientY ?? touch?.clientY);

  if (container && Number.isFinite(clientX) && Number.isFinite(clientY)) {
    const rectangle = container.getBoundingClientRect();

    return {
      x: clientX - rectangle.left,

      y: clientY - rectangle.top,
    };
  }

  return clonePoint(stage?.getPointerPosition?.());
}

function getLocalTouchPoints(nativeEvent, container) {
  if (!nativeEvent || !container) {
    return [];
  }

  const rectangle = container.getBoundingClientRect();

  const touches = nativeEvent.touches ? Array.from(nativeEvent.touches) : [];

  return touches
    .map((touch) => {
      const identifier = Number(touch.identifier);

      const clientX = Number(touch.clientX);

      const clientY = Number(touch.clientY);

      if (
        !Number.isFinite(identifier) ||
        !Number.isFinite(clientX) ||
        !Number.isFinite(clientY)
      ) {
        return null;
      }

      return [
        identifier,

        {
          x: clientX - rectangle.left,

          y: clientY - rectangle.top,
        },
      ];
    })
    .filter(Boolean);
}

function applyStageTouchStyles(stage) {
  const stageContainer = stage?.container?.();

  if (!stageContainer) {
    return;
  }

  stageContainer.style.touchAction = "none";

  stageContainer.style.overscrollBehavior = "none";

  stageContainer.style.userSelect = "none";

  stageContainer.style.webkitUserSelect = "none";

  stageContainer.querySelectorAll("canvas").forEach((canvas) => {
    canvas.style.touchAction = "none";

    canvas.style.overscrollBehavior = "none";
  });
}

/*=========================================================
Responsive Container Size
=========================================================*/

function useContainerSize(containerRef) {
  const [size, setSize] = useState({
    width: DEFAULT_VIEWPORT_WIDTH,

    height: DEFAULT_VIEWPORT_HEIGHT,
  });

  useLayoutEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return undefined;
    }

    let animationFrameId = null;

    const updateSize = () => {
      const rectangle = container.getBoundingClientRect();

      const width = Math.max(
        1,

        Math.round(rectangle.width),
      );

      const height = Math.max(
        1,

        Math.round(rectangle.height),
      );

      setSize((previousSize) => {
        if (previousSize.width === width && previousSize.height === height) {
          return previousSize;
        }

        return {
          width,
          height,
        };
      });
    };

    const scheduleUpdate = () => {
      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }

      animationFrameId = requestAnimationFrame(updateSize);
    };

    updateSize();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(scheduleUpdate);

      observer.observe(container);

      return () => {
        observer.disconnect();

        if (animationFrameId !== null) {
          cancelAnimationFrame(animationFrameId);
        }
      };
    }

    window.addEventListener("resize", scheduleUpdate);

    window.addEventListener("orientationchange", scheduleUpdate);

    return () => {
      window.removeEventListener("resize", scheduleUpdate);

      window.removeEventListener("orientationchange", scheduleUpdate);

      if (animationFrameId !== null) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [containerRef]);

  return size;
}

/*=========================================================
Document Grid
=========================================================*/

function DocumentGrid({
  width,
  height,
  gridSize,
  zoom,
  color = DEFAULT_GRID_COLOR,
}) {
  const lines = useMemo(() => {
    const safeWidth = Math.max(
      1,

      numberOr(width, 1),
    );

    const safeHeight = Math.max(
      1,

      numberOr(height, 1),
    );

    let spacing = Math.max(
      5,

      numberOr(gridSize, 20),
    );

    const estimatedLineCount = safeWidth / spacing + safeHeight / spacing;

    /*
                Avoid creating thousands of
                individual Konva nodes.
                */

    if (estimatedLineCount > 350) {
      spacing *= Math.ceil(estimatedLineCount / 350);
    }

    const result = [];

    for (let x = spacing; x < safeWidth; x += spacing) {
      result.push({
        id: `grid-vertical-${x}`,

        points: [x, 0, x, safeHeight],
      });
    }

    for (let y = spacing; y < safeHeight; y += spacing) {
      result.push({
        id: `grid-horizontal-${y}`,

        points: [0, y, safeWidth, y],
      });
    }

    return result;
  }, [width, height, gridSize]);

  const strokeWidth =
    1 /
    Math.max(
      0.0001,

      numberOr(zoom, 1),
    );

  return (
    <>
      {lines.map((line) => (
        <Line
          key={line.id}
          points={line.points}
          stroke={color}
          strokeWidth={strokeWidth}
          opacity={0.28}
          listening={false}
          perfectDrawEnabled={false}
          shadowForStrokeEnabled={false}
        />
      ))}
    </>
  );
}

/*=========================================================
Editor Canvas
=========================================================*/

function EditorCanvas(
  {
    className = "",
    style = null,

    stageRef: externalStageRef = null,

    tools = [],

    autoFit = true,
    autoFitOnResize = true,

    wheelZoom = true,
    touchGestures = true,
    penOnly = false,
    onFingerBlocked,
    clipToDocument = true,

    minimumHeight = 640,

    fitPadding = null,

    workspaceColor = DEFAULT_WORKSPACE_COLOR,

    gridColor = DEFAULT_GRID_COLOR,

    onReady = null,

    onPointerPositionChange = null,

    onTemporaryObjectChange = null,

    onTemporaryObjectsChange = null,

    onViewportChange = null,

    onSaveRequested = null,
    onDeleteRequested = null,
    onToolShortcut = null,
  onToolHint = null,

    onTextEditStart = null,

    onTextEditEnd = null,

    onError = null,
  },
  forwardedRef,
) {
  /*=====================================================
    References
    =====================================================*/

  const containerRef = useRef(null);

  const internalStageRef = useRef(null);

  const managerRef = useRef(null);

  const extraToolIdsRef = useRef(new Set());

  const panSessionRef = useRef(null);

  const spacePressedRef = useRef(false);

  const autoFitSignatureRef = useRef(null);

  const resizeFitTimerRef = useRef(null);

  const activeTouchPointersRef = useRef(new Map());
  const penPointer = useRef(null);
  const singleFinger = useRef(null);
  const navigationTouches = useRef(new Set());

  const pinchGestureRef = useRef(null);

  const touchGestureActiveRef = useRef(false);

  const onReadyRef = useRef(onReady);

  const onPointerPositionChangeRef = useRef(onPointerPositionChange);

  const onTemporaryObjectChangeRef = useRef(onTemporaryObjectChange);

  const onTemporaryObjectsChangeRef = useRef(onTemporaryObjectsChange);

  const onViewportChangeRef = useRef(onViewportChange);

  const onSaveRequestedRef = useRef(onSaveRequested);
  const deleteRequest = useRef(onDeleteRequested);
  deleteRequest.current=onDeleteRequested;

  const onTextEditStartRef = useRef(onTextEditStart);

  const onTextEditEndRef = useRef(onTextEditEnd);

  const onErrorRef = useRef(onError);
  const hintRef = useRef(onToolHint);

  /*=====================================================
    Local State
    =====================================================*/

  const [temporaryObjects, setTemporaryObjectsState] = useState([]);

  const [isPanning, setIsPanning] = useState(false);

  const [isSpacePressed, setIsSpacePressed] = useState(false);

  const [isTouchGesturing, setIsTouchGesturing] = useState(false);

  const [stageNode, setStageNodeState] = useState(null);

  const [editingTextObjectId, setEditingTextObjectId] = useState(null);

  const containerSize = useContainerSize(containerRef);

  /*=====================================================
    Store State
    =====================================================*/

  const documentData = useFashionEditorStore((state) => state.document);

  const viewport = useFashionEditorStore((state) => state.viewport);

  const ui = useFashionEditorStore((state) => state.ui);

  const symmetry = useFashionEditorStore((state) => state.symmetry);

  const editingPenAnchors = useFashionEditorStore(state => state.activeTool === EDITOR_TOOLS.PEN && ["add", "delete"].includes(state.shape.penMode));
  const activeTool = useFashionEditorStore((state) => state.activeTool);
  const brushSize = useFashionEditorStore(state =>
    state.activeTool === EDITOR_TOOLS.BRUSH ? state.brush.size : 0);
  const brushRingRef = useRef(null);

  const activeLayer = useFashionEditorStore(
    (state) =>
      state.layers.find((layer) => layer.id === state.activeLayerId) || null,
  );

  /*
    Return the existing object reference from Zustand.
    This avoids creating a new snapshot object on each read.
    */

  const editingTextObject = useFashionEditorStore((state) =>
    editingTextObjectId ? state.objects[editingTextObjectId] || null : null,
  );

  /*=====================================================
    Store Actions
    =====================================================*/


  const setViewport = useFashionEditorStore((state) => state.setViewport);
  const touchQueue = useMemo(() => createViewportQueue(setViewport), [setViewport]);
  useEffect(() => touchQueue.cancel, [touchQueue, documentData.id]);

  const setZoom = useFashionEditorStore((state) => state.setZoom);



  const fitDocumentToViewport = useFashionEditorStore(
    (state) => state.fitDocumentToViewport,
  );

  const undo = useFashionEditorStore((state) => state.undo);

  const redo = useFashionEditorStore((state) => state.redo);

  const deleteObjects = useFashionEditorStore((state) => state.deleteObjects);

  const clearSelection = useFashionEditorStore((state) => state.clearSelection);

  const selectAllOnActiveLayer = useFashionEditorStore(
    (state) => state.selectAllOnActiveLayer,
  );

  const copySelection = useFashionEditorStore((state) => state.copySelection);

  const cutSelection = useFashionEditorStore((state) => state.cutSelection);

  const pasteClipboard = useFashionEditorStore((state) => state.pasteClipboard);

  const nudgeSelection = useFashionEditorStore((state) => state.nudgeSelection);

  /*=====================================================
    Keep Callback References Current
    =====================================================*/

  useEffect(() => {
    onReadyRef.current = onReady;

    onPointerPositionChangeRef.current = onPointerPositionChange;

    onTemporaryObjectChangeRef.current = onTemporaryObjectChange;

    onTemporaryObjectsChangeRef.current = onTemporaryObjectsChange;

    onViewportChangeRef.current = onViewportChange;

    onSaveRequestedRef.current = onSaveRequested;

    onTextEditStartRef.current = onTextEditStart;

    onTextEditEndRef.current = onTextEditEnd;

    onErrorRef.current = onError;
    hintRef.current = onToolHint;
  }, [
    onToolHint,
    onReady,
    onPointerPositionChange,
    onTemporaryObjectChange,
    onTemporaryObjectsChange,
    onViewportChange,
    onSaveRequested,
    onTextEditStart,
    onTextEditEnd,
    onError,
  ]);

  /*=====================================================
    Temporary Objects
    =====================================================*/

  const updateTemporaryObjects = useCallback((nextObjects) => {
    const normalizedObjects = (
      Array.isArray(nextObjects)
        ? nextObjects
        : nextObjects
          ? [nextObjects]
          : []
    )
      .filter(Boolean)
      .filter(
        (object, index, objects) =>
          objects.findIndex(
            (candidate) =>
              candidate === object ||
              (candidate?.id && object?.id && candidate.id === object.id),
          ) === index,
      );

    setTemporaryObjectsState(normalizedObjects);

    const primaryObject = normalizedObjects[0] || null;

    onTemporaryObjectChangeRef.current?.(primaryObject);

    onTemporaryObjectsChangeRef.current?.(normalizedObjects);
  }, []);

  const updateTemporaryObject = useCallback(
    (nextObject) => {
      updateTemporaryObjects(nextObject ? [nextObject] : []);
    },
    [updateTemporaryObjects],
  );

  /*=====================================================
    Text Editing
    =====================================================*/

  const closeTextEditor = useCallback(
    (mode = "close", objectOverride = null) => {
      const currentObject =
        objectOverride ||
        (editingTextObjectId
          ? useFashionEditorStore.getState().objects[editingTextObjectId] ||
            null
          : null);

      setEditingTextObjectId(null);

      onTextEditEndRef.current?.({
        mode,

        object: currentObject,
      });
    },
    [editingTextObjectId],
  );

  const openTextEditor = useCallback(
    (request) => {
      const requestedObjectId =
        request?.objectId || request?.object?.id || null;

      if (!requestedObjectId) {
        return false;
      }

      const state = useFashionEditorStore.getState();

      const requestedObject =
        state.objects[requestedObjectId] || request?.object || null;

      if (
        !requestedObject ||
        requestedObject.type !== "text" ||
        requestedObject.visible === false ||
        requestedObject.locked === true
      ) {
        return false;
      }

      const requestedLayer =
        state.layers.find((layer) => layer.id === requestedObject.layerId) ||
        null;

      if (
        !requestedLayer ||
        requestedLayer.visible === false ||
        requestedLayer.locked === true
      ) {
        return false;
      }

      if (managerRef.current?.isInteracting()) {
        managerRef.current.cancelInteraction("text-edit-started");
      }

      panSessionRef.current = null;

      setIsPanning(false);

      updateTemporaryObject(null);

      setEditingTextObjectId(requestedObjectId);

      onTextEditStartRef.current?.({
        object: requestedObject,

        request,
      });

      return true;
    },
    [updateTemporaryObject],
  );

  /*
    TextObject emits this event after a double-click or
    double-tap. Listening on the Stage avoids passing an edit
    callback through every layer renderer.
    */

  useEffect(() => {
    if (!stageNode) {
      return undefined;
    }

    const handleTextEditRequest = (event) => {
      openTextEditor(event);
    };

    stageNode.on(TEXT_EDIT_REQUEST_EVENT, handleTextEditRequest);

    return () => {
      stageNode.off(TEXT_EDIT_REQUEST_EVENT, handleTextEditRequest);
    };
  }, [stageNode, openTextEditor]);

  /*
    Remove the overlay if the edited object is deleted,
    hidden, or locked while editing.
    */

  useEffect(() => {
    if (!editingTextObjectId) return undefined;
    let closed = false;
    return useFashionEditorStore.subscribe((state) => {
      if (closed) return;
      const object = state.objects[editingTextObjectId];
      const layer = object && state.layers.find((item) => item.id === object.layerId);
      if (!object || object.visible === false || object.locked === true ||
          !layer || layer.visible === false || layer.locked === true) {
        closed = true;
        closeTextEditor("object-unavailable", object || null);
      }
    });
  }, [closeTextEditor, editingTextObjectId]);

  /*=====================================================
    Tool Manager
    =====================================================*/

  useEffect(() => {
    const manager = createToolManager({
      fallbackToolId: EDITOR_TOOLS.PENCIL,

      getContext: () => {
        const state = useFashionEditorStore.getState();

        return {
          state,

          editorState: state,

          actions: state,
          onToolHint: message => hintRef.current?.(message),

          store: useFashionEditorStore,

          document: state.document,

          viewport: state.viewport,

          activeLayerId: state.activeLayerId,

          brush: state.brush,

          eraser: state.eraser,

          image: state.image,

          pattern: state.pattern,

          patternMask: state.patternMask,

          symmetry: state.symmetry,

          selection: {
            objectIds: state.selectedObjectIds,
          },

          stage: internalStageRef.current,

          stageRef: internalStageRef,

          container: containerRef.current,

          containerRef,

          setTemporaryObject: updateTemporaryObject,

          setTemporaryObjects: updateTemporaryObjects,

          toDocumentPoint: (screenPoint) =>
            screenPointToDocumentPoint(
              screenPoint,

              useFashionEditorStore.getState().viewport,
            ),

          requestRender: () => {
            internalStageRef.current?.batchDraw?.();
          },
        };
      },

      onError: (error, details) => {
        if (isFunction(onErrorRef.current)) {
          onErrorRef.current(error, details);

          return;
        }

        console.error("Fashion editor tool error:", error, details);
      },
    });

    manager.register(createPenTool());
    manager.register(PencilTool);

    manager.register(SelectionTool);

    manager.register(EraserTool);

    manager.register(BrushTool);

    manager.register(LineTool);

    manager.register(ShapeTool);

    manager.register(FillTool);

    manager.register(ImageTool);
    manager.register(ClothingTool);

    manager.register(PatternTool);

    manager.register(PatternMaskTool);

    manager.register(TextTool);

    managerRef.current = manager;

    const currentTool = useFashionEditorStore.getState().activeTool;

    if (manager.hasTool(currentTool)) {
      manager.activate(currentTool);
    } else {
      manager.deactivate();
    }

    if (internalStageRef.current) {
      onReadyRef.current?.({
        stage: internalStageRef.current,

        manager,

        container: containerRef.current,
      });
    }

    return () => {
      manager.destroy();

      if (managerRef.current === manager) {
        managerRef.current = null;
      }
    };
  }, [updateTemporaryObject, updateTemporaryObjects]);

  /*=====================================================
    Register Additional Tools
    =====================================================*/

  useEffect(() => {
    const manager = managerRef.current;

    if (!manager) {
      return;
    }

    const nextToolIds = new Set();

    if (Array.isArray(tools)) {
      tools.forEach((tool) => {
        if (
          !tool?.id ||
          tool.id === PencilTool.id ||
          tool.id === SelectionTool.id ||
          tool.id === EraserTool.id ||
          tool.id === BrushTool.id ||
          tool.id === LineTool.id ||
          tool.id === ShapeTool.id ||
          tool.id === FillTool.id ||
          tool.id === TextTool.id ||
          tool.id === ImageTool.id ||
          tool.id === ClothingTool.id ||
          tool.id === PatternTool.id ||
          tool.id === PatternMaskTool.id
        ) {
          return;
        }

        manager.register(tool, {
          replace: true,
        });

        nextToolIds.add(tool.id);
      });
    }

    extraToolIdsRef.current.forEach((toolId) => {
      if (!nextToolIds.has(toolId) && manager.hasTool(toolId)) {
        manager.unregister(toolId);
      }
    });

    extraToolIdsRef.current = nextToolIds;

    const currentTool = useFashionEditorStore.getState().activeTool;

    if (manager.hasTool(currentTool)) {
      manager.activate(currentTool);
    }
  }, [tools]);

  /*=====================================================
    Synchronize Active Tool
    =====================================================*/

  useEffect(() => {
    const manager = managerRef.current;

    if (!manager) {
      return;
    }

    if (manager.hasTool(activeTool)) {
      manager.activate(activeTool);
    } else {
      manager.deactivate();
    }

  }, [activeTool]);

  useEffect(() => useFashionEditorStore.subscribe((state, previous) => {
    if (state.activeTool === EDITOR_TOOLS.PEN && (state.shape.penMode !== previous.shape.penMode || state.activeLayerId !== previous.activeLayerId || state.document.id !== previous.document.id)) {
      managerRef.current?.handleKeyDown({ key: "Escape" });
    }
    if (state.activeTool !== previous.activeTool) updateTemporaryObject(null);
  }), [updateTemporaryObject]);

  /*=====================================================
    Stage Reference
    =====================================================*/

  const setStageNode = useCallback(
    (node) => {
      internalStageRef.current = node;

      if (node) {
        setStageNodeState((currentNode) =>
          currentNode === node ? currentNode : node,
        );
      }

      assignRef(forwardedRef, node);

      assignRef(externalStageRef, node);

      if (node) {
        applyStageTouchStyles(node);

        onReadyRef.current?.({
          stage: node,

          manager: managerRef.current,

          container: containerRef.current,
        });
      }
    },
    [forwardedRef, externalStageRef],
  );

  /*=====================================================
    Responsive Automatic Document Fit
    =====================================================*/

  useEffect(() => {
    if (!autoFit || containerSize.width <= 1 || containerSize.height <= 1) {
      return undefined;
    }

    const documentSignature = [
      documentData.id,
      documentData.width,
      documentData.height,
    ].join(":");

    // A phone keyboard or browser toolbar changes height without changing the
    // drawing surface width. Preserve the current zoom and position in that case.
    const coarse = window.matchMedia?.("(pointer: coarse)")?.matches;
    const signature = autoFitOnResize
      ? [documentSignature, containerSize.width, coarse ? "touch" : containerSize.height].join(":")
      : documentSignature;

    if (autoFitSignatureRef.current === signature) {
      return undefined;
    }

    if (resizeFitTimerRef.current) {
      window.clearTimeout(resizeFitTimerRef.current);
    }

    resizeFitTimerRef.current = window.setTimeout(() => {
      // On return from 3D, ResizeObserver may still report the hidden canvas size.
      // Wait for its next measurement instead of overwriting the previous zoom.
      const bounds = containerRef.current?.getBoundingClientRect();
      if (!bounds || Math.round(bounds.width) !== containerSize.width ||
          Math.round(bounds.height) !== containerSize.height) return;
      autoFitSignatureRef.current = signature;
      if (activeTouchPointersRef.current.size || panSessionRef.current ||
          managerRef.current?.isInteracting() || touchQueue.pending()) return;
      const padding = Number.isFinite(Number(fitPadding))
        ? Math.max(
            0,

            Number(fitPadding),
          )
        : getResponsiveFitPadding(
            containerSize.width,

            containerSize.height,
          );

      fitDocumentToViewport(containerSize.width, containerSize.height, padding);

      resizeFitTimerRef.current = null;
    }, RESIZE_FIT_DELAY);

    return () => {
      if (resizeFitTimerRef.current) {
        window.clearTimeout(resizeFitTimerRef.current);

        resizeFitTimerRef.current = null;
      }
    };
  }, [
    autoFit,
    autoFitOnResize,
    touchQueue,
    fitPadding,
    containerSize.width,
    containerSize.height,
    documentData.id,
    documentData.width,
    documentData.height,
    fitDocumentToViewport,
  ]);

  /*=====================================================
    Viewport Callback
    =====================================================*/

  useEffect(() => {
    onViewportChangeRef.current?.(viewport);
  }, [viewport]);

  /*=====================================================
    Pointer Information
    =====================================================*/

  const getPointerInformation = useCallback(() => {
    const stage = internalStageRef.current;

    const screenPoint = stage?.getPointerPosition?.();

    if (!screenPoint) {
      return null;
    }

    const state = useFashionEditorStore.getState();

    const documentPoint = screenPointToDocumentPoint(
      screenPoint,
      state.viewport,
    );

    return {
      screenPoint: clonePoint(screenPoint),

      documentPoint,

      insideDocument: isPointInsideDocument(documentPoint, state.document),
    };
  }, []);

  const publishPointerPosition = useCallback(() => {
    const information = getPointerInformation();

    const ring = brushRingRef.current;
    if (ring) {
      ring.hidden = !information?.insideDocument;
      if (!ring.hidden) {
        const { x, y } = information.screenPoint;
        ring.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      }
    }
    if (information) onPointerPositionChangeRef.current?.(information);

    return information;
  }, [getPointerInformation]);

  /*=====================================================
    Focus
    =====================================================*/

  const focusCanvas = useCallback(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    try {
      container.focus({
        preventScroll: true,
      });
    } catch {
      container.focus();
    }
  }, []);

  const canvasHasKeyboardFocus = useCallback(() => {
    const container = containerRef.current;

    if (!container || typeof globalThis.document === "undefined") {
      return false;
    }

    const activeElement = globalThis.document.activeElement;

    return activeElement === container || container.contains(activeElement);
  }, []);

  /*=====================================================
    Touch Gesture Helpers
    =====================================================*/

  const syncTouchPointers = useCallback((event, phase = "move") => {
    const nativeEvent = getNativeEvent(event);

    if (!isTouchEvent(nativeEvent)) {
      return 0;
    }

    const pointerMap = activeTouchPointersRef.current;

    /*
                Native TouchEvent objects expose the complete
                active touch list. Rebuilding the map from that
                list is the most reliable path on iOS and Android.
                */

    if (nativeEvent?.touches) {
      pointerMap.clear();

      getLocalTouchPoints(nativeEvent, containerRef.current).forEach(
        ([pointerId, point]) => {
          pointerMap.set(pointerId, point);
        },
      );

      return pointerMap.size;
    }

    /*
                PointerEvent path used by browsers that expose
                touch input through pointer events.
                */

    const pointerId = getPointerId(nativeEvent);

    if (pointerId === null) {
      return pointerMap.size;
    }

    if (phase === "end" || phase === "cancel") {
      pointerMap.delete(pointerId);

      return pointerMap.size;
    }

    const localPoint = getLocalEventPoint(
      event,
      containerRef.current,
      internalStageRef.current,
    );

    if (localPoint) {
      pointerMap.set(pointerId, localPoint);
    }

    return pointerMap.size;
  }, []);

  const initializePinchGesture = useCallback(() => {
    touchQueue.flush();
    const pointerEntries = [...activeTouchPointersRef.current.entries()];

    if (pointerEntries.length < 2) {
      pinchGestureRef.current = null;

      return false;
    }

    const [firstEntry, secondEntry] = pointerEntries;

    const [firstPointerId, firstPoint] = firstEntry;

    const [secondPointerId, secondPoint] = secondEntry;

    const center = midpoint(firstPoint, secondPoint);

    const distance = Math.max(
      1,

      distanceBetweenPoints(firstPoint, secondPoint),
    );

    if (!center) {
      return false;
    }

    const state = useFashionEditorStore.getState();

    const documentAnchor = screenPointToDocumentPoint(center, state.viewport);

    if (!documentAnchor) {
      return false;
    }

    pinchGestureRef.current = {
      pointerIds: [firstPointerId, secondPointerId],

      startDistance: distance,

      startZoom: state.viewport.zoom,

      documentAnchor,
    };

    return true;
  }, [touchQueue]);

  const beginTouchGesture = useCallback(
    (event) => {
      if (!touchGestures) {
        return false;
      }

      const nativeEvent = getNativeEvent(event);

      if (!isTouchEvent(nativeEvent)) {
        return false;
      }

      const touchCount = syncTouchPointers(event, "start");

      const pointerId = getPointerId(nativeEvent);

      /*
                Pointer capture is available for PointerEvent
                input. Native TouchEvent objects do not need it.
                */

      if (nativeEvent?.pointerType === "touch" && pointerId !== null) {
        try {
          nativeEvent?.target?.setPointerCapture?.(pointerId);
        } catch {
          // Pointer capture is optional.
        }
      }

      if (touchGestureActiveRef.current) {
        if (touchCount >= 2) {
          initializePinchGesture();
        }

        safelyPreventDefault(nativeEvent);

        return true;
      }

      /*
                One touch belongs to the active drawing,
                erasing, selection, or pan tool. The ToolManager
                must receive it normally.
                */

      if (touchCount < 2) {
        return false;
      }

      touchGestureActiveRef.current = true;

      setIsTouchGesturing(true);

      if (managerRef.current?.isInteracting()) {
        managerRef.current.cancelInteraction("touch-gesture-started");
      }

      panSessionRef.current = null;

      setIsPanning(false);

      updateTemporaryObject(null);

      initializePinchGesture();

      safelyPreventDefault(nativeEvent);

      return true;
    },
    [
      touchGestures,
      syncTouchPointers,
      initializePinchGesture,
      updateTemporaryObject,
    ],
  );

  const updateTouchGesture = useCallback(
    (event) => {
      if (!touchGestures) {
        return false;
      }

      const nativeEvent = getNativeEvent(event);

      if (!isTouchEvent(nativeEvent)) {
        return false;
      }

      const touchCount = syncTouchPointers(event, "move");

      if (!touchGestureActiveRef.current) {
        return false;
      }

      safelyPreventDefault(nativeEvent);

      if (touchCount < 2) {
        return true;
      }

      let gesture = pinchGestureRef.current;

      if (!gesture) {
        initializePinchGesture();

        gesture = pinchGestureRef.current;
      }

      if (!gesture) {
        return true;
      }

      let firstPoint = activeTouchPointersRef.current.get(
        gesture.pointerIds[0],
      );

      let secondPoint = activeTouchPointersRef.current.get(
        gesture.pointerIds[1],
      );

      if (!firstPoint || !secondPoint) {
        initializePinchGesture();

        gesture = pinchGestureRef.current;

        if (!gesture) {
          return true;
        }

        firstPoint = activeTouchPointersRef.current.get(gesture.pointerIds[0]);

        secondPoint = activeTouchPointersRef.current.get(gesture.pointerIds[1]);
      }

      if (!firstPoint || !secondPoint) {
        return true;
      }

      const currentDistance = Math.max(
        1,

        distanceBetweenPoints(firstPoint, secondPoint),
      );

      const currentCenter = midpoint(firstPoint, secondPoint);

      if (!currentCenter) {
        return true;
      }

      const zoomRatio =
        currentDistance /
        Math.max(
          1,

          gesture.startDistance,
        );

      const nextZoom = clamp(gesture.startZoom * zoomRatio, MIN_ZOOM, MAX_ZOOM);

      touchQueue.schedule(touchViewport(gesture.documentAnchor, currentCenter, nextZoom));

      return true;
    },
    [touchGestures, syncTouchPointers, initializePinchGesture, touchQueue],
  );

  const endTouchGesture = useCallback(
    (event, phase = "end") => {
      if (!touchGestures) {
        return false;
      }

      const nativeEvent = getNativeEvent(event);

      if (!isTouchEvent(nativeEvent)) {
        return false;
      }

      const pointerId = getPointerId(nativeEvent);

      touchQueue.flush();
      const wasTouchGesture = touchGestureActiveRef.current;

      const touchCount = syncTouchPointers(event, phase);

      if (nativeEvent?.pointerType === "touch" && pointerId !== null) {
        try {
          nativeEvent?.target?.releasePointerCapture?.(pointerId);
        } catch {
          // Pointer release is optional.
        }
      }

      /*
                Never call preventDefault() here. Browsers often
                dispatch touchend with cancelable=false after the
                gesture has completed. Trying to cancel that event
                produces the intervention warning.
                */

      if (!wasTouchGesture) {
        return false;
      }

      if (touchCount >= 2) {
        initializePinchGesture();
      } else {
        pinchGestureRef.current = null;
      }

      if (touchCount === 0) {
        touchGestureActiveRef.current = false;

        setIsTouchGesturing(false);
      }

      return true;
    },
    [touchGestures, syncTouchPointers, initializePinchGesture, touchQueue],
  );

  /*=====================================================
    Pan Handling
    =====================================================*/

  const shouldStartPan = useCallback((nativeEvent) => {
    const currentTool = useFashionEditorStore.getState().activeTool;

    return Boolean(
      currentTool === EDITOR_TOOLS.PAN ||
      spacePressedRef.current ||
      nativeEvent?.button === 1,
    );
  }, []);

  const startPan = useCallback(
    (event) => {
      const nativeEvent = getNativeEvent(event);

      if (!shouldStartPan(nativeEvent)) {
        return false;
      }

      safelyPreventDefault(nativeEvent);

      if (managerRef.current?.isInteracting()) {
        managerRef.current.cancelInteraction("pan-started");
      }

      updateTemporaryObject(null);

      const state = useFashionEditorStore.getState();

      const pointerId = getPointerId(nativeEvent);

      const localPoint = getLocalEventPoint(
        event,
        containerRef.current,
        internalStageRef.current,
      );

      panSessionRef.current = {
        pointerId,

        startX: numberOr(localPoint?.x, 0),

        startY: numberOr(localPoint?.y, 0),

        startViewportX: state.viewport.x,

        startViewportY: state.viewport.y,
      };

      try {
        if (pointerId !== null) {
          nativeEvent?.target?.setPointerCapture?.(pointerId);
        }
      } catch {
        // Pointer capture is optional.
      }

      setIsPanning(true);

      return true;
    },
    [shouldStartPan, updateTemporaryObject],
  );

  const updatePan = useCallback(
    (event) => {
      const panSession = panSessionRef.current;

      if (!panSession) {
        return false;
      }

      safelyPreventDefault(event);

      const localPoint = getLocalEventPoint(
        event,
        containerRef.current,
        internalStageRef.current,
      );

      if (!localPoint) {
        return true;
      }

      const native = getNativeEvent(event);
      if (getPointerId(native) !== panSession.pointerId) return true;
      touchQueue.schedule({
        x: panSession.startViewportX + (localPoint.x - panSession.startX),

        y: panSession.startViewportY + (localPoint.y - panSession.startY),
      });

      return true;
    },
    [touchQueue],
  );

  const endPan = useCallback((event) => {
    const panSession = panSessionRef.current;

    if (!panSession) {
      return false;
    }

    const nativeEvent = getNativeEvent(event);

    if (getPointerId(nativeEvent) !== panSession.pointerId) return true;
    touchQueue.flush();
    try {
      if (panSession.pointerId !== null) {
        nativeEvent?.target?.releasePointerCapture?.(panSession.pointerId);
      }
    } catch {
      // Pointer release is optional.
    }

    panSessionRef.current = null;

    setIsPanning(false);

    return true;
  }, [touchQueue]);

  /*=====================================================
    Stage Pointer Events
    =====================================================*/

  const handlePointerDown = useCallback(
    (event) => {
      touchQueue.flush();
      focusCanvas();
      publishPointerPosition();

      if (beginTouchGesture(event)) {
        return;
      }

      if (startPan(event)) {
        return;
      }

      managerRef.current?.handlePointerDown(event);
    },
    [touchQueue, focusCanvas, publishPointerPosition, beginTouchGesture, startPan],
  );

  // The brush manager still receives every sample. Only the cursor and
  // coordinates are coalesced to the display refresh rate.
  const cursorFrame = useRef(null);
  const cancelCursor = useCallback(() => {
    if (cursorFrame.current !== null) cancelAnimationFrame(cursorFrame.current);
    cursorFrame.current = null;
  }, []);
  useEffect(() => cancelCursor, [cancelCursor]);
  const isOrphanTouch = useCallback(event => {
    const native = getNativeEvent(event);
    return touchGestures && native?.pointerType === "touch" &&
      !activeTouchPointersRef.current.has(getPointerId(native));
  }, [touchGestures]);

  const handlePointerMove = useCallback(
    (event) => {
      if (isOrphanTouch(event) || updateTouchGesture(event) || updatePan(event)) return;
      if (cursorFrame.current === null) {
        cursorFrame.current = requestAnimationFrame(() => {
          cursorFrame.current = null;
          publishPointerPosition();
        });
      }

      managerRef.current?.handlePointerMove(event);
    },
    [isOrphanTouch, publishPointerPosition, updateTouchGesture, updatePan],
  );

  const handlePointerUp = useCallback(
    (event) => {
      // Konva can forward native pointercancel as pointerup on a shape.
      if (getNativeEvent(event)?.type === "pointercancel" || isOrphanTouch(event)) return;
      cancelCursor();
      publishPointerPosition();

      if (brushRingRef.current && getNativeEvent(event)?.pointerType === "touch") {
        brushRingRef.current.hidden = true;
      }
      if (endTouchGesture(event, "end")) {
        return;
      }

      if (endPan(event)) {
        return;
      }

      managerRef.current?.handlePointerUp(createManagerSafeEvent(event));
    },
    [isOrphanTouch, cancelCursor, publishPointerPosition, endTouchGesture, endPan],
  );

  const handlePointerCancel = useCallback(
    (event) => {
      if (isOrphanTouch(event)) return;
      cancelCursor();
      if (brushRingRef.current) brushRingRef.current.hidden = true;
      if (endTouchGesture(event, "cancel")) {
        return;
      }

      if (endPan(event)) {
        return;
      }

      managerRef.current?.handlePointerCancel(createManagerSafeEvent(event));
    },
    [isOrphanTouch, cancelCursor, endTouchGesture, endPan],
  );

  // Filter before Konva updates its pointer position or starts dragging a shape.
  // A touch keeps its original role until it ends, even if the pen lifts first.
  const routeInput = event => {
    if (!event.target.closest?.(".konvajs-content")) return;
    const {pointerType, pointerId, type, nativeEvent} = event;
    const down = type === "pointerdown";
    const finished = type === "pointerup" || type === "pointercancel";
    if (pointerType === "pen") {
      if (down) {
        singleFinger.current = null;
        penPointer.current = pointerId;
        if (activeTouchPointersRef.current.size) {
          touchQueue.flush();
          managerRef.current?.cancelInteraction("pen-takeover");
          activeTouchPointersRef.current.clear();
          navigationTouches.current.clear();
          pinchGestureRef.current = null;
          panSessionRef.current = null;
          touchGestureActiveRef.current = false;
          setIsPanning(false);
          setIsTouchGesturing(false);
          updateTemporaryObject(null);
        }
      } else if (finished && penPointer.current === pointerId) {
        penPointer.current = null;
      }
      return;
    }
    if (pointerType !== "touch") return;
    const tracked = activeTouchPointersRef.current.has(pointerId);
    if (penPointer.current !== null || (!down && touchGestures && !tracked)) {
      event.stopPropagation();
      if (down) event.preventDefault();
      return;
    }
    if (down && penOnly) {
      singleFinger.current = navigationTouches.current.size ? null : pointerId;
      navigationTouches.current.add(pointerId);
    }
    if (!navigationTouches.current.has(pointerId)) return;
    event.stopPropagation();
    const input = {evt:nativeEvent};
    if (down) {
      event.preventDefault();
      beginTouchGesture(input);
    } else if (finished) {
      navigationTouches.current.delete(pointerId);
      if (penOnly && type === "pointerup" && singleFinger.current === pointerId) onFingerBlocked?.();
      singleFinger.current = null;
      endTouchGesture(input, type === "pointerup" ? "end" : "cancel");
    } else if (touchGestureActiveRef.current) {
      updateTouchGesture(input);
    }
  };

  const blockTouchTap = event => {
    if ((penOnly || penPointer.current !== null) && event.target.closest?.(".konvajs-content")) {
      event.stopPropagation();
    }
  };

  const handlePointerEnter = useCallback(
    (event) => {
      publishPointerPosition();

      managerRef.current?.handlePointerEnter(event);
    },
    [publishPointerPosition],
  );

  const handlePointerLeave = useCallback((event) => {
    cancelCursor();
    if (brushRingRef.current) brushRingRef.current.hidden = true;
    onPointerPositionChangeRef.current?.(null);
    managerRef.current?.handlePointerLeave(event);
  }, [cancelCursor]);

  /*=====================================================
    Empty Canvas Selection
    =====================================================*/

  const handleStageClick = useCallback(
    (event) => {
      if (touchGestureActiveRef.current) {
        return;
      }

      const state = useFashionEditorStore.getState();

      if (state.activeTool !== EDITOR_TOOLS.SELECT) {
        return;
      }

      const stage = internalStageRef.current;

      if (event.target === stage) {
        clearSelection();
      }
    },
    [clearSelection],
  );

  /*=====================================================
    Wheel Zoom and Pan
    =====================================================*/

  const handleWheel = useCallback(
    (event) => {
      const nativeEvent = event.evt;

      safelyPreventDefault(nativeEvent);

      const managerResult = managerRef.current?.handleWheel(event);

      if (managerResult === true) {
        return;
      }

      const stage = internalStageRef.current;

      const anchor = stage?.getPointerPosition?.();

      if (panSessionRef.current || activeTouchPointersRef.current.size || managerRef.current?.isInteracting()) return;
      const view = touchQueue.pending() || useFashionEditorStore.getState().viewport;
      touchQueue.schedule(wheelViewport(view, anchor, nativeEvent, wheelZoom, MIN_ZOOM, MAX_ZOOM));
    },
    [wheelZoom, touchQueue],
  );

  /*=====================================================
    Other Stage Events
    =====================================================*/

  const handleDoubleClick = useCallback((event) => {
    managerRef.current?.handleDoubleClick(event);
  }, []);

  const handleContextMenu = useCallback((event) => {
    safelyPreventDefault(event);

    managerRef.current?.handleContextMenu(createManagerSafeEvent(event));
  }, []);

  /*=====================================================
    Fit Current View
    =====================================================*/

  const fitCurrentView = useCallback(() => {
    touchQueue.cancel();
    const padding = Number.isFinite(Number(fitPadding))
      ? Math.max(
          0,

          Number(fitPadding),
        )
      : getResponsiveFitPadding(
          containerSize.width,

          containerSize.height,
        );

    fitDocumentToViewport(containerSize.width, containerSize.height, padding);
  }, [
    touchQueue,
    fitPadding,
    containerSize.width,
    containerSize.height,
    fitDocumentToViewport,
  ]);

  /*=====================================================
    Keyboard Shortcuts
    =====================================================*/

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.target?.closest?.('[role="dialog"][aria-modal="true"]')) return;
      if (isEditableElement(event.target)) {
        return;
      }

      if (!canvasHasKeyboardFocus()) {
        return;
      }

      const key = event.key.toLowerCase();

      const commandKey = event.ctrlKey || event.metaKey;

      if (event.code === "Space") {
        event.preventDefault();

        if (!spacePressedRef.current) {
          spacePressedRef.current = true;

          setIsSpacePressed(true);
        }

        return;
      }

      if (commandKey && key === "z") {
        event.preventDefault();

        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }

        return;
      }

      if (commandKey && key === "y") {
        event.preventDefault();

        redo();

        return;
      }

      if (commandKey && key === "a") {
        event.preventDefault();

        selectAllOnActiveLayer();

        return;
      }

      if (commandKey && key === "c") {
        event.preventDefault();

        copySelection();

        return;
      }

      if (commandKey && key === "x") {
        event.preventDefault();

        cutSelection();

        return;
      }

      if (commandKey && key === "v") {
        event.preventDefault();

        pasteClipboard();

        return;
      }

      if (commandKey && key === "s") {
        event.preventDefault();

        onSaveRequestedRef.current?.(
          useFashionEditorStore.getState().getProjectData({ compact: true }),
        );

        return;
      }

      if (key === "delete" || key === "backspace") {
        event.preventDefault();

        if(!event.repeat){
          if(deleteRequest.current)deleteRequest.current();
          else deleteObjects();
        }

        return;
      }

      if (key === "escape") {
        event.preventDefault();

        if (activeTool === EDITOR_TOOLS.PATTERN_MASK || activeTool === EDITOR_TOOLS.PEN) {
          managerRef.current?.handleKeyDown(event);

          updateTemporaryObject(null);

          return;
        }

        if (managerRef.current?.isInteracting()) {
          managerRef.current.cancelInteraction("escape-key");

          updateTemporaryObject(null);
        } else {
          clearSelection();
        }

        return;
      }

      if (
        activeTool === EDITOR_TOOLS.SELECT &&
        (key === "arrowleft" ||
          key === "arrowright" ||
          key === "arrowup" ||
          key === "arrowdown")
      ) {
        event.preventDefault();

        const distance = event.shiftKey ? 10 : 1;

        if (key === "arrowleft") {
          nudgeSelection(-distance, 0);
        }

        if (key === "arrowright") {
          nudgeSelection(distance, 0);
        }

        if (key === "arrowup") {
          nudgeSelection(0, -distance);
        }

        if (key === "arrowdown") {
          nudgeSelection(0, distance);
        }

        return;
      }

      if (!commandKey && !event.altKey && onToolShortcut?.(key)) {
        event.preventDefault();
        return;
      }

      if (key === "+" || key === "=") {
        event.preventDefault();

        const state = useFashionEditorStore.getState();

        setZoom(state.viewport.zoom * 1.15);

        return;
      }

      if (key === "-" || key === "_") {
        event.preventDefault();

        const state = useFashionEditorStore.getState();

        setZoom(state.viewport.zoom / 1.15);

        return;
      }

      if (key === "0") {
        event.preventDefault();

        fitCurrentView();

        return;
      }

      managerRef.current?.handleKeyDown(event);
    };

    const handleKeyUp = (event) => {
      if (event.code === "Space") {
        spacePressedRef.current = false;

        setIsSpacePressed(false);
      }

      managerRef.current?.handleKeyUp(event);
    };

    // Tools that don't capture input may finish outside the stage.
    const releasePen = event => {
      if (event.pointerId === penPointer.current) penPointer.current = null;
    };
    window.addEventListener("pointerup", releasePen);
    window.addEventListener("pointercancel", releasePen);
    const handleWindowBlur = () => {
      penPointer.current = null;
      navigationTouches.current.clear();
      touchQueue.cancel();
      cancelCursor();
      if (brushRingRef.current) brushRingRef.current.hidden = true;
      spacePressedRef.current = false;

      setIsSpacePressed(false);

      panSessionRef.current = null;

      setIsPanning(false);

      activeTouchPointersRef.current.clear();

      pinchGestureRef.current = null;

      touchGestureActiveRef.current = false;

      setIsTouchGesturing(false);

      if (managerRef.current?.isInteracting()) {
        managerRef.current.cancelInteraction("window-blurred");
      }

      updateTemporaryObject(null);
    };

    window.addEventListener("keydown", handleKeyDown);

    window.addEventListener("keyup", handleKeyUp);

    const visibilityChanged = () => { if (document.hidden) handleWindowBlur(); };
    document.addEventListener("visibilitychange", visibilityChanged);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);

      window.removeEventListener("keyup", handleKeyUp);

      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("pointerup", releasePen);
      window.removeEventListener("pointercancel", releasePen);
      window.removeEventListener("blur", handleWindowBlur);
    };
  }, [
    touchQueue,
    cancelCursor,
    activeTool,
    undo,
    redo,
    deleteObjects,
    clearSelection,
    selectAllOnActiveLayer,
    copySelection,
    cutSelection,
    pasteClipboard,
    nudgeSelection,
    onToolShortcut,
    setZoom,
    fitCurrentView,
    canvasHasKeyboardFocus,
    updateTemporaryObject,
  ]);

  /*=====================================================
    Temporary Layer
    =====================================================*/

  const compositePreview = temporaryObjects.length>0 && (activeLayer?.clipTo || temporaryObjects.some(o=>needsBackdrop(o.fashion)));
  const temporaryLayer = useMemo(
    () => ({
      id: TEMPORARY_LAYER_ID,

      name: "Temporary Drawing",

      visible: true,

      locked: true,

      opacity: activeLayer?.opacity ?? 1,

      blendMode: activeLayer?.blendMode || "source-over",

      objectIds: temporaryObjects.map((object) => object.id),
    }),
    [activeLayer, temporaryObjects],
  );

  /*=====================================================
    Cursor
    =====================================================*/

  const cursor = useMemo(() => {
    if (isTouchGesturing) {
      return "grabbing";
    }

    if (isPanning) {
      return "grabbing";
    }

    if (activeTool === EDITOR_TOOLS.PAN || isSpacePressed) {
      return "grab";
    }

    if (activeTool === EDITOR_TOOLS.SELECT) {
      return "default";
    }

    return ui.canvasCursor || "crosshair";
  }, [
    isTouchGesturing,
    isPanning,
    activeTool,
    isSpacePressed,
    ui.canvasCursor,
  ]);

  // Tool cursors depend on the imperative manager; synchronize the DOM after activation.
  useEffect(() => {
    const managerCursor = managerRef.current?.getCursor?.();
    if (containerRef.current) {
      const override = !isTouchGesturing && !isPanning && !isSpacePressed &&
        activeTool !== EDITOR_TOOLS.PAN && managerCursor && managerCursor !== "default";
      containerRef.current.style.cursor = override ? managerCursor : cursor;
    }
  }, [cursor, activeTool, isTouchGesturing, isPanning, isSpacePressed, ui.canvasCursor]);

  /*=====================================================
    Document Geometry
    =====================================================*/

  const documentWidth = Math.max(
    1,

    numberOr(documentData.width, 1200),
  );

  const documentHeight = Math.max(
    1,

    numberOr(documentData.height, 1600),
  );

  const zoom = Math.max(
    0.0001,

    numberOr(viewport.zoom, 1),
  );

  const viewportX = numberOr(viewport.x, 0);

  const viewportY = numberOr(viewport.y, 0);

  const borderWidth = 1 / zoom;

  const shadowBlur = 24 / zoom;

  const shadowOffsetY = 8 / zoom;

  const symmetryGuideLines = useMemo(
    () => getSymmetryGuideLines(symmetry, documentData),
    [symmetry, documentData],
  );

  const transformerEnabled =
    activeTool === EDITOR_TOOLS.SELECT &&
    !isPanning &&
    !isTouchGesturing &&
    !editingTextObject;

  /*=====================================================
    Render
    =====================================================*/

  return (
    <div
      ref={containerRef}
      className={[
        "relative h-full w-full overflow-hidden outline-none",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        minHeight: minimumHeight,

        background: workspaceColor,

        touchAction: "none",

        overscrollBehavior: "none",

        userSelect: "none",

        WebkitUserSelect: "none",

        WebkitTouchCallout: "none",

        cursor,

        ...style,
      }}
      tabIndex={0}
      onPointerDownCapture={routeInput}
      onPointerMoveCapture={routeInput}
      onPointerUpCapture={routeInput}
      onTouchStartCapture={blockTouchTap}
      onTouchMoveCapture={blockTouchTap}
      onTouchEndCapture={blockTouchTap}
      onPointerCancelCapture={event => {
        routeInput(event);
        if (!event.isPropagationStopped()) handlePointerCancel({evt:event.nativeEvent});
      }}
      onLostPointerCapture={event => {
        if (navigationTouches.current.delete(event.pointerId)) {
          endTouchGesture({evt:event.nativeEvent},"cancel");
          return;
        }
        const lostPen = penPointer.current === event.pointerId;
        if (lostPen) penPointer.current = null;
        if (lostPen || activeTouchPointersRef.current.has(event.pointerId)) {
          handlePointerCancel({evt:event.nativeEvent});
        }
      }}
      role="application"
      aria-label="Fashion design drawing canvas"
      aria-keyshortcuts="V P N B L S C F T I R M E H Delete Control+Z Control+Y Control+S"
      data-active-tool={activeTool}
      data-symmetry-enabled={symmetry?.enabled ? "true" : "false"}
      data-symmetry-mode={symmetry?.mode || "vertical"}
      data-touch-gesture={isTouchGesturing ? "true" : "false"}
    >
      <Stage
        ref={setStageNode}
        width={containerSize.width}
        height={containerSize.height}
        draggable={false}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onClick={handleStageClick}
        onTap={handleStageClick}
        onWheel={handleWheel}
        onDblClick={handleDoubleClick}
        onDblTap={(event) => {
          const empty = event.target === event.target.getStage();
          if (activeTool === EDITOR_TOOLS.PAN || (activeTool === EDITOR_TOOLS.SELECT && empty)) {
            fitCurrentView();
          } else {
            handleDoubleClick(event);
          }
        }}
        onContextMenu={handleContextMenu}
      >
        {/* Document background */}

        <Layer name="fashion-editor-background-layer" listening={false}>
          <Group
            name="fashion-editor-background-group"
            x={viewportX}
            y={viewportY}
            scaleX={zoom}
            scaleY={zoom}
          >
            <Rect
              x={0}
              y={0}
              width={documentWidth}
              height={documentHeight}
              fill={documentData.background || "#ffffff"}
              shadowColor="#0f172a"
              shadowOpacity={0.22}
              shadowBlur={shadowBlur}
              shadowOffsetX={0}
              shadowOffsetY={shadowOffsetY}
              listening={false}
              perfectDrawEnabled={false}
            />

            {documentData.illustrationScene && documentData.illustrationScene!=="plain" &&
              <Shape listening={false} perfectDrawEnabled={false} width={documentWidth} height={documentHeight}
                sceneFunc={ctx=>paintScene(ctx._context,documentWidth,documentHeight,documentData.illustrationScene)}/>}
            <Group name="fashion-editor-document-guides" listening={false}>
              <FigureGuides zoom={zoom}/>
              {ui.showGrid && (
                <DocumentGrid
                  width={documentWidth}
                  height={documentHeight}
                  gridSize={ui.gridSize}
                  zoom={zoom}
                  color={gridColor}
                />
              )}

              <Rect
                x={0}
                y={0}
                width={documentWidth}
                height={documentHeight}
                stroke="#94a3b8"
                strokeWidth={borderWidth}
                listening={false}
                perfectDrawEnabled={false}
              />
            </Group>
          </Group>
        </Layer>

        {/* Artwork */}

        <Layer name="fashion-editor-artwork-layer">
          <Group
            name="fashion-editor-artwork-group"
            x={viewportX}
            y={viewportY}
            scaleX={zoom}
            scaleY={zoom}
          >
            <LayerRenderer
              preview={compositePreview ? temporaryObjects : null}
              document={documentData}
              clipToDocument={clipToDocument}
              listening={!isPanning && !isTouchGesturing}
            />

            <SelectionTransformer
              stageRef={internalStageRef}
              enabled={transformerEnabled}
              resizeEnabled
              rotateEnabled
              keepRatio={false}
              flipEnabled={false}
            />
          </Group>
        </Layer>

        {/* Temporary previews and symmetry guides */}

        <Layer name="fashion-editor-interaction-layer" listening={false}>
          <Group
            name="fashion-editor-interaction-group"
            x={viewportX}
            y={viewportY}
            scaleX={zoom}
            scaleY={zoom}
            clipX={clipToDocument ? 0 : undefined}
            clipY={clipToDocument ? 0 : undefined}
            clipWidth={clipToDocument ? documentWidth : undefined}
            clipHeight={clipToDocument ? documentHeight : undefined}
          >
            {activeTool===EDITOR_TOOLS.BRUSH && <BoundaryPreview stageRef={internalStageRef} getPoint={getPointerInformation}/>}
            {symmetryGuideLines.map((guide) => (
              <Line
                key={guide.id}
                id={guide.id}
                name="fashion-editor-symmetry-guide"
                points={guide.points}
                stroke={guide.stroke}
                strokeWidth={numberOr(guide.strokeWidth, 1) / zoom}
                opacity={guide.opacity}
                dash={
                  Array.isArray(guide.dash)
                    ? guide.dash.map((value) => numberOr(value, 0) / zoom)
                    : undefined
                }
                listening={false}
                perfectDrawEnabled={false}
                shadowForStrokeEnabled={false}
              />
            ))}

            {editingPenAnchors && <PenAnchors zoom={zoom} />}
            {!compositePreview && temporaryObjects.map((object, index) => (
              <ObjectRenderer
                key={object.id || `temporary-object-${index}`}
                object={object}
                layer={temporaryLayer}
                listening={false}
                transient
              />
            ))}
          </Group>
        </Layer>
      </Stage>

      {/* Outside Konva so the guide never appears in saved images or exports. */}
      {brushSize * zoom >= 4 && !isTouchGesturing && !isPanning && !isSpacePressed && (
        <div ref={brushRingRef} hidden aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 rounded-full border border-white"
          style={{
            width: brushSize * zoom, height: brushSize * zoom,
            borderRadius: "50%", boxShadow: "0 0 0 1px #0009, inset 0 0 0 1px #0006",
          }}
        />
      )}

      {editingTextObject && (
        <TextEditOverlay
          key={editingTextObject.id}
          object={editingTextObject}
          stageRef={internalStageRef}
          open
          historyLabel="Edit text"
          autoFocus
          selectAllOnOpen={false}
          commitOnBlur
          allowEmpty
          onClose={(mode) => {
            closeTextEditor(mode, editingTextObject);
          }}
        />
      )}

      {isTouchGesturing && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 rounded-md border border-line bg-subtle px-3 py-1.5 text-[10px] font-semibold text-muted">
          Pinch to zoom · move two fingers to pan
        </div>
      )}
    </div>
  );
}

/*=========================================================
Export
=========================================================*/

const ForwardedEditorCanvas = forwardRef(EditorCanvas);

ForwardedEditorCanvas.displayName = "EditorCanvas";

export default memo(ForwardedEditorCanvas);

function FigureGuides({zoom}) {
  const figure=useFashionEditorStore(state=>Object.values(state.objects).find(item=>
    item.metadata?.croquis?.guides && item.id===item.metadata.croquis.guideId && item.visible!==false &&
    state.layers.some(layer=>layer.id===item.layerId && layer.visible!==false)));
  if(!figure || figure.metadata.croquis.pose==="Upload")return null;
  const {width,height,x,y,rotation,scaleX,scaleY}=figure;
  return <Group {...{x,y,rotation,scaleX,scaleY}} listening={false}>
    {[94,136,175,225,360,540].map(at=><Line key={at}
      points={[-width*.2,height*at/600,width*1.2,height*at/600]}
      stroke="#937135" opacity={.8} strokeWidth={1/zoom} dash={[5/zoom,4/zoom]}/>)}
  </Group>;
}

function PenAnchors({ zoom }) {
  const layers = useFashionEditorStore(state => state.layers);
  const objects = useFashionEditorStore(state => state.objects);
  return editablePaths({ layers, objects }).map(object => {
    const transform = penTransform(object);
    return object.penNodes.map((anchor, i) => <Circle key={object.id + "-" + i}
      {...transform.point(anchor)} radius={3 / zoom} fill="white" stroke="#5344ba"
      strokeWidth={1.5 / zoom} listening={false} />);
  });
}
