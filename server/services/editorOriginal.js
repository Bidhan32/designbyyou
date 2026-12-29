"use strict";

// Only use relational source keys on the owner's project. Editable canvas
// metadata, including URLs and designer IDs, cannot establish authorship.
function photoUrl(value){
  try{
    const url=new URL(value);
    if(url.protocol==="https:" && !url.username && !url.password)return url.href;
  }catch{ /* No published image available. */ }
  return null;
}

async function editorOriginal(db,project,lock=false){
  const ids=project.source_image_id ? [project.source_image_id] : project.source_image_ids || [];
  const missing={unavailable:true};
  // A deleted single source can set its foreign key to NULL. A server-owned
  // marker can only restrict booking, never grant access to another design.
  const guard=project.source_guard || project.project_data?.editorSourceGuard;
  if(!ids.length && !project.source_design_id)return guard ? missing : null;
  if(ids.length>6)return missing;
  const photos=ids.length ? (await db.query(
    `SELECT id,design_id,image_url FROM public.design_images WHERE id=ANY($1::uuid[])
     ORDER BY display_order,id ${lock?"FOR SHARE":""}`,[ids])).rows : [];
  const designId=project.source_design_id || photos[0]?.design_id;
  if(!designId || photos.length!==ids.length || photos.some(p=>p.design_id!==designId))return missing;
  const {rows:[design]}=await db.query(
    `SELECT d.id,d.title,d.owner_id,d.watermarked_preview_url,d.is_public,d.is_published,
            u.role,u.approval_status,u.full_name
       FROM public.designs d JOIN public.users u ON u.id=d.owner_id
       WHERE d.id=$1::uuid ${lock?"FOR SHARE OF d,u":""}`,[designId]);
  if(!design || (guard && (guard.designId!==designId || guard.designerId!==design.owner_id)))return missing;
  if(design.role==="creator")return guard ? missing : null;
  if(design.role!=="designer" || design.approval_status!=="approved" ||
    !design.is_public || !design.is_published)return missing;
  // Explicit imports show exactly the selected images. Design-level copies
  // can also have a published gallery in addition to the cover.
  const urls=photos.map(p=>p.image_url);
  if(!ids.length){
    const gallery=await db.query(
      `SELECT image_url FROM public.design_images WHERE design_id=$1::uuid
       ORDER BY display_order,id LIMIT 6 ${lock?"FOR SHARE":""}`,[designId]);
    urls.push(design.watermarked_preview_url,...gallery.rows.map(p=>p.image_url));
  }
  const images=[...new Set(urls.map(photoUrl).filter(Boolean))].slice(0,6);
  return {designId,designerId:design.owner_id,designerName:design.full_name || "Designer",
    title:design.title || "Original design",images};
}

function matchesOriginal(original,receiver,expectedId){
  if(!original)return !expectedId;
  return !original.unavailable && original.designerId===receiver &&
    (!expectedId || original.designId===expectedId);
}

module.exports={editorOriginal,matchesOriginal};
