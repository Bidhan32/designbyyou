import { useEffect, useRef } from "react";
import API from "../api/axios";

export const maxGenerationBytes = 20 * 1024 * 1024;

export async function previewableImage(file, signal, normalize = false) {
  if (!file.size || file.size > maxGenerationBytes) throw new Error("Choose an image up to 20 MB.");
  if (!normalize && ["image/jpeg","image/png","image/webp"].includes(file.type)) return file;
  const form = new FormData();
  form.append("image",file);
  let blob;
  try {
    const response = await API.post("/creators/generation-image-preview",form,{signal,responseType:"blob"});
    blob = response.data;
  } catch (error) {
    if (signal?.aborted || error.response?.status !== 400) throw error;
    // Some browsers have additional image codecs (for example BMP).
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1,2048 / Math.max(bitmap.width,bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));
      canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
      blob = await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    } finally { bitmap.close(); }
  }
  if (!blob || blob.size > maxGenerationBytes) throw new Error("Could not prepare this image.");
  return new File([blob],blob.type === "image/png" ? "image.png" : "image.webp",{type:blob.type});
}

export function useGenerationSelection(onReady,onError,normalize = false) {
  const requests = useRef(new Map());
  useEffect(()=>()=>{for(const c of requests.current.values()) c.abort();},[]);
  return async (file,slot) => {
    requests.current.get(slot)?.abort();
    if (!file) { onReady(file,slot); return; }
    const controller = new AbortController();
    requests.current.set(slot,controller);
    try {
      const image = await previewableImage(file,controller.signal,normalize);
      if (!controller.signal.aborted) onReady(image,slot);
    } catch {
      if (!controller.signal.aborted) onError(file.size > maxGenerationBytes
        ? "Choose an image up to 20 MB." : "Could not prepare this image. Try again or export it as JPG or PNG.");
    }
  };
}
