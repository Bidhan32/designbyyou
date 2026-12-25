const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const sharp = require("sharp");
const { randomBytes } = require("node:crypto");

test("preview provider rejections allow a retry but ambiguous responses do not", async t => {
  const previous = process.env.FAL_KEY;
  process.env.FAL_KEY = "local-test";
  t.after(() => {
    if (previous === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = previous;
  });
  const { generateFashionImage } = require("../services/ai/falFashionService");
  let status = 422;
  const submit = t.mock.method(globalThis, "fetch", async () => new Response("", {status}));
  const run = () => generateFashionImage({imageSource:"data:image/png;base64,AAAA",prompt:"shirt"});
  await assert.rejects(run(), {code:"PREVIEW_REJECTED"});
  status = 503;
  await assert.rejects(run(), /could not be confirmed/);
  assert.equal(submit.mock.callCount(),2);
});

test("large fashion previews bypass the JSON cap and still go through admission", async t => {
  const { fashionPreviewForm } = await import("../../dby/src/components/fashionPreview.js");
  const inputs = [];
  process.env.FAL_KEY = "local-test";
  require.cache[require.resolve("../middlewares/authMiddleware")] = { exports: {
    protect(req, res, next) { req.user = { id: 12, role: req.headers["x-test-role"] || "creator" }; next(); }
  }};
  require.cache[require.resolve("../services/ai/fashionPreviewQuota")] = { exports: {
    async renderOnce(id, input) {
      inputs.push({ id, input });
      return { result: { image: { url: "https://example.test/result.png" } } };
    }
  }};
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(require("../routes/aiFashionRoutes"));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await require("node:events").once(server, "listening");
  const post = (body, headers) => fetch("http://127.0.0.1:" + server.address().port + "/render", {
    method: "POST", body, headers,
  });
  const denied = await post("invalid", { "x-test-role": "designer" });
  assert.equal(denied.status, 403);
  assert.deepEqual(inputs, []);
  const raw = { width: 1536, height: 1024, channels: 3 };
  const png = await sharp(randomBytes(raw.width * raw.height * 3), { raw }).png().toBuffer();
  assert.ok(png.length > 2 * 1024 * 1024);
  const form = fashionPreviewForm(new Blob([png], { type: "image/png" }), {
    garmentType: "shirt", material: "", style: "realistic", designNotes: "two sleeves",
    creatorInstructions: "keep lacing", view: "front", background: "studio",
    preserveGraphics: true, preserveText: true, aspectRatio: "1:1", outputFormat: "png",
  });
  const response = await post(form);
  assert.equal(response.status, 200, await response.text());
  assert.equal(inputs[0].id, 12);
  assert.match(inputs[0].input.prompt, /keep lacing/i);
  const source = inputs[0].input.imageSource;
  assert.ok(source.startsWith("data:image/webp;base64,"));
  const meta = await sharp(Buffer.from(source.split(",")[1], "base64")).metadata();
  assert.deepEqual([meta.width, meta.height], [1536, 1024]);
  const bad = fashionPreviewForm(new Blob(["invalid"]), {});
  assert.equal((await post(bad)).status, 400);
  assert.equal((await post(new FormData())).status, 400);
  assert.equal(inputs.length, 1);
  const legacy = JSON.stringify({ imageDataUrl: "data:image/png;base64,AAAA" });
  assert.equal((await post(legacy, { "Content-Type": "application/json" })).status, 200);
  assert.equal(inputs.length, 2);
});
