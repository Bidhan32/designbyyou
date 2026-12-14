import test from "node:test";
import assert from "node:assert/strict";
import { getPatternLayers, withPatternLayers } from "../src/pages/sketches/editor/GarmentPatternLayers.js";
import { cleanGarmentRegionStack, summarizeGarmentArtwork } from "../src/pages/sketches/editor/GarmentArtworkCleanup.js";
import { createGarmentArtworkClipboard, applyGarmentArtworkTransfer } from "../src/pages/sketches/editor/GarmentArtworkTransfer.js";

const first = { id: "first", source: "data:image/png;base64,AA", type: "pattern" };
const second = { id: "second", source: "data:image/png;base64,AQ", type: "pattern" };
const logo = { id: "logo", source: "data:image/png;base64,Ag" };
const box = { width: 100, height: 100 };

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
