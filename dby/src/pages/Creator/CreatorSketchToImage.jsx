import { scheduleStatus } from "../../components/statusTimer";
import {WorkspaceTip} from "../../components/GuideTip";
import useTrialPrompt from "../../components/useTrialPrompt";
import { ImagePicker } from "./MyImages";
import SaveImage from "../../components/SaveImage";
import { RunwayAdd, SketchCompare } from "./SketchReview";
import DesignWorkspace from "./DesignWorkspace";
import ExpandResult from "../../components/ExpandResult";
import useToolPanels from "./useToolPanels";
import SavedToolResults from "./SavedToolResults";
import { previewableImage } from "../../components/generationImage";
import { useToolHandoff } from "../../components/toolHandoff";
import ToolBookingAction from "../../components/ToolBookingAction";
import CreatorCreditBalance from "../../components/CreatorCreditBalance";
"use strict";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, CheckCircle2, Clock3, Download, ExternalLink, History,
  ImageIcon, Loader2, RefreshCw, Sparkles, UploadCloud,
  WandSparkles, X,
} from "lucide-react";
import API from "../../api/axios";

const ENDPOINT = "/creators/ai/sketch-to-image";
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const ACTIVE = new Set(["submitting", "processing", "saving"]);

const FABRICS = [
  ["as-drawn", "As drawn"], ["cotton", "Cotton"], ["satin", "Satin"],
  ["silk", "Silk"], ["denim", "Denim"], ["linen", "Linen"],
  ["wool", "Wool"], ["leather", "Leather"], ["chiffon", "Chiffon"],
];

function isActive(job) { return Boolean(job && ACTIVE.has(job.status)); }
function errorText(err, fallback) { return err?.response?.data?.message || err?.message || fallback; }
function validImageUrl(url) {
  if (typeof url !== "string") return "";
  try { const parsed = new URL(url); return parsed.protocol === "https:" ? parsed.toString() : ""; }
  catch { return ""; }
}
function outputUrl(job) {
  return job?.status === "completed" ? validImageUrl(job?.result_urls?.[0]) : "";
}
function niceDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
function statusLabel(status) {
  return ({ submitting: "Submitting sketch", processing: "Rendering garment",
    saving: "Saving to your library", completed: "Completed", failed: "Failed" })[status] || "Ready";
}
function filename(job, ext = "png") {
  const id = String(job?.id || "fashion").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 8);
  return `designbyyou-sketch-render-${id}.${ext}`;
}
function attachmentUrl(raw, job) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "res.cloudinary.com" || url.pathname.includes("/s--")) return null;
    const mark = "/image/upload/";
    const pos = url.pathname.indexOf(mark);
    if (pos === -1) return null;
    const before = url.pathname.slice(0, pos + mark.length);
    const rest = url.pathname.slice(pos + mark.length);
    if (!rest) return null;
    url.pathname = `${before}fl_attachment:${filename(job).replace(/\.png$/, "")}/${rest}`;
    return url.toString();
  } catch { return null; }
}

