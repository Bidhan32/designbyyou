import { useRef } from "react";
import API from "../api/axios";

export function privatePath(src) {
  if (!src || !String(src).includes("/designer/gallery-images/")) return null;
  const origin = new URL(API.defaults.baseURL, window.location.origin).origin;
  const url = new URL(src, origin);
  return url.origin === origin && /^\/api\/v1\/designer\/gallery-images\/[a-f0-9-]{36}(?:\.(?:webp|png|jpe?g|avif))?$/i.test(url.pathname)
    ? url.pathname.slice("/api/v1".length) : null;
}

// A bare image request cannot include the session's CSRF header.
export async function gallerySource(src, signal) {
  const path = privatePath(src);
  if (!path) return src;
  const { data } = await API.get(path, { responseType: "blob", signal });
  return data;
}

export function useGallerySwipe(change) {
  const start = useRef(null);
  return {
    onTouchStart({ touches }) {
      start.current = touches.length === 1 ? touches[0] : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd({ changedTouches, touches }) {
      const first = start.current;
      start.current = null;
      const last = changedTouches[0];
      if (!first || touches.length || !last || first.identifier !== last.identifier) return;
      const dx = last.clientX - first.clientX;
      if (Math.abs(dx) >= 45 && Math.abs(dx) > 1.3 * Math.abs(last.clientY - first.clientY)) {
        change(dx < 0 ? 1 : -1);
      }
    },
  };
}
