import GalleryImage from "../../components/GalleryImage";
import {EditUpload} from "../../components/DesignGalleryImages";
import DesignCategoryEditor from "./DesignCategoryEditor";
import useDesignDiscovery from "./useDesignDiscovery";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Star } from "lucide-react";
import ToolBookingAction from "../../components/ToolBookingAction";
import DeleteProjectButton from "./DeleteProjectButton";
import API from "../../api/axios";

function imageUrl(path) {
  const origin = new URL(API.defaults.baseURL, window.location.origin).origin;
  return new URL(path, origin).href;
}

function UploadCard({ design, role, published, onDeleted, onCover, discovery, onCategory }) {
  const images = design.images || [];
  const cover = design.preview_url || design.watermarked_preview_url || images[0]?.image_url;
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState("");
  async function changeCover(image) {
    if (saving || image.image_url === cover) return;
    setSaving(image.id);
    setError("");
    try {
      const base = role === "designer" ? "/designer/my-inventory" : "/creators/studio/assets";
      const { data } = await API.patch(`${base}/${design.id}/cover`, { image_id: image.id });
      if (!data?.preview_url || data.image_id !== image.id) throw new Error();
      onCover(data.preview_url);
    } catch (err) {
      setError(err.response?.data?.message || "Could not save the cover. Please try again.");
    } finally {
      setSaving(null);
    }
  }
  return (
    <article className="overflow-hidden rounded-md border border-line bg-surface">
      {cover && <GalleryImage src={imageUrl(cover)} alt={design.title || "Uploaded design"} loading="lazy" className="aspect-video w-full bg-subtle object-contain" />}
      <div className="p-4">
        <p className="text-xs text-muted">{published ? (design.source_type === "fashion_editor" ? "Fashion Editor" : "Uploaded design") : design.is_public ? "Public" : "Private"}</p>
        <h2 className="mt-1 break-words font-semibold">{design.title || "Untitled design"}</h2>
        {design.category?.name && <p className="mt-1 text-sm text-muted">{design.category.name}</p>}
        {!published && <DesignCategoryEditor role={role} design={design} discovery={discovery} onSaved={onCategory} />}
        {role === "creator" && cover && <ToolBookingAction key={cover} tool="Uploaded design" src={imageUrl(cover)} />}
        {design.description && <p className="mt-2 break-words text-sm">{design.description}</p>}
        {!published && images.length > 1 && <details className="mt-3">
          <summary className="cursor-pointer py-2 text-sm font-semibold">Gallery ({images.length})</summary>
          <p className="mb-3 text-xs text-muted" aria-live="polite">
            Image {images.findIndex(image => image.image_url === cover) + 1 || 1} is the Showcase cover.
            {!design.is_public && " This design stays private."}
          </p>
          {error && <p className="mb-2 text-sm text-red-500" role="alert">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            {images.map((image, index) => {
              const selected = image.image_url === cover;
              return <button key={image.id} type="button" aria-pressed={selected}
                aria-label={selected ? `Image ${index + 1} is the Showcase cover` : `Set image ${index + 1} as Showcase cover`}
                disabled={!!saving || selected} onClick={() => changeCover(image)}
                className={`overflow-hidden rounded-lg border text-xs font-medium ${selected ? "border-action text-action" : "border-line hover:border-action"}`}>
                <GalleryImage src={imageUrl(image.image_url)} alt="" loading="lazy" className="aspect-square w-full bg-subtle object-contain" />
                <span className="flex min-h-11 items-center justify-center gap-1 px-1">
                  <Star size={15} className="shrink-0" fill={selected ? "currentColor" : "none"} />
                  {selected ? "Current cover" : saving === image.id ? "Saving…" : "Set as cover"}
                </span>
              </button>;
            })}
          </div>
        </details>}
        {design.is_public && design.is_published && design.slug && <Link to={`/${role}/showcase/${encodeURIComponent(design.slug)}`} className="mt-3 inline-block text-sm underline">View in Showcase</Link>}
        {role==="designer" && cover && design.source_type!=="fashion_editor" &&
        <EditUpload cover={imageUrl(cover)} images={images.map(img=>({url:imageUrl(img.image_url),label:img.image_label || "Image"}))}/>}
      {published && design.source_type === "fashion_editor" && design.editor_project_id &&
          <Link to={`/designer/fashion-editor/${encodeURIComponent(design.editor_project_id)}`} className="flex min-h-11 items-center text-sm underline">Open in Fashion Editor</Link>}
        {role === "creator" && <DeleteProjectButton upload item={design} preview={cover && imageUrl(cover)} onDeleted={onDeleted} />}
      </div>
    </article>
  );
}

const PAGE_SIZE = 12;

export default function UploadedDesigns({ role = "creator", published = false }) {
  const discovery = useDesignDiscovery(!published);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [failed, setFailed] = useState(false);
  const designer = role === "designer";
  const collection = published ? "published" : "uploads";

  useEffect(() => {
    const controller = new AbortController();
    API.get(designer ? "/designer/my-inventory" : "/creators/studio/assets", {
      signal: controller.signal,
      params: designer ? { collection, page, limit: PAGE_SIZE } : { source: "upload", visibility: "all", page, limit: PAGE_SIZE },
    }).then(({ data }) => {
      if (!Array.isArray(data?.data)) throw new Error("Invalid upload list");
      if (controller.signal.aborted) return;
      // An older API may still return the full portfolio during a rolling deployment.
      if (designer && !data.pagination) {
        const rows = data.data.filter(item => published
          ? item.is_public && item.is_published
          : (item.source_type || "upload") === "upload" && !item.editor_project_id);
        const end = page * PAGE_SIZE;
        setResult({ data: rows.slice(end - PAGE_SIZE, end), pagination: { has_more: rows.length > end } });
      } else {
        setResult(data);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [designer, collection, published, page, attempt]);

  const designs = result?.data;
  const hasMore = result?.pagination?.has_more;

  function changePage(next) {
    setResult(null);
    setPage(next);
  }

  return (
    <main className="mx-auto max-w-6xl p-4 text-ink">
      <Link to={`/${role}/projects`} className="text-sm text-muted underline underline-offset-4">Back to My Projects</Link>
      <header className="my-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{published ? "Published designs" : "Uploaded designs"}</h1>
        {!published && <Link to={`/${role}/upload`} className="rounded-md border border-line px-4 py-2 text-sm font-semibold">Upload Your Creation</Link>}
      </header>
      {failed ? <div role="alert">Your designs could not be loaded. <button className="underline" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>Try again</button></div>
        : !result ? <p role="status">Loading your uploads…</p>
        : designs.length ? <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{designs.map(design => <UploadCard key={design.id} design={design} role={role} published={published}
        discovery={discovery} onCategory={category => setResult(current => current && ({
          ...current, data: current.data.map(item => item.id === design.id
            ? { ...item, category, category_id: category.id } : item),
        }))}
          onCover={url => setResult(current => current && ({
            ...current, data: current.data.map(item => item.id === design.id
              ? { ...item, preview_url: url, watermarked_preview_url: url } : item),
          }))}
          onDeleted={() => {
          setResult(null);
          if (page > 1 && designs.length === 1) setPage(page - 1);
          setAttempt(value => value + 1);
        }} />)}</div>
        : <p className="text-muted">{published ? "Designs you publish to Showcase will appear here." : "No uploaded designs on this page."}</p>}
      {result && (page > 1 || hasMore) && (
        <nav aria-label="Design pages" className="mt-6 flex items-center gap-4 text-sm">
          <button disabled={page === 1} onClick={() => changePage(page - 1)} className="underline disabled:opacity-40">Previous</button>
          <span>Page {page}</span>
          <button disabled={!hasMore} onClick={() => changePage(page + 1)} className="underline disabled:opacity-40">Next</button>
        </nav>
      )}
    </main>
  );
}
