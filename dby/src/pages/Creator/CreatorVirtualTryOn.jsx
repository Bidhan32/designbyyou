import { scheduleStatus } from "../../components/statusTimer";
import {WorkspaceTip} from "../../components/GuideTip";
import { ImagePicker } from "./MyImages";
import ExpandResult from "../../components/ExpandResult";
import SavedToolResults from "./SavedToolResults";
import TryOnPhotoHint from "./TryOnPhotoHint";
import { tryOnCategory } from "./tryOnCategory";
import { useConfirmation } from "../../components/ConfirmationProvider";
import { useGenerationSelection } from "../../components/generationImage";
import { useToolHandoff } from "../../components/toolHandoff";
import ToolBookingAction from "../../components/ToolBookingAction";
import TryOnUsage from "./TryOnUsage";
import CreatorCreditBalance from "../../components/CreatorCreditBalance";
"use strict";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft, CheckCircle2, Clock3, Download, ExternalLink,
  ImagePlus, Loader2, RefreshCw, Shirt, Trash2, WandSparkles, X,
} from "lucide-react";
import API from "../../api/axios";

const ENDPOINT = "/creators/ai/virtual-try-on";
const ACTIVE = new Set(["submitting", "processing", "saving"]);
const OPTIONS = {
  category: [
    ["auto", "Automatic"], ["tops", "Tops"],
    ["bottoms", "Bottoms"], ["one-pieces", "Dresses / One-pieces"],
  ],
  mode: [
    ["performance", "Performance (fastest)"],
    ["balanced", "Balanced"],
    ["quality", "Quality (recommended)"],
  ],
  garmentPhotoType: [
    ["auto", "Automatic"], ["flat-lay", "Flat-lay / mannequin"],
    ["model", "Garment worn by a model"],
  ],
};

