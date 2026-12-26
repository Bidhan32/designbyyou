const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");
const { isolatedServer } = require("./support/isolated-app.cjs");
require("dotenv").config({ quiet: true });

async function call(handler, req, expected = 200) {
  const res = { code: 200, status(n) { this.code = n; return this; }, json(data) { this.body = data; } };
  await handler({ query: {}, params: {}, ...req }, res, err => { throw err; });
  assert.equal(res.code, expected, res.body?.message);
  return res.body;
}

test("shared categories, filters, private uploads and owner corrections", async t => {
  const sandbox = await sandboxDatabase();
  t.after(() => sandbox.dispose());
  const db = sandbox.pool;
  const { load } = isolatedServer({ db, stripe: {} });
  const designer = load("controllers/designerController.js");
  const creator = load("controllers/creators/creatorController.js");
  const gallery = load("controllers/creators/creatorshowcaseController.js");
  const change = load("controllers/designCategory.js");
  const user = { id: randomUUID(), role: "designer" };
  const other = { id: randomUUID(), role: "creator" };
  for (const account of [user, other]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash,approval_status,is_email_verified) VALUES($1,$2,'Fixture',$3,'fixture','approved',true)",
      [account.id, account.role, account.id + "@example.test"]);
  }
  await db.query(`INSERT INTO design_categories(name,slug) VALUES ('Test A','test-a'),('Test B','test-b');
    INSERT INTO showcase_discovery_terms(group_type,name,slug,search_term) VALUES
    ('style','Test A','test-style','test-style'),('garment','Test Top','test-top','test-top'),('occasion','Test Night','test-night','test-night')`);
  const discovery = async () => (await call(gallery.getShowcaseDiscovery, { query: { gallery: "1" } })).data;
  const data = await discovery();
  const a = data.categories.find(c => c.slug === "test-a").id;
  const b = data.categories.find(c => c.slug === "test-b").id;
  const ids = [data.styles, data.garments, data.occasions].map(group => group.find(t => t.slug.startsWith("test-")).id);
  const file = { filename: "test", path: "https://res.cloudinary.com/demo/image/upload/test.jpg", mimetype: "image/jpeg", size: 1234 };
  const common = { category_id: a, title: "Test design", description: "Example of a shared design", visibility: "public", showcase_term_ids: JSON.stringify(ids) };
  const body = { ...common, item_type: "Blouse", fit_type: "Regular Fit", size_category: "Standard Size", audience: "Women", wear_category: "Casual Wear", season: "All Season" };
  const upload = designer.uploadShowcaseDesign;
  const d = (await call(upload, { user, body, file }, 201)).data;
  assert.equal(d.style_category, "Test A");
  await call(upload, { user, body: { ...body, category_id: randomUUID() }, file }, 400);
  await call(upload, { user, body: { ...body, showcase_term_ids: [ids[0], ids[0]] }, file }, 400);
  await call(upload, { user, body: { ...body, visibility: "private" }, file }, 201);
  await call(creator.uploadCreatorStudioAsset, { user: other, body: { ...common, clothing_details: JSON.stringify({ item_type: "Blouse" }) }, file }, 201);
  const saved = (await db.query("SELECT tags FROM designs WHERE owner_id=$1", [other.id])).rows[0];
  assert.ok(saved.tags.includes("blouse"));
  const list = async query => (await call(gallery.getShowcase, { user: other, query })).data;
  assert.equal((await list({ category: "test-a" })).length, 2);
  assert.equal((await list({ term: "test-night" })).length, 2);
  assert.equal((await discovery()).categories.find(c => c.id === a).design_count, 2);
  const old = await db.query("UPDATE designs SET category_id=NULL WHERE owner_id=$1 RETURNING id", [other.id]);
  assert.equal(old.rowCount, 1);
  const migration = require("node:fs").readFileSync(require.resolve("../database/migrations/0060_shared_design_categories.sql"), "utf8");
  await db.query(migration);
  assert.equal((await list({ category: "test-a" })).length, 2);
  const request = { params: { designId: d.id }, body: { category_id: b } };
  await call(change, { ...request, user: other }, 404);
  await call(change, { ...request, user });
  await db.query(migration);
  assert.equal((await list({ category: "test-b" })).length, 1);
  assert.equal((await list({ category: "test-a" })).length, 1);
  assert.equal((await call(designer.getMyInventory, { user })).data.find(item => item.id === d.id).category.id, b);
  const project = await db.query("INSERT INTO editor_projects(owner_id,title,project_data) VALUES($1,'Example','{}') RETURNING id", [user.id]);
  const params = { projectId: project.rows[0].id };
  const shared = await call(designer.shareEditorProject, { user, params, body: common, file }, 201);
  const revised = await call(designer.shareEditorProject, { user, params, body: { ...common, category_id: b, showcase_term_ids: [ids[0]] } });
  assert.equal(revised.data.id, shared.data.id);
  assert.equal((await list({ category: "test-b" })).length, 2);
  assert.equal((await list({ term: "test-night" })).length, 2);
});
