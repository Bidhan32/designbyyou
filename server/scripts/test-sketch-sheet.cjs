const test = require("node:test");
const assert = require("node:assert/strict");
const sharp = require("sharp");
const { composeSheet } = require("../services/FashnSketchToImageService");

test("each input gets one uncropped slot in selection order", async () => {
  const inputs = [];
  for (let i = 1; i <= 5; i++) {
    inputs.push(await sharp({ create: { width: 160, height: 240, channels: 3,
      background: { r: i * 40, g: 20, b: 30 } } }).jpeg().toBuffer());
    const sheet = await composeSheet(inputs);
    if (i === 1) { assert.equal(sheet, inputs[0]); continue; }
    const { data, info } = await sharp(sheet).raw().toBuffer({ resolveWithObject: true });
    const slots = [
      [[480,600],[1440,600]],
      [[480,600],[1440,600],[2400,600]],
      [[480,600],[1440,600],[480,1800],[1440,1800]],
      [[480,600],[1440,600],[2400,600],[960,1800],[1920,1800]]
    ][i - 2];
    slots.forEach(([x,y], j) => {
      assert.ok(Math.abs(data[(info.width * y + x) * 3] - (j+1) * 40) < 5);
    });
  }
  await assert.rejects(composeSheet([...inputs, inputs[0]]));
});

test("five independent submissions wait for all five and refuse partial results", async t => {
  const queue = require("../services/ai/falImageQueue");
  const ids = Array.from({length:5}, (_,i) => "request-" + i);
  const seen = [];
  t.mock.method(queue, "submitImage", async (_, input) => {
    const i = seen.push(input.image_urls?.[0] ?? input.image_url) - 1;
    await new Promise(resolve => setTimeout(resolve, 10 - i * 2));
    return ids[i];
  });
  let last = "processing";
  t.mock.method(queue, "getImageStatus", async (_, id) => ({
    status: id === ids[4] ? last : "completed", output: [id + ".png"]
  }));
  const fal = require("../services/FalSketchToImageService");
  const token = await fal.startSketchSheet(ids.map(id => Buffer.from(id)), "Keep the original seams");
  assert.equal(new Set(seen).size, 5);
  assert.equal((await fal.getSketchStatus(token)).status, "processing");
  last = "completed";
  assert.deepEqual((await fal.getSketchStatus(token)).output, ids.map(id => id + ".png"));
  last = "failed";
  assert.equal((await fal.getSketchStatus(token)).status, "failed");
  assert.deepEqual((await fal.getSketchStatus(ids[0])).output, ["request-0.png"]);
});
