import PanelFabric from "./PanelFabric";
import {fabricName} from "../brushes/fabricMaterial.js";
import { watchPreviewContext } from "./previewContext";
import { createTexturePool, textureConfig, sameTexture } from "./regionTextures";
import {validHardware,detailAtRay,buildHardware,releaseHardware,pinHit,traceSurface,openFabric} from "./hardware3D";
import {useHardware} from "./useHardware";
import { useConfirmation } from "../../../components/ConfirmationProvider";
import TryOnButton from "../../Creator/TryOnButton";
import { projectedUvToArtworkOffset } from "./Garment3DViewer.helpers.js";
import "./Garment3DViewer.css";
/*
 * DesignByYou — 3D Garment Studio V3, Phase 3.2
 * Registry-driven 3D editor: universal batch colours, direct placement and artwork transform handles.
 * Phase 4.5.2: stationary picking + orbit safety (from user's working editor).
 * Preserves the existing 2D metadata / editable artwork callbacks.
 */
import React, {
  Component, Suspense, useCallback, useEffect, useMemo, useRef, useState,
} from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { Html, OrbitControls, useGLTF } from "@react-three/drei";
import { projectPrint } from "./garmentProjection.js";
import { bindMesh, validPulls, attachBrush, strokeCount } from "./meshLiquify.js";
import * as THREE from "three";
import { Palette, ImagePlus, Layers3, Wrench, MousePointer2, ChevronDown, Search, Undo2, Redo2 } from "lucide-react";
import { getClothingTemplate, getClothingTemplateArtworkBox, getClothingTemplateColourRegions } from "../templates/ClothingTemplates";
import { getGarment3DConfig } from "../templates/GarmentTemplateRegistry";
import { createGarment3DClickGuard } from "./Garment3DClickGuard";
import { createGarmentArtworkClipboard, getGarmentMirrorPartner } from "./GarmentArtworkTransfer";
import { summarizeGarmentArtwork } from "./GarmentArtworkCleanup";
import { getPatternLayers, withPatternLayers } from "./GarmentPatternLayers";
import GarmentTextControls, { GarmentTextStyleFields } from "./GarmentTextControls";
import GarmentPatternControls from "./GarmentPatternControls";
import { DEFAULT_GARMENT_TEXT_STYLE, restyleGarmentTextLayer } from "./GarmentTextArtwork";
import {
  collectRegionLocalBounds, createRegionTexture, createTextArtwork,
  flattenRegionArtworkStack, isGarmentRegion, projectRegionUv, normalizeRegionArtworkStack,
} from "./Garment3DTextures";

const STUDIO_TABS = Object.freeze([
  { id: "color", label: "Color", Icon: Palette },
  { id: "add", label: "Add", Icon: ImagePlus },
  { id: "edit", label: "Edit", Icon: Layers3 },
  { id: "tools", label: "Tools", Icon: Wrench },
]);
const DEFAULT_COLOUR = "#ffffff";
const VIEWS = Object.freeze([
  { id: "perspective", label: "3/4" }, { id: "front", label: "Front" },
  { id: "back", label: "Back" }, { id: "left", label: "Left" },
  { id: "right", label: "Right" },
]);
const CAMERAS = Object.freeze({
  perspective: [3.3, 1.5, 5.1], front: [0, 0, 5.4],
  back: [0, 0, -5.4], left: [-5.4, 0, 0], right: [5.4, 0, 0],
});
const SWATCHES = Object.freeze([
  "#ffffff", "#111111", "#475569", "#ef4444", "#f97316", "#f59e0b",
  "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#a16207",
]);
const HEX_COLOUR = /^#[\da-f]{6}$/i;
const safeColour = (value) => HEX_COLOUR.test(String(value || "")) ? String(value).toLowerCase() : DEFAULT_COLOUR;
const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));
const BTN = "rounded-md border border-line bg-subtle px-3 py-1.5 text-xs font-medium text-ink transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40";
const FIELD = "min-w-0 w-full rounded-md border border-line bg-surface px-2 py-1.5 text-xs text-ink";

// A projected 3D region uses normalized UVs (left→right, bottom→top).
// Existing SVG artwork uses center-relative region-box units (X→right, Y→down).
// Since projectRegionUv already mirrors back regions, we use the UV unchanged.


// Locate the saved artwork centre on the visible region mesh. The existing
// planar UVs are retained: the handle is a visual guide, not a 3D decal.
// We prefer the outer-facing triangle when a region has front/back surfaces.
function findRegionUvPosition(meshes, u, v, modelRoot, backFacing) {
  if (!modelRoot || !meshes?.length) return null;
  modelRoot.updateWorldMatrix(true, true);
  let chosen = null;
  let bestDepth = backFacing ? Infinity : -Infinity;
  let backup = null;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    const position = geometry?.getAttribute("position");
    const uv = geometry?.getAttribute("uv");
    if (!position || !uv) continue;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i + 2 < count; i += 3) {
      const ai = index ? index.getX(i) : i;
      const bi = index ? index.getX(i + 1) : i + 1;
      const ci = index ? index.getX(i + 2) : i + 2;
      const ax = uv.getX(ai), ay = uv.getY(ai);
      const bx = uv.getX(bi), by = uv.getY(bi);
      const cx = uv.getX(ci), cy = uv.getY(ci);
      const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(denom) < 1e-12) continue;
      const wa = ((by - cy) * (u - cx) + (cx - bx) * (v - cy)) / denom;
      const wb = ((cy - ay) * (u - cx) + (ax - cx) * (v - cy)) / denom;
      const wc = 1 - wa - wb;
      if (wa < -0.001 || wb < -0.001 || wc < -0.001) continue;
      const point = new THREE.Vector3(
        wa * position.getX(ai) + wb * position.getX(bi) + wc * position.getX(ci),
        wa * position.getY(ai) + wb * position.getY(bi) + wc * position.getY(ci),
        wa * position.getZ(ai) + wb * position.getZ(bi) + wc * position.getZ(ci),
      );
      mesh.localToWorld(point);
      modelRoot.worldToLocal(point);
      if ((backFacing && point.z < bestDepth) || (!backFacing && point.z > bestDepth)) {
        chosen = point;
        bestDepth = point.z;
      }
    }
    if (!backup) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox) {
        const p = geometry.boundingBox.getCenter(new THREE.Vector3());
        mesh.localToWorld(p);
        modelRoot.worldToLocal(p);
        backup = p;
      }
    }
  }
  const result = chosen || backup;
  if (!result) return null;
  result.z += backFacing ? -0.02 : 0.02;
  return [result.x, result.y, result.z];
}

function replaceArtworkLayer(stack, layerId, kind, updates) {
  if (kind === "pattern") {
    return withPatternLayers(stack, getPatternLayers(stack).map(item => item.id === layerId ? { ...item, ...updates } : item));
  }
  if (kind === "logo") {
    return { ...stack, logos: stack.logos.map(item => item.id === layerId ? { ...item, ...updates } : item) };
  }
  if (kind === "text") {
    return { ...stack, texts: stack.texts.map(item => item.id === layerId ? { ...item, ...updates } : item) };
  }
  return stack;
}

