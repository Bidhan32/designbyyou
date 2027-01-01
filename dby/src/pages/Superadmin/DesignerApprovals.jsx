import { useEffect, useState } from "react";
import API from "../../api/axios";

const button = "h-9 rounded-md border border-line px-3 text-sm hover:bg-subtle disabled:opacity-50";

function portfolioLink(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

async function downloadDocument(person,kind) {
  const {data} = await API.get(`/superadmin/identity-reviews/${person.id}/documents/${kind}`, {responseType:"blob"});
  const url = URL.createObjectURL(data), link = document.createElement("a");
  const extension = { "image/jpeg": ".jpg", "image/png": ".png", "application/pdf": ".pdf" }[data.type] || "";
  link.href = url; link.download = (kind === "identity" ? "identity-document" : "certificate") + extension;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function IdentityReviews() {
  const [rows, setRows] = useState(null);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    API.get("/superadmin/identity-reviews", { signal: controller.signal }).then(({data}) => {
      if (!controller.signal.aborted) setRows(data.data);
    }).catch(() => { if (!controller.signal.aborted) { setLoadError(true); setMessage("Could not load identity reviews. Verify your admin session and refresh."); } });
    return () => controller.abort();
  }, [revision]);
  async function documentFor(person, kind) {
    setBusy(true); setMessage("");
    try {
      await downloadDocument(person,kind);
    } catch (err) { setMessage(err.response?.status === 401 || err.response?.status === 403 ? "Verify your admin session, then open the document again." : "Could not open the document."); }
    finally { setBusy(false); }
  }
  async function review(person, status) {
    setBusy(true); setMessage("");
    try { await API.patch(`/superadmin/identity-reviews/${person.id}`, {status}); setRows(current => current.filter(row => row.id !== person.id)); setMessage(`${person.full_name}: identity ${status}.`); }
    catch (err) { setMessage(err.response?.data?.message || "Could not save the identity review."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 border-b border-line pb-6">
    <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Identity reviews</h2><button className={button} onClick={() => {setRows(null); setLoadError(false); setMessage(""); setRevision(n => n + 1);}}>Refresh</button></div>
    {message && <p role="status" className="text-sm">{message}</p>}
    {loadError ? null : rows === null ? <p>Loading identity reviews.</p> : rows.length === 0 ? <p className="rounded-md border border-line p-4">No pending identity reviews.</p> : rows.map(person => <article key={person.id} className="space-y-2 rounded-md border border-line bg-surface p-4 text-sm">
      <h3 className="font-semibold">{person.full_name} · {person.role}</h3>
      <p>{person.email}</p><p>{[person.city,person.country,person.phone].filter(Boolean).join(", ")}</p>
      {person.date_of_birth && <p>Date of birth: {String(person.date_of_birth).slice(0,10)}</p>}
      <div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={() => documentFor(person,"identity")}>Download ID</button>{person.has_certificate && <button className={button} disabled={busy} onClick={() => documentFor(person,"certificate")}>Download certificate</button>}</div>
      <div className="flex gap-2"><button className="h-9 rounded-md bg-action px-3 text-on-action disabled:opacity-50" disabled={busy} onClick={() => review(person,"verified")}>Mark verified</button><button className={button} disabled={busy} onClick={() => review(person,"rejected")}>Reject ID</button></div>
    </article>)}
  </section>;
}

export default function DesignerApprovals() {
  const [applications, setApplications] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    API.get("/superadmin/pending-designers", { signal: controller.signal }).then(({ data }) => {
      if (!Array.isArray(data.data)) throw new Error("Invalid queue");
      if (!controller.signal.aborted) setApplications(data.data);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError("Unable to load applications.");
    });
    return () => controller.abort();
  }, [revision]);

  async function downloadCertificate(person) {
    setBusy(person.id);
    setFeedback("");
    try { await downloadDocument(person,"certificate"); }
    catch { setFeedback("Could not open the certificate. Check your admin session and try again."); }
    finally { setBusy(null); }
  }

  function refresh() {
    setApplications(null);
    setLoadError("");
    setRevision(n => n + 1);
  }

  async function review(person, status) {
    if (status === "approved" && (!portfolioLink(person.portfolio_url) || person.identity_status !== "verified" || !person.is_email_verified)) {
      const missing = [!person.is_email_verified && "verified email",person.identity_status !== "verified" && "verified ID",!portfolioLink(person.portfolio_url) && "portfolio"].filter(Boolean);
      if (!window.confirm("Approve "+person.full_name+" without "+missing.join(", ")+"? This does not verify their email or ID.")) return;
    }
    if (status === "rejected" && !window.confirm(`Reject the application from ${person.full_name}?`)) return;
    setBusy(person.id);
    setFeedback("");
    try {
      await API.patch(`/superadmin/update-status/${person.id}`, { status, reviewApplication: true });
      setApplications(rows => rows.filter(row => row.id !== person.id));
      setFeedback(`${person.full_name}: application ${status}.`);
    } catch (error) {
      setFeedback(error.response?.data?.message || "Unable to save the decision. Try again.");
      if (error.response?.status === 409) refresh();
    } finally {
      setBusy(null);
    }
  }

  return <section className="mx-auto max-w-4xl space-y-3 text-ink">
    <IdentityReviews />
    <h1 className="text-xl font-semibold">Designer approvals</h1>
    <p role="status" className="text-sm">{feedback}</p>
    {loadError ? <div role="alert">{loadError} <button className={button} onClick={refresh}>Retry</button></div>
      : applications === null ? <p>Loading applications…</p>
      : applications.length === 0 ? <p className="rounded-md border border-line p-4">No pending applications.</p>
      : applications.map(person => {
        const portfolio = portfolioLink(person.portfolio_url);
        return <article key={person.id} className="space-y-2 rounded-md border border-line bg-surface p-4 text-sm">
          <h2 className="font-semibold">{person.full_name}</h2>
          <p className="break-words">{person.email} · {person.is_email_verified ? "Email verified" : "Email unverified"}</p>
          <p className="text-muted">Applied <time dateTime={person.created_at} className="tabular-nums">{new Date(person.created_at).toLocaleDateString()}</time>
            {person.country && ` · ${[person.city, person.country].filter(Boolean).join(", ")}`}</p>
          <p>ID review {({verified:"Verified",pending:"Pending",rejected:"Rejected"})[person.identity_status] || "Not submitted"}</p>
          {person.bio && <p className="break-words">{person.bio}</p>}
          {person.has_certificate && <button className={button} disabled={busy !== null} onClick={() => downloadCertificate(person)}>Download certificate</button>}
          {portfolio ? <a href={portfolio} target="_blank" rel="noopener noreferrer" className="underline">View portfolio</a> : <p className="text-muted">Portfolio unavailable</p>}
          <div className="flex gap-2">
            <button className="h-9 rounded-md bg-action px-3 text-on-action disabled:opacity-50" disabled={busy !== null} onClick={() => review(person, "approved")}>Approve</button>
            <button className={button} disabled={busy !== null} onClick={() => review(person, "rejected")}>Reject</button>
          </div>
        </article>;
      })}
  </section>;
}
