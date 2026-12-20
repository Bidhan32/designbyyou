"use strict";
const SHOWCASE_ITEM_TYPES = new Set([
  "T-Shirt",
  "Shirt",
  "Polo Shirt",
  "Blouse",
  "Top",
  "Tank Top",
  "Hoodie",
  "Sweatshirt",
  "Sweater",
  "Cardigan",
  "Jacket",
  "Blazer",
  "Coat",
  "Dress",
  "Gown",
  "Skirt",
  "Jeans",
  "Trousers",
  "Joggers",
  "Shorts",
  "Jumpsuit",
  "Romper",
  "Kurta",
  "Saree",
  "Lehenga",
  "Activewear Set",
  "Loungewear Set",
  "Sleepwear",
  "Swimwear",
  "Other",
]);

const SHOWCASE_FIT_TYPES = new Set([
  "Regular Fit",
  "Slim Fit",
  "Relaxed Fit",
  "Oversized / Loose Fit",
  "Tailored Fit",
]);

const SHOWCASE_SIZE_CATEGORIES = new Set([
  "Standard Size",
  "Plus Size",
  "Petite",
  "Tall",
]);

const SHOWCASE_AUDIENCES = new Set(["Women", "Men", "Unisex", "Kids"]);

const SHOWCASE_MATERIALS = new Set([
  "100% Cotton",
  "Cotton Blend",
  "Denim",
  "Linen",
  "Silk",
  "Satin",
  "Polyester",
  "Fleece",
  "Wool",
  "Leather",
  "Stretch / Lycra",
  "Organic Fabric",
  "Recycled Fabric",
  "Other",
]);

const SHOWCASE_WEAR_CATEGORIES = new Set([
  "Casual Wear",
  "Formal Wear",
  "Party Wear",
  "Workwear",
  "Activewear / Gym",
  "Loungewear",
  "Traditional Wear",
  "Occasion Wear",
]);

const SHOWCASE_SEASONS = new Set([
  "All Season",
  "Summer Essentials",
  "Winter Wear",
  "Spring",
  "Autumn / Fall",
]);


const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
class InvalidSelection extends Error {}

function parse(value) {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); }
  catch { throw new InvalidSelection("Invalid design options."); }
}

function clothingTags(value) {
  if (value === undefined) return [];
  const data = parse(value);
  const allowed = { item_type: SHOWCASE_ITEM_TYPES, fit_type: SHOWCASE_FIT_TYPES,
    audience: SHOWCASE_AUDIENCES, season: SHOWCASE_SEASONS, material: SHOWCASE_MATERIALS };
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.entries(data).some(([key, v]) => !Object.hasOwn(allowed, key) || !allowed[key].has(v))) {
    throw new InvalidSelection("Choose valid clothing details.");
  }
  return Object.values(data);
}

async function resolve(client, body, input) {
  const categoryId = body.category_id;
  if (categoryId !== undefined && (typeof categoryId !== "string" || !uuid.test(categoryId) ||
      !(await client.query("SELECT id FROM design_categories WHERE id=$1 AND is_active FOR SHARE", [categoryId])).rowCount)) {
    throw new InvalidSelection("Select an available category.");
  }
  if (body.showcase_term_ids === undefined) {
    // Older forms supplied only the outfit name. Never clear other filters on re-share.
    const { rows } = await client.query(
      "SELECT id FROM showcase_discovery_terms WHERE is_active AND group_type='style' AND lower(name)=lower($1)",
      [input.styleAesthetic]);
    return { categoryId, legacyStyle: rows.length === 1 ? rows[0].id : null };
  }
  const ids = parse(body.showcase_term_ids);
  if (!Array.isArray(ids) || ids.length > 32 || ids.some(id => typeof id !== "string" || !uuid.test(id))) {
    throw new InvalidSelection("Invalid Showcase selection.");
  }
  const { rows } = await client.query(`
    SELECT id, name, group_type FROM showcase_discovery_terms
    WHERE id=ANY($1::uuid[]) AND is_active AND group_type IN ('style','garment','occasion') FOR SHARE
  `, [ids]);
  const styles = rows.filter(t => t.group_type === "style");
  if (rows.length !== ids.length || styles.length !== 1 || rows.filter(t => t.group_type === "garment").length > 1) {
    throw new InvalidSelection("Choose one outfit type, up to one garment and valid occasions.");
  }
  input.styleAesthetic = styles[0].name;
  return { categoryId, ids };
}

async function save(client, design, { categoryId, ids, legacyStyle }) {
  if (categoryId) {
    await client.query("UPDATE designs SET category_id=$2 WHERE id=$1", [design.id, categoryId]);
    design.category_id = categoryId;
  }
  if (!ids && !legacyStyle) return;
  if (ids) {
    await client.query("DELETE FROM design_showcase_terms WHERE design_id=$1", [design.id]);
  } else {
    await client.query(`DELETE FROM design_showcase_terms d USING showcase_discovery_terms t
      WHERE d.design_id=$1 AND t.id=d.term_id AND t.group_type='style'`, [design.id]);
  }
  await client.query(`INSERT INTO design_showcase_terms(design_id, term_id, created_at)
    SELECT $1, id, NOW() FROM unnest($2::uuid[]) AS id ON CONFLICT DO NOTHING`, [design.id, ids || [legacyStyle]]);
}

module.exports = {
  SHOWCASE_ITEM_TYPES, SHOWCASE_FIT_TYPES, SHOWCASE_SIZE_CATEGORIES, SHOWCASE_AUDIENCES,
  SHOWCASE_MATERIALS, SHOWCASE_WEAR_CATEGORIES, SHOWCASE_SEASONS,
  uuid, InvalidSelection, resolve, save, clothingTags,
};
