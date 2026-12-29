import { useEffect, useState } from "react";
import API from "../api/axios";
import { MeasurementSummary } from "../pages/Creator/MyMeasurements";
import BookingReferenceGallery from "./BookingReferenceGallery";
import OriginalComparison from "./OriginalComparison";
import PackReview from "./PackReview";

export default function BookingDesignAttachment({ bookingId, previewOnly=false }) {
  return <Attachment previewOnly={previewOnly} key={bookingId+":"+previewOnly} bookingId={bookingId} />;
}

function Attachment({ bookingId, previewOnly }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    API.get(`/p2p-bookings/${encodeURIComponent(bookingId)}/design-snapshot`, { params:previewOnly?{preview:"1"}:undefined, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setSnapshot(data.data); })
      .catch(cause => {
        if (!controller.signal.aborted && cause.response?.status !== 404) setError("The attached design could not be loaded.");
      });
    return () => controller.abort();
  }, [bookingId, attempt, previewOnly]);
  if (error) return <div role="alert" className="mt-5 text-sm">{error} <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }} className="underline">Try again</button></div>;
  if (!snapshot) return null;
  const preview = snapshot.snapshot_data?.bookingPreview;
  const safePreview = typeof preview === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(preview) ? preview : null;
  const design=safePreview ? [{src:safePreview,label:snapshot.design_title || "Attached Fashion Editor design"}] : [];
  const original=snapshot.snapshot_data?.bookingOriginal;
  const comparison=original?.designerId && Array.isArray(original.images) &&
    typeof original.title==="string" && typeof original.designerName==="string"
    ? <OriginalComparison original={original} preview={safePreview}/> : null;
  if(previewOnly)return <>
    {comparison}
    <BookingReferenceGallery compact images={[
      ...(comparison?[]:design),...(snapshot.tool_references || []).flatMap(ref=>ref.images || [])
    ]}/>
  </>;
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot.snapshot_data)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `booking-design-${bookingId}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <>{snapshot.measurements && <details className="body-card mt-5">
    <summary>Body measurements for this booking</summary>
    <p>These are body measurements, not finished garment dimensions. Changes to the creator's profile do not affect this copy.</p>
    <MeasurementSummary saved={snapshot.measurements}/>
  </details>}
  {snapshot.tool_references?.map((reference, index) => <section key={index} className="mt-5 rounded-md border border-line p-4">
    <h3 className="font-semibold">{reference.tool} reference</h3>
    {reference.pack && <PackReview bookingId={bookingId} original={reference}/>}
    <BookingReferenceGallery title="Design reference" images={reference.images.filter(image=>!reference.pack||image.label==="Uploaded reference")}/>
  </section>)}
  {snapshot.snapshot_data && <section className="mt-5 rounded-md border border-line p-4" aria-label="Attached design">
    <h3 className="font-semibold">Attached design</h3>
    <p className="mt-1 text-sm">{snapshot.design_title}</p>
    <p className="mt-1 text-xs text-muted">Version {snapshot.source_project_version}, saved when this booking was created. Visible only to you and the other participant.</p>
    {comparison ||
      <BookingReferenceGallery title="Saved preview" images={design}/> }
    <button type="button" onClick={download} className="mt-4 rounded-md border border-line px-4 py-2 text-sm font-semibold">Download design file</button>
    <p className="mt-2 text-xs text-muted">The file includes the saved layers and objects.</p>
  </section>}</>;
}