function SketchTile({ file, index, disabled, remove }) {
  const image = useRef(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <div className="relative w-20 shrink-0 rounded-md border border-line p-1 sm:w-auto">
    <img ref={image} className="h-20 w-full object-contain" alt={file.name} />
    <button type="button" disabled={disabled} aria-label={"Remove sketch " + (index + 1)} onClick={remove}
      className="absolute right-0 top-0 rounded-full bg-surface p-2"><X size={16} /></button>
    <p className="flex items-center justify-center gap-1 text-xs"><CheckCircle2 size={12} />{index + 1} Ready</p>
  </div>;
}

export default function CreatorSketchToImage() {
  const [sketches, setSketches] = useState([]);
  const [remaining, setRemaining] = useState([]);
  const [uploadLabel,setUploadLabel] = useState("");
  const [preparing, setPreparing] = useState(false);
  const pending = useRef(null);
  const sketch = sketches.length > 0;
  const trialPrompt = useTrialPrompt("sketch-to-image");
  const [instruction, setInstruction] = useState(trialPrompt);
  const [fabric, setFabric] = useState("as-drawn");
  const [generating, setGenerating] = useState(false);
  const [job, setJob] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloadingId, setDownloadingId] = useState(null);
  const fileInputRef = useRef(null);
  const requestKey = useRef(null);

  useEffect(() => () => pending.current?.abort(), []);

  const refreshHistory = useCallback(async () => {
    const response = await API.get(`${ENDPOINT}/history`);
    const rows = Array.isArray(response.data?.data) ? response.data.data : [];
    setHistory(rows);
    setHistoryError("");
    return rows;
  }, []);

  useEffect(() => {
    let mounted = true;
    API.get(`${ENDPOINT}/history`).then((response) => {
      if (!mounted) return;
      const rows = Array.isArray(response.data?.data) ? response.data.data : [];
      setHistory(rows);
      setJob(rows.find(isActive) || null);
    }).catch((err) => {
      if (mounted) setHistoryError(errorText(err, "Could not load generation history."));
    }).finally(() => { if (mounted) setHistoryLoading(false); });
    return () => { mounted = false; };
  }, []);

  const activeJob = history.find(isActive) || (isActive(job) ? job : null);
  const panels = useToolPanels();
  const activeJobId = activeJob?.id || null;
  const busy = Boolean(preparing || generating || activeJobId);
  const retry = job?.retry;
  const sending = useRef(false);

  useEffect(() => {
    if (!activeJobId) return undefined;
    let alive = true;
    const statusRequest = new AbortController();
    let cancelStatus;
    const check = async () => {
      try {
        const response = await API.get(`${ENDPOINT}/${encodeURIComponent(activeJobId)}`, { signal: statusRequest.signal });
        const current = response.data?.data;
        if (!alive || !current) return;
        setHistory((previous) => previous.some((row) => row.id === current.id)
          ? previous.map((row) => row.id === current.id ? current : row)
          : [current, ...previous]);
        setJob((previous) => previous?.id === current.id ? current : previous);
        setPollError("");
        if (current.status === "completed" || (current.status === "failed" && !current.retry)) setSketches([]);
        if (current.status === "completed" || current.status === "failed") {
          await refreshHistory().catch(() => {});
          return;
        }
      } catch (err) {
        if (alive) setPollError(errorText(err, "Status temporarily unavailable. Retrying..."));
      }
      if (alive) cancelStatus = scheduleStatus(check, 3500);
    };
    cancelStatus = scheduleStatus(check, 1500);
    return () => { alive = false; cancelStatus?.(); statusRequest.abort(); };
  }, [activeJobId, refreshHistory]);


  async function addFiles(files) {
    if (busy || pending.current || !files.length) return;
    if (retry && files.length + sketches.length > retry.count) { setError("Reattach only the original sketches."); return; }
    if (files.length + sketches.length > 5) {
      setError("Choose up to five sketches in total. Remove a sketch to make room.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setRemaining([]);
    setPreparing(true);
    setError("");
    let count=0;
    try {
      for (const source of files) {
        const file = await previewableImage(source, controller.signal);
        if (!ACCEPTED.includes(file.type) || file.size < 20 || file.size > MAX_FILE_BYTES) throw new Error();
        if (controller.signal.aborted) return;
        count++;
        setSketches(previous => [...previous, file]);
        if (!retry) setJob(null);
        requestKey.current = null;
      }
    } catch {
      if (!controller.signal.aborted) {
        setRemaining(files.slice(count));
        setError("Could not prepare sketch " + (sketches.length + count + 1) + ". Retry or choose another image.");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setPreparing(false);
    }
  }

  function clearAndCreateNew() {
    if (busy) return;
    setRemaining([]);
    setSketches([]);
    setJob(null);
    setInstruction("");
    setFabric("as-drawn");
    setError("");
    setPollError("");
    setDownloadError("");
    requestKey.current = null;
    if (fileInputRef.current) { fileInputRef.current.value = ""; fileInputRef.current.focus(); }
    // Historical jobs and stored images remain untouched.
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || pending.current || sending.current || remaining.length) return;
    if (retry && sketches.length !== retry.count) return setError("Reattach all original sketches in selection order.");
    if (!sketch) { setError("Upload a sketch before generating."); return; }
    if (instruction.trim().length > 500) { setError("Instructions must be 500 characters or fewer."); return; }
    if (!crypto.randomUUID && !requestKey.current && !retry) return setError("Open the app over HTTPS to generate securely.");
    sending.current = true;
    setUploadLabel("Uploading sketches...");
    setGenerating(true);
    setError(""); setPollError(""); setDownloadError("");
    if (retry) requestKey.current = job.request_key;
    if (!requestKey.current) requestKey.current = crypto.randomUUID();
    const body = new FormData();
    for (const file of sketches) body.append("sketch", file);
    body.append("instruction", instruction.trim());
    body.append("fabric", fabric);
    body.append("request_key", requestKey.current);
    if (retry) body.append("retry_attempt", String(retry.attempt));
    try {
      // Axios sets the multipart boundary for FormData.
      let created;
      try {
        const response = await API.post(ENDPOINT, body, { timeout: 150000,
          onUploadProgress: ({loaded,total}) => {
            if (total && sending.current) setUploadLabel(loaded >= total
              ? "Starting generation..." : "Uploading sketches " + Math.floor(loaded*100/total) + "%");
          },
        });
        created = response.data?.data;
      } catch (error) {
        if (error.response && error.response.status < 500) throw error;
        // Recover a job already accepted even if the upload response was lost.
        const rows = await refreshHistory().catch(() => []);
        created = rows.find(row => row.request_key === requestKey.current);
        if (!created) throw new Error("Submission could not be confirmed. Retry without changing the sketches to check the same request.");
      }
      if (!created?.id) throw new Error("Generation response was incomplete.");
      setJob(created);
      setHistory((previous) => [created, ...previous.filter((row) => row.id !== created.id)]);
      if (created.status === "completed" || (created.status === "failed" && !created.retry)) setSketches([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      requestKey.current = null;
      await refreshHistory().catch(() => {});
    } catch (err) {
      setError(err?.response?.status === 413
        ? "The sketch upload was too large. Your selection is still here. Try a smaller copy of the largest image."
        : errorText(err, "Could not start sketch generation."));
      if (err?.response?.data?.code === "SKETCH_SUBMISSION_FAILED") requestKey.current = null;
    } finally { sending.current = false; setGenerating(false); }
  }

  async function downloadImage(selected) {
    const url = outputUrl(selected);
    if (!url) { setDownloadError("No downloadable result is available."); return; }
    setDownloadError(""); setDownloadingId(selected.id);
    try {
      const cloudinary = attachmentUrl(url, selected);
      if (cloudinary) {
        const a = document.createElement("a");
        a.href = cloudinary; a.download = filename(selected); a.rel = "noopener noreferrer";
        document.body.appendChild(a); a.click(); a.remove();
        return;
      }
      const response = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error("Could not retrieve image.");
      const contentType = (response.headers.get("content-type") || "").split(";")[0].trim();
      const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" })[contentType];
      if (!ext) throw new Error("Unexpected file format.");
      const blob = await response.blob();
      if (!blob.size || blob.size > 25 * 1024 * 1024) throw new Error("Image is empty or too large.");
      const objectUrl = URL.createObjectURL(blob);
      try {
        const a = document.createElement("a");
        a.href = objectUrl; a.download = filename(selected, ext);
        document.body.appendChild(a); a.click(); a.remove();
      } finally { setTimeout(() => URL.revokeObjectURL(objectUrl), 1000); }
    } catch (err) {
      setDownloadError("Download was blocked. Open the full image to save it from your browser. " + (err?.message || ""));
    } finally { setDownloadingId(null); }
  }

  const [pick,setPick] = useState(null);
  const pieces = outputUrl(job) && Array.isArray(job.pieces) ? job.pieces : [];
  const index = pick?.jobId === job?.id ? pick?.index : -1;
  const individual = validImageUrl(pieces[index]);
  const original = validImageUrl(individual ? job.originals?.[index] : job?.source_url);
  const output = individual || outputUrl(job);

  useToolHandoff(file => addFiles([file]), !busy && !historyLoading);

  return (
    <main className="min-h-screen bg-canvas px-2 py-3 sm:py-8 text-ink dark:bg-surface sm:px-8">
      <div className="mx-auto max-w-6xl">
        <Link to="/creator/tools" className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-action">
          <ArrowLeft size={16} /> Back to tools
        </Link>
        <header className="mt-3 sm:mt-7 flex items-start gap-4">
          <div className="hidden rounded-md bg-subtle p-3 text-action sm:block"><WandSparkles size={27} /></div>
          <div>
            <p className="hidden text-[10px] font-bold uppercase tracking-normal text-action sm:block">Creator tools</p>
            <h1 className="mt-1 font-sans text-2xl tracking-tight sm:text-4xl">AI Sketch to Image</h1>
            <CreatorCreditBalance refreshKey={[generating,job?.status].join()} costLabel="10 credits per finished picture" />
            <p className="mt-2 max-w-2xl text-sm leading-5 text-muted sm:leading-6">
              Choose up to five sketches. Each is rendered individually and placed in one picture in selection order.
            </p>
          </div>
        </header>
        <SavedToolResults>{close => (
        <section className="mt-3" aria-label="Saved sketch generations">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-sans text-2xl"><History size={20} className="text-action" /> Recent Sketch Renders</h2>
            <button type="button" disabled={historyLoading} onClick={async () => { setHistoryLoading(true); try { await refreshHistory(); } catch (err) { setHistoryError(errorText(err, "Unable to refresh.")); } finally { setHistoryLoading(false); } }} className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw size={14} className={historyLoading ? "animate-spin" : ""} /> Refresh</button>
          </div>
          {historyError && <p role="alert" className="mt-3 text-sm text-action">{historyError}</p>}
          {historyLoading && !history.length ? <p className="mt-4 text-sm text-muted">Loading history...</p> :
            !history.length ? <p className="mt-4 rounded-md border border-dashed p-4 text-center text-sm text-muted dark:border-line">No sketch generations yet.</p> :
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {history.map((item) => {
                  const url = outputUrl(item);
                  const source = validImageUrl(item.source_url);
                  const selected = item.id === job?.id;
                  return <article key={item.id} className={`overflow-hidden rounded-md border bg-surface ${selected ? "border-line" : "border-line"}`}>
                    <button type="button" aria-pressed={selected} className="block w-full text-left" disabled={busy} onClick={() => { close(); setJob(item); panels.openSaved(); requestKey.current = null; if (item.retry) { setFabric(item.fabric); setInstruction(item.instruction || ""); } setSketches([]); if (fileInputRef.current) fileInputRef.current.value = ""; setDownloadError(""); }}>
                      {url || source ? <img src={url || source} alt="Previously rendered sketch" loading="lazy" className="aspect-[3/4] w-full object-cover" /> : <div className="flex aspect-[3/4] items-center justify-center bg-subtle text-xs text-muted dark:bg-surface">{isActive(item) ? <Loader2 size={20} className="animate-spin" /> : statusLabel(item.status)}</div>}
                      <div className="p-3"><p className="line-clamp-2 min-h-8 text-xs">{item.instruction || "Realistic garment from sketch"}</p><p className="mt-2 text-[11px] text-muted">{statusLabel(item.status)} · {niceDate(item.created_at)}</p></div>
                    </button>
                    {url && <div className="border-t border-line p-3"><button type="button" disabled={downloadingId === item.id} onClick={() => downloadImage(item)} className="flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-subtle text-xs font-bold text-action hover:bg-subtle disabled:opacity-50"><Download size={14} /> Download</button></div>}
                  </article>;
                })}
              </div>}
        </section>
        )}</SavedToolResults>
        {job && <button type="button" onClick={panels.showResult}
          className="mt-2 min-h-11 w-full rounded-md border border-line bg-surface px-3 text-sm font-semibold text-action lg:hidden">
          {activeJobId ? "View generation progress" : job.status === "failed" ? "View generation details" : "View result"} &darr;
        </button>}
        <div className="generation-panels mt-3 grid min-w-0 grid-cols-1 items-start gap-3 sm:mt-8 sm:gap-6 lg:grid-cols-2">
          <form ref={panels.inputs} tabIndex={-1} aria-label="Sketch to image settings" onSubmit={submit} className="min-w-0 rounded-md border border-line bg-surface p-3 sm:p-4">
            <div className="flex items-center gap-2"><Sparkles size={18} className="text-action" /><h2 className="font-serif text-xl">Sketch rendering settings</h2></div>
            <label htmlFor="sketch-upload" className="mt-3 block text-xs sm:mt-6 font-bold uppercase tracking-wider">Fashion sketches ({sketches.length}/5)</label>
            <label htmlFor="sketch-upload" className="mt-2 flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-line bg-subtle px-2 py-2 text-center sm:px-4 sm:py-6 transition hover:bg-subtle">
              <UploadCloud size={28} className="text-action" />
              <span className="mt-2 text-sm font-semibold">{preparing ? "Preparing sketches..." : sketches.length === 5 ? "All five sketches selected" : sketch ? "Add sketches" : "Choose sketches"}</span>
              <span className="mt-1 text-xs text-muted">Large images are optimized automatically</span>
            </label>
            <ImagePicker disabled={busy||remaining.length>0||sketches.length===5} choose={file=>addFiles([file])}/>
            <input id="sketch-upload" ref={fileInputRef} type="file" accept="image/*,.heic,.heif,.tif,.tiff,.avif,.bmp" multiple disabled={busy || remaining.length>0 || sketches.length === 5}
              onChange={event => { const files = Array.from(event.target.files); event.target.value = ""; addFiles(files); }} className="sr-only" />
            {sketch && <div className="mt-3 flex gap-2 overflow-x-auto pb-1 sm:grid sm:grid-cols-5">
              {sketches.map((file, index) => <SketchTile key={index} file={file} index={index} disabled={busy || remaining.length>0}
                remove={() => { setSketches(previous => previous.filter((_, i) => i !== index)); requestKey.current = null; setError(""); }} />)}
            </div>}
            <div className="mt-5">
              <div>
                <label htmlFor="sketch-fabric" className="block text-xs font-bold uppercase tracking-wider">Fabric appearance</label>
                <select id="sketch-fabric" disabled={busy || Boolean(retry)} value={fabric} onChange={(event) => { setFabric(event.target.value); requestKey.current = null; }} className="mt-2 w-full rounded-md border border-line bg-surface p-3 text-sm">
                  {FABRICS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
            </div>
            <label htmlFor="sketch-instruction" className="mt-3 block text-xs sm:mt-5 font-bold uppercase tracking-wider">Additional instructions (optional)</label>
            <textarea id="sketch-instruction" disabled={busy || Boolean(retry)} rows={4} maxLength={500} value={instruction}
              onChange={(event) => { setInstruction(event.target.value); requestKey.current = null; }}
              placeholder="Preserve the waist pleats, use a burgundy color, and keep the asymmetrical neckline."
              className="mt-2 w-full resize-y rounded-md border border-line bg-canvas p-2 text-base max-sm:h-20 sm:p-4 sm:text-sm leading-6 outline-none focus:border-line dark:bg-surface" />
            <div className="mt-2 flex flex-wrap gap-1">
              {Object.entries({
                "Lace-up front":"Keep the crossed cord and eyelets down the center front. No button placket.",
                "Contrast panels":"Preserve the dark and light fabric panels as separate colors. Match each sleeve independently.",
                "Studded trim":"Reproduce the stud rows along the drawn bands with their exact spacing.",
                "Exact artwork":"Preserve the position, scale, orientation and spelling of every visible graphic."
              }).map(([label,note])=><button key={label} type="button" disabled={busy || Boolean(retry) || instruction.includes(note) || instruction.length+note.length+1>500}
                className="min-h-10 rounded-full border border-line px-3 text-xs disabled:opacity-50"
                onClick={()=>{setInstruction([instruction.trim(),note].filter(Boolean).join(" "));requestKey.current=null;}}>+ {label}</button>)}
            </div>
            <p className="mt-1 text-right text-xs text-muted">{instruction.length} / 500</p>
            <p className="mt-3 text-xs leading-5 text-muted">Fabric and instructions apply to every sketch. AI rendering may change fine details.</p>
            {error && <div role="alert" className="mt-4 rounded-md border border-line bg-canvas p-3 text-sm text-action dark:bg-subtle">{error}</div>}
            {error && <WorkspaceTip id="tools/sketch-to-image">Check your sketch references and fabric settings.</WorkspaceTip>}
            {remaining.length>0 && <div className="flex flex-wrap gap-3 text-sm">
              <button type="button" className="min-h-11 font-semibold underline" disabled={busy} onClick={()=>addFiles(remaining)}>Retry from sketch {sketches.length+1}</button>
              <button type="button" className="min-h-11 underline" disabled={busy} onClick={()=>{setRemaining([]);setError("");}}>Discard remaining selection</button>
            </div>}
            {retry && <p role="status" className="mt-3 text-sm">
              Retry sketches {retry.missing.join(", ")}. Successful renders will be reused.
              {sketches.length !== retry.count && " Select all " + retry.count + " originals in the same order to verify the set."}
            </p>}
            <button type="submit" disabled={busy || remaining.length>0 || !sketch || Boolean(retry && sketches.length !== retry.count)} className="tool-action mt-3 sm:mt-6 flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-subtle px-5 text-sm font-bold text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <WandSparkles size={18} />}
              {preparing ? "Preparing sketches..." : generating ? uploadLabel : activeJobId ? "Rendering in progress" : retry ? "Retry failed sketches" : sketches.length > 1 ? "Render " + sketches.length + " designs in one picture" : "Render Realistic Garment"}
            </button>
          </form>
          <section ref={panels.result} tabIndex={-1} aria-label="Sketch conversion result" className="rounded-md border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl">Your Result</h2>
              <button type="button" onClick={panels.showInputs}
                className="min-h-11 rounded-md px-2 text-sm font-semibold text-action lg:hidden">
                &uarr; Back to settings
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {(job || sketch) && <button type="button" onClick={clearAndCreateNew} disabled={busy}
                  className="inline-flex min-h-9 items-center gap-2 rounded-md border border-line bg-subtle px-3 text-xs font-semibold text-action hover:bg-subtle disabled:opacity-50">
                  <RefreshCw size={14} /> Clear &amp; Create New
                </button>}
                {job && <span className="inline-flex items-center gap-1 rounded-md bg-subtle px-3 py-1.5 text-xs text-muted">
                  {job.status === "completed" ? <CheckCircle2 size={14} className="text-action" /> : job.status === "failed" ? <X size={14} className="text-action" /> : <Clock3 size={14} />}
                  {statusLabel(job.status)}
                </span>}
              </div>
            </div>
            <div className="mt-4 space-y-4">
              {pieces.length>0 && <div>
                <p className="mb-2 text-sm font-semibold">Choose a garment for Runway or other tools</p>
                <div className="grid grid-cols-3 gap-2 pb-2 sm:flex sm:flex-wrap">
                  {["",...pieces].map((url,i)=><button key={i} type="button" aria-pressed={i===0 ? !individual : index===i-1}
                    onClick={()=>setPick({jobId:job.id,index:i-1})} className="min-w-0 sm:w-16 shrink-0 rounded-md border border-line p-1 text-xs aria-pressed:border-action aria-pressed:bg-subtle">
                    <img src={url || outputUrl(job)} alt="" className="mb-1 h-16 w-full object-contain"/>{i ? "Look "+i : "All"}
                  </button>)}
                </div>
              </div>}
              {original && output && (individual || !pieces.length) && <SketchCompare key={output} original={original} output={output}/>}
              {original && !individual && <details>
                <summary className="cursor-pointer text-sm text-muted">View uploaded sketches</summary>
                <img src={original} alt="Original sketches" className="mt-2 max-h-52 w-full object-contain" />
              </details>}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Realistic render</p>
                <div className="relative flex min-h-56 items-center justify-center overflow-hidden rounded-md bg-subtle dark:bg-surface">
                  <ExpandResult src={output} alt="rendered designs" />
                  {output ? <img src={output} alt="Rendered garment designs" className="max-h-[70vh] w-full object-contain" />
                    : isActive(job) ? <div className="px-2 text-center text-muted"><Loader2 size={26} className="mx-auto animate-spin text-action" /><p className="mt-3 text-xs">{statusLabel(job.status)}...</p></div>
                    : job?.status === "failed" ? <p className="p-3 text-center text-xs text-action">{job.error_message || "Rendering failed."}</p>
                    : <ImageIcon size={32} className="text-muted" />}
                </div>
              </div>
            </div>
            {job?.created_at && <p className="mt-3 text-xs text-muted">{niceDate(job.created_at)} · {job.fabric} · {job.generation_mode}</p>}
            {output && (!pieces.length || individual) && <DesignWorkspace key={"workspace-"+output}
              designId={"sketch-"+job.id+"-"+index} front={output} sketch={original} fabric={job.fabric}/>}
            {output && (!pieces.length || individual) && <RunwayAdd key={"runway-"+output} src={output}/>}
            {output&&<SaveImage key={job.id} tool="Sketch to Image" generatedAt={job.created_at} src={output}
              label={individual?"Garment "+(index+1):pieces.length?"Combined image":"Result"}
              all={pieces.length?[{src:outputUrl(job),label:"Combined image"},...pieces.map((url,i)=>({src:validImageUrl(url),label:"Garment "+(i+1)}))]:[]}/>}
            <ToolBookingAction key={"tools-"+output} tool="Sketch to Image" src={output} />
            {output && <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => downloadImage(individual ? {...job,result_urls:[individual]} : job)} disabled={downloadingId === job.id}
                className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-subtle px-4 text-sm font-bold text-ink hover:bg-subtle disabled:opacity-60">
                {downloadingId === job.id ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} Download Image
              </button>
              <a href={output} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-line px-4 text-sm font-semibold"><ExternalLink size={16} /> View Full Image</a>
            </div>}
            {downloadError && <p role="alert" className="mt-3 text-xs text-action">{downloadError}</p>}
            {pollError && activeJobId && <p role="status" className="mt-3 text-xs text-action">{pollError}</p>}
            <p className="mt-4 text-xs leading-5 text-muted">Source sketches and results are saved to your history and never automatically published to Showcase. Anyone with a direct Cloudinary link may be able to view the image.</p>
          </section>
        </div>

      </div>
    </main>
  );
}
