import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import DesignerAccess from "./DesignerAccess";
import API from "../../api/axios";

export default function DesignerStudioProfile() {
  const { designerId } = useParams();
  return <Studio key={designerId} designerId={designerId} />;
}

function Studio({ designerId }) {
  const [studio, setStudio] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    API.get("/all/designers/" + encodeURIComponent(designerId), { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setStudio(data.data);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.response?.status === 404
          ? "This designer is unavailable." : "Could not load this portfolio.");
      });
    return () => controller.abort();
  }, [designerId, attempt]);

  const origin = new URL(API.defaults.baseURL, window.location.origin).origin;
  const media = url => url?.startsWith("/") ? origin + url : url;

  return <main className="mx-auto max-w-6xl space-y-8 p-4 text-ink sm:p-8">
    <Link className="text-sm underline underline-offset-4" to="/creator/directory">Back to designers</Link>
    {error ? <p role="alert">{error} <button className="underline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button></p>
      : studio?.id !== designerId ? <p role="status">Loading portfolio...</p> : <>
      <header className="flex flex-wrap items-center gap-5 border-b border-line py-8">
        {studio.profile_image_url && <img className="size-20 rounded-full object-cover" src={media(studio.profile_image_url)} alt="" />}
        <div className="min-w-0 flex-1 basis-64">
          <h1 className="break-words text-3xl font-semibold tracking-tight">{studio.studio_name}</h1>
          <p className="mt-2 text-sm text-muted">{studio.total_bookings} completed bookings · {studio.starting_price ? "From $" + studio.starting_price : "By quote"}</p>
          <p className="mt-3 max-w-prose whitespace-pre-line break-words">{studio.bio}</p>
          {studio.portfolio_url?.startsWith("https://") && <a href={studio.portfolio_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block underline">External portfolio</a>}
        </div>
        <DesignerAccess id={designerId} />
        <Link className="rounded-md bg-action px-5 py-3 font-semibold text-on-action" to={"/creator/bookings/new?designer_id=" + designerId + (studio.starting_price ? "&budget=" + studio.starting_price : "")}>Book this designer</Link>
      </header>
      <h2 className="text-2xl font-semibold">Recent designs</h2>
      {studio.designs?.length ? <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {studio.designs.map(design => <Link key={design.slug} to={"/creator/showcase/" + encodeURIComponent(design.slug)} className="group min-w-0">
          {design.watermarked_preview_url && <img src={media(design.watermarked_preview_url)} alt="" loading="lazy" className="aspect-[4/5] w-full rounded-md bg-subtle object-contain" />}
          <h3 className="mt-2 break-words font-medium group-hover:underline">{design.title}</h3>
        </Link>)}
      </div> : <p className="text-muted">This designer hasn’t published any work yet.</p>}
    </>}
  </main>;
}
