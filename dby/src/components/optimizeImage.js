// Keep small originals intact. Only rasterize photos the browser can decode.
// Documents and vector artwork must go through their own validation paths.
const raster = /^image\/(jpeg|png|webp|avif|gif|bmp|heic|heif|tiff)$/i;

export async function optimizeImage(file, maxBytes, { signal, maxEdge = 3840, allowWebP = true } = {}) {
  signal?.throwIfAborted();
  if (!file || !raster.test(file.type)) return file;
  if (!file.size) throw new Error("Choose a non-empty image.");
  const image = document.createElement("img");
  if (!image.decode && file.size <= maxBytes) return file;
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      signal?.throwIfAborted();
      // The server can decode some formats unavailable in this browser.
      if (file.size <= maxBytes) return file;
      throw new Error("This browser could not read the image. Export it as JPG or PNG and retry.");
    }
    signal?.throwIfAborted();
    const { naturalWidth: w, naturalHeight: h } = image;
    const edge = Math.max(w, h);
    if (file.size <= maxBytes && edge <= maxEdge) return file;
    const types = file.type === "image/jpeg" ? ["image/jpeg"]
      : allowWebP ? ["image/png", "image/webp"] : ["image/png"];
    for (let side = Math.min(edge, maxEdge); side > 0; side = Math.floor(side * 0.8)) {
      canvas.width = Math.max(1, Math.round(w * side / edge));
      canvas.height = Math.max(1, Math.round(h * side / edge));
      const ctx = canvas.getContext("2d");
      if (!ctx) break;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const type of types) {
        const blob = await new Promise(resolve => canvas.toBlob(resolve, type, 0.94));
        signal?.throwIfAborted();
        if (!blob?.size || blob.size > maxBytes) continue;
        const ext = blob.type === "image/jpeg" ? "jpg" : blob.type.split("/")[1];
        const base = (file.name || "image").replace(/\.[^.]+$/, "");
        return new File([blob], base + "." + ext, { type: blob.type, lastModified: file.lastModified });
      }
    }
    throw new Error("Could not prepare the image. Try another photo.");
  } finally {
    canvas.width = canvas.height = 0;
    URL.revokeObjectURL(url);
  }
}
