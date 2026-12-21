import { OBJECT_TYPES, PROJECT_SCHEMA_VERSION } from "../useFashionEditorStore.js";
import { assertProjectSize, mapFabricSources } from "./fabricStorage.js";

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const knownTypes = new Set(Object.values(OBJECT_TYPES));
const reserved = new Set(["__proto__", "constructor", "prototype"]);
const validId = value => typeof value === "string" && value.length > 0 && !reserved.has(value);
function check(ok) {
  if (!ok) throw new Error("Invalid guest project");
}

// Garment previews contain internal clip paths and embedded artwork. Never
// resolve an external image or an active SVG element during a transfer.
function checkImage(src, depth = 0) {
  check(depth <= 4 && typeof src === "string");
  const svg = "data:image/svg+xml;charset=utf-8,";
  if (!src.startsWith(svg)) {
    const match = /^data:image\/(png|jpeg|webp);base64,/.exec(src);
    check(match);
    const data = src.slice(match[0].length);
    const body = data.replace(/={1,2}$/, "");
    check(data.length >= 16 && data.length % 4 === 0 && !/[^A-Za-z0-9+/]/.test(body));
    const header = atob(data.slice(0,16));
    check(match[1] === "png" ? header.startsWith("\x89PNG\r\n\x1a\n") :
      match[1] === "jpeg" ? header.startsWith("\xff\xd8\xff") :
        header.startsWith("RIFF") && header.slice(8) === "WEBP");
    return;
  }
  const text = decodeURIComponent(src.slice(svg.length));
  check(!/<!DOCTYPE|<\?xml-stylesheet/i.test(text));
  const doc = new DOMParser().parseFromString(text,"image/svg+xml");
  check(doc.documentElement.localName === "svg" && !doc.querySelector("parsererror"));
  for (const node of doc.querySelectorAll("*")) {
    check(!/^(script|foreignObject|iframe|embed|object|animate.*|set|discard)$/i.test(node.localName));
    if (node.localName === "style") check(!/@import|url\s*\(\s*[^#]/i.test(node.textContent));
    for (const attr of node.attributes) {
      check(!/^on/i.test(attr.localName) && !/@import|url\s*\(\s*[^#]/i.test(attr.value));
      if (/^(href|src)$/i.test(attr.localName) && !attr.value.startsWith("#")) checkImage(attr.value, depth + 1);
    }
  }
}

export function validateGuestProject(project) {
  check(record(project) && project.schemaVersion === PROJECT_SCHEMA_VERSION);
  const {document: doc, objects, layers} = project;
  check(record(doc) && validId(doc.id) && typeof doc.name === "string");
  for (const side of [doc.width, doc.height]) check(Number.isFinite(side) && side > 0 && side <= 16384);
  check(record(objects) && Array.isArray(layers) && layers.length);
  const layerIds = new Set(), assigned = new Set();
  for (const layer of layers) {
    check(record(layer) && validId(layer.id) && !layerIds.has(layer.id) && Array.isArray(layer.objectIds));
    layerIds.add(layer.id);
    for (const id of layer.objectIds) {
      const item = objects[id];
      check(validId(id) && !assigned.has(id) && record(item) && item.id === id && item.layerId === layer.id);
      check(knownTypes.has(item.type));
      if (item.type === "image") check(typeof item.src === "string" && item.src.startsWith("data:image/"));
      if (item.metadata) mapFabricSources(item.metadata, true);
      assigned.add(id);
    }
  }
  check(layerIds.has(project.activeLayerId) && assigned.size === Object.keys(objects).length);
  const images = new Set();
  function visit(value, depth) {
    check(depth <= 48);
    if (typeof value === "number") check(Number.isFinite(value));
    if (typeof value === "string" && /^data:/i.test(value) && !images.has(value)) {
      checkImage(value);
      images.add(value);
    }
    if (Array.isArray(value)) {
      for (const child of value) visit(child, depth + 1);
    } else if (record(value)) {
      for (const [key,child] of Object.entries(value)) {
        check(!reserved.has(key));
        if (typeof child === "string" && /^(src|dataUrl|imageSource|source|tile|patternImage)$/i.test(key)) {
          check(!child || child.startsWith("data:image/") || /^[\w-]+$/.test(child));
        }
        visit(child, depth + 1);
      }
    }
  }
  visit(project,0);
  assertProjectSize(project);
}