function Model({ shape, hardware, onHardwarePick, onHardwareSelect, brush, fittedSize, onSnapshot, exportModel = false, modelUrl, templateId, regions, colours, artwork, wireframe, selectedRegions,
  onRegionClick, onRegionPointerDown, placementMode, placementRegionId, onPlacementStart, onPlacementMove,
  onPlacementEnd, onPlacementCancel, onError,
  onModelAudit = null, highlightSelection = false, transformMode = false, transformEntry = null, onTransformStart = null,
  onTransformMove = null, onTransformEnd = null, onTransformCancel = null }) {
  const { scene } = useGLTF(modelUrl);
  const { invalidate, gl, scene: renderScene, camera } = useThree();
  const modelRootRef = useRef(null);
  const hardwareRef=useRef(null);
  const [handlePosition, setHandlePosition] = useState(null);
  const onErrorRef = useRef(onError);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  const prepared = useMemo(() => {
    // useGLTF caches the source: never alter the cached geometry/materials.
    const instance = scene.clone(true);
    const meshesByRegion = new Map();
    const materialsByRegion = new Map();
    const ownedGeometries = [];
    const ownedMaterials = [];
    const activeTextures = new Map();
    const texturePool = createTexturePool();
    const appliedConfig = new Map();
    const initialEmissive = new Map();
    const originalShading = new Map();

    const visit = (node, inheritedRegion = null) => {
      const regionId = isGarmentRegion(node.name, templateId) ? node.name : inheritedRegion;
      if (node.isMesh) {
        if (!regionId) ownedGeometries.push(node.geometry=node.geometry.clone());
        if (regionId) {
          const meshes = meshesByRegion.get(regionId) || [];
          meshes.push(node);
          meshesByRegion.set(regionId, meshes);
        }
        const originalMaterials = Array.isArray(node.material) ? node.material : [node.material];
        const ownMaterials = originalMaterials.map((original) => {
          const material = original.clone();
          material.side = THREE.DoubleSide;
          if (regionId) originalShading.set(material, {
            vertexColors: material.vertexColors, aoMap: material.aoMap,
            normalMap: material.normalMap, bumpMap: material.bumpMap, lightMap: material.lightMap,
          });
          if ("roughness" in material) material.roughness = 0.86;
          if ("metalness" in material) material.metalness = 0;
          if (material.emissive) initialEmissive.set(material, {
            colour: material.emissive.clone(), intensity: material.emissiveIntensity,
          });
          ownedMaterials.push(material);
          return material;
        });
        node.material = Array.isArray(node.material) ? ownMaterials : ownMaterials[0];
        node.castShadow = false;
        node.receiveShadow = false;
        if (regionId) {
          materialsByRegion.set(regionId,
            [...(materialsByRegion.get(regionId) || []), ...ownMaterials]);
        }
      }
      node.children.forEach((child) => visit(child, regionId));
    };
    visit(instance);

    meshesByRegion.forEach((meshes, regionId) => {
      const bounds = collectRegionLocalBounds(meshes);
      if (bounds.isEmpty()) return;
      meshes.forEach((mesh) => {
        mesh.geometry = projectRegionUv(mesh.geometry, regionId, bounds);
        ownedGeometries.push(mesh.geometry);
      });
    });

    instance.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(instance);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 2.65 / Math.max(size.x, size.y, size.z, 0.001);
    projectPrint(meshesByRegion,bounds,size);
    instance.position.sub(center);
    return { instance, size, scale, meshesByRegion, materialsByRegion, ownedGeometries,
      ownedMaterials, initialEmissive, originalShading, texturePool, activeTextures, appliedConfig };
  }, [scene, templateId]);

  const binding = useMemo(() => {
    let bound;
    return ()=>bound??=bindMesh(prepared.instance,2.65/prepared.scale);
  },[prepared]);
  const activeShape=Boolean(shape?.length || brush);
  useEffect(()=>{
    if(!activeShape)return;
    const pulls=validPulls(shape);
    binding().restore(pulls);
    invalidate();
  },[binding,shape,invalidate,activeShape]);
  useEffect(()=>()=>{if(activeShape){binding().restore([]);invalidate();}},[binding,activeShape,invalidate]);
  useEffect(()=>{
    if(brush)return attachBrush(gl.domElement,camera,prepared.instance,binding(),
      2.65/prepared.scale,validPulls(shape),brush.radius,brush.save,invalidate);
  },[brush,binding,gl,camera,prepared,shape,invalidate]);
  // Rebuild only the detail being adjusted. Release every cached part on mesh changes.
  useEffect(()=>{
    if(brush)return;
    const root=modelRootRef.current;
    const layer=new THREE.Group();
    hardwareRef.current=layer;
    root.add(layer);
    return ()=>{
      for(const part of [...layer.children])releaseHardware(part);
      layer.removeFromParent();
      hardwareRef.current=null;
      invalidate();
    };
  },[prepared,shape,brush,invalidate]);
  useEffect(()=>{
    const layer=hardwareRef.current;
    if(!layer)return;
    // Undo and project serialization can replace every object reference.
    // Reuse unchanged solids even after that round trip, including duplicates.
    const available=new Map();
    for(const group of layer.children) {
      if(!available.has(group.signature))available.set(group.signature,[]);
      available.get(group.signature).push(group);
    }
    for(const detail of hardware || []) {
      const signature=JSON.stringify(detail);
      let group=available.get(signature)?.pop();
      if(!group) {
        group=buildHardware(modelRootRef.current,prepared.meshesByRegion,[detail],2.65);
        group.signature=signature;
        layer.add(group);
      }
      group.detail=detail;
    }
    for(const groups of available.values())for(const group of groups)releaseHardware(group);
    invalidate();
  },[hardware,prepared,shape,brush,invalidate]);

  // Colour, buttons and selection never change the fabric cut.
  const openings=useMemo(()=>JSON.stringify((hardware || [])
    .filter(detail=>detail.kind==="zip" && detail.open>0)
    .map(({kind,path,size,open})=>({kind,path,size,open}))),[hardware]);
  useEffect(()=>{
    if(brush || openings==="[]")return;
    const restore=openFabric(prepared.meshesByRegion,JSON.parse(openings),2.65);
    invalidate();
    return restore;
  },[openings,prepared,shape,brush,invalidate]);


  // Alert the editor if a newly registered model is missing expected region meshes.
  // This does not change saved colours or artwork.
  useEffect(() => {
    if (typeof onModelAudit !== "function") return;
    const missing = regions.filter(({ id }) => !prepared.meshesByRegion.has(id))
      .map(({ id }) => id);
    onModelAudit({ templateId, missing, mapped: regions.length - missing.length, total: regions.length });
  }, [prepared, regions, templateId, onModelAudit]);

  useEffect(() => {
    let cancelled = false;
    let textureFailed = false;
    const pending = new Set();
    const tasks = regions.map(async ({ id }) => {
      const materials = prepared.materialsByRegion.get(id) || [];
      if (!materials.length) return;
      const colour = safeColour(colours?.[id]);
      const raw=artwork?.[id];
      const entry=raw?.continuous?{...raw,source:raw.continuous}:raw;
      const config = textureConfig(colour, entry);
      if (sameTexture(prepared.appliedConfig.get(id), config)) return;
      let nextMap = null;
      let lease;
      if (entry?.source) {
        lease = prepared.texturePool.acquire(config, () => createRegionTexture(templateId, id, colour, entry));
        pending.add(lease);
        try {
          nextMap = await lease.ready;
          if (cancelled) return;
          if (!nextMap) throw new Error("Unable to prepare garment texture.");
          if (entry.continuous) nextMap.channel = 1;
        } catch (error) {
          lease.release();
          if (!cancelled && !textureFailed) {
            textureFailed = true;
            onErrorRef.current?.(error);
          }
          return;
        } finally {
          pending.delete(lease);
        }
      }
      const previousMap = prepared.activeTextures.get(id);
      for (const material of materials) {
        material.map = nextMap;
        // Baked shading belongs to the model's original UVs. Do not multiply
        // a new planar print by unrelated dark texels. Restore it on removal.
        Object.assign(material, nextMap ? {
          vertexColors: false, aoMap: null, normalMap: null, bumpMap: null, lightMap: null,
        } : prepared.originalShading.get(material));
        material.color?.set(nextMap ? "#ffffff" : colour);
        material.needsUpdate = true;
      }
      if (lease) prepared.activeTextures.set(id, lease);
      else prepared.activeTextures.delete(id);
      prepared.appliedConfig.set(id, config);
      previousMap?.release();
      invalidate();
    });
    if (onSnapshot) void Promise.all(tasks).then(async () => {
      if (cancelled) return;
      try {
        if (textureFailed) throw new Error("Garment artwork could not be prepared.");
        gl.render(renderScene, camera);
        const image = gl.domElement.toDataURL("image/png");
        let modelBlob;
        if (exportModel) {
          const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
          let output=prepared.instance;
          if(hardwareRef.current?.children.length) {
            output=new THREE.Group();
            output.add(prepared.instance.clone(true),hardwareRef.current.clone(true));
          }
          const data = await new GLTFExporter().parseAsync(output, { binary: true });
          if (!(data instanceof ArrayBuffer) || !data.byteLength) throw new Error("Garment export failed.");
          modelBlob = new Blob([data], { type: "model/gltf-binary" });
        }
        if (!cancelled) onSnapshot(image, modelBlob);
      } catch { if (!cancelled) onSnapshot(null); }
    });
    return () => {
      cancelled = true;
      pending.forEach(lease => lease.release());
    };
  }, [prepared, colours, artwork, invalidate, regions, templateId, onSnapshot, exportModel, gl, renderScene, camera]);

  // Read Three.js transforms on its frame lifecycle, after model refs are attached.
  const lastHandleInputs = useRef(null);
  useFrame(() => {
    if (transformMode && transformEntry && !modelRootRef.current) return;
    const inputs = [prepared, templateId, transformMode, transformEntry?.regionId,
      transformEntry?.offsetX, transformEntry?.offsetY, transformEntry?.kind];
    if (lastHandleInputs.current?.every((value, index) => Object.is(value, inputs[index]))) return;
    lastHandleInputs.current = inputs;
    if (!transformMode || !transformEntry || !modelRootRef.current) {
      setHandlePosition(null);
      return;
    }
    const box = getClothingTemplateArtworkBox(templateId, transformEntry.regionId);
    if (!box) { setHandlePosition(null); return; }
    // Repeating fabric patterns have no single visible logo centre.
    const isPattern = transformEntry.kind === "pattern";
    const u = isPattern ? 0.5 : clamp(0.5 + (Number(transformEntry.offsetX) || 0) / box.width, 0, 1);
    const v = isPattern ? 0.5 : clamp(0.5 - (Number(transformEntry.offsetY) || 0) / box.height, 0, 1);
    setHandlePosition(findRegionUvPosition(
      prepared.meshesByRegion.get(transformEntry.regionId), u, v,
      modelRootRef.current, transformEntry.regionId.startsWith("back"),
    ));
  });

  // Selection visualization uses emissive tint; it never modifies saved colors.
  useEffect(() => {
    // Highlight is opt-in. Never make an initial selection look like a fabric recolor.
    const selected = new Set(highlightSelection ? selectedRegions : []);
    prepared.materialsByRegion.forEach((materials, regionId) => {
      for (const material of materials) {
        if (!material.emissive) continue;
        const initial = prepared.initialEmissive.get(material);
        if (selected.has(regionId)) {
          // An intentionally subtle cyan selection hint, NOT an actual fabric recolor.
          material.emissive.set("#0891b2");
          material.emissiveIntensity = 0.10;
        } else if (initial) {
          material.emissive.copy(initial.colour);
          material.emissiveIntensity = initial.intensity;
        }
      }
    });
    invalidate();
  }, [prepared, selectedRegions, highlightSelection, invalidate]);

  useEffect(() => {
    prepared.ownedMaterials.forEach((material) => {
      if ("wireframe" in material) {
        material.wireframe = wireframe;
        material.needsUpdate = true;
      }
    });
    invalidate();
  }, [prepared, wireframe, invalidate]);

  useEffect(() => () => {
    prepared.activeTextures.forEach(lease => lease.release());
    prepared.activeTextures.clear();
    prepared.appliedConfig.clear();
    prepared.ownedGeometries.forEach((geometry) => geometry.dispose());
    prepared.ownedMaterials.forEach((material) => material.dispose());
  }, [prepared]);

  const findRegionHit = useCallback((event, onlyRegion = null) => {
    // Decorative details can overlap the fabric. Choose the closest intersection
    // with an editable fabric region; never place artwork onto decorations.
    const hits = Array.isArray(event.intersections) && event.intersections.length
      ? event.intersections : [event];
    for (const hit of hits) {
      let target = hit.object;
      while (target && target !== prepared.instance) {
        if (isGarmentRegion(target.name, templateId)) {
          if (!onlyRegion || target.name === onlyRegion) {
            return { surface:hit, regionId: target.name, uv: hit.uv ? { x: hit.uv.x, y: hit.uv.y } : null };
          }
          break;
        }
        target = target.parent;
      }
    }
    return null;
  }, [prepared, templateId]);

  const handleClick = useCallback((event) => {
    // Artwork drag/resize is a separate mode: it must never select fabric.
    if (placementMode || transformMode || !onRegionClick) return;
    const hit = findRegionHit(event);
    if (!hit) return;
    event.stopPropagation();
    if(onHardwareSelect) {
      onHardwareSelect(detailAtRay(hardwareRef.current,event.ray,hit.surface.distance,hardware),hit.regionId);
      return;
    }
    if(onHardwarePick) {
      const regions=prepared.meshesByRegion;
      onHardwarePick(pinHit(hit.surface,regions,event.ray),(a,b)=>traceSurface(a,b,regions));
      return;
    }
    const native = event.nativeEvent || event.sourceEvent || {};
    onRegionClick(hit.regionId, Boolean(native.shiftKey || native.ctrlKey || native.metaKey));
  }, [onRegionClick, placementMode, transformMode, findRegionHit, onHardwarePick, onHardwareSelect, hardware, prepared]);

  const handlePointerDown = useCallback((event) => {
    if (!placementMode) {
      // The pointer must START on the region that is clicked later.
      // No stopPropagation: OrbitControls still receives its pointer gesture.
      if (!transformMode && onRegionPointerDown) {
        const hit = findRegionHit(event);
        if (hit) onRegionPointerDown(hit.regionId, event.pointerId);
      }
      return;
    }
    const hit = findRegionHit(event, placementRegionId);
    if (!hit?.uv) return;
    event.stopPropagation();
    // R3F pointer capture keeps the drag active when the cursor leaves the mesh.
    try { event.target.setPointerCapture(event.pointerId); } catch { /* best effort */ }
    onPlacementStart?.(hit.uv);
  }, [placementMode, transformMode, onRegionPointerDown, placementRegionId, findRegionHit, onPlacementStart]);

  const handlePointerMove = useCallback((event) => {
    if (!placementMode) return;
    const hit = findRegionHit(event, placementRegionId);
    if (hit?.uv) onPlacementMove?.(hit.uv);
  }, [placementMode, placementRegionId, findRegionHit, onPlacementMove]);

  const handlePointerUp = useCallback((event) => {
    if (!placementMode) return;
    event.stopPropagation();
    const hit = findRegionHit(event, placementRegionId);
    if (hit?.uv) onPlacementMove?.(hit.uv);
    try { event.target.releasePointerCapture(event.pointerId); } catch { /* no capture */ }
    onPlacementEnd?.();
  }, [placementMode, placementRegionId, findRegionHit, onPlacementMove, onPlacementEnd]);

  const handlePointerCancel = useCallback((event) => {
    if (!placementMode) return;
    try { event.target.releasePointerCapture(event.pointerId); } catch { /* no capture */ }
    onPlacementCancel?.();
  }, [placementMode, onPlacementCancel]);

  const gizmoSize = clamp(110 * (Number(transformEntry?.scale) || 0.45), 42, 205);
  return <group ref={modelRootRef} scale={fittedSize ? fittedSize.map((v,i)=>v/Math.max(.001,prepared.size.getComponent(i))) : prepared.scale}>
    <primitive object={prepared.instance} dispose={null}
      onClick={brush?undefined:handleClick} onPointerDown={brush?undefined:handlePointerDown}
      onPointerMove={handlePointerMove} onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}/>
    {transformMode && handlePosition && transformEntry && <Html
      position={handlePosition} center zIndexRange={[100, 10]}
      style={{ pointerEvents: "auto", userSelect: "none", touchAction: "none" }}>
      <div role="group" aria-label="3D logo or text transform handles"
        className="relative rounded border-2 border-dashed border-line bg-subtle"
        style={{ width: gizmoSize, height: gizmoSize, touchAction: "none" }}>
        <span className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-subtle px-1.5 py-0.5 text-[10px] text-action">
          {Math.round((transformEntry.rotation || 0))}° · {(transformEntry.scale || 0.45).toFixed(2)}×
        </span>
        <button type="button" title="Drag horizontally to rotate" aria-label="Drag to rotate artwork"
          onPointerDown={event => { event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); onTransformStart?.("rotate", event.clientX, event.clientY); }}
          onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { event.stopPropagation(); onTransformMove?.(event.clientX, event.clientY); } }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { event.stopPropagation(); event.currentTarget.releasePointerCapture(event.pointerId); onTransformEnd?.(); } }}
          onPointerCancel={event => { event.stopPropagation(); onTransformCancel?.(); }}
          className="absolute -right-4 -top-5 flex h-9 w-9 cursor-ew-resize items-center justify-center rounded-md border-2 border-line bg-action text-lg text-on-action">↻</button>
        <button type="button" title="Drag diagonally to resize" aria-label="Drag to resize artwork"
          onPointerDown={event => { event.stopPropagation(); event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); onTransformStart?.("resize", event.clientX, event.clientY); }}
          onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { event.stopPropagation(); onTransformMove?.(event.clientX, event.clientY); } }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) { event.stopPropagation(); event.currentTarget.releasePointerCapture(event.pointerId); onTransformEnd?.(); } }}
          onPointerCancel={event => { event.stopPropagation(); onTransformCancel?.(); }}
          className="absolute -bottom-4 -right-4 flex h-9 w-9 cursor-nwse-resize items-center justify-center rounded-md border-2 border-line bg-action text-lg text-on-action">↘</button>
      </div>
    </Html>}
  </group>;
}

