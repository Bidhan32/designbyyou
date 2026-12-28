import { useId, useState } from "react";
import { ChevronDown, History } from "lucide-react";

export default function SavedToolResults({ children }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  const trigger = useId();
  function close() {
    setOpen(false);
    document.getElementById(trigger)?.focus();
  }
  return <div className="mt-4">
    <button type="button" id={trigger} aria-expanded={open} aria-controls={panel}
      onClick={() => setOpen(!open)}
      className="inline-flex min-h-11 items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold hover:bg-subtle">
      <History size={16} /> Saved results
      <ChevronDown size={14} className={open ? "rotate-180" : ""} />
    </button>
    <div id={panel} hidden={!open} className="max-h-[52dvh] overflow-y-auto overscroll-contain px-1 pb-2">
      {open && children(close)}
    </div>
  </div>;
}
