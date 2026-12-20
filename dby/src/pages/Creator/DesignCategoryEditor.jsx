import { useState } from "react";
import API from "../../api/axios";

export function DiscoverySelect({ label, options, value, onChange }) {
  const choices = options.some(option => option.sort_order != null)
    ? [...options].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    : options;
  return (
    <label className="block min-w-0 text-sm font-semibold">
      {label}
      <select className="mt-2 block min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink"
        value={value} onChange={event => onChange(event.target.value)}>
        <option value="">Select {label.toLowerCase()}</option>
        {choices.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
    </label>
  );
}

export default function DesignCategoryEditor({ design, discovery, onSaved, role }) {
  const [selection, setSelection] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { terms, failed, retry } = discovery;
  const current = design.category?.id || design.category_id || "";
  async function save() {
    setSaving(true);
    setError("");
    try {
      const base = role === "designer" ? "/designer/my-inventory" : "/creators/studio/assets";
      const { data } = await API.patch(base + "/" + design.id + "/category", { category_id: selection });
      onSaved(data);
      setSelection(null);
    } catch (err) {
      setError(err.response?.data?.message || "Could not save category. Try again.");
    } finally {
      setSaving(false);
    }
  }
  if (selection === null) return (
    <button type="button" className="min-h-11 text-left text-sm text-action underline underline-offset-4"
      onClick={() => { setSelection(current); setError(""); }}>
      {design.category?.name ? "Edit category" : "Choose category"}
    </button>
  );
  return (
    <fieldset className="my-3 rounded-lg border border-line p-3" disabled={saving}>
      {failed ? <button type="button" className="underline" onClick={retry}>Retry loading categories</button>
        : !terms ? <span role="status">Loading categories...</span>
        : <DiscoverySelect label="Main category" options={terms.categories} value={selection} onChange={setSelection} />}
      {error && <p role="alert" className="mt-2 text-sm">{error}</p>}
      <div className="mt-2 flex gap-4 text-sm font-semibold">
        <button type="button" disabled={!selection || selection === current || !terms} onClick={save}
          className="min-h-11 text-action disabled:opacity-50">{saving ? "Saving..." : "Save category"}</button>
        <button type="button" onClick={() => setSelection(null)}>Cancel</button>
      </div>
    </fieldset>
  );
}
