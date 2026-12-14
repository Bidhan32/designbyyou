import usePrivateImage from "./usePrivateImage";

// Loads an authenticated image as a blob so private photos never need public URLs.
// With `fold`, it renders the same picture as two stacked halves (a flap and a front)
// so CSS can fold the garment over its hanger and unfold it again. One download, one blob URL.
export default function PrivateImage({ path, fallback, alt, fold }) {
  const url = usePrivateImage(path,fallback);
  if (!url) return null;
  if (!fold) return <img src={url} alt={alt} draggable={false} />;
  return <>
    <span className="fold-piece fold-flap" aria-hidden="true"><img src={url} alt="" draggable={false} /></span>
    <span className="fold-piece fold-front"><img src={url} alt={alt} draggable={false} /></span>
  </>;
}