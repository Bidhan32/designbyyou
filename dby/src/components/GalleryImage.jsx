import { useEffect, useRef, useState } from "react";
import { gallerySource, privatePath } from "./galleryHelpers";

function PrivateImage({ src, alt, onError, ...props }) {
  const target = useRef(null);
  const [url, setUrl] = useState();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl, observer;
    async function load() {
      observer?.disconnect();
      try {
        const blob = await gallerySource(src, controller.signal);
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    if (typeof IntersectionObserver === "undefined") load();
    else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) load();
      }, { rootMargin: "240px" });
      observer.observe(target.current);
    }
    return () => {
      observer?.disconnect();
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);
  return <img ref={target} src={url} alt={failed ? "Image unavailable" : alt} onError={onError} {...props} />;
}

export default function GalleryImage({ src, alt, ...props }) {
  return privatePath(src)
    ? <PrivateImage key={src} src={src} alt={alt} {...props} />
    : <img src={src} alt={alt} {...props} />;
}