function CameraControls({ view, revision, cameraMemory, garmentKey, placementMode = false, transformMode = false, onCameraChange = null }) {
  const controls = useRef(null);
  const { camera, invalidate } = useThree();
  useEffect(() => {
    const previous = cameraMemory?.current;
    const restore = revision === 0 && previous?.key === garmentKey;
    camera.position.set(...(restore ? previous.position : CAMERAS[view] || CAMERAS.perspective));
    camera.lookAt(0, 0, 0);
    controls.current?.target.set(0, 0, 0);
    controls.current?.update();
    invalidate();
    return () => {
      if (cameraMemory) cameraMemory.current = { key: garmentKey, view, position: camera.position.toArray() };
    };
  }, [camera, invalidate, view, revision, cameraMemory, garmentKey]);
  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={0.08}
    onChange={onCameraChange}
    enabled={!placementMode && !transformMode} enablePan={false} minDistance={2.3} maxDistance={13}
    minPolarAngle={0.08} maxPolarAngle={Math.PI - 0.08}/>;
}

function PreviewContext({ onPause }) {
  const { gl, invalidate } = useThree();
  useEffect(() => watchPreviewContext(gl.domElement, invalidate, onPause), [gl, invalidate, onPause]);
  return null;
}

function InteractivePreview({ modelUrl, onError, children }) {
  const [paused, setPaused] = useState(false);
  const [attempt, retry] = useState(0);
  function restart() {
    setPaused(false);
    retry(n => n + 1);
  }
  return <>
    <ViewerErrorBoundary key={attempt} onError={onError} retry={() => {
      useGLTF.clear(modelUrl);
      restart();
    }}>
      <Canvas dpr={[1, 1.5]} frameloop="demand" camera={{ position: CAMERAS.perspective, fov: 35, near: 0.1, far: 80 }}
        gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }} style={{ height: "100%", width: "100%" }}>
        <PreviewContext onPause={setPaused}/>
        {children}
      </Canvas>
    </ViewerErrorBoundary>
    {paused && <div role="status" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-surface p-4 text-center text-ink">
      <strong>3D preview paused</strong>
      <p className="text-sm">Wait for the preview to return or restart it here.</p>
      <button type="button" className={BTN} onClick={restart}>Restart 3D preview</button>
    </div>}
  </>;
}

class ViewerErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { this.props.onError?.(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center text-action">
      <strong>3D model could not be loaded.</strong>
      {this.props.retry && <>
        <span className="text-xs">Check your connection or switch back to 2D to keep editing.</span>
        <button type="button" className={BTN} onClick={this.props.retry}>Retry 3D preview</button>
      </>}
    </div>;
  }
}

/**
 * Compatible with existing FashionEditor bridge:
 *  onColourChange(regionId, hex)
 *  onMultiRegionColourChange(regionIds, hex) — added in V3
 *  onArtworkChange(regionId, stack, label)
 *  onArtworkUpload(regionId, type, file)
 */
export function WornEditorGarment({ garment, fittedSize }) {
  const templateId = garment.model;
  const regions = useMemo(() => getClothingTemplateColourRegions(templateId), [templateId]);
  return <Model fittedSize={fittedSize} modelUrl={getGarment3DConfig(templateId).url}
    templateId={templateId} regions={regions} colours={garment.colours} artwork={garment.artwork}/>;
}

export function GarmentFrontSnapshot({ shape, hardware, modelUrl, templateId, colours, artwork, ready, failed, background, exportModel = false }) {
  const regions = useMemo(() => getClothingTemplateColourRegions(templateId), [templateId]);
  const cleanHardware=useMemo(()=>validHardware(hardware),[hardware]);
  return (
          <ViewerErrorBoundary onError={failed}>
            <Canvas dpr={1} frameloop="demand" camera={{ position: CAMERAS.front, fov: 40 }} gl={{ antialias: true }}>
              {background && <color attach="background" args={[background]} />}
              <ambientLight intensity={1.4}/><hemisphereLight args={["#ffffff", "#475569", 1.4]}/>
              <directionalLight position={[4, 6, 6]} intensity={2.5}/><directionalLight position={[-5, 2, -4]} intensity={1.5}/>
              <Suspense fallback={null}><Model hardware={cleanHardware} shape={shape} modelUrl={modelUrl} templateId={templateId} regions={regions}
                colours={colours} artwork={artwork} wireframe={false} selectedRegions={[]} onSnapshot={ready} onError={failed} exportModel={exportModel}/></Suspense>
            </Canvas>
          </ViewerErrorBoundary>
  );
}

