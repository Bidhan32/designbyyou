import { useConfirmation } from "../../../components/ConfirmationProvider";
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DEFAULT_GARMENT_TEXT_STYLE } from "./GarmentTextArtwork";
import { getPatternLayers } from "./GarmentPatternLayers";
import { createGarmentArtworkClipboard, getGarmentMirrorPartner } from "./GarmentArtworkTransfer";
import { summarizeGarmentArtwork } from "./GarmentArtworkCleanup";
import GarmentTextControls, { GarmentTextStyleFields } from "./GarmentTextControls";
import GarmentPatternControls from "./GarmentPatternControls";
import PanelFabric from "./PanelFabric";
import {fabricName} from "../brushes/fabricMaterial.js";
export default function ClothingMultiRegionColourPanel({
  fabricOwner, uploads,
  getClothingGroupLabel, getClothingRegionView, CLOTHING_VIEW_LABELS,
  templateId = "", garmentObjectId = "", regions = [], disabled = false,
  onApply = null, onApplyArtwork = null, onTransferArtwork = null,
  onEditText = null, onEditPattern = null, onManageArtwork = null, artwork = {}, artworkLayers = {},
}) {
  const confirmAction = useConfirmation();
  const [selectedIds, setSelectedIds] = useState([]);
  const [artworkType, setArtworkType] = useState("image");
  const [artworkText, setArtworkText] = useState("DesignByYou");
  const [artworkTextColour, setArtworkTextColour] = useState("#111111");
  const [newTextStyle, setNewTextStyle] = useState(DEFAULT_GARMENT_TEXT_STYLE);
  const [editingTextRegion, setEditingTextRegion] = useState("");
  const [editingPatternRegion, setEditingPatternRegion] = useState("");
  const [editingPatternId, setEditingPatternId] = useState("");
  const [patternBusy, setPatternBusy] = useState(false);
  const [editingTextId, setEditingTextId] = useState("");
  const [applyingArtwork, setApplyingArtwork] = useState(false);
  const batchInputRef = useRef(null);
  const [paintColour, setPaintColour] = useState("#111111");
  const [transferSource, setTransferSource] = useState("");
  const [transferLayer, setTransferLayer] = useState("all");
  const [artworkClipboard, setArtworkClipboard] = useState(null);
  const [transferBusy, setTransferBusy] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupRegion, setCleanupRegion] = useState("");
  const [cleanupLayerId, setCleanupLayerId] = useState("");

  // A newly selected garment starts without stale selections from the previous garment.
  useEffect(() => {
    setSelectedIds([]);
    setPaintColour("#111111");
    setTransferSource("");
    setTransferLayer("all");
    setArtworkClipboard(null);
    setCleanupRegion("");
    setCleanupLayerId("");
  }, [templateId, garmentObjectId]);

  const validRegionIds = useMemo(
    () => new Set(regions.map((region) => region.id)), [regions],
  );
  const selected = selectedIds.filter((id) => validRegionIds.has(id));
  const selectedSet = new Set(selected);
  const groups = useMemo(() => {
    const byGroup = new Map();
    regions.forEach((region) => {
      const group = String(region.group || "other");
      if (!byGroup.has(group)) byGroup.set(group, []);
      byGroup.get(group).push(region.id);
    });
    return [...byGroup.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([id, ids]) => ({ id, ids, label: getClothingGroupLabel(id) }));
  }, [regions, getClothingGroupLabel]);

  const choose = (ids) => setSelectedIds(
    [...new Set(ids)].filter((id) => validRegionIds.has(id)),
  );
  const toggle = (id) => {
    if (!validRegionIds.has(id)) return;
    setSelectedIds((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id]);
  };
  const doBatchArtwork = async (kind, payload) => {
    if (applyingArtwork || disabled || !selected.length || typeof onApplyArtwork !== "function") return;
    setApplyingArtwork(true);
    try { await onApplyArtwork(selected, kind, payload); }
    finally { setApplyingArtwork(false); }
  };
  const handleBatchFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await doBatchArtwork(artworkType, file);
  };
  const resolvedSource = validRegionIds.has(transferSource) ? transferSource : (regions[0]?.id || "");
  const sourceRawStack = artworkLayers[resolvedSource];
  const currentSourceStack = sourceRawStack && typeof sourceRawStack === "object"
    ? sourceRawStack : null;
  const availableSourceLayers = [
    ...getPatternLayers(currentSourceStack).map((item, i) => ({ id: item.id, name: fabricName(item.fabric)||`Fabric pattern ${i + 1}` })),
    ...(currentSourceStack?.logos || []).map((item, i) => ({ id: item.id, name: `Logo ${i + 1}` })),
    ...(currentSourceStack?.texts || []).map((item, i) => ({ id: item.id, name: `Text ${i + 1}${item.text ? `: ${item.text}` : ""}` })),
  ].filter((item) => item.id);
  const editRegion = validRegionIds.has(editingTextRegion) ? editingTextRegion : (regions[0]?.id || "");
  const editableTexts = (artworkLayers?.[editRegion]?.texts || []).filter((item) =>
    item && typeof item.text === "string" && item.text.trim());
  const currentText = editableTexts.find((item) => item.id === editingTextId) || editableTexts[0] || null;
  const saveExisting2DText = async (changes) => {
    if (!currentText || disabled || applyingArtwork || transferBusy ||
        typeof onEditText !== "function") return false;
    return onEditText(editRegion, currentText.id, changes);
  };
  const patternRegion = validRegionIds.has(editingPatternRegion) ? editingPatternRegion : (regions[0]?.id || "");
  const editablePatterns = getPatternLayers(artworkLayers?.[patternRegion]);
  const savedPattern = editablePatterns.find((item) => item.id === editingPatternId) || editablePatterns.at(-1) ||
    (artwork?.[patternRegion]?.type === "pattern" ? { id: "legacy-pattern", ...artwork[patternRegion] } : null);
  const patternTargets = selected.filter((id) => id !== patternRegion);
  const saveExisting2DPattern = async (settings) => {
    if (!savedPattern || disabled || applyingArtwork || transferBusy || patternBusy ||
        typeof onEditPattern !== "function") return false;
    setPatternBusy(true);
    try { return await onEditPattern(patternRegion, savedPattern.id, settings); }
    finally { setPatternBusy(false); }
  };
  const syncPattern2D = async () => {
    if (disabled || patternBusy || transferBusy || applyingArtwork ||
        !savedPattern || !patternTargets.length || !onTransferArtwork) return false;
    const sourceStack = artworkLayers[patternRegion] || {
      pattern: savedPattern, logos: [], texts: [],
    };
    const clipboard = createGarmentArtworkClipboard({
      templateId, garmentObjectId, sourceRegionId: patternRegion,
      stack: sourceStack, layerId: savedPattern.id,
    });
    if (!clipboard) return false;
    setPatternBusy(true);
    try { return await onTransferArtwork({clipboard, targetRegionIds: patternTargets,
      operation: "paste", mirrorX: false}); }
    finally { setPatternBusy(false); }
  };
  const canCopySource = Boolean(currentSourceStack?.pattern || currentSourceStack?.logos?.length ||
    currentSourceStack?.texts?.length || artwork[resolvedSource]?.source);
  const targetIds = selected.filter((id) => id !== artworkClipboard?.sourceRegionId);
  const mirrorPartner = getGarmentMirrorPartner(
    artworkClipboard?.sourceRegionId || resolvedSource, regions.map((r) => r.id));

  // Phase 3.5: on-screen summaries only. A saved empty stack suppresses legacy artwork.
  const cleanupRegionId = validRegionIds.has(cleanupRegion) ? cleanupRegion : (regions[0]?.id || "");
  const cleanupHasStack = Object.prototype.hasOwnProperty.call(artworkLayers || {}, cleanupRegionId);
  const cleanupSourceSummary = summarizeGarmentArtwork(artworkLayers?.[cleanupRegionId],
    cleanupHasStack ? null : artwork?.[cleanupRegionId]);
  const cleanupLayer = cleanupSourceSummary.layers.find((item) => item.id === cleanupLayerId)
    || cleanupSourceSummary.layers[0] || null;
  const selectionSummary = selected.reduce((sum, id) => {
    const saved = Object.prototype.hasOwnProperty.call(artworkLayers || {}, id);
    const current = summarizeGarmentArtwork(artworkLayers?.[id], saved ? null : artwork?.[id]);
    return { pattern: sum.pattern + current.pattern, logos: sum.logos + current.logos,
      texts: sum.texts + current.texts, total: sum.total + current.total };
  }, { pattern: 0, logos: 0, texts: 0, total: 0 });
  const allArtworkCount = regions.reduce((total, region) => {
    const saved = Object.prototype.hasOwnProperty.call(artworkLayers || {}, region.id);
    return total + summarizeGarmentArtwork(artworkLayers?.[region.id],
      saved ? null : artwork?.[region.id]).total;
  }, 0);
  const canManageArtwork = !disabled && !applyingArtwork && !transferBusy && !patternBusy &&
    !cleanupBusy && typeof onManageArtwork === "function";
  const runCleanup = async (operation, ids = selected, layerId = "") => {
    if (!canManageArtwork || !ids.length) return false;
    if (operation === "remove-layer" && !layerId) return false;
    const label = operation === "clear-patterns" ? "all fabric patterns"
      : operation === "clear-logos" ? "all logos" : operation === "clear-text" ? "all text layers"
      : operation === "remove-layer" ? "the selected artwork layer" : "all artwork";
    if (!(await confirmAction({ title:"Remove artwork?", label:"Remove artwork", description:`Remove ${label} from ${ids.length} garment region(s)? Garment colors stay unchanged. Undo is available.` }))) return false;
    setCleanupBusy(true);
    try {
      const saved = await onManageArtwork({ operation, regionIds: ids, layerId });
      if (saved) setCleanupLayerId("");
      return saved;
    } catch (error) {
      console.error("Unable to manage 2D garment artwork:", error);
      return false;
    } finally { setCleanupBusy(false); }
  };

  const copyRegionArtwork = async () => {
    if (disabled || transferBusy || !canCopySource || !resolvedSource) return;
    setTransferBusy(true);
    try {
      const { normalizeRegionArtworkStack } = await import("./Garment3DTextures");
      const hasStack = Object.prototype.hasOwnProperty.call(artworkLayers, resolvedSource);
      const sourceStack = normalizeRegionArtworkStack(artworkLayers[resolvedSource],
        hasStack ? null : artwork[resolvedSource]);
      const clipboard = createGarmentArtworkClipboard({
        templateId, garmentObjectId, sourceRegionId: resolvedSource,
        stack: sourceStack, layerId: transferLayer,
      });
      if (clipboard) setArtworkClipboard(clipboard);
    } finally { setTransferBusy(false); }
  };
  const transferArtwork = async (operation, mirrorX) => {
    if (disabled || applyingArtwork || transferBusy || !artworkClipboard || !targetIds.length ||
        typeof onTransferArtwork !== "function") return;
    if (operation === "sync" && !(await confirmAction({ title:"Replace artwork?", label:"Replace artwork", description:`Replace ALL artwork on ${targetIds.length} selected target region(s)? You can Undo this.` }))) return;
    setTransferBusy(true);
    try { await onTransferArtwork({ clipboard: artworkClipboard, targetRegionIds: targetIds, operation, mirrorX }); }
    finally { setTransferBusy(false); }
  };

  const hexValid = /^#[0-9a-f]{6}$/i.test(paintColour);
  const presets = [
    "#ffffff", "#111111", "#475569", "#ef4444", "#f97316", "#eab308",
    "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#a16207",
  ];

  return (
    <details open className="mt-4 rounded-md border border-line bg-subtle p-3">
      <summary className="cursor-pointer text-xs font-semibold text-action">
        Multi-region color editor <span className="text-[10px] font-normal text-muted">({selected.length} selected)</span>
      </summary>
      <p className="mb-3 mt-2 text-[10px] leading-relaxed text-muted">
        Select any combination of parts, then apply one color. One Apply action equals one Undo step.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Quick 2D garment selections">
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose(regions.map((r) => r.id))}>All</button>
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose(regions.filter((r) => getClothingRegionView(r) === "front").map((r) => r.id))}>Front</button>
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose(regions.filter((r) => getClothingRegionView(r) === "back").map((r) => r.id))}>Back</button>
        <button type="button" className="rounded-md border border-line bg-subtle px-2 py-1.5 text-[10px] text-ink" onClick={() => choose([])}>Clear selection</button>
        {groups.map((group) => (
          <button key={group.id} type="button" className="rounded-md border border-line bg-surface px-2 py-1.5 text-[10px] text-muted hover:bg-subtle"
            onClick={() => choose(group.ids)}>{group.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-1.5" role="group" aria-label="Select 2D clothing regions">
        {regions.map((region) => (
          <label key={region.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-[10px] ${selectedSet.has(region.id) ? "border-line bg-subtle text-ink" : "border-line bg-surface text-muted"}`}>
            <input type="checkbox" checked={selectedSet.has(region.id)} onChange={() => toggle(region.id)}
              aria-label={`Select ${region.label}`} className="shrink-0 accent-action" />
            <span className="min-w-0 flex-1 truncate">{region.label}</span>
            <span className="text-[11px] text-muted">{CLOTHING_VIEW_LABELS[getClothingRegionView(region)] || "Other"}</span>
          </label>
        ))}
      </div>
      <div className="mt-3 border-t border-line pt-3">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Apply color to selected parts</p>
        <div className="mb-3 grid grid-cols-6 gap-1.5">
          {presets.map((swatch) => (
            <button key={swatch} type="button" title={swatch} aria-label={`Select ${swatch}`}
              aria-pressed={paintColour.toLowerCase() === swatch}
              onClick={() => setPaintColour(swatch)}
              className={`h-7 rounded-md border-2 ${paintColour.toLowerCase() === swatch ? "border-line ring-1 ring-action" : "border-line"}`}
              style={{ backgroundColor: swatch }}/>
          ))}
        </div>
        <div className="mb-3 flex items-center gap-2">
          <input type="color" aria-label="Choose custom 2D garment color" value={hexValid ? paintColour : "#111111"}
            onChange={(event) => setPaintColour(event.target.value)} className="h-9 w-11 shrink-0 cursor-pointer rounded border border-line bg-surface"/>
          <input type="text" aria-label="2D garment color hex" maxLength={7} value={paintColour}
            onChange={(event) => setPaintColour(event.target.value)}
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1.5 font-mono text-xs text-ink"/>
        </div>
        <button type="button" disabled={disabled || !selected.length || !hexValid || typeof onApply !== "function"}
          onClick={() => onApply(selected, paintColour)}
          className="min-h-9 w-full rounded-md border border-line bg-action px-3 py-2 text-xs font-semibold text-on-action hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action">
          Apply to {selected.length} region{selected.length === 1 ? "" : "s"}
        </button>
        {disabled && <p className="mt-2 text-[10px] text-action">Unlock the garment and its layer to edit colors.</p>}
      </div>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Apply artwork to selected regions</summary>
          <p className="text-[10px] text-muted">Add a separate editable logo, text, or pattern layer to each selected garment part. Existing artwork stays intact. One Apply = one Undo.</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Batch 2D artwork type">
          {[{ id: "image", label: "Logo" }, { id: "pattern", label: "Pattern" }, { id: "text", label: "Text" }].map(({id, label}) =>
            <button type="button" key={id} aria-pressed={artworkType === id}
              onClick={() => setArtworkType(id)}
              className={`rounded-md border px-2.5 py-1.5 text-xs ${artworkType === id ? "border-line bg-action text-on-action" : "border-line bg-surface text-muted"}`}>{label}</button>)}
        </div>
        {artworkType==="pattern"&&onApplyArtwork&&<PanelFabric uploads={uploads} owner={fabricOwner} regions={selected}
          disabled={disabled||applyingArtwork||transferBusy||patternBusy||cleanupBusy} setBusy={setApplyingArtwork} onApply={onApplyArtwork}/>}
        {artworkType === "text" ? <>
          <input aria-label="2D batch garment text" className="w-full rounded-md border border-line bg-surface px-2 py-2 text-xs text-ink" maxLength={60} value={artworkText} onChange={(event) => setArtworkText(event.target.value)} />
          <label className="flex items-center gap-2 text-[10px] text-muted">Text color
            <input type="color" value={artworkTextColour} onChange={(event) => setArtworkTextColour(event.target.value)} className="h-8 w-10 rounded" />
          </label>
          <GarmentTextStyleFields value={{ ...newTextStyle, color: artworkTextColour }}
            onChange={(value) => { setNewTextStyle(value); setArtworkTextColour(value.color); }}
            disabled={disabled || applyingArtwork}/>
          <button type="button" disabled={disabled || applyingArtwork || !selected.length || !artworkText.trim() || !onApplyArtwork}
            className="min-h-9 w-full rounded-md border border-line bg-action px-2 py-2 text-xs font-semibold text-on-action disabled:opacity-40"
            onClick={() => void doBatchArtwork("text", {text: artworkText,
              color: artworkTextColour, textStyle: { ...newTextStyle, color: artworkTextColour }})}>
            {applyingArtwork ? "Applying…" : `Add text to ${selected.length} regions`}
          </button>
        </> : <>
          <input ref={batchInputRef} type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(event) => void handleBatchFile(event)} />
          <button type="button" disabled={disabled || applyingArtwork || !selected.length || !onApplyArtwork}
            className="min-h-9 w-full rounded-md border border-line bg-action px-2 py-2 text-xs font-semibold text-on-action disabled:opacity-40"
            onClick={() => batchInputRef.current?.click()}>
            {applyingArtwork ? "Applying…" : `Upload ${artworkType === "pattern" ? "pattern" : "logo"} to ${selected.length} regions`}
          </button>
        </>}
        <p className="text-[10px] text-muted">New artwork remains editable per region in 3D Studio. Existing single-region 2D artwork controls are unchanged.</p>
      </details>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Existing text layers</summary>
        <p className="text-[10px] text-muted">Choose a region and one of its saved text layers. Update its content or typography without affecting other layers.</p>
        <label className="block space-y-1 text-[10px] text-muted">Region
          <select className="w-full rounded-md border border-line bg-surface p-2 text-xs" value={editRegion}
            onChange={(event) => { setEditingTextRegion(event.target.value); setEditingTextId(""); }}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        {editableTexts.length ? <>
          <label className="block space-y-1 text-[10px] text-muted">Text layer
            <select className="w-full rounded-md border border-line bg-surface p-2 text-xs"
              value={currentText?.id || ""} onChange={(event) => setEditingTextId(event.target.value)}>
              {editableTexts.map((item) => <option key={item.id} value={item.id}>{item.text}</option>)}
            </select>
          </label>
          {currentText && <GarmentTextControls key={`${editRegion}:${currentText.id}`}
            entry={currentText} disabled={disabled || applyingArtwork || transferBusy}
            onSave={saveExisting2DText}/>}
        </> : <p className="rounded-md border border-line bg-surface p-2 text-[10px] text-muted">No editable text on this region. Add text using the artwork controls above first.</p>}
      </details>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Fabric Pattern Studio</summary>
        <p className="text-[10px] text-muted">Edit the pattern in one region or copy its saved repeat design to your selected panels above. Text and logos are retained.</p>
        <label className="block space-y-1 text-[10px] text-muted">Pattern source region
          <select className="w-full rounded-md border border-line bg-surface p-2 text-xs" value={patternRegion}
            onChange={(event) => setEditingPatternRegion(event.target.value)}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        {editablePatterns.length > 1 && <label className="block space-y-1 text-[10px] text-muted">Pattern layer
          <select value={savedPattern?.id || ""} onChange={(event) => setEditingPatternId(event.target.value)} className="w-full rounded border border-line bg-surface p-2 text-ink">
            {editablePatterns.map((item, i) => <option key={item.id} value={item.id}>{fabricName(item.fabric)||'Pattern'} {i + 1}</option>)}
          </select></label>}
        {savedPattern ? <GarmentPatternControls key={`${patternRegion}:${savedPattern.id}`}
          entry={savedPattern} disabled={disabled || applyingArtwork || transferBusy || patternBusy}
          onSave={saveExisting2DPattern} onSync={syncPattern2D}
          syncTargets={patternTargets.length}/>
          : <p className="rounded border border-line bg-surface p-2 text-[10px] text-muted">This region has no fabric pattern yet. Upload one using the multi-region artwork tools above.</p>}
      </details>
      <details className="mt-4 space-y-2 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Copy / Mirror / Sync artwork</summary>
        <p className="text-[10px] text-muted">Choose the source region and layer, copy it, then use the region checkboxes above to select destinations. Paste appends; Sync replaces every destination's full artwork stack.</p>
        <label className="block space-y-1 text-[10px] text-muted">Copy from region
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={resolvedSource}
            onChange={(event) => { setTransferSource(event.target.value); setTransferLayer("all"); }}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-[10px] text-muted">Artwork to copy
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={availableSourceLayers.some((item) => item.id === transferLayer) ? transferLayer : "all"}
            onChange={(event) => setTransferLayer(event.target.value)}>
            <option value="all">All artwork in source region</option>
            {availableSourceLayers.map((layer) => <option key={layer.id} value={layer.id}>{layer.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={disabled || transferBusy || !canCopySource}
          onClick={() => void copyRegionArtwork()}
          className="w-full rounded border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink disabled:opacity-40">Copy artwork</button>
        {artworkClipboard && <p className="text-[10px] text-action">Copied: {artworkClipboard.label} from {artworkClipboard.sourceRegionId}. {targetIds.length} destination(s) selected.</p>}
        {mirrorPartner && <button type="button" className="w-full rounded border border-line bg-surface px-2 py-2 text-xs text-ink"
          onClick={() => choose([mirrorPartner])}>Select opposite left/right region ({regions.find((r) => r.id === mirrorPartner)?.label})</button>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={disabled || transferBusy || !targetIds.length || !artworkClipboard || !onTransferArtwork} onClick={() => void transferArtwork("paste", false)}
            className="rounded border border-line bg-action px-2 py-2 text-xs text-on-action disabled:opacity-40">Paste to selected</button>
          <button type="button" disabled={disabled || transferBusy || !targetIds.length || !artworkClipboard || !onTransferArtwork} onClick={() => void transferArtwork("paste", true)}
            className="rounded border border-line bg-action px-2 py-2 text-xs text-on-action disabled:opacity-40">Mirror placement</button>
          <button type="button" disabled={disabled || transferBusy || !targetIds.length || artworkClipboard?.scope !== "region" || !onTransferArtwork} onClick={() => void transferArtwork("sync", false)}
            className="col-span-2 rounded border border-line bg-subtle px-2 py-2 text-xs text-action disabled:opacity-40">Sync now (replace target artwork)</button>
        </div>
        <p className="text-[10px] text-muted">Mirroring reverses horizontal position and rotation, not logo pixels or readable text. Sync is a one-time copy, not a permanent link. The source region is never overwritten.</p>
      </details>
      <details className="mt-4 space-y-3 border-t border-line pt-3">
        <summary className="cursor-pointer text-xs font-semibold text-ink">Manage &amp; clear artwork</summary>
        <p className="text-[10px] text-muted">Delete logos, text, or patterns in the selected regions above. Artwork resets never change garment colors; each confirmed change is one Undo step.</p>
        <p className="text-[10px] text-muted">Selected: {selected.length} region(s) · {selectionSummary.logos} logos · {selectionSummary.texts} text · {selectionSummary.pattern} patterns</p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ["clear-logos", "Clear logos", selectionSummary.logos],
            ["clear-text", "Clear text", selectionSummary.texts],
            ["clear-patterns", "Clear patterns", selectionSummary.pattern],
            ["clear-all", "Clear selected regions", selectionSummary.total],
          ].map(([operation, label, count]) =>
            <button key={operation} type="button" disabled={!canManageArtwork || !selected.length || !count}
              className="rounded border border-line bg-subtle px-2 py-2 text-xs text-action disabled:opacity-40"
              onClick={() => void runCleanup(operation)}>{label}</button>)}
        </div>
        <label className="block space-y-1 text-[10px] text-muted">Region for individual layer removal
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={cleanupRegionId}
            onChange={(event) => { setCleanupRegion(event.target.value); setCleanupLayerId(""); }}>
            {regions.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-[10px] text-muted">Artwork layer
          <select className="w-full rounded border border-line bg-surface p-2 text-xs" value={cleanupLayer?.id || ""}
            disabled={!cleanupSourceSummary.total} onChange={(event) => setCleanupLayerId(event.target.value)}>
            {!cleanupSourceSummary.total && <option value="">No artwork on this region</option>}
            {cleanupSourceSummary.layers.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <button type="button" disabled={!canManageArtwork || !cleanupLayer}
          className="w-full rounded border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action disabled:opacity-40"
          onClick={() => void runCleanup("remove-layer", [cleanupRegionId], cleanupLayer?.id)}>
          Remove selected artwork layer
        </button>
        <button type="button" disabled={!canManageArtwork || !allArtworkCount}
          className="w-full rounded border border-line bg-subtle px-3 py-2 text-xs font-bold text-ink disabled:opacity-40"
          onClick={() => void runCleanup("reset-garment", regions.map((r) => r.id))}>
          Reset all garment artwork ({allArtworkCount} layer{allArtworkCount === 1 ? "" : "s"})
        </button>
        {!onManageArtwork && <p className="text-[10px] text-action">Install the updated FashionEditor artwork management bridge.</p>}
      </details>
    </details>
  );
}
