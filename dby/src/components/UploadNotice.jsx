import { useSyncExternalStore } from "react";
import { currentUploads, subscribeUploads } from "../api/uploadProgress.js";

export default function UploadNotice() {
  const upload = useSyncExternalStore(subscribeUploads, currentUploads);
  if (!upload) return null;
  return <div role="status" className="pointer-events-none fixed inset-x-0 top-3 z-[10000] mx-auto w-fit max-w-[92vw] rounded-xl border border-line bg-surface px-4 py-2 text-sm text-ink shadow-lg">
    {upload.count === 1 ? "Uploading image" : "Uploading images"}{upload.percent !== null && ` ${upload.percent}%`}
    <progress aria-label="Image upload" className="mt-1 block h-1.5 w-full" value={upload.percent ?? undefined} max={100} />
  </div>;
}
