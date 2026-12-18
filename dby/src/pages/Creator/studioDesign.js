export const scenes = {
  "Studio":"Seamless dove grey backdrop, large softbox and natural floor shadow. Clean ecommerce lookbook.",
  "Instant film":"Warm cream wall, direct flash, gentle grain and a single white instant-film border. No captions.",
  "Street":"Quiet city street, muted concrete facade, late afternoon side light, candid editorial photography.",
  "Resort":"Sunlit limestone terrace, sea in the distance, soft shadows, luxury summer editorial.",
  "After dark":"Evening city lights in soft focus, controlled rim light and neutral fill on the fabric."
};
export const poses = {
  "Facing camera":"Adult fashion model standing front-on, arms relaxed clear of the garment.",
  "Walking":"Adult fashion model walking toward camera, caught mid-step, hands clear of the garment.",
  "Three-quarter":"Adult fashion model at a slight three-quarter angle, looking toward camera.",
  "Product only":"Product still life, garment alone laid out naturally, no person, no hanger."
};
export function campaignPrompt(scene,pose,brief){
  return [
    "Produce one photorealistic fashion campaign image of the exact reference garment.",
    poses[pose],scenes[scene],
    "Show the entire garment unobstructed. Maintain panel colors, closure type, trim counts, graphics, lettering, proportions, weave and hem. Keep other styling minimal. No added branding or text.",
    brief.trim()
  ].join(" ");
}

export const tables={
  materials:["Component","Material / finish","Colour / code","Quantity"],
  measurements:["Point of measure","S","M","L","Tolerance"]
};
export function newPack(fabric){
  return {
    style:"",code:"",version:"01",season:"",units:"cm",notes:"",
    materials:[["Shell",fabric==="as-drawn"?"":fabric||"","",""],["Trims","","",""]],
    measurements:["Chest width","Body length","Sleeve length","Hem width"].map(label=>[label,"","","",""])
  };
}

export function viewForm(front,back,notes,key){
  const form=new FormData();
  form.append("source_image",front,"front."+front.type.split("/")[1]);
  if(back)form.append("context_image",back);
  form.append("subject_type","packshot");
  form.append("generation_mode","quality");
  form.append("keep_background","false");
  form.append("instruction",notes.trim());
  form.append("request_key",key);
  form.append("consent","true");
  return form;
}
