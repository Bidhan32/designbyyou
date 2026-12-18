"use strict";
const db = require("../config/db");
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

module.exports = async function updateUploadCover(req, res, next) {
  const { designId } = req.params;
  const imageId = req.body?.image_id;
  if (!uuid.test(designId) || typeof imageId !== "string" || !uuid.test(imageId)) {
    return res.status(400).json({ message: "Choose an image from this gallery." });
  }
  try {
    // Resolve the URL from this owner's gallery in the same statement as the update.
    const { rows } = await db.query(`
      UPDATE public.designs d
      SET watermarked_preview_url = img.image_url, updated_at = NOW()
      FROM public.design_images img
      WHERE d.id = $1 AND d.owner_id = $2 AND d.source_type = 'upload'
        AND d.editor_project_id IS NULL AND img.design_id = d.id AND img.id = $3
      RETURNING d.id, d.watermarked_preview_url AS preview_url, img.id AS image_id
    `, [designId, req.user.id, imageId]);
    if (!rows.length) return res.status(404).json({ message: "Gallery image unavailable. Refresh and try again." });
    return res.json(rows[0]);
  } catch (error) {
    return next(error);
  }
};
