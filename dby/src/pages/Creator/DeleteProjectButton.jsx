import { useState } from "react";
import { Trash2 } from "lucide-react";
import API from "../../api/axios";

export default function DeleteProjectButton({ item, upload = false, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function remove() {
    const effect = upload ? "This also removes it from Showcase." : "Any published Showcase copy stays available.";
    if (!window.confirm("Permanently delete " + (item.title || "this design") + "? " + effect)) return;
    setBusy(true);
    setError("");
    try {
      const path = upload ? "/creators/studio/assets/" : "/creators/editor-projects/";
      await API.delete(path + encodeURIComponent(item.id), { params: upload ? {} : { version: item.version } });
      onDeleted(item.id);
    } catch (err) {
      setError(err.response?.data?.message || "Could not delete this design. Try again.");
      setBusy(false);
    }
  }
  return <div className="mt-3 border-t border-line pt-2">
    <button type="button" disabled={busy} onClick={remove} aria-label={"Delete " + item.title}
      className="inline-flex min-h-10 items-center gap-2 text-sm text-red-700 hover:underline dark:text-red-300">
      <Trash2 size={16} aria-hidden="true" />{busy ? "Deleting..." : "Delete"}
    </button>
    {error && <p role="alert" className="text-sm">{error}</p>}
  </div>;
}