export default function Garment3DViewer({
  templateId = "tshirt", colours = {}, artwork = {}, artworkLayers = {},
  onColourChange = null, onMultiRegionColourChange = null,
  fabricOwner, uploads,
  onArtworkChange = null, onArtworkUpload = null, onMultiRegionArtworkApply = null, onPaintStudio = null, shape = null, onShapeChange = null, hardware = null, initialAccessory = null, onHardwareChange = null,
  onArtworkTransfer = null, onManageArtwork = null, garmentObjectId = "",
  canTryOn = false, disabled = false, onUndo, onRedo, canUndo = false, canRedo = false,
  cameraMemory = null, modelUrl = null, className = "", onError = null, onExit = null, onLearn = null, onOpenCreativeTool = null,
}) {
  const confirmAction = useConfirmation();
  const modelConfig = getGarment3DConfig(templateId);
  const supported = Boolean(modelConfig?.url && getClothingTemplate(templateId));
  // Existing explicit modelUrl overrides stay supported, but do not turn an
  // unsupported 2D-only garment into a disguised T-Shirt model.
  const resolvedModelUrl = modelUrl || modelConfig?.url || null;
  const regions = useMemo(() => supported ? getClothingTemplateColourRegions(templateId) : [],
    [templateId, supported]);
  const garmentLabel = getClothingTemplate(templateId)?.label || "Garment";

  const [modelAudit, setModelAudit] = useState(null);
  const onModelAudit = useCallback((audit) => {
    setModelAudit((previous) => previous?.templateId === audit.templateId
      && previous?.mapped === audit.mapped
      && previous?.total === audit.total
      && previous?.missing?.join("|") === audit.missing.join("|") ? previous : audit);
  }, []);
  useEffect(() => { setModelAudit(null); }, [templateId, resolvedModelUrl]);

  const garmentKey = JSON.stringify([garmentObjectId, templateId, modelUrl]);
  const [view, setView] = useState("perspective");
  const [toolDestination, setToolDestination] = useState("");
  const toolDestinationRef = useRef("");
  const [toolCaptureError, setToolCaptureError] = useState("");
  const handleToolSnapshot = useCallback((image, modelBlob) => {
    const destination = toolDestinationRef.current;
    toolDestinationRef.current = "";
    setToolDestination("");
    if (!destination) return;
    if (!image) { setToolCaptureError("Could not capture this garment. Please try again."); return; }
    onOpenCreativeTool?.(destination, image, modelBlob);
  }, [onOpenCreativeTool]);
  const handleToolSnapshotFailed = useCallback(() => handleToolSnapshot(null), [handleToolSnapshot]);
  useEffect(() => {
    if (!toolDestination) return;
    const timer = setTimeout(handleToolSnapshotFailed, 25000);
    return () => clearTimeout(timer);
  }, [toolDestination, handleToolSnapshotFailed]);
  const [revision, setRevision] = useState(0);
  const [wireframe, setWireframe] = useState(false);
  // Nothing is painted or highlighted merely by opening the 3D viewer.
  const [selectedRegions, setSelectedRegions] = useState([]);
  const [selectedRegion, setSelectedRegion] = useState(() => regions[0]?.id || "frontBody");
  // Default to one-area selection. Users opt into toggle selection or hold Shift.
  const [multiSelect, setMultiSelect] = useState(false);
  const [highlightSelection, setHighlightSelection] = useState(false);
  const [paintColour, setPaintColour] = useState("#111111");
  // Phase 4.6: presentation-only workflow, keeps colors and artwork in the existing editor store.
  const [studioTab, setStudioTab] = useState("color");
  const [regionPickerOpen, setRegionPickerOpen] = useState(false);
  const [regionQuery, setRegionQuery] = useState("");
  const [artworkTargetMode, setArtworkTargetMode] = useState("single");
  const [toolsPanel, setToolsPanel] = useState("transfer");
  const [activeTab, setActiveTab] = useState("graphic");
  const [selectedLayerId, setSelectedLayerId] = useState("");
  const [textValue, setTextValue] = useState("DesignByYou");
  const [textColour, setTextColour] = useState("#111111");
  const [newTextStyle, setNewTextStyle] = useState(DEFAULT_GARMENT_TEXT_STYLE);
  const [busy, setBusy] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [artworkClipboard, setArtworkClipboard] = useState(null);
  const [placementMode, setPlacementMode] = useState(false);
  const [placementDraft, setPlacementDraft] = useState(null);
  const [draftArtwork, setDraftArtwork] = useState(null);
  const [transformMode, setTransformMode] = useState(false);
  const [transformDraft, setTransformDraft] = useState(null);
  const transformRef = useRef(null);
  const [placementSaving, setPlacementSaving] = useState(false);
  const placementRef = useRef(null);
  const previewTickRef = useRef(0);
  // There is no optimistic color preview: only committed editor colors render.
  const inputRef = useRef(null);
  const bulkInputRef = useRef(null);
  const artworkSectionRef = useRef(null);
  const controlsRef = useRef(null);
  const mobileScrollRef = useRef(null);
  // Pure pointer-movement guard: orbit drag and touch scroll cannot become a fabric click.
  const regionClickGuardRef = useRef(null);
  if (!regionClickGuardRef.current) regionClickGuardRef.current = createGarment3DClickGuard();

  useEffect(() => {
    setSelectedRegions([]);
    setStudioTab("color");
    setRegionPickerOpen(false);
    setRegionQuery("");
    setArtworkTargetMode("single");
    setToolsPanel("transfer");
    setMultiSelect(false);
    regionClickGuardRef.current.cancel();
    setSelectedRegion(regions[0]?.id || "frontBody");
    setView(cameraMemory?.current?.key === garmentKey ? cameraMemory.current.view : "perspective");
    setArtworkClipboard(null);
  }, [templateId, regions, garmentObjectId, cameraMemory, garmentKey]);
  useEffect(() => { setSelectedLayerId(""); }, [selectedRegion]);
  useEffect(() => {
    // Switching artwork layers must never keep a previous layer's active drag.
    placementRef.current = null;
    setPlacementDraft(null);
    setDraftArtwork(null);
    setPlacementMode(false);
    transformRef.current = null;
    setTransformDraft(null);
    setTransformMode(false);
  }, [selectedLayerId]);
  // A placement is scoped to one saved region and one layer, never a whole garment.
  useEffect(() => {
    placementRef.current = null;
    setPlacementDraft(null);
    setDraftArtwork(null);
    setPlacementMode(false);
    transformRef.current = null;
    setTransformDraft(null);
    setTransformMode(false);
  }, [templateId, selectedRegion]);

  useEffect(() => {
    if (!placementMode && !transformMode) return undefined;
    const onEscape = (event) => {
      if (event.key !== "Escape") return;
      placementRef.current = null;
      setPlacementDraft(null);
      setDraftArtwork(null);
      setPlacementMode(false);
      transformRef.current = null;
      setTransformDraft(null);
      setTransformMode(false);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [placementMode, transformMode]);

  const regionIds = useMemo(() => new Set(regions.map((region) => region.id)), [regions]);
  const resolvedColours = colours;
  const selectedRegionNames = regions.filter((region) => selectedRegions.includes(region.id));
  const groups = useMemo(() => {
    const entries = new Map();
    for (const region of regions) {
      const key = region.group || "other";
      if (!entries.has(key)) entries.set(key, []);
      entries.get(key).push(region.id);
    }
    return [...entries.entries()].filter(([, ids]) => ids.length > 1)
      .map(([key, ids]) => ({ key, label: key.replace(/[-_]/g, " ").replace(/\b\w/g, c => c.toUpperCase()), ids }));
  }, [regions]);

  const selectRegion = useCallback((regionId, multiKey = false) => {
    if (!regionIds.has(regionId)) return;
    setSelectedRegion(regionId);
    setSelectedRegions((current) => {
      if (!multiSelect && !multiKey) return [regionId];
      return current.includes(regionId) ? current.filter((id) => id !== regionId) : [...current, regionId];
    });
  }, [regionIds, multiSelect]);

  // Pointer-down must hit the SAME region as the eventual click.
  // Camera movement immediately invalidates the click, even below the pixel threshold.
  const handleRegionPointerDown = useCallback((regionId, pointerId) => {
    if (placementMode || transformMode) return;
    regionClickGuardRef.current.regionDown(regionId, pointerId);
  }, [placementMode, transformMode]);
  const handleCameraChange = useCallback(() => {
    regionClickGuardRef.current.cameraChanged();
  }, []);
  const handleModelRegionClick = useCallback((regionId, multiKey = false) => {
    if (placementMode || transformMode) return;
    if (!regionClickGuardRef.current.consumeClick(regionId)) return;
    selectRegion(regionId, multiKey);
  }, [placementMode, transformMode, selectRegion]);

  // When an active area is toggled off, keep the artwork editor anchored to a
  // remaining selected area rather than an unrelated, deselected one.
  useEffect(() => {
    if (selectedRegions.length && !selectedRegions.includes(selectedRegion)) {
      setSelectedRegion(selectedRegions[selectedRegions.length - 1]);
    }
  }, [selectedRegions, selectedRegion]);

  const selectSet = useCallback((ids) => {
    const validIds = [...new Set(ids)].filter((id) => regionIds.has(id));
    setSelectedRegions(validIds);
    if (validIds.length) setSelectedRegion(validIds[0]);
  }, [regionIds]);

  const canBatchSave = typeof onMultiRegionColourChange === "function";
  const canSingleSave = typeof onColourChange === "function";
  const canApplyColour = supported && !disabled && selectedRegions.length > 0 &&
    (canBatchSave || (selectedRegions.length === 1 && canSingleSave));
  const applyColour = useCallback(() => {
    if (!canApplyColour) return;
    const ids = selectedRegions.filter((id) => regionIds.has(id));
    if (!ids.length) return;
    const hex = safeColour(paintColour);
    if (canBatchSave) onMultiRegionColourChange(ids, hex);
    else if (canSingleSave && ids.length === 1) onColourChange(ids[0], hex);
  }, [canApplyColour, selectedRegions, regionIds, paintColour, canBatchSave,
    onMultiRegionColourChange, canSingleSave, onColourChange]);

  // Artwork remains targeted at ONE region in Phase 1. Multi-region graphics
  // and drag-to-place are intentionally reserved for later phases.
  const legacyEntry = artwork?.[selectedRegion] || null;
  const hasStack = Object.prototype.hasOwnProperty.call(artworkLayers || {}, selectedRegion);
  const stack = normalizeRegionArtworkStack(artworkLayers?.[selectedRegion], hasStack ? null : legacyEntry);
  const layers = [
    ...getPatternLayers(stack).map((item, index) => ({ ...item, kind: "pattern", name: fabricName(item.fabric)||`Fabric Pattern ${index + 1}` })),
    ...stack.logos.map((item, index) => ({ ...item, kind: "logo", name: `Logo / Image ${index + 1}` })),
    ...stack.texts.map((item, index) => ({ ...item, kind: "text", name: item.text ? `Text: ${item.text}` : `Text ${index + 1}` })),
  ];
  const entry = layers.find((item) => item.id === selectedLayerId) || layers[layers.length - 1] || null;
  const hasArtworkBridge = typeof onArtworkChange === "function";
  const hasUploadBridge = typeof onArtworkUpload === "function";
  const hasBatchArtworkBridge = typeof onMultiRegionArtworkApply === "function";
  const canBatchArtwork = supported && !disabled && !busy && !placementSaving &&
    selectedRegions.length > 0 && hasBatchArtworkBridge;
  const editable = supported && !disabled && hasArtworkBridge;
  const canPlaceArtwork = editable && !placementSaving && !busy &&
    (entry?.kind === "logo" || entry?.kind === "text" || entry?.kind === "pattern");

  const normalizeCurrentStack = useCallback((regionId) => {
    const hasSavedStack = Object.prototype.hasOwnProperty.call(artworkLayers || {}, regionId);
    return normalizeRegionArtworkStack(artworkLayers?.[regionId],
      hasSavedStack ? null : artwork?.[regionId]);
  }, [artworkLayers, artwork]);

  const endPlacementPreview = useCallback(() => {
    placementRef.current = null;
    setPlacementDraft(null);
    setDraftArtwork(null);
  }, []);

  const startPlacement = useCallback((uv) => {
    if (!canPlaceArtwork) return;
    const box = getClothingTemplateArtworkBox(templateId, selectedRegion);
    const offset = projectedUvToArtworkOffset(uv, box);
    if (!offset) return;
    const next = {
      ...offset, regionId: selectedRegion, layerId: entry.id, kind: entry.kind,
    };
    placementRef.current = next;
    previewTickRef.current = 0;
    setPlacementDraft(next);
  }, [canPlaceArtwork, templateId, selectedRegion, entry]);

  const movePlacement = useCallback((uv) => {
    const current = placementRef.current;
    if (!current || !canPlaceArtwork) return;
    const box = getClothingTemplateArtworkBox(templateId, current.regionId);
    const offset = projectedUvToArtworkOffset(uv, box);
    if (!offset) return;
    const next = { ...current, ...offset };
    placementRef.current = next;
    // The pointer stays smooth; texture generation is bounded to roughly 10fps.
    const now = Date.now();
    if (now - previewTickRef.current >= 95) {
      previewTickRef.current = now;
      setPlacementDraft(next);
    }
  }, [canPlaceArtwork, templateId]);

  const finishPlacement = useCallback(async () => {
    const position = placementRef.current;
    if (!position || !canPlaceArtwork) return;
    placementRef.current = null;
    setPlacementDraft(position);
    const savedStack = normalizeCurrentStack(position.regionId);
    const changed = replaceArtworkLayer(savedStack, position.layerId, position.kind, {
      offsetX: position.offsetX, offsetY: position.offsetY,
    });
    setPlacementSaving(true);
    try {
      const saved = await onArtworkChange(position.regionId, changed,
        `Place 3D ${position.kind} on ${position.regionId}`);
      if (saved === false) onError?.(new Error("Artwork placement was not saved."));
    } catch (error) { onError?.(error); }
    finally {
      // The saved stack is the source of truth; draft is never serialized.
      endPlacementPreview();
      setPlacementSaving(false);
    }
  }, [canPlaceArtwork, normalizeCurrentStack, onArtworkChange, onError, endPlacementPreview]);

  const startTransform = useCallback((mode, clientX, clientY) => {
    if (!transformMode || !canPlaceArtwork || !entry || transformRef.current) return;
    const data = {
      regionId: selectedRegion, layerId: entry.id, kind: entry.kind,
      mode, startX: clientX, startY: clientY,
      initialScale: clamp(Number(entry.scale ?? 0.45), 0.05, 3),
      initialRotation: clamp(Number(entry.rotation ?? 0), -180, 180),
      scale: clamp(Number(entry.scale ?? 0.45), 0.05, 3),
      rotation: clamp(Number(entry.rotation ?? 0), -180, 180),
    };
    transformRef.current = data;
    previewTickRef.current = 0;
    setTransformDraft(data);
  }, [transformMode, canPlaceArtwork, entry, selectedRegion]);

  const moveTransform = useCallback((clientX, clientY) => {
    const current = transformRef.current;
    if (!current || !transformMode) return;
    const deltaX = clientX - current.startX;
    const deltaY = clientY - current.startY;
    const next = {
      ...current,
      scale: current.mode === "resize"
        ? Math.round(clamp(current.initialScale * (1 + (deltaX + deltaY) / 180), 0.05, 3) * 1000) / 1000
        : current.scale,
      rotation: current.mode === "rotate"
        ? Math.round(clamp(current.initialRotation + deltaX * 0.85, -180, 180) * 10) / 10
        : current.rotation,
    };
    transformRef.current = next;
    if (Date.now() - previewTickRef.current >= 95) {
      previewTickRef.current = Date.now();
      setTransformDraft(next);
    }
  }, [transformMode]);

  const cancelTransform = useCallback(() => {
    transformRef.current = null;
    setTransformDraft(null);
    setDraftArtwork(null);
  }, []);

  const finishTransform = useCallback(async () => {
    const result = transformRef.current;
    if (!result || !canPlaceArtwork || placementSaving) return;
    transformRef.current = null;
    setTransformDraft(result);
    const changes = result.mode === "resize"
      ? { scale: result.scale }
      : { rotation: result.rotation };
    const unchanged = result.mode === "resize"
      ? result.scale === result.initialScale
      : result.rotation === result.initialRotation;
    if (unchanged) { cancelTransform(); return; }
    const nextStack = replaceArtworkLayer(normalizeCurrentStack(result.regionId),
      result.layerId, result.kind, changes);
    setPlacementSaving(true);
    try {
      const saved = await onArtworkChange(result.regionId, nextStack,
        `${result.mode === "resize" ? "Resize" : "Rotate"} 3D ${result.kind} on ${result.regionId}`);
      if (saved === false) onError?.(new Error("The artwork transform could not be saved."));
    } catch (error) { onError?.(error); }
    finally { cancelTransform(); setPlacementSaving(false); }
  }, [canPlaceArtwork, placementSaving, cancelTransform, normalizeCurrentStack, onArtworkChange, onError]);

  // Preview the layered composition in its real projected region while dragging.
  // This leaves the saved 2D object untouched until pointer-up (one Undo step).
  useEffect(() => {
    const activeDraft = transformDraft || placementDraft;
    if (!activeDraft) return undefined;
    let cancelled = false;
    const regionId = activeDraft.regionId;
    const timer = setTimeout(async () => {
      try {
        const next = replaceArtworkLayer(normalizeCurrentStack(regionId),
          activeDraft.layerId, activeDraft.kind, transformDraft
            ? (transformDraft.mode === "resize" ? { scale: activeDraft.scale } : { rotation: activeDraft.rotation })
            : { offsetX: activeDraft.offsetX, offsetY: activeDraft.offsetY });
        const rendered = await flattenRegionArtworkStack(templateId, regionId, next);
        if (!cancelled) setDraftArtwork({ regionId, entry: rendered });
      } catch (error) {
        if (!cancelled) onError?.(error);
      }
    }, 0);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [placementDraft, transformDraft, templateId, normalizeCurrentStack, onError]);

  const artworkForModel = useMemo(() => {
    if (!draftArtwork || draftArtwork.regionId !== selectedRegion) return artwork;
    return { ...artwork, [draftArtwork.regionId]: draftArtwork.entry };
  }, [artwork, draftArtwork, selectedRegion]);
  const artworkUnavailableReason = !supported
    ? "This template does not have a validated 3D garment model yet. Continue editing it in 2D."
    : disabled
      ? "This garment or layer is locked, hidden, or not editable. Unlock it in Layers."
      : !hasArtworkBridge || !hasUploadBridge
        ? "3D artwork isn't connected to FashionEditor.jsx. Update the Fashion Editor artwork bridge."
        : "";

  const chooseView = (id) => { setView(id); setRevision((n) => n + 1); };
  const updateArtwork = (nextStack, label) => {
    if (!editable) return;
    void Promise.resolve(onArtworkChange(selectedRegion, nextStack, label)).catch((error) => onError?.(error));
  };
  const changeSetting = (key, value) => {
    if (!entry || !editable || cleanupBusy || placementSaving || placementRef.current || transformRef.current) return;
    const changed = { ...entry, [key]: value };
    if (entry.kind === "pattern") updateArtwork(replaceArtworkLayer(stack, entry.id, "pattern", changed), "Adjust fabric pattern");
    else if (entry.kind === "logo") updateArtwork({ ...stack, logos: stack.logos.map((item) => item.id === entry.id ? changed : item) }, "Adjust garment logo");
    else updateArtwork({ ...stack, texts: stack.texts.map((item) => item.id === entry.id ? changed : item) }, "Adjust garment text");
  };
  const savePatternSettings = async (settings) => {
    if (!editable || busy || placementSaving || placementMode || transformMode ||
        entry?.kind !== "pattern") return false;
    const activeRegion = selectedRegion;
    const current = normalizeCurrentStack(activeRegion);
    if (!getPatternLayers(current).some(item => item.id === entry.id)) return false;
    setBusy(true);
    try {
      return await onArtworkChange(activeRegion,
        replaceArtworkLayer(current, entry.id, "pattern", settings),
        "Edit garment fabric pattern settings");
    } catch (error) { onError?.(error); return false; }
    finally { setBusy(false); }
  };
  const patternSyncTargets = selectedRegions.filter((id) => id !== selectedRegion);
  const syncSavedPattern = async () => {
    if (!editable || busy || placementSaving || placementMode || transformMode ||
        entry?.kind !== "pattern" || !patternSyncTargets.length || !onArtworkTransfer || !garmentObjectId) return false;
    const clipboard = createGarmentArtworkClipboard({
      templateId, garmentObjectId, sourceRegionId: selectedRegion,
      stack: normalizeCurrentStack(selectedRegion), layerId: entry.id,
    });
    if (!clipboard) return false;
    setBusy(true);
    try {
      return await onArtworkTransfer({clipboard, targetRegionIds: patternSyncTargets,
        operation: "paste", mirrorX: false});
    } catch (error) { onError?.(error); return false; }
    finally { setBusy(false); }
  };

  // Phase 3.5: operate on the saved garment layer stacks, not color maps.
  const cleanupSummary = selectedRegions.reduce((sum, regionId) => {
    const hasSaved = Object.prototype.hasOwnProperty.call(artworkLayers || {}, regionId);
    const current = summarizeGarmentArtwork(artworkLayers?.[regionId],
      hasSaved ? null : artwork?.[regionId]);
    return { pattern: sum.pattern + current.pattern, logos: sum.logos + current.logos,
      texts: sum.texts + current.texts, total: sum.total + current.total };
  }, { pattern: 0, logos: 0, texts: 0, total: 0 });
  const allArtworkCount = regions.reduce((total, region) => {
    const hasSaved = Object.prototype.hasOwnProperty.call(artworkLayers || {}, region.id);
    return total + summarizeGarmentArtwork(artworkLayers?.[region.id],
      hasSaved ? null : artwork?.[region.id]).total;
  }, 0);
  const canManageArtwork = supported && !disabled && !busy && !cleanupBusy &&
    !placementSaving && !placementMode && !transformMode &&
    !placementRef.current && !transformRef.current && typeof onManageArtwork === "function";
  const runCleanup = async (operation, targetIds = selectedRegions, layerId = "") => {
    if (!canManageArtwork || !targetIds.length) return false;
    if (operation === "remove-layer" && !layerId) return false;
    const label = operation === "clear-logos" ? "logos"
      : operation === "clear-text" ? "text layers"
      : operation === "clear-patterns" ? "fabric patterns"
      : operation === "remove-layer" ? "the selected layer" : "all artwork";
    if (!(await confirmAction({ title:"Remove artwork?", label:"Remove artwork", description:`Remove ${label} from ${targetIds.length} region(s)? Colors will remain unchanged and Undo can restore the artwork.` }))) return false;
    setCleanupBusy(true);
    try {
      const saved = await onManageArtwork({ operation, regionIds: targetIds, layerId });
      if (saved) setSelectedLayerId("");
      return saved;
    } catch (error) { onError?.(error); return false; }
    finally { setCleanupBusy(false); }
  };

  const removeSelectedLayer = () => {
    if (!entry || !editable || placementSaving || placementRef.current || transformRef.current) return;
    setPlacementMode(false);
    if (entry.kind === "pattern") updateArtwork(withPatternLayers(stack, getPatternLayers(stack).filter(item => item.id !== entry.id)), "Remove garment pattern");
    else if (entry.kind === "logo") updateArtwork({ ...stack, logos: stack.logos.filter((item) => item.id !== entry.id) }, "Remove garment logo");
    else updateArtwork({ ...stack, texts: stack.texts.filter((item) => item.id !== entry.id) }, "Remove garment text");
    setSelectedLayerId("");
  };
  const copyArtwork = (scope) => {
    if (!editable || !garmentObjectId || busy || placementSaving || placementMode || transformMode) return;
    const copied = createGarmentArtworkClipboard({
      templateId, garmentObjectId, sourceRegionId: selectedRegion,
      stack, layerId: scope === "layer" ? entry?.id : "all",
    });
    if (copied) setArtworkClipboard(copied);
  };
  const transferTargets = selectedRegions.filter((id) => id !== artworkClipboard?.sourceRegionId);
  const mirrorPartner = getGarmentMirrorPartner(
    artworkClipboard?.sourceRegionId || selectedRegion, regions.map((r) => r.id));
  const canTransfer = Boolean(artworkClipboard && !disabled && !busy && !placementSaving &&
    !placementMode && !transformMode && transferTargets.length &&
    typeof onArtworkTransfer === "function");
  const transferArtwork = async (operation, mirrorX = false) => {
    if (!canTransfer || (operation === "sync" && artworkClipboard.scope !== "region")) return;
    if (operation === "sync" && !(await confirmAction({ title:"Replace artwork?", label:"Replace artwork", description:`Replace ALL artwork on ${transferTargets.length} selected region(s)? This can be undone.` }))) return;
    setBusy(true);
    try {
      await onArtworkTransfer({ clipboard: artworkClipboard,
        targetRegionIds: transferTargets, operation, mirrorX });
    } catch (error) { onError?.(error); }
    finally { setBusy(false); }
  };

  const handleBatchUpload = async (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file || !canBatchArtwork || !["graphic", "pattern"].includes(activeTab)) return;
    setBusy(true);
    try {
      const saved = await onMultiRegionArtworkApply(
        selectedRegions, activeTab === "pattern" ? "pattern" : "image", file);
      if (saved) setSelectedLayerId("");
    } catch (error) { onError?.(error); }
    finally { setBusy(false); }
  };
  const addBatchText = async () => {
    if (!canBatchArtwork || !textValue.trim()) return;
    setBusy(true);
    try {
      const saved = await onMultiRegionArtworkApply(selectedRegions, "text",
        { text: textValue, color: textColour, textStyle: { ...newTextStyle, color: textColour } });
      if (saved) setSelectedLayerId("");
    } catch (error) { onError?.(error); }
    finally { setBusy(false); }
  };

  const handleUpload = async (event) => {
    const file = event.target.files?.[0] || null;
    event.target.value = "";
    if (!file || disabled || !supported || typeof onArtworkUpload !== "function") return;
    setBusy(true);
    try {
      const wasSaved = await onArtworkUpload(selectedRegion, activeTab === "pattern" ? "pattern" : "image", file);
      if (wasSaved) {
        setSelectedLayerId("");
        setStudioTab("edit");
      }
    } catch (error) { onError?.(error); }
    finally { setBusy(false); }
  };
  const addText = async () => {
    if (!editable || busy || stack.texts.length >= 24) return;
    const textStyle = { ...newTextStyle, color: textColour };
    const png = createTextArtwork(textValue, textStyle);
    if (!png) return;
    const newLayer = {
      id: globalThis.crypto?.randomUUID?.() || `txt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      type: "image", source: png, text: textValue.trim(), textStyle, scale: 0.45,
      rotation: 0, offsetX: 0, offsetY: 0, opacity: 1, fit: "contain",
    };
    setBusy(true);
    try {
      const saved = await onArtworkChange(selectedRegion,
        { ...stack, texts: [...stack.texts, newLayer] }, "Add garment text");
      if (saved) {
        setSelectedLayerId(newLayer.id);
        setStudioTab("edit");
      }
    } catch (error) { onError?.(error); }
    finally { setBusy(false); }
  };
  const saveExistingText = async (changes) => {
    if (!editable || busy || placementSaving || placementMode || transformMode ||
        entry?.kind !== "text") return false;
    const textId = entry.id;
    const nextText = restyleGarmentTextLayer(entry, changes, createTextArtwork);
    if (!nextText) return false;
    const current = normalizeCurrentStack(selectedRegion);
    if (!current.texts.some((item) => item.id === textId)) return false;
    const next = { ...current, texts: current.texts.map((item) =>
      item.id === textId ? { ...item, ...nextText } : item) };
    setBusy(true);
    try {
      return await onArtworkChange(selectedRegion, next, "Edit existing garment text typography");
    } catch (error) { onError?.(error); return false; }
    finally { setBusy(false); }
  };

  const clearRegionArtwork = async () => {
    if (!editable || busy || cleanupBusy || placementSaving || placementRef.current || transformRef.current || layers.length === 0) return;
    if (!(await confirmAction({ title:"Clear region artwork?", label:"Clear artwork", description:`Remove all logos, text, and patterns from ${selectedRegion}? You can undo this.` }))) return;
    setPlacementMode(false);
    updateArtwork({ pattern: null, logos: [], texts: [] }, "Clear all 3D region artwork");
    setSelectedLayerId("");
  };
  const resetSelectedPosition = () => {
    if (!canPlaceArtwork) return;
    endPlacementPreview();
    setPlacementMode(false);
    updateArtwork(replaceArtworkLayer(stack, entry.id, entry.kind,
      { offsetX: 0, offsetY: 0 }), "Reset 3D artwork position");
  };
  const togglePlacement = () => {
    if (!canPlaceArtwork || transformRef.current) return;
    setTransformMode(false);
    cancelTransform();
    endPlacementPreview();
    setSelectedRegions([selectedRegion]);
    setPlacementMode(old => !old);
  };
  const toggleTransform = () => {
    if (!canPlaceArtwork || placementRef.current || transformRef.current) return;
    endPlacementPreview();
    cancelTransform();
    setPlacementMode(false);
    setSelectedRegions([selectedRegion]);
    setTransformMode((current) => !current);
  };
  const visualTransformEntry = (transformDraft && transformDraft.layerId === entry?.id)
    ? { ...entry, ...transformDraft, regionId: selectedRegion }
    : entry
      ? { ...entry, regionId: selectedRegion }
      : null;
  // A tab switch must never commit an unfinished placement or transform.
  const changeStudioTab = (nextTab) => {
    if (!STUDIO_TABS.some(({ id }) => id === nextTab)) return;
    if (busy || cleanupBusy || placementSaving || placementRef.current || transformRef.current) return;
    if (placementMode) {
      endPlacementPreview();
      setPlacementMode(false);
    }
    if (transformMode) {
      cancelTransform();
      setTransformMode(false);
    }
    setStudioTab(nextTab);
    setRegionPickerOpen(false);
    controlsRef.current?.scrollTo({ top: 0, behavior: "auto" });
    if (window.matchMedia("(max-width: 1023px)").matches) {
      window.requestAnimationFrame(() => controlsRef.current?.scrollIntoView({ block: "start" }));
    }
  };
  const [brushKey,setBrushKey]=useState(null);
  const [radius,setRadius]=useState(.18);
  const historyBusy = busy || cleanupBusy || placementSaving || placementMode || transformMode;
  const sculpt=brushKey===garmentKey && editable && !historyBusy && !!onShapeChange;
  const details=useHardware(garmentKey,editable && !historyBusy && !sculpt && !!onHardwareChange,hardware,onHardwareChange,regionClickGuardRef,initialAccessory);
  // Autosave and parent rerenders should not cancel an active touch.
  const shapeCallback=useRef(onShapeChange);
  useEffect(()=>{shapeCallback.current=onShapeChange;},[onShapeChange]);
  const brush=useMemo(()=>sculpt?{radius,save:next=>shapeCallback.current?.(next)}:null,[sculpt,radius]);
  const scrollToArtwork = () => changeStudioTab("add");

  return <section className={`garment-studio flex h-full min-h-0 w-full flex-col overflow-hidden bg-surface text-ink ${className}`} aria-label="DesignByYou 3D garment studio">
    {toolDestination && <div aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-px w-px overflow-hidden opacity-0"><div className="h-[960px] w-[768px]"><GarmentFrontSnapshot hardware={hardware} shape={shape} modelUrl={resolvedModelUrl} templateId={templateId} colours={resolvedColours} artwork={artwork} ready={handleToolSnapshot} failed={handleToolSnapshotFailed} background="#fafafa" exportModel={["image-to-3d", "virtual-try-on"].includes(toolDestination)} /></div></div>}
    <div className={"grid shrink-0 "+(onLearn?"grid-cols-[1fr_1fr_1fr_44px]":"grid-cols-3")+" gap-1 border-b border-line bg-surface px-1 py-1 lg:hidden [&_button]:min-h-11 [&_button]:px-1"}>
      {onExit && <button type="button" className={BTN} data-guide="back" onClick={onExit}>Back to 2D</button>}
      {supported && <div className="contents">
        <button type="button" className={BTN} onClick={() => mobileScrollRef.current?.scrollTo({ top: 0 })}>View garment</button>
        <button type="button" className={BTN} onClick={() => controlsRef.current?.scrollIntoView({ block: "start" })}>Edit design</button>
      </div>}
      {onLearn && <button type="button" aria-label="Learn 3D editing" className={BTN+" col-start-4 row-start-1"} onClick={onLearn}>?</button>}
    </div>
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
      <div>
        <strong className="text-sm font-semibold tracking-tight">3D Design Studio</strong>
        <p className="text-[11px] text-muted">{supported ? `${garmentLabel} · ${regions.length} editable regions` : "Select a supported garment in 2D"}</p>
      </div>
      {supported && <div className="flex flex-wrap items-center gap-1.5">
        {onUndo && <button type="button" aria-label="Undo" title="Undo" className={BTN} disabled={!canUndo || historyBusy} onClick={onUndo}><Undo2 size={16}/></button>}
        {onRedo && <button type="button" aria-label="Redo" title="Redo" className={BTN} disabled={!canRedo || historyBusy} onClick={onRedo}><Redo2 size={16}/></button>}
        {canTryOn && supported && <TryOnButton categoryHint={templateId} className={BTN} renderSnapshot={(ready, failed) => (
          <GarmentFrontSnapshot hardware={hardware} shape={shape} modelUrl={resolvedModelUrl} templateId={templateId} colours={resolvedColours} artwork={artwork} ready={ready} failed={failed} background="#fafafa" exportModel />
        )} />}
        {onOpenCreativeTool && <details className="relative"><summary className={BTN}>AI tools</summary><div className="absolute right-0 z-50 mt-1 w-44 rounded-md border border-line bg-surface p-1 shadow-lg">{[["virtual-try-on","Virtual Try-On"],["sketch-to-image","Sketch to Image"],["image-to-3d","Image to 3D"]].map(([key,label]) => <button key={key} type="button" disabled={!!toolDestination} className="block w-full px-3 py-2 text-left text-xs hover:bg-subtle disabled:opacity-50" onClick={() => { setToolCaptureError(""); toolDestinationRef.current = key; setToolDestination(key); }}>{label}</button>)}</div></details>}
        <button type="button" className={BTN} onClick={scrollToArtwork}>Add artwork</button>
        <button type="button" aria-pressed={wireframe} className={BTN} onClick={() => setWireframe((old) => !old)}>Wireframe {wireframe ? "On" : "Off"}</button>
      </div>}
    </header>
    {toolDestination && <p role="status" className="px-3 py-2 text-xs text-muted">Preparing your garment for the selected tool…</p>}
    {toolCaptureError && <p role="alert" className="px-3 py-2 text-xs text-action">{toolCaptureError}</p>}
    {supported && modelAudit?.templateId === templateId && modelAudit.missing.length > 0 && (
        <p role="status" className="border-b border-line bg-subtle px-3 py-2 text-xs text-action">
          This 3D model is missing {modelAudit.missing.length} editable region mesh(es):
          {" "}{modelAudit.missing.join(", ")}. Colors/artwork on these regions may not appear in 3D.
        </p>
      )}
    {!supported ? <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted">
      This clothing template is currently 2D-only. Select a template with a registered 3D model to open the 3D Studio.
    </div> : <div ref={mobileScrollRef} className="garment-studio-body flex min-h-0 flex-1 flex-col lg:flex-row">
      {/* On desktop, properties are on the LEFT. On mobile, model comes first. */}
      <aside ref={controlsRef} aria-label="3D garment properties"
        className="garment-studio-controls order-2 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain border-t border-line bg-surface lg:order-1 lg:w-[350px] lg:min-w-[315px] lg:max-w-[390px] lg:flex-none lg:border-r lg:border-t-0"
        style={{ scrollbarWidth: "thin" }}>
        <div className="garment-studio-tool-header sticky top-0 z-30 border-b border-line bg-subtle px-3 pb-3 pt-3">
          <nav className="grid grid-cols-4 gap-1 rounded-md border border-line bg-subtle p-1" aria-label="3D studio editing tools">
            {STUDIO_TABS.map(({ id, label, Icon }) => (
              <button key={id} type="button" aria-current={studioTab === id ? "page" : undefined}
                aria-pressed={studioTab === id} disabled={busy || cleanupBusy || placementSaving}
                onClick={() => changeStudioTab(id)}
                className={`flex min-h-9 flex-col items-center justify-center gap-1 rounded-md px-1 py-1.5 text-[10px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-action disabled:opacity-50 ${studioTab === id ? "bg-action text-on-action" : "text-muted hover:bg-subtle hover:text-ink"}`}>
                <Icon size={17} strokeWidth={1.8} aria-hidden="true"/>
                {label}
              </button>
            ))}
          </nav>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" aria-expanded={regionPickerOpen} aria-controls="studio-region-picker"
              onClick={() => setRegionPickerOpen((open) => !open)}
              className={`inline-flex min-h-9 flex-1 items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium transition ${regionPickerOpen ? "border-line bg-subtle text-ink" : "border-line bg-surface text-ink hover:border-line"}`}>
              <span className="flex min-w-0 items-center gap-2"><MousePointer2 size={15} className="shrink-0 text-action" aria-hidden="true"/>
                <span className="truncate">{selectedRegions.length === 0 ? "Choose garment parts" : selectedRegions.length === 1 ? regions.find(r => r.id === selectedRegions[0])?.label || "1 part selected" : `${selectedRegions.length} parts selected`}</span>
              </span>
              <ChevronDown size={15} className={`shrink-0 transition-transform ${regionPickerOpen ? "rotate-180" : ""}`} aria-hidden="true"/>
            </button>
            <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-2 text-[11px] text-muted" title="Click several parts on the model without clearing the last selection">
              <input type="checkbox" checked={multiSelect} onChange={(event) => setMultiSelect(event.target.checked)} className="h-3.5 w-3.5 accent-action"/>
              Multi
            </label>
          </div>
          {regionPickerOpen && <div id="studio-region-picker" className="mt-2 space-y-2 rounded-md border border-line bg-subtle p-2">
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="Quick region selections">
              <button type="button" className={BTN} onClick={() => selectSet(regions.map(r => r.id))}>All</button>
              <button type="button" className={BTN} onClick={() => selectSet(regions.filter(r => r.view === "front").map(r => r.id))}>Front</button>
              <button type="button" className={BTN} onClick={() => selectSet(regions.filter(r => r.view === "back").map(r => r.id))}>Back</button>
              <button type="button" className={BTN} onClick={() => selectSet([])}>Clear</button>
            </div>
            <label className="flex items-center gap-2 rounded-md border border-line bg-surface px-2 py-1">
              <Search size={14} className="shrink-0 text-muted" aria-hidden="true"/>
              <input type="search" aria-label="Search garment regions" placeholder="Find collar, sleeve, pocket..." value={regionQuery}
                onChange={(event) => setRegionQuery(event.target.value)} className="min-w-0 flex-1 bg-transparent py-1 text-xs text-ink outline-none placeholder:text-muted"/>
            </label>
            <div className="max-h-40 space-y-1 overflow-y-auto overscroll-contain pr-1" role="group" aria-label="Garment region checkboxes">
              {regions.filter(r => `${r.label} ${r.id} ${r.group || ""}`.toLowerCase().includes(regionQuery.trim().toLowerCase())).map(r => (
                <label key={r.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-[11px] ${selectedRegions.includes(r.id) ? "border-line bg-subtle text-ink" : "border-transparent bg-subtle text-muted hover:border-line"}`}>
                  <input type="checkbox" checked={selectedRegions.includes(r.id)} onChange={() => selectRegion(r.id, true)} className="accent-action"/>
                  <span className="h-3 w-3 shrink-0 rounded-full border border-line" style={{ backgroundColor: safeColour(resolvedColours[r.id]) }}/>
                  <span className="min-w-0 flex-1 truncate">{r.label}</span>
                </label>
              ))}
            </div>
            {groups.length > 0 && <div className="flex max-h-16 flex-wrap gap-1 overflow-y-auto border-t border-line pt-2" role="group" aria-label="Quick select groups">
              {groups.map(({ key, label, ids }) => <button type="button" key={key} className="rounded-md border border-line px-2 py-1 text-[10px] text-muted hover:border-line" onClick={() => selectSet(ids)}>{label}</button>)}
            </div>}
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted">
              <input type="checkbox" checked={highlightSelection} onChange={(event) => setHighlightSelection(event.target.checked)} className="accent-action"/>
              Highlight chosen parts (preview only)
            </label>
            <button type="button" className="w-full rounded-md bg-subtle py-1.5 text-xs font-semibold text-ink hover:bg-action hover:text-on-action" onClick={() => setRegionPickerOpen(false)}>Done selecting</button>
          </div>}
        </div>
        <div className="space-y-3 p-3 pb-6">
        {studioTab === "color" && <>
          <div className="flex items-center justify-between px-0.5">
            <div>
              <h3 className="text-sm font-semibold text-ink">Color your garment</h3>
              <p className="text-[11px] text-muted">Pick a part, choose a shade, then apply.</p>
            </div>
            <Palette size={21} className="text-action" aria-hidden="true"/>
          </div>
        <section className="space-y-3 rounded-md border border-line bg-surface p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm font-semibold text-ink">Fabric color</strong>
            <span className="text-[10px] text-muted">{selectedRegions.length ? `${selectedRegions.length} areas` : "Select a region"}</span>
          </div>
          {selectedRegionNames.length > 0 && <p className="text-[10px] leading-relaxed text-muted">Apply one color to {selectedRegionNames.length === 1 ? selectedRegionNames[0].label : `${selectedRegionNames.length} selected areas`}.</p>}
          <div className="grid grid-cols-6 gap-2" role="group" aria-label="Fabric color presets">
            {SWATCHES.map((swatch) => <button type="button" key={swatch} onClick={() => setPaintColour(swatch)} aria-label={`Choose color ${swatch}`} aria-pressed={safeColour(paintColour) === swatch}
              className={`aspect-square min-h-7 rounded-md border-2 ${safeColour(paintColour) === swatch ? "border-line ring-1 ring-action" : "border-line"}`} style={{ background: swatch }}/>) }
          </div>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Custom garment color" value={safeColour(paintColour)} onChange={(event) => setPaintColour(event.target.value)} className="h-9 w-11 shrink-0 cursor-pointer rounded border border-line bg-transparent" disabled={disabled}/>
            <input aria-label="Selected color hex" className={FIELD} value={paintColour} maxLength={7} onChange={(event) => setPaintColour(event.target.value)} />
          </div>
          <button type="button" className="garment-apply w-full min-h-9 rounded-md px-3 text-sm font-semibold" aria-describedby="garment-color-hint" disabled={!canApplyColour || !HEX_COLOUR.test(paintColour)} onClick={applyColour}>
            {selectedRegions.length ? `Apply color to ${selectedRegions.length} region${selectedRegions.length === 1 ? "" : "s"}` : "Apply color"}
          </button>
          <p id="garment-color-hint" className="text-xs text-muted" role="status">
            {disabled ? "Unlock the garment in 2D to change its color." :
              !selectedRegions.length ? "Tap a garment part or choose parts above." :
              !HEX_COLOUR.test(paintColour) ? "Enter a six-digit hex color, such as #223344." :
              !canApplyColour ? "Color editing is unavailable for this selection." : ""}
          </p>
        </section>

        </>}
        {studioTab === "add" && <>
          <div className="rounded-md border border-line bg-subtle p-3">
            <h3 className="text-sm font-semibold text-ink">Add to your design</h3>
            <p className="mt-1 text-[11px] text-muted">Add artwork to one part or several at once.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={artworkTargetMode === "single"} onClick={() => setArtworkTargetMode("single")}
                className={`rounded-md px-2 py-2 text-xs font-semibold ${artworkTargetMode === "single" ? "bg-action text-on-action" : "bg-subtle text-muted"}`}>One part</button>
              <button type="button" aria-pressed={artworkTargetMode === "batch"} onClick={() => setArtworkTargetMode("batch")}
                className={`rounded-md px-2 py-2 text-xs font-semibold ${artworkTargetMode === "batch" ? "bg-action text-on-action" : "bg-subtle text-muted"}`}>Selected parts</button>
            </div>
          </div>
          {artworkTargetMode === "single" &&
        <section ref={artworkSectionRef} className="space-y-3 rounded-md border border-line bg-subtle p-3">
          <div className="space-y-1">
            <strong className="text-xs uppercase tracking-wide text-ink">Graphics · Text · Fabric prints</strong>
            <p className="text-[10px] text-muted">Add a logo, fabric print, or text to one region. Edit its layer later under Edit.</p>
          </div>
          {artworkUnavailableReason && <p role="status" className="rounded-md border border-line bg-subtle px-3 py-2 text-[11px] text-action">{artworkUnavailableReason}</p>}
          <label className="block space-y-1 text-[10px] text-muted">Artwork target region
            <select className={FIELD} value={selectedRegion} onChange={(event) => selectSet([event.target.value])}>
              {regions.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Artwork type">
            {[{ id: "graphic", label: "Logo / Image" }, { id: "pattern", label: "Fabric Pattern" }, { id: "text", label: "Text" }].map(({ id, label }) =>
              <button type="button" key={id} aria-pressed={activeTab === id} onClick={() => setActiveTab(id)} className={`${BTN} ${activeTab === id ? "border-line bg-action text-on-action" : ""}`}>{label}</button>)}
          </div>
          {activeTab === "text" ? <div className="space-y-2">
            <label className="block space-y-1 text-[10px] text-muted">Garment text
              <input className={FIELD} maxLength={60} value={textValue} onChange={(event) => setTextValue(event.target.value)} placeholder="Enter text" disabled={!editable}/>
            </label>
            <div className="flex items-end gap-2">
              <label className="space-y-1 text-[10px] text-muted">Text color
                <input type="color" aria-label="Text color" value={textColour} onChange={(event) => setTextColour(event.target.value)} className="block h-8 w-9 rounded border border-line" disabled={!editable}/>
              </label>
              <button type="button" className={BTN} disabled={!editable || busy || stack.texts.length >= 24 || !textValue.trim()} onClick={addText}>Place Text</button>
            </div>
            <GarmentTextStyleFields value={{ ...newTextStyle, color: textColour }}
              onChange={(value) => { setNewTextStyle(value); setTextColour(value.color); }} disabled={!editable || busy}/>
          </div> : <div className="space-y-2">
            {activeTab==="pattern"&&hasBatchArtworkBridge&&<PanelFabric uploads={uploads} owner={fabricOwner} regions={[selectedRegion]}
              disabled={!editable||busy||placementSaving} setBusy={setBusy} onApply={onMultiRegionArtworkApply}/>}
            <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={handleUpload}/>
            <button type="button" className={BTN} disabled={!editable || busy || !hasUploadBridge} onClick={() => inputRef.current?.click()}>{busy ? "Importing…" : activeTab === "pattern" ? "Upload Pattern" : "Upload Logo / Image"}</button>
            <p className="text-[10px] text-muted">PNG, JPG, WebP, SVG · uses secure 2D asset import</p>
          </div>}
        </section>
          }
          {artworkTargetMode === "batch" &&
        <section className="space-y-3 rounded-md border border-line bg-subtle p-3" aria-label="Multi-region artwork application">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-xs text-action">Apply artwork to selected regions</strong>
            <span className="text-[10px] text-muted">{selectedRegions.length} selected</span>
          </div>
          <p className="text-[10px] leading-relaxed text-muted">Apply the same logo, fabric pattern, or text to all selected areas. Layers remain separately movable, resizable, and removable on each region. Each batch is one Undo step.</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Artwork to selected regions">
            {[{id: "graphic", label: "Logo"}, {id: "pattern", label: "Pattern"}, {id: "text", label: "Text"}].map(({id,label}) =>
              <button type="button" key={id} aria-pressed={activeTab === id} onClick={() => setActiveTab(id)}
                className={`${BTN} ${activeTab === id ? "border-line bg-action text-on-action" : ""}`}>{label}</button>)}
          </div>
          {activeTab === "text" ? <div className="space-y-2">
            <input aria-label="Text for multiple garment regions" className={FIELD} maxLength={60}
              value={textValue} onChange={(event) => setTextValue(event.target.value)} disabled={disabled} />
            <label className="flex items-center gap-2 text-[10px] text-muted">Text color
              <input type="color" value={textColour} onChange={(event) => setTextColour(event.target.value)} disabled={disabled} className="h-8 w-10 rounded"/>
            </label>
            <GarmentTextStyleFields value={{ ...newTextStyle, color: textColour }}
              onChange={(value) => { setNewTextStyle(value); setTextColour(value.color); }} disabled={disabled || busy}/>
            <button type="button" className="garment-apply w-full min-h-9 rounded-md px-3 text-xs font-semibold"
              disabled={!canBatchArtwork || !textValue.trim()} onClick={() => void addBatchText()}>
              {busy ? "Applying…" : `Add text to ${selectedRegions.length} selected region${selectedRegions.length === 1 ? "" : "s"}`}
            </button>
          </div> : <div>
            {activeTab==="pattern"&&hasBatchArtworkBridge&&<PanelFabric uploads={uploads} owner={fabricOwner} regions={selectedRegions}
              disabled={!canBatchArtwork} setBusy={setBusy} onApply={onMultiRegionArtworkApply}/>}
            <input ref={bulkInputRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden" onChange={(event) => void handleBatchUpload(event)} />
            <button type="button" className="garment-apply w-full min-h-9 rounded-md px-3 text-xs font-semibold"
              disabled={!canBatchArtwork} onClick={() => bulkInputRef.current?.click()}>
              {busy ? "Applying…" : `Upload ${activeTab === "pattern" ? "pattern" : "logo"} to ${selectedRegions.length} selected region${selectedRegions.length === 1 ? "" : "s"}`}
            </button>
          </div>}
          {!hasBatchArtworkBridge && <p className="text-[10px] text-action">Install the accompanying FashionEditor.jsx to enable batch artwork saves.</p>}
          <p className="text-[10px] text-muted">Each new pattern adds a layer. Existing patterns, logos and text stay in place.</p>
        </section>

          }
        </>}
        {studioTab === "edit" && <>
        <section className="space-y-3 rounded-md border border-line bg-subtle p-3" aria-label="Existing garment artwork layers">
          <div className="flex items-center justify-between">
            <div>
              <strong className="text-sm font-semibold text-ink">Edit saved artwork</strong>
              <p className="mt-1 text-[11px] text-muted">Choose a region and a saved layer to adjust.</p>
            </div>
            <span className="rounded-md bg-subtle px-2 py-1 text-[10px] text-muted">{layers.length} layers</span>
          </div>
          <label className="block space-y-1 text-[11px] text-muted">Editing region
            <select className={FIELD} value={selectedRegion} onChange={(event) => selectSet([event.target.value])}>
              {regions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <div className="space-y-2 border-t border-line pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-[11px] uppercase tracking-wide text-muted">Layer stack · {layers.length} item{layers.length === 1 ? "" : "s"}</strong>
              <button type="button" className={`${BTN} border-line text-action`} disabled={!editable || busy || placementSaving || layers.length === 0}
                onClick={clearRegionArtwork} title="Remove all artwork only from this region (undoable)">Clear region</button>
            </div>
            {layers.length === 0 ? <p className="text-[11px] text-muted">No artwork on this region yet.</p>
              : <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select garment artwork layer">
                {layers.map((item) => <button type="button" key={item.id} aria-pressed={entry?.id === item.id} onClick={() => setSelectedLayerId(item.id)}
                  className={`${BTN} max-w-full truncate ${entry?.id === item.id ? "border-line bg-action text-on-action" : ""}`}>{item.name}</button>)}
              </div>}
            {entry?.kind === "pattern" && <GarmentPatternControls
              key={`${selectedRegion}:${entry.id}`} entry={entry}
              disabled={!editable || busy || placementSaving || placementMode || transformMode}
              onSave={savePatternSettings} onSync={syncSavedPattern}
              syncTargets={patternSyncTargets.length}/>}
            {entry?.kind === "pattern" && <button type="button" className={`${BTN} w-full border-line text-action`}
              disabled={!editable || busy || placementSaving || placementMode || transformMode}
              onClick={removeSelectedLayer}>Remove fabric pattern</button>}
            {entry?.kind === "text" && typeof entry.text === "string" && entry.text.trim() &&
              <GarmentTextControls key={`${selectedRegion}:${entry.id}`} entry={entry}
                disabled={!editable || busy || placementSaving || placementMode || transformMode}
                onSave={saveExistingText}/>}
            {entry && <div className="space-y-2 rounded-md border border-line bg-subtle p-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[11px] text-action">3D {entry.kind === "pattern" ? "fabric pattern" : entry.kind} controls</strong>
                <span className="text-[10px] text-muted">{placementSaving ? "Saving…" : placementMode ? "Move mode" : "Ready"}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={!canPlaceArtwork} onClick={togglePlacement}
                aria-pressed={placementMode} className={`${BTN} w-full ${placementMode ? "border-line bg-action text-on-action" : "border-line"}`}>
                {placementMode ? "Finish moving" : "Move on 3D"}
              </button>
              <button type="button" disabled={!canPlaceArtwork} onClick={toggleTransform}
                aria-pressed={transformMode} className={`${BTN} ${transformMode ? "border-line bg-action text-on-action" : "border-line"}`}>
                {transformMode ? "Finish transform" : "Resize / Rotate"}
              </button>
              </div>
              <p className="text-[10px] leading-4 text-muted">
                {placementMode ? `Click or drag on ${regions.find(r => r.id === selectedRegion)?.label || selectedRegion} to ${entry.kind === "pattern" ? "shift the pattern repeat" : "place artwork"}. Orbit is paused. Press Esc to exit.`
                  : transformMode ? `Drag cyan ↘ to ${entry.kind === "pattern" ? "change pattern repeat size" : "resize"}, or ↻ horizontally to rotate. The outline is an approximate surface guide. Release to save once.`
                  : "Choose Move for position or Resize / Rotate for interactive model handles. Pattern controls edit the fabric repeat, not a standalone logo."}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={BTN} disabled={!canPlaceArtwork} onClick={resetSelectedPosition}>Center artwork</button>
                <button type="button" className={BTN} disabled={!canPlaceArtwork} onClick={() => changeSetting("scale", clamp(Number(entry.scale ?? 0.45) - 0.1, 0.05, 3))}>Size −</button>
                <button type="button" className={BTN} disabled={!canPlaceArtwork} onClick={() => changeSetting("scale", clamp(Number(entry.scale ?? 0.45) + 0.1, 0.05, 3))}>Size +</button>
                <button type="button" className={BTN} disabled={!canPlaceArtwork} onClick={() => changeSetting("rotation", clamp(Number(entry.rotation || 0) - 15, -180, 180))}>↶ 15°</button>
                <button type="button" className={BTN} disabled={!canPlaceArtwork} onClick={() => changeSetting("rotation", clamp(Number(entry.rotation || 0) + 15, -180, 180))}>↷ 15°</button>
              </div>
            </div>}
            {entry && entry.kind !== "pattern" && <details className="group space-y-3 rounded-md border border-line bg-subtle p-3">
              <summary className="cursor-pointer select-none text-xs font-semibold text-ink">Fine-tune settings · Scale, position and opacity</summary>
              <div className="space-y-3 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">Edit {entry.name}</span>
                <button type="button" className={BTN} disabled={!editable || busy || placementSaving || Boolean(placementRef.current) || Boolean(transformRef.current)} onClick={removeSelectedLayer}>Remove layer</button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[{ key: "scale", name: entry.kind === "pattern" ? "Repeat size" : "Graphic size", min: 0.05, max: 3, step: 0.05 },
                  { key: "rotation", name: "Rotation", min: -180, max: 180, step: 1 },
                  { key: "offsetX", name: "Horizontal", min: -120, max: 120, step: 1 },
                  { key: "offsetY", name: "Vertical", min: -120, max: 120, step: 1 },
                  { key: "opacity", name: "Opacity", min: 0, max: 1, step: 0.05 }].map(({ key, name, min, max, step }) =>
                  <label key={key} className="space-y-1 text-[10px] text-muted">{name}: {Number(entry[key] ?? (key === "scale" || key === "opacity" ? 1 : 0)).toFixed(key === "opacity" ? 2 : 1)}
                    <input type="range" className="block w-full accent-action" min={min} max={max} step={step}
                      value={clamp(entry[key] ?? (key === "scale" || key === "opacity" ? 1 : 0), min, max)}
                      disabled={!editable || busy || placementSaving} onChange={(event) => changeSetting(key, Number(event.target.value))}/>
                  </label>)}
                <label className="space-y-1 text-[10px] text-muted">Image fitting
                  <select className={FIELD} value={entry.fit || "contain"} disabled={!editable || busy} onChange={(event) => changeSetting("fit", event.target.value)}>
                    <option value="contain">Contain</option><option value="cover">Cover</option><option value="fill">Stretch</option>
                  </select>
                </label>
              </div>
            </div></details>}
          </div>
        </section>
          {layers.length === 0 && <button type="button" className="w-full rounded-md bg-action px-3 py-2 text-xs font-semibold text-on-action hover:bg-action hover:text-on-action" onClick={() => changeStudioTab("add")}>+ Add artwork first</button>}
        </>}
        {studioTab === "tools" && <>
          <div className="rounded-md border border-line bg-subtle p-3">
            <h3 className="text-sm font-semibold text-ink">Advanced tools</h3>
            <p className="mt-1 text-[11px] text-muted">Copy artwork between parts or clear saved layers. Nothing changes without an action.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={toolsPanel === "transfer"} onClick={() => setToolsPanel("transfer")}
                className={`rounded-md px-2 py-2 text-xs font-semibold ${toolsPanel === "transfer" ? "bg-action text-on-action" : "bg-subtle text-muted"}`}>Copy / Mirror</button>
              <button type="button" aria-pressed={toolsPanel === "cleanup"} onClick={() => setToolsPanel("cleanup")}
                className={`rounded-md px-2 py-2 text-xs font-semibold ${toolsPanel === "cleanup" ? "bg-action text-on-action" : "bg-subtle text-muted"}`}>Manage / Clear</button>
            </div>
          </div>
          {toolsPanel === "transfer" &&
        <section className="space-y-3 rounded-md border border-line bg-subtle p-3" aria-label="Copy mirror and sync garment artwork">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-xs text-action">Phase 3.2 · Copy / Mirror / Sync</strong>
            <span className="text-[10px] text-muted">Region transfers</span>
          </div>
          <p className="text-[10px] text-muted">Choose an artwork target and layer below, copy it here, then select destination areas using the region checkboxes above. The source region is excluded.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={BTN} disabled={!editable || busy || placementMode || transformMode || layers.length === 0} onClick={() => copyArtwork("layer")}>Copy selected layer</button>
            <button type="button" className={BTN} disabled={!editable || busy || placementMode || transformMode || layers.length === 0} onClick={() => copyArtwork("region")}>Copy full region</button>
          </div>
          {artworkClipboard ? <p className="text-[10px] text-action">Copied {artworkClipboard.label} from {regions.find(r=>r.id === artworkClipboard.sourceRegionId)?.label || artworkClipboard.sourceRegionId}. {transferTargets.length} target(s) selected.</p>
            : <p className="text-[10px] text-muted">Nothing copied yet.</p>}
          {mirrorPartner && <button type="button" className={`${BTN} w-full`} onClick={() => selectSet([mirrorPartner])}>
            Select opposite left/right region · {regions.find((r) => r.id === mirrorPartner)?.label}
          </button>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={BTN} disabled={!canTransfer} onClick={() => void transferArtwork("paste", false)}>Paste to selected</button>
            <button type="button" className={BTN} disabled={!canTransfer} onClick={() => void transferArtwork("paste", true)}>Mirror placement</button>
            <button type="button" className={`${BTN} col-span-2 border-line text-action`} disabled={!canTransfer || artworkClipboard?.scope !== "region"} onClick={() => void transferArtwork("sync", false)}>Sync now · Replace target artwork</button>
          </div>
          <p className="text-[10px] text-muted">Paste creates independent layers; Sync replaces target region layers in one Undo step. Mirror reflects position and rotation, not image pixels/text. Sync is a one-time operation, not a live link.</p>
          {!onArtworkTransfer && <p className="text-[10px] text-action">The accompanying FashionEditor.jsx is required for transfers.</p>}
        </section>

          }
          {toolsPanel === "cleanup" &&
        <section className="space-y-3 rounded-md border border-line bg-subtle p-3" aria-label="Phase 3.5 3D artwork management">
          <strong className="block text-xs text-action">Manage &amp; clear artwork</strong>
          <p className="text-[10px] text-muted">Selected: {selectedRegions.length} region(s) · {cleanupSummary.logos} logos · {cleanupSummary.texts} text · {cleanupSummary.pattern} patterns. Only artwork is deleted, never garment colors.</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              ["clear-logos", "Clear logos", cleanupSummary.logos],
              ["clear-text", "Clear text", cleanupSummary.texts],
              ["clear-patterns", "Clear patterns", cleanupSummary.pattern],
              ["clear-all", "Clear selected", cleanupSummary.total],
            ].map(([operation, label, count]) =>
              <button type="button" key={operation} className={`${BTN} border-line text-action`}
                disabled={!canManageArtwork || !selectedRegions.length || !count}
                onClick={() => void runCleanup(operation)}>{label}</button>)}
          </div>
          <button type="button" className={`${BTN} w-full border-line bg-subtle text-action`}
            disabled={!canManageArtwork || !allArtworkCount}
            onClick={() => void runCleanup("reset-garment", regions.map((region) => region.id))}>
            Reset entire garment artwork ({allArtworkCount} layer{allArtworkCount === 1 ? "" : "s"})
          </button>
          {entry && <button type="button" className={`${BTN} w-full border-line text-action`}
            disabled={!canManageArtwork} onClick={() => void runCleanup("remove-layer", [selectedRegion], entry.id)}>
            Remove {entry.name} from {regions.find((region) => region.id === selectedRegion)?.label || selectedRegion}
          </button>}
          {cleanupBusy && <p role="status" className="text-[10px] text-action">Updating garment artwork…</p>}
          {!onManageArtwork && <p role="status" className="text-[10px] text-action">Install the accompanying Phase 3.5 FashionEditor.jsx to enable batch clearing.</p>}
        </section>
          }
        </>}
        </div>
      </aside>

      <div style={editable && !sculpt && (onShapeChange || onPaintStudio)?{minHeight:"min(390px, 60dvh)"}:undefined} className="garment-studio-preview relative order-1 flex h-[clamp(255px,44dvh,520px)] shrink-0 flex-col bg-surface lg:order-2 lg:h-auto lg:min-h-0 lg:min-w-0 lg:flex-1">
        <div className="relative min-h-0 flex-1"
          // Capture the original DOM pointer gesture before OrbitControls handles it.
          // We track motion even when a raycast moves off a mesh mid-orbit.
          // Never call stopPropagation or preventDefault: camera controls still work.
          onPointerDownCapture={(event) => regionClickGuardRef.current.down(event)}
          onPointerMoveCapture={(event) => regionClickGuardRef.current.move(event)}
          onPointerUpCapture={(event) => regionClickGuardRef.current.up(event)}
          onPointerCancelCapture={() => regionClickGuardRef.current.cancel()}
          data-guide="model" onPointerLeave={() => regionClickGuardRef.current.leave()}
        >
          <InteractivePreview key={resolvedModelUrl} modelUrl={resolvedModelUrl} onError={onError}>
              <ambientLight intensity={1.4}/><hemisphereLight args={["#ffffff", "#475569", 1.4]}/>
              <directionalLight position={[4, 6, 6]} intensity={2.5}/>
              <directionalLight position={[-5, 2, -4]} intensity={1.5}/>
              <Suspense fallback={<Html center><div className="rounded bg-surface px-4 py-3 text-xs">Loading garment…</div></Html>}>
                <Model hardware={details.items} onHardwarePick={details.onPick} onHardwareSelect={details.onSelect} shape={shape} brush={brush} modelUrl={resolvedModelUrl} templateId={templateId} regions={regions} colours={resolvedColours} artwork={artworkForModel}
                   wireframe={wireframe} selectedRegions={selectedRegions} highlightSelection={highlightSelection}
                   onRegionPointerDown={handleRegionPointerDown} onRegionClick={handleModelRegionClick} onError={onError}
                  onModelAudit={onModelAudit}
                  placementMode={placementMode && canPlaceArtwork} placementRegionId={selectedRegion}
                  onPlacementStart={startPlacement} onPlacementMove={movePlacement}
                  onPlacementEnd={finishPlacement} onPlacementCancel={endPlacementPreview}
                  transformMode={transformMode && canPlaceArtwork} transformEntry={visualTransformEntry}
                  onTransformStart={startTransform} onTransformMove={moveTransform}
                  onTransformEnd={finishTransform} onTransformCancel={cancelTransform}/>
              </Suspense>
              <CameraControls cameraMemory={cameraMemory} garmentKey={garmentKey} view={view} revision={revision} placementMode={sculpt || (placementMode && canPlaceArtwork)}
                transformMode={transformMode && canPlaceArtwork} onCameraChange={handleCameraChange}/>
          </InteractivePreview>
          <div hidden={details.active} className="pointer-events-none absolute left-3 top-3 rounded-md border border-line bg-subtle px-3 py-2 text-[10px] text-ink">
            <div className="font-semibold">{selectedRegions.length === 1
              ? `Selected: ${regions.find((r) => r.id === selectedRegions[0])?.label || "1 region"}`
              : `${selectedRegions.length} areas selected`}</div>
            <div className="mt-1 text-muted">{sculpt ? `Drag to reshape · ${strokeCount(shape)} strokes · Done to rotate` : placementMode ? "Click or drag: place logo/text · Orbit paused" : transformMode ? "Drag cyan handles to resize or rotate · Orbit paused" : "Click: select · Drag: orbit · Scroll: zoom"}</div>
            {placementDraft && <div className="mt-1 font-mono text-action">X {placementDraft.offsetX.toFixed(0)} · Y {placementDraft.offsetY.toFixed(0)}</div>}
            {transformDraft && <div className="mt-1 font-mono text-action">Size {transformDraft.scale.toFixed(2)}× · Angle {transformDraft.rotation.toFixed(0)}°</div>}
          </div>
          <span className={details.active?"hidden":"pointer-events-none absolute bottom-2 right-2 hidden lg:block rounded-md bg-subtle px-2 py-1 text-[10px] text-muted"}>
            {placementMode || transformMode ? "Release handle to save as one Undo action" : "Select only · Apply to save fabric colors"}
          </span>
        </div>
          {details.controls}
          {!details.active && editable && (onShapeChange || onPaintStudio) && <div className="flex shrink-0 justify-center bg-surface p-1 flex-wrap items-center gap-1 text-xs">
            {!sculpt && onHardwareChange && <button type="button" className={BTN} disabled={historyBusy} data-guide="hardware" onClick={details.open}>3D hardware</button>}
            {!sculpt && onPaintStudio && <button type="button" disabled={historyBusy} className={BTN}
              onClick={onPaintStudio}>Paint &amp; Liquify</button>}
            {onShapeChange && <button type="button" className="min-h-11 touch-manipulation rounded-lg bg-action px-3 font-bold text-on-action shadow"
              aria-pressed={sculpt} disabled={historyBusy} data-guide="reshape" onClick={()=>setBrushKey(sculpt?null:garmentKey)}>
              {sculpt?"Done":"Reshape 3D"}</button>}
            {sculpt && <><label className="flex min-h-11 items-center gap-1 rounded bg-surface px-2 text-ink">Radius
              <input className="h-11 w-20 touch-none" type="range" min="6" max="40" value={Math.round(radius*100)}
                onChange={e=>setRadius(Number(e.target.value)/100)}/>{Math.round(radius*100)}%</label>
              <button type="button" className={BTN} disabled={!shape?.length} onClick={()=>onShapeChange([])}>Reset shape</button></>}
          </div>}
        <nav hidden={sculpt || details.active} className={sculpt || details.active?"hidden":"flex shrink-0 flex-wrap justify-center gap-1 border-t border-line bg-subtle p-2"} aria-label="3D camera views">
          {VIEWS.map(({ id, label }) => <button type="button" key={id} aria-pressed={view === id} onClick={() => chooseView(id)} className={`${BTN} ${view === id ? "border-line bg-action text-on-action" : ""}`}>{label}</button>)}
        </nav>
      </div>
    </div>}
  </section>;
}
