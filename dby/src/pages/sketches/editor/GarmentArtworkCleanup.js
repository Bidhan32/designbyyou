/*
 * DesignByYou | GarmentArtworkCleanup.js
 * Phase 3.5 — Pure, non-destructive region artwork cleanup helpers.
 * Only garment artwork is changed; never modify clothingColours.
 */

import { getPatternLayers, withPatternLayers } from "./GarmentPatternLayers.js";

export const GARMENT_ARTWORK_CLEANUP_OPERATIONS = Object.freeze([
  "remove-layer", "clear-logos", "clear-text", "clear-patterns", "clear-all", "reset-garment",
]);

const hasLayer = (entry) => Boolean(entry && typeof entry === "object" && typeof entry.source === "string" && entry.source);

/** For interface counts: prefer an explicitly saved layered stack over legacy flat artwork. */
export function summarizeGarmentArtwork(stack, legacyEntry = null) {
  const structured = Boolean(stack && typeof stack === "object" && !Array.isArray(stack) &&
    (Object.prototype.hasOwnProperty.call(stack, "pattern") || Array.isArray(stack.logos) || Array.isArray(stack.texts)));
  const raw = structured ? stack : null;
  const patterns = structured ? getPatternLayers(raw).filter(hasLayer) :
    (!structured && hasLayer(legacyEntry) && legacyEntry.type === "pattern")
      ? [{ ...legacyEntry, id: "legacy-pattern" }] : [];
  const logos = (raw?.logos || []).filter(hasLayer);
  const texts = (raw?.texts || []).filter(hasLayer);
  if (!structured && hasLayer(legacyEntry) && legacyEntry.type !== "pattern") {
    logos.push({ ...legacyEntry, id: "legacy-logo" });
  }
  const layers = [
    ...(hasLayer(raw?.studio)?[{id:raw.studio.id,kind:"studio",label:"Paint & Liquify"}]:[]),
    ...patterns.map((item, i) => ({ id: item.id, kind: "pattern", label: `Fabric pattern ${i + 1}` })),
    ...logos.map((item, i) => ({ id: item.id, kind: "logo", label: `Logo ${i + 1}` })),
    ...texts.map((item, i) => ({ id: item.id, kind: "text", label: item.text ? `Text: ${item.text}` : `Text ${i + 1}` })),
  ];
  return { pattern: patterns.length, logos: logos.length, texts: texts.length, total: layers.length, layers };
}

/** A pure immutable transformation of a normalized garment region stack. */
export function cleanGarmentRegionStack(stack, operation, layerId = "") {
  if (!GARMENT_ARTWORK_CLEANUP_OPERATIONS.includes(operation)) {
    throw new Error("Unsupported garment artwork cleanup operation.");
  }
  const current = {
    patterns: getPatternLayers(stack),
    logos: Array.isArray(stack?.logos) ? stack.logos : [],
    texts: Array.isArray(stack?.texts) ? stack.texts : [],
  };
  let patterns = current.patterns;
  let logos = current.logos;
  let texts = current.texts;
  if (operation === "remove-layer") {
    if (typeof layerId !== "string" || !layerId.trim()) throw new Error("Choose an artwork layer first.");
    patterns = patterns.filter((item) => item.id !== layerId);
    logos = logos.filter((item) => item.id !== layerId);
    texts = texts.filter((item) => item.id !== layerId);
  } else if (operation === "clear-patterns") {
    patterns = [];
  } else if (operation === "clear-logos") {
    logos = [];
  } else if (operation === "clear-text") {
    texts = [];
  } else if (operation === "clear-all" || operation === "reset-garment") {
    patterns = [];
    logos = [];
    texts = [];
  }
  const removeStudio=hasLayer(stack?.studio) && (operation==="clear-all" || operation==="reset-garment" ||
    (operation==="remove-layer" && stack.studio.id===layerId));
  const before = current.patterns.length + current.logos.length + current.texts.length + Number(removeStudio);
  const after = patterns.length + logos.length + texts.length;
  return {
    stack: withPatternLayers({ ...stack, ...(removeStudio?{studio:null}:{}), logos, texts }, patterns),
    removed: before - after,
    changed: before > after,
  };
}
