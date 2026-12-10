import { useEffect, useRef, useState } from "react";
import { Upload } from "lucide-react";

export default function BookingReferenceInput({ file, onChange, disabled }) {
  const preview = useRef(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!file || !preview.current) return;
    const url = URL.createObjectURL(file);
    preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return <fieldset disabled={disabled} className="mt-4 space-y-2 text-sm">
    <legend className="font-semibold">Reference image (optional)</legend>
    <p className="text-muted">Share a photo with your designer. JPG, PNG or WebP, up to 20 MB.</p>
    <label className={`inline-flex min-h-11 items-center gap-2 rounded-md bg-action px-5 py-2.5 font-semibold text-white transition focus-within:ring-4 focus-within:ring-action ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:opacity-90"}`}>
      <Upload size={17} aria-hidden="true" />
      {file ? "Change image" : "Upload reference image"}
      <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp"
        onChange={event => {
          const selected = event.target.files[0];
          event.target.value = "";
          if (!selected) return;
          if (selected.size > 20 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
            setError("Choose a JPG, PNG or WebP image up to 20 MB.");
            return;
          }
          setError("");
          onChange(selected);
        }} />
    </label>
    {error && <p role="alert" className="text-action">{error}</p>}
    {file && <div className="flex items-center gap-3">
      <img ref={preview} className="h-20 w-20 rounded object-contain" alt="Selected booking reference" />
      <button type="button" className="underline" onClick={() => { onChange(null); setError(""); }}>Remove image</button>
    </div>}
  </fieldset>;
}
