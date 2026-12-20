"use strict";
const db = require("../config/db");
const { uuid } = require("../services/designClassification");

module.exports = async function changeCategory(req, res, next) {
  const { designId } = req.params;
  const category = req.body?.category_id;
  if (!uuid.test(designId) || typeof category !== "string" || !uuid.test(category)) {
    return res.status(400).json({ message: "Select a valid category." });
  }
  try {
    const { rows } = await db.query(`
      UPDATE designs d SET category_id = c.id, updated_at = NOW()
      FROM design_categories c
      WHERE d.id = $1 AND d.owner_id = $2 AND c.id = $3 AND c.is_active
      RETURNING c.id, c.name, c.slug
    `, [designId, req.user.id, category]);
    if (!rows.length) return res.status(404).json({ message: "Design or category unavailable. Refresh and try again." });
    return res.json(rows[0]);
  } catch (error) {
    return next(error);
  }
};
