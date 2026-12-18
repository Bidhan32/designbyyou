"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");
const { isolatedServer } = require("./support/isolated-app.cjs");

test("upload and replace a Showcase cover without changing order, ownership or visibility", async t => {
  require("dotenv").config({ quiet: true });
  t.mock.method(require("cloudinary").v2.uploader, "destroy", async () => ({}));
  const sandbox = await sandboxDatabase();
  t.after(() => sandbox.dispose());
  const db = sandbox.pool;
  const loader = isolatedServer({ db });
  const creator = loader.load("controllers/creators/creatorController.js");
  const showcase = loader.load("controllers/creators/creatorshowcaseController.js");
  const update = loader.load("controllers/uploadCover.js");
  const user = { id: randomUUID(), role: "creator" };
  const other = { id: randomUUID(), role: "designer" };
  for (const owner of [user, other]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,$2,'Cover test',$3,'fixture')",
      [owner.id, owner.role, owner.id + "@example.invalid"]);
  }
  async function call(handler, options, expected = 200) {
    const res = {
      code: 200,
      status(code) { this.code = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await handler({ user, params: {}, query: {}, ...options }, res, error => { throw error; });
    assert.equal(res.code, expected, JSON.stringify(res.body));
    return res.body;
  }
  const files = Array.from({ length: 5 }, () => ({
    filename: "designbyyou_previews/" + randomUUID(), path: "https://example.invalid/" + randomUUID() + ".png",
    mimetype: "image/png", size: 1234,
  }));
  const upload = async (visibility, cover_image_index) => (await call(creator.uploadCreatorStudioGalleryAsset,
    { files, body: { title: "Gallery", visibility, cover_image_index } }, 201)).data;
  const design = await upload("public", "2");
  const privateDesign = await upload("private");
  assert.equal(privateDesign.preview_url, files[0].path);
  assert.equal(design.preview_url, files[2].path);
  const change = (asset, image, owner = user, status = 200) => call(update,
    { params: { designId: asset.id }, user: owner, body: { image_id: image.id } }, status);
  await change(design, design.images[0], other, 404);
  await change(design, privateDesign.images[0], user, 404);
  await change(design, { id: "invalid" }, user, 400);
  await change(design, design.images[4]);
  const read = (asset, code) => call(showcase.getShowcaseItem, { params: { slug: asset.slug } }, code);
  const details = (await read(design)).data;
  assert.equal(details.watermarked_preview_url, files[4].path);
  assert.deepEqual(Array.from(details.images, image => image.image_url), files.map(file => file.path));
  await change(privateDesign, privateDesign.images[1]);
  await read(privateDesign, 404);
  const assets = (await call(creator.getMyCreatorStudioAssets, { query: { source: "upload" } })).data;
  assert.equal(assets.find(asset => asset.id === privateDesign.id).preview_url, files[1].path);
  await db.query("UPDATE designs SET owner_id=$1 WHERE id=$2", [other.id, privateDesign.id]);
  await change(privateDesign, privateDesign.images[3], other);
  const inventory = (await call(loader.load("controllers/designerController.js").getMyInventory, { user: other })).data;
  assert.equal(inventory[0].images.length, 5);
  assert.equal(inventory[0].watermarked_preview_url, files[3].path);
});
