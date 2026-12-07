import { useEffect, useRef, useState } from "react";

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
    <label className="block">Share a photo with your designer. JPG, PNG or WebP, up to 20 MB.
      <input className="mt-2 block w-full" type="file" accept="image/jpeg,image/png,image/webp"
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
    {error && <p role="alert">{error}</p>}
    {file && <div className="flex items-center gap-3">
      <img ref={preview} className="h-20 w-20 rounded object-contain" alt="Selected booking reference" />
      <button type="button" className="underline" onClick={() => { onChange(null); setError(""); }}>Remove image</button>
    </div>}
  </fieldset>;
}
