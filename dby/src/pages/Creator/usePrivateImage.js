import { useEffect, useState } from "react";
import API from "../../api/axios";

// Keep each private blob scoped to its owner component and release it on change.
export default function usePrivateImage(path,fallback) {
  const [source, setSource] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let url;
    API.get(path, { responseType: "blob", signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(data);
      setSource({ path, url });
    }).catch(() => {});
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [path]);
  return source?.path === path ? source?.url : fallback;
}
