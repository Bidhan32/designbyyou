import { backgroundRemovalPricing } from "./backgroundRemovalPricing";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { destinations, prepareHandoff, prepareModelHandoff, toolPath } from "./toolHandoff";

export default function ToolHandoffAction({ options, renderSave, owner, aiOnly = false, currentTool, destinationSources = {}, destinationModels = {}, blockedDestinations = [] }) {
  const navigate = useNavigate();
  const [view, setView] = useState("");
  const [destination, setDestination] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = options.find(option => option.label === view) || options[0];
  async function openTarget(target) {
    if (blockedDestinations.includes(target)) return;
    setBusy(true);
    setError("");
    try {
      const id = target === "image-to-3d" && destinationModels[target]
        ? prepareModelHandoff(destinationModels[target], owner)
        : await prepareHandoff(destinationSources[target] || selected.src, owner, target);
      navigate(toolPath(target), { state: { handoff: id } });
    } catch {
      setError("Could not open this image. Download it and upload it in the next tool.");
    } finally { setBusy(false); }
  }
  const open = () => openTarget(destination);
  const quickTools = [["fashion-editor", "Fashion Editor"], ["sketch-to-image", "Sketch to Image"], ["virtual-try-on", "Virtual Try-On"], ["image-to-3d", "Image to 3D"]].filter(([key, label]) => label !== currentTool && !blockedDestinations.includes(key));
  return <div className="space-y-2">
    {currentTool && <div className="flex flex-wrap items-center gap-2" aria-label="Continue with your result">
      {options.length > 1 && <select aria-label="Result to use" className="bg-surface p-2" value={selected.label} onChange={e => setView(e.target.value)}>{options.map(v => <option key={v.label}>{v.label}</option>)}</select>}
      {quickTools.map(([key, label]) => <button key={key} type="button" disabled={busy} onClick={() => openTarget(key)} className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-sm font-semibold hover:bg-subtle disabled:opacity-50">{busy ? "Preparing…" : label}</button>)}
    </div>}
    {selected && renderSave?.(selected)}
    {error && <p role="alert">{error}</p>}
    <details className="rounded-md border border-line p-3">
    <summary className="cursor-pointer font-semibold">{aiOnly ? "Open in AI Tools" : "Use in another tool"}</summary>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {options.length > 1 && <select aria-label="Result to use" className="bg-surface p-2" value={selected.label} onChange={e => setView(e.target.value)}>
        {options.map(v => <option key={v.label}>{v.label}</option>)}
      </select>}
      <select aria-label="Destination tool" className="bg-surface p-2" value={destination} onChange={e => setDestination(e.target.value)}>
        <option value="">Choose a tool</option>
        {Object.entries(destinations).filter(([key]) => !blockedDestinations.includes(key) && (!aiOnly || toolPath(key).startsWith("/creator/tools/"))).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <button type="button" className="rounded-md border border-line px-3 py-2" disabled={busy || !destination} onClick={open}>{busy ? "Preparing image…" : "Open tool"}</button>
    </div>
    {destination === "background-remover" && <p role="status" className="mt-2 text-sm text-muted">{backgroundRemovalPricing}</p>}
    </details>
  </div>;
}
