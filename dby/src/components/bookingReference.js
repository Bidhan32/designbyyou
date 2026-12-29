export async function bookingPreview(src, maxLength = 380000) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.src = src;
  await image.decode();
  for (const side of [1280, 960, 640, 400, 256]) {
    const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/webp", 0.88);
    // Browsers without a WebP canvas encoder return PNG, including its transparency.
    if (/^data:image\/(webp|png);base64,/.test(data) && data.length <= maxLength) return data;
  }
  throw new Error("Preview unavailable");
}

export async function attachBookingImage(existing, files) {
  if (!files || files.length===0) return existing;
  const images=[...(existing?.images || [])];
  const uploads=Array.isArray(files)?files:[files];
  if (uploads.length>3 || (existing?.pack ? uploads.length>1 : images.length+uploads.length>5))
    throw new Error("Too many reference photos.");
  // Decode sequentially to bound peak memory on phones.
  for (const [i,file] of uploads.entries()){
    const url=URL.createObjectURL(file);
    try {
      const src=await bookingPreview(url);
      images.push({label:i===0?"Uploaded reference":"Uploaded reference "+(i+1),src});
    } catch {
      throw new Error("Reference "+(i+1)+" could not be prepared. Choose a JPG, PNG or WebP image.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return {...existing,tool:existing?.tool || "Uploaded design",images};
}
