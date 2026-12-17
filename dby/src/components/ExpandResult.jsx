import { useRef } from "react";
import { Maximize2, X } from "lucide-react";

export default function ExpandResult({ src, alt }) {
  const dialog = useRef(null);
  if (!src) return null;
  return <>
    <button type="button" aria-label={"Expand " + alt} onClick={() => dialog.current.showModal()}
      className="absolute right-1 top-1 z-10 grid h-11 w-11 place-items-center rounded-md border border-line bg-surface text-ink shadow">
      <Maximize2 size={18} />
    </button>
    <dialog ref={dialog} aria-label={alt} className="m-auto h-dvh max-h-none w-full max-w-none bg-black p-0 text-white backdrop:bg-black"
      onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}>
      <img src={src} alt={alt} className="pointer-events-none h-full w-full object-contain" />
      <button type="button" aria-label="Close preview" onClick={() => dialog.current.close()}
        className="absolute right-3 top-[max(.75rem,env(safe-area-inset-top))] grid h-11 w-11 place-items-center rounded-full bg-black/80">
        <X size={22} />
      </button>
    </dialog>
  </>;
}
