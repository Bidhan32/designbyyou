export function fashionPreviewForm(image, settings) {
  if (!image?.size) throw new Error("Could not prepare the preview image. Try again.");
  const form = new FormData();
  form.append("image", image, image.name || "preview.png");
  for (const [key, value] of Object.entries(settings)) form.append(key, String(value));
  return form;
}

export function previewPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob?.size) resolve(blob);
      else reject(new Error("Could not export the sketch for AI Preview. Try a smaller canvas."));
    }, "image/png");
  });
}
