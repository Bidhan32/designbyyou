export const isCustomFabric = id => typeof id === "string" && /^fabric-[a-z0-9-]{1,64}$/i.test(id);

export function validFabric(item) {
  return isCustomFabric(item?.id) && typeof item.name === "string" && item.name.length <= 32 &&
    typeof item.src === "string" && item.src.length <= 400000 &&
    /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(item.src);
}

// Preserve transparency and proportions, discard the original file and its metadata.
export function makeFabricTile(image, canvas) {
  const w = image.naturalWidth || image.width, h = image.naturalHeight || image.height;
  if (!w || !h) throw new Error("Empty image");
  const factor = Math.min(1, 256 / Math.max(w,h));
  canvas.width = Math.max(1, Math.round(w*factor));
  canvas.height = Math.max(1, Math.round(h*factor));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  if (!ctx.getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===3 && v)) {
    throw new Error("Transparent image");
  }
  return canvas.toDataURL("image/webp",.94);
}

export async function importFabric(file) {
  if (!/^image\/(jpeg|png|webp|avif|gif)$/i.test(file.type)) throw new Error("Unsupported image");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const src = makeFabricTile(image, document.createElement("canvas"));
    const name = file.name.replace(/\.[^.]+$/, "").trim().slice(0,32) || "My fabric";
    const key = crypto.getRandomValues(new Uint32Array(4)).join("-");
    return {id:"fabric-"+key, name, src};
  } finally {
    URL.revokeObjectURL(url);
  }
}