function getMessage(err, fallback) {
  return err?.response?.data?.message || err?.message || fallback;
}
function isActive(job) { return Boolean(job && ACTIVE.has(job.status)); }
function dateLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function UploadField({ id, label, help, file, preview, disabled, onChange, inputRef }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-xs font-bold uppercase tracking-wider">
        {label}
      </label>
      <label
        htmlFor={id}
        className={`flex ${preview ? "min-h-24 sm:min-h-28" : "min-h-24 sm:min-h-40"} cursor-pointer flex-col items-center justify-center overflow-hidden rounded-md border border-dashed border-line bg-subtle text-center transition hover:bg-subtle ${disabled ? "pointer-events-none opacity-60" : ""}`}
      >
        {preview ? (
          <img src={preview} alt={label} className="h-28 w-full object-contain" />
        ) : (
          <div className="px-2 py-3 sm:px-5 sm:py-8 text-muted">
            <ImagePlus className="mx-auto mb-3 text-action" size={32} />
            <p className="text-sm font-semibold">Choose an image</p>
            <p className="mt-2 text-xs">Large images are optimized automatically</p>
          </div>
        )}
      </label>
      <ImagePicker disabled={disabled} choose={onChange}/>
      <TryOnPhotoHint src={preview}/>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/*,.heic,.heif,.tif,.tiff,.avif,.bmp"
        className="sr-only"
        disabled={disabled}
        onChange={(event) => onChange(event.target.files?.[0] || null)}
      />
      <div className="mt-2 flex items-start justify-between gap-3 text-xs text-muted">
        <span>{help}</span>
        {file && <span className="max-w-28 truncate text-action">{file.name}</span>}
      </div>
    </div>
  );
}

export default function CreatorVirtualTryOn({ categoryHint, flatLay=false, initialGarment = null, initialGarmentModel = null, embedded = false, campaign = false, bookingUrl }) {
  const confirmAction = useConfirmation();
  const [person, setPerson] = useState(null);
  const [garment, setGarment] = useState(initialGarment);
  const [garmentModel, setGarmentModel] = useState(initialGarmentModel);
  const [original, setOriginal] = useState(null);
  const [split, setSplit] = useState(50);
  const [personUrl, setPersonUrl] = useState("");
  const [garmentUrl, setGarmentUrl] = useState("");
  const [submittedGarment, setSubmittedGarment] = useState(null);
  const [submittedGarmentUrl, setSubmittedGarmentUrl] = useState(null);
  const [category, setCategory] = useState(()=>tryOnCategory(categoryHint));
  const [mode, setMode] = useState("quality");
  const [garmentPhotoType, setGarmentPhotoType] = useState(flatLay?"flat-lay":"auto");
  const [generating, setGenerating] = useState(false);
  const [job, setJob] = useState(null);
  const [allowance,setAllowance]=useState(null);
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [progressError, setProgressError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const historyHeading = useRef(null);
  const submitting = useRef(false);
  const requestKey = useRef(null);
  const personInput = useRef(null);
  const garmentInput = useRef(null);

  useEffect(() => {
    if (!person) { setPersonUrl(""); return undefined; }
    const url = URL.createObjectURL(person);
    setPersonUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [person]);
  useEffect(() => {
    if (!garment) { setGarmentUrl(""); return undefined; }
    const url = URL.createObjectURL(garment);
    setGarmentUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [garment]);
  useEffect(() => {
    if (!submittedGarment?.file) { setSubmittedGarmentUrl(null); return undefined; }
    const url = URL.createObjectURL(submittedGarment.file);
    setSubmittedGarmentUrl({ id: submittedGarment.id, url });
    return () => URL.revokeObjectURL(url);
  }, [submittedGarment]);

  const refreshHistory = useCallback(async () => {
    const response = await API.get(`${ENDPOINT}/history`);
    const items = Array.isArray(response.data?.data) ? response.data.data : [];
    setAllowance(response.data?.allowance || null);
    setHistory(items);
    setHistoryError("");
    return items;
  }, []);

  useEffect(() => {
    let mounted = true;
    API.get(`${ENDPOINT}/history`).then((response) => {
      if (!mounted) return;
      const items = Array.isArray(response.data?.data) ? response.data.data : [];
      setAllowance(response.data?.allowance || null);
      setHistory(items);
      setJob(items.find(isActive) || null);
    }).catch((err) => {
      if (mounted) setHistoryError(getMessage(err, "Could not load history."));
    }).finally(() => {
      if (mounted) setHistoryLoading(false);
    });
    return () => { mounted = false; };
  }, [embedded]);

  const syncUsage = useCallback(() => { refreshHistory().catch(() => {}); }, [refreshHistory]);

  const activeJob = history.find(isActive) || (isActive(job) ? job : null);
  const activeJobId = activeJob?.id || null;
  const busy = Boolean(generating || activeJobId);

  useEffect(() => {
    if (!activeJobId) return undefined;
    let live = true;
    const statusRequest = new AbortController();
    let cancelStatus;
    const poll = async () => {
      try {
        const response = await API.get(`${ENDPOINT}/${encodeURIComponent(activeJobId)}`, { signal: statusRequest.signal });
        const latest = response.data?.data;
        if (!live || !latest) return;
        setHistory((old) => {
          const found = old.some((entry) => entry.id === latest.id);
          return found
            ? old.map((entry) => entry.id === latest.id ? latest : entry)
            : [latest, ...old];
        });
        setJob((old) => old?.id === latest.id ? latest : old);
        setProgressError("");
        if (!isActive(latest)) {
          try { await refreshHistory(); } catch { /* Existing status is enough. */ }
          return;
        }
      } catch (err) {
        if (live) setProgressError(getMessage(err, "Checking generation status failed; retrying..."));
      }
      if (live) cancelStatus = scheduleStatus(poll, 3500);
    };
    cancelStatus = scheduleStatus(poll, 1500);
    return () => { live = false; cancelStatus?.(); statusRequest.abort(); };
  }, [activeJobId, refreshHistory]);

  const acceptPrepared = (selected, kind) => {
    if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size < 1 || selected.size > 20 * 1024 * 1024) {
      setError("Choose a JPG, PNG or WebP image.");
      return;
    }
    kind === "person" ? setPerson(selected) : setGarment(selected);
    requestKey.current = null;
    setError("");
  };

  const [retryingSave, setRetryingSave] = useState(false);
  async function retrySave() {
    if (!job?.can_retry_save || retryingSave) return;
    setRetryingSave(true);
    setProgressError("");
    try {
      const response = await API.post(`${ENDPOINT}/${encodeURIComponent(job.id)}/retry-save`);
      const latest = response.data.data;
      setJob(latest);
      setHistory(old => old.map(entry => entry.id === latest.id ? latest : entry));
      if (latest.status === "failed") setProgressError("Saving is still unavailable. Check again later.");
    } catch (err) {
      setProgressError(getMessage(err, "Could not retrieve the existing result."));
    } finally { setRetryingSave(false); refreshHistory().catch(()=>{}); }
  }

  const submit = async (event) => {
    event.preventDefault();
    if (submitting.current || busy || isPreparingImage() || allowance?.remaining === 0) return;
    if (!person || !garment) return setError("Upload both a person photo and a garment photo.");
    setGenerating(true);
    setError(""); setProgressError("");
    if (!requestKey.current) requestKey.current = crypto.randomUUID();
    const form = new FormData();
    form.append("person_image", person);
    form.append("garment_image", garment);
    form.append("category", category);
    form.append("mode", mode);
    form.append("garment_photo_type", garmentPhotoType);
    form.append("request_key", requestKey.current);
    form.append("action", "try_on");
    submitting.current = true;
    try {
      let created;
      try {
        const response = await API.post(ENDPOINT, form, {timeout:90000});
        created = response.data?.data;
        if (!created?.id) throw new Error("Generation response was incomplete.");
      } catch (err) {
        if (err.response?.status < 500 || err.response?.data?.code === "TRYON_SUBMISSION_FAILED") throw err;
        // The server may have accepted the final available slot before the connection dropped.
        const rows = await refreshHistory().catch(() => []);
        created = rows.find(row => row.request_key === requestKey.current);
        if (!created) throw err;
      }
      setSubmittedGarment({ id: created.id, file: garment, model: garmentModel });
      requestKey.current = null;
      if (campaign) setOriginal({ id: created.id, person });
      setJob(created);
      setHistory((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      try { await refreshHistory(); } catch { /* Poll from returned job. */ }
    } catch (err) {
      setError(getMessage(err, "Could not start Virtual Try-On."));
      if(err.response?.data?.code==="DAILY_LIMIT_REACHED")refreshHistory().catch(()=>{});
      if (err?.response?.data?.code === "TRYON_SUBMISSION_FAILED") requestKey.current = null;
    } finally {
      submitting.current = false;
      setGenerating(false);
    }
  };

  const clearNew = () => {
    if (busy) return;
    setOriginal(null); setJob(null); setPerson(null); setGarment(campaign ? initialGarment : null);
    setGarmentModel(campaign ? initialGarmentModel : null);
    setSubmittedGarment(null);
    setCategory("auto"); setMode("quality"); setGarmentPhotoType("auto");
    setError(""); setProgressError("");
    requestKey.current = null;
    if (personInput.current) personInput.current.value = "";
    if (garmentInput.current) garmentInput.current.value = "";
  };

  const selectJob = async (entry) => {
    setJob(entry);
    setError("");
    if (entry.status === "completed") {
      try {
        // Regenerates short-lived Cloudinary viewing and download URLs.
        const response = await API.get(`${ENDPOINT}/${encodeURIComponent(entry.id)}`);
        setJob(response.data?.data || entry);
      } catch { /* Older signed URL may still be valid. */ }
    }
  };

  const openLink = async (entry, download) => {
    // Open placeholder synchronously to avoid pop-up blocking after await.
    const popup = window.open("", "_blank");
    try {
      const response = await API.get(`${ENDPOINT}/${encodeURIComponent(entry.id)}`);
      const latest = response.data?.data;
      const url = download ? latest?.download_url : latest?.image_url;
      if (!url) throw new Error("Result image is not available yet.");
      if (popup) popup.location.href = url;
      else window.location.assign(url);
    } catch (err) {
      popup?.close();
      setError(getMessage(err, "Could not open the saved image."));
    }
  };

  const deleteJob = async (entry) => {
    if (!entry || isActive(entry) || deletingId) return;
    setDeletingId(entry.id);
    try {
      await API.delete(`${ENDPOINT}/${encodeURIComponent(entry.id)}`);
      setHistory((old) => old.filter((item) => item.id !== entry.id));
      setJob(current => current?.id === entry.id ? null : current);
    } catch (err) {
      throw new Error(getMessage(err, "Could not delete this generation."));
    } finally {
      setDeletingId(null);
    }
  };

  const [prepareSelection, preparingImage, isPreparingImage] = useGenerationSelection(acceptPrepared,setError);
  const updateFile = (kind,file,model = null) => {
    if (kind === "garment") {setGarmentModel(model);setCategory("auto");setGarmentPhotoType(model?"flat-lay":"auto");}
    return prepareSelection(file,kind);
  };
  useToolHandoff((file, model) => updateFile("garment", file, model));

  return (
    <div className={campaign ? "showcase-fitting bg-canvas p-4 text-ink md:p-6" : "min-h-screen bg-canvas px-2 py-3 sm:py-8 text-ink dark:bg-surface sm:px-8"}>
      <div className="mx-auto max-w-6xl">
        {!embedded && <Link to="/creator/tools" className="inline-flex items-center gap-2 text-xs font-semibold text-muted hover:text-action">
          <ArrowLeft size={16} /> Back to tools
        </Link>}
        <header className="mt-3 sm:mt-7 flex items-start gap-4">
          <div className="rounded-md bg-subtle p-3 text-action"><Shirt size={27} /></div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-normal text-action">Creative tools</p>
            <h1 className="mt-1 font-sans text-2xl sm:text-4xl">{campaign ? "Your fitting room" : "AI Virtual Try-On"}</h1>
            <CreatorCreditBalance refreshKey={[generating,retryingSave,job?.status].join()} costLabel="10 credits per image" />
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
              {campaign && !initialGarment ? "Choose a garment and add your photo to start a private fitting." : embedded ? (initialGarment ? "Your garment is ready. Add a person photo to try it on." : "The design image could not be imported. Choose a garment photo below to continue.") : "Upload a person photo and a garment image to preview how the clothing may look when worn."}
              Results are AI visualizations, not an accurate prediction of physical fit.
            </p>
          </div>
        </header>
        {!campaign && <SavedToolResults>{close => (
        <section className="mt-3" aria-label="Virtual Try-On history">
          <div className="flex items-center justify-between gap-3">
            <h2 ref={historyHeading} tabIndex={-1} className="font-sans text-2xl">Recent Try-Ons</h2>
            <button type="button" onClick={async () => { setHistoryLoading(true); try { await refreshHistory(); } catch (err) { setHistoryError(getMessage(err, "Could not refresh history.")); } finally { setHistoryLoading(false); } }} disabled={historyLoading} className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-xs font-semibold disabled:opacity-50"><RefreshCw size={15} className={historyLoading ? "animate-spin" : ""} /> Refresh</button>
          </div>
          {historyError && <p role="alert" className="mt-3 text-sm text-action">{historyError}</p>}
          {historyLoading && history.length === 0 ? <p className="mt-4 text-sm text-muted">Loading...</p> : history.length === 0 ? <p className="mt-4 text-sm text-muted">No saved Virtual Try-On generations yet.</p> :
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {history.map((entry) => (
                <article key={entry.id} className={`overflow-hidden rounded-md border bg-surface ${job?.id === entry.id ? "border-line" : "border-line"}`}>
                  <button type="button" className="block w-full text-left" onClick={() => { close(); selectJob(entry); }}>
                    {entry.image_url ? <img src={entry.image_url} loading="lazy" alt="Saved Virtual Try-On" className="aspect-[3/4] w-full object-cover" /> : <div className="flex aspect-[3/4] items-center justify-center bg-subtle text-xs text-muted">{isActive(entry) ? "Generating..." : entry.status}</div>}
                    <div className="p-3"><p className="text-xs font-semibold capitalize">{entry.category} · {entry.mode}</p><p className="mt-1 text-xs text-muted">{dateLabel(entry.created_at)}</p></div>
                  </button>
                  {!isActive(entry) && <button type="button" aria-haspopup="dialog" onClick={async () => {
                    if (await confirmAction({ title:"Delete this try-on?", label:"Delete result", image:entry.image_url, detail:dateLabel(entry.created_at),
                      description:"This removes the result from your history immediately. The stored image is deleted in the background." }, () => deleteJob(entry))) historyHeading.current?.focus();
                  }} className="flex min-h-11 w-full items-center justify-center gap-2 border-t border-line text-xs font-semibold text-muted hover:bg-subtle hover:text-ink"><Trash2 size={14} />Delete result</button>}
                </article>
              ))}
            </div>}
        </section>
        )}</SavedToolResults>}

        <div className="mt-3 grid items-start gap-3 sm:mt-8 sm:gap-6 lg:grid-cols-2">
          <form onSubmit={submit} className="min-w-0 rounded-md border border-line bg-surface p-3 sm:p-4">
            <h2 className="font-serif text-xl">Create your try-on</h2>
            <div className="mt-3 grid gap-3 min-[390px]:grid-cols-2 sm:mt-6 sm:gap-4">
              <UploadField id="tryon-person" label="Person photo" help="Use a clear, well-lit front view with the relevant body area visible and arms away from clothing." file={person} preview={personUrl} disabled={busy} inputRef={personInput} onChange={(f) => updateFile("person", f)} />
              <UploadField id="tryon-garment" label="Garment photo" help="Use one clear, unobstructed garment, photographed from the front." file={garment} preview={garmentUrl} disabled={busy} inputRef={garmentInput} onChange={(f) => updateFile("garment", f)} />
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div><label className="block text-xs font-bold uppercase tracking-wider" htmlFor="tryon-category">Garment category</label>
                <select id="tryon-category" value={category} disabled={busy} onChange={(e) => { setCategory(e.target.value); requestKey.current = null; }} className="mt-2 w-full rounded-md border border-line bg-surface p-3 text-sm">
                  {OPTIONS.category.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div><label className="block text-xs font-bold uppercase tracking-wider" htmlFor="tryon-mode">Processing mode</label>
                <select id="tryon-mode" value={mode} disabled={busy} onChange={(e) => { setMode(e.target.value); requestKey.current = null; }} className="mt-2 w-full rounded-md border border-line bg-surface p-3 text-sm">
                  {OPTIONS.mode.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2"><label className="block text-xs font-bold uppercase tracking-wider" htmlFor="tryon-type">Garment photograph type</label>
                <select id="tryon-type" value={garmentPhotoType} disabled={busy} onChange={(e) => { setGarmentPhotoType(e.target.value); requestKey.current = null; }} className="mt-2 w-full rounded-md border border-line bg-surface p-3 text-sm">
                  {OPTIONS.garmentPhotoType.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>
            <TryOnUsage allowance={allowance} refresh={syncUsage} />
            {error && <p role="alert" className="mt-4 rounded-md bg-canvas p-3 text-sm text-action dark:bg-subtle">{error}</p>}
            {error && <WorkspaceTip id="tools/virtual-try-on">Review the person photo and garment selection.</WorkspaceTip>}
            {preparingImage && <p role="status" className="mt-3 text-sm text-muted">Preparing images...</p>}
            <button type="submit" disabled={preparingImage || busy || !person || !garment || allowance?.remaining===0} className="tool-action mt-6 flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-subtle px-4 text-sm font-bold text-ink hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? <Loader2 size={18} className="animate-spin" /> : <WandSparkles size={18} />}
              {generating ? "Submitting..." : activeJobId ? "Generation in progress" : allowance?.remaining===0 ? "Daily limit reached" : campaign ? "Generate try-on (10 credits)" : "Generate Virtual Try-On"}
            </button>
          </form>

          <section aria-label="Virtual Try-On result" className="rounded-md border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-xl">Your Result</h2>
              <div className="flex flex-wrap items-center gap-2">
                {job && <button type="button" disabled={busy} onClick={clearNew} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-xs font-semibold text-action disabled:opacity-50"><RefreshCw size={14} /> Clear &amp; Create New</button>}
                {job && <span className="inline-flex items-center gap-1 rounded-md bg-subtle px-3 py-2 text-xs">{job.status === "completed" ? <CheckCircle2 size={14} /> : job.status === "failed" ? <X size={14} /> : <Clock3 size={14} />}{job.status}</span>}
              </div>
            </div>
            <div className="relative mt-4 flex min-h-[370px] items-center justify-center overflow-hidden rounded-md bg-subtle dark:bg-surface">
              <ExpandResult src={job?.image_url} alt="try-on result" />
              {job?.image_url ? (
                campaign && original?.id === job.id && original.person === person && personUrl ? <div className="w-full p-2">
                  <div className="relative h-80 overflow-hidden">
                    <img src={personUrl} alt="Original photo" className="absolute inset-0 h-full w-full object-contain"/>
                    <img src={job.image_url} alt="Generated try-on" className="absolute inset-0 h-full w-full bg-subtle object-contain" style={{clipPath:"inset(0 "+(100-split)+"% 0 0)"}}/>
                  </div>
                  <label className="block p-2 text-sm">Compare original and try-on<input className="block w-full" type="range" min="0" max="100" value={split} onChange={e=>setSplit(Number(e.target.value))}/></label>
                </div> : <img src={job.image_url} alt="AI Virtual Try-On output" className="max-h-[570px] w-full object-contain" />
              ) : isActive(job) ? (
                <div className="px-5 text-center text-muted"><Loader2 size={32} className="mx-auto animate-spin text-action" /><p className="mt-3 text-sm">Preparing your Virtual Try-On...</p></div>
              ) : job?.status === "failed" ? (
                <div className="px-5 text-center text-sm text-action">{job.error_message || "The generation failed."}</div>
              ) : (
                <div className="px-5 text-center text-muted"><Shirt size={36} className="mx-auto" /><p className="mt-3 text-sm">Your generated image will appear here.</p></div>
              )}
            </div>
            {job?.created_at && <p className="mt-3 text-xs text-muted">{dateLabel(job.created_at)} · {job.category} · {job.mode}</p>}
              {job?.status === "completed" && <>
                <ToolBookingAction key={job.id} tool="Virtual Try-On" generatedAt={job.created_at} src={job.image_url} bookingUrl={bookingUrl}
                  destinationSources={submittedGarmentUrl?.id === job.id ? {"image-to-3d": submittedGarmentUrl.url} : {}}
                  destinationModels={submittedGarment?.id === job.id && submittedGarment.model ? {"image-to-3d": submittedGarment.model} : {}}
                  blockedDestinations={submittedGarmentUrl?.id === job.id ? [] : ["image-to-3d"]} />
                {submittedGarmentUrl?.id !== job.id && <p className="mt-2 text-xs text-muted">For a garment-only 3D model, open the original design in Image to 3D.</p>}
              </>}
            {job?.status === "completed" && <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => openLink(job, true)} className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-subtle px-4 text-sm font-bold text-ink"><Download size={17} /> Download Image</button>
              <button type="button" onClick={() => openLink(job, false)} className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-line px-4 text-sm font-semibold"><ExternalLink size={17} /> View Full Image</button>
            </div>}
            {job?.can_retry_save && <button type="button" disabled={retryingSave || busy} onClick={retrySave} className="mt-3 min-h-9 rounded-md border border-line px-3 text-sm font-semibold disabled:opacity-50">{retryingSave ? "Saving…" : "Retry saving existing result"}</button>}
            {progressError && <p role="status" className="mt-4 text-xs text-action">{progressError}</p>}
            <p className="mt-4 text-xs leading-5 text-muted">Your original photos are processed temporarily and are not kept in your generation history. Generated results are stored as protected Cloudinary assets and can be deleted below.</p>
          </section>
        </div>


      </div>
    </div>
  );
}
