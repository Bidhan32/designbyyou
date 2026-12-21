import { loadImageAsset } from "../tools/ImageTool";

// A repeat tile is embedded in each editable layer. Bound its dimensions and
// preserve alpha, including for transparent motifs and sanitized SVG inputs.
export async function fabricTile(file) {
  const asset = await loadImageAsset(file);
  const image = new Image();
  image.src = asset.dataUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 512 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.94);
}
