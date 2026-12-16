import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { validOutline, clipOutline } from "../src/pages/sketches/editor/garmentMask.js";
import { CLOTHING_TEMPLATES, createClothingTemplateSvg, getClothingTemplateArtworkRegions } from "../src/pages/sketches/templates/ClothingTemplates.js";
import { getPatternLayers, withPatternLayers } from "../src/pages/sketches/editor/GarmentPatternLayers.js";
import { cleanGarmentRegionStack, summarizeGarmentArtwork } from "../src/pages/sketches/editor/GarmentArtworkCleanup.js";
import { createGarmentArtworkClipboard, applyGarmentArtworkTransfer } from "../src/pages/sketches/editor/GarmentArtworkTransfer.js";

const first = { id: "first", source: "data:image/png;base64,AA", type: "pattern" };
const second = { id: "second", source: "data:image/png;base64,AQ", type: "pattern" };
const logo = { id: "logo", source: "data:image/png;base64,Ag" };
const box = { width: 100, height: 100 };

test("each garment has exactly one drawable path for every artwork panel", () => {
  for (const template of CLOTHING_TEMPLATES.filter(t => t.editableArtwork)) {
    const dom = new JSDOM(createClothingTemplateSvg(template), { contentType: "image/svg+xml" });
    const nodes = [...dom.window.document.querySelectorAll("path[data-mask-panel]")];
    assert.deepEqual(nodes.map(p => p.dataset.clothingRegion).sort(),
      getClothingTemplateArtworkRegions(template).map(r => r.id).sort(), template.id);
    for (const node of nodes) assert.ok(node.closest("[data-clothing-view]") && node.getAttribute("d"));
    dom.window.close();
  }
});

test("outlines are bounded and clip at the actual render resolution", () => {
  const points = [[0,0], [0.5,0], [0.5,1]];
  assert.ok(validOutline(points));
  for (const invalid of [[], points.slice(1), [[0,0],[1,1],[0,0]], [...points,[1.1,0]], [...points,[0,NaN]]]) {
    assert.throws(() => clipOutline({}, invalid, 100, 200), /closed area/);
  }
  const calls = [];
  const ctx = new Proxy({}, { get: (_,name) => (...args) => calls.push([name,...args]) });
  clipOutline(ctx, points, 100, 200);
  assert.deepEqual(calls, [["beginPath"],["moveTo",0,0],["lineTo",50,0],["lineTo",50,200],["closePath"],["clip","evenodd"]]);
});

test("mirroring a mask moves its boundary to the new panel without changing the original", () => {
  const item = {...first, panelBox: {...box,x:1,y:2}, outline:[[0,0],[0.5,0],[0.5,1]]};
  const clipboard = createGarmentArtworkClipboard({templateId:"tshirt",garmentObjectId:"a",sourceRegionId:"left",
    stack:withPatternLayers({},[item]), layerId:item.id});
  const targetBox = {...box,x:200,y:40};
  const result = applyGarmentArtworkTransfer({clipboard, sourceBox:box, targetBox, mirrorX:true});
  assert.deepEqual(result.pattern.outline, [[1,0],[0.5,0],[0.5,1]]);
  assert.deepEqual(result.pattern.panelBox, targetBox);
  assert.equal(item.outline[0][0],0);
});

test("legacy patterns remain readable and new patterns remain independent", () => {
  const old = { pattern: first, logos: [logo], texts: [] };
  assert.deepEqual(getPatternLayers(old), [first]);
  const stack = withPatternLayers(old, [...getPatternLayers(old), second]);
  assert.equal(stack.pattern.id, "second");
  assert.equal(summarizeGarmentArtwork(stack).pattern, 2);
  const removed = cleanGarmentRegionStack(stack, "remove-layer", "second");
  assert.deepEqual(getPatternLayers(removed.stack), [first]);
  assert.deepEqual(removed.stack.logos, [logo]);
  assert.deepEqual(getPatternLayers(cleanGarmentRegionStack(stack, "clear-patterns").stack), []);
});

test("copy and paste appends patterns and keeps existing artwork", () => {
  const source = withPatternLayers({ logos: [], texts: [] }, [first, second]);
  const clipboard = createGarmentArtworkClipboard({ templateId: "tshirt", garmentObjectId: "one", sourceRegionId: "front", stack: source, layerId: "first" });
  const target = withPatternLayers({ logos: [logo], texts: [] }, [second]);
  const result = applyGarmentArtworkTransfer({ clipboard, targetStack: target, sourceBox: box, targetBox: box });
  assert.equal(getPatternLayers(result).length, 2);
  assert.equal(result.pattern.source, first.source);
  assert.notEqual(result.pattern.id, first.id);
  assert.deepEqual(result.logos, [logo]);
});
