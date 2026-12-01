import { useEffect, useState } from "react";
import API from "../../api/axios";

// Loads an authenticated image as a blob so private photos never need public URLs.
// With `fold`, it renders the same picture as two stacked halves (a flap and a front)
// so CSS can fold the garment over its hanger and unfold it again. One download, one blob URL.
export default function PrivateImage({ path, fallback, alt, fold }) {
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
  const url = source?.path === path ? source?.url : fallback;
  if (!url) return null;
  if (!fold) return <img src={url} alt={alt} draggable={false} />;
  return <>
    <span className="fold-piece fold-flap" aria-hidden="true"><img src={url} alt="" draggable={false} /></span>
    <span className="fold-piece fold-front"><img src={url} alt={alt} draggable={false} /></span>
  </>;
}