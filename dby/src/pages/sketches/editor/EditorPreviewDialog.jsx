import CreatorCreditBalance from "../../../components/CreatorCreditBalance";
import ToolBookingAction from "../../../components/ToolBookingAction";
import TryOnButton from "../../Creator/TryOnButton";
export default function EditorPreviewDialog({
    setAiFashionPreviewOpen,
    selectedClothingTemplate,
    aiReference,
    aiFashionGenerating,
    setAiReference,
    aiPreviewInstructions,
    setAiPreviewInstructions,
    designer,
    signedInUser,
    objectCount,
    handleGenerateAiFashionPreview,
    aiFashionResult,
    handleOpenAiFashionImage,
    aiFashionSaving,
    handleSaveAiFashionImage,
    aiFashionError
}) {
  return (
<div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-3 sm:p-4">
          <button
            type="button"
            aria-label="Close AI fashion preview"
            onClick={() => {
              setAiFashionPreviewOpen(false);
            }}
            className="absolute inset-0 h-full w-full cursor-default"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-label="AI realistic fashion preview"
            className="relative z-10 flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-action">
                    AI
                  </span>

                  <h2 className="truncate text-sm font-bold text-ink sm:text-base">
                    Realistic Fashion Preview
                  </h2>
                </div>

                {selectedClothingTemplate && <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  Preview reference
                  <select className="rounded border border-line bg-surface p-1 text-ink" value={aiReference}
                    disabled={aiFashionGenerating} onChange={event => setAiReference(event.target.value)}>
                    <option value="canvas">Full sketch with visible layers</option>
                    <option value="garment">Selected garment only</option>
                  </select>
                </label>}
              </div>

              <button
                type="button"
                onClick={() => {
                  setAiFashionPreviewOpen(false);
                }}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-lg text-muted hover:border-line hover:text-ink"
                aria-label="Close AI preview"
              >
                ×
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mb-4 space-y-2">
                <label htmlFor="fashion-preview-instructions" className="block text-sm font-semibold text-ink">
                  Style or changes <span className="font-normal text-muted">(optional)</span>
                </label>
                <textarea id="fashion-preview-instructions" rows={3} maxLength={1000}
                  value={aiPreviewInstructions} disabled={aiFashionGenerating}
                  onChange={event => setAiPreviewInstructions(event.target.value)}
                  aria-describedby="fashion-preview-help"
                  placeholder="Keep the cut and chest logo. Make the sleeves dark green and use matte denim."
                  className="block w-full resize-y rounded-md border border-line bg-canvas p-3 text-base text-ink sm:text-sm" />
                <p id="fashion-preview-help" className="text-xs text-muted">
                  Leave blank for a faithful render. Each generation uses your current design as its reference.
                </p>
                {!designer && signedInUser?.role === "creator" && <CreatorCreditBalance refreshKey={aiFashionGenerating} costLabel="10 credits per new preview" />}
                <button type="button" disabled={aiFashionGenerating || objectCount <= 0}
                  onClick={handleGenerateAiFashionPreview}
                  className="min-h-9 rounded-md bg-action px-4 text-sm font-semibold text-on-action disabled:opacity-50">
                  {aiFashionGenerating ? "Generating…" : aiFashionResult ? "Generate again" : "Generate preview"}
                </button>
                <p className="text-xs text-muted">{objectCount <= 0 ? "Add a sketch or garment to generate a preview." :
                  signedInUser?.role === "creator" ? "Credits are reserved while processing. Failed previews are refunded. Reuse the same result within 24 hours at no extra cost." :
                  "New previews count toward your account’s 24-hour allowance."}</p>
              </div>
              {aiFashionGenerating ? (
                <div className="flex min-h-[420px] flex-col items-center justify-center rounded-md border border-line bg-subtle p-4 text-center">
                  <span className="h-12 w-12 animate-spin rounded-full border-2 border-line border-t-action" />

                  <p className="mt-5 text-base font-bold text-ink">
                    Generating realistic fashion preview…
                  </p>

                  <p className="mt-2 max-w-lg text-xs leading-5 text-muted">
                    {selectedClothingTemplate
                      ? "The clean front + back garment board is being sent through the DesignByYou backend as the strict AI reference."
                      : "Your clean canvas capture is being sent through the DesignByYou backend as the AI reference."}{" "}
                    This may take a little while.
                  </p>
                </div>
              ) : aiFashionResult?.imageUrl ? (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_230px]">
                  <div className="overflow-hidden rounded-md border border-line bg-surface">
                    <img
                      src={aiFashionResult.imageUrl}
                      alt="AI-generated realistic fashion preview"
                      className="block max-h-[64dvh] w-full object-contain"
                    />
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="rounded-md border border-line bg-surface p-4">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                        Generated from
                      </p>

                      <p className="mt-2 text-sm font-semibold text-ink">
                        {aiFashionResult.garmentType ||
                          selectedClothingTemplate?.label ||
                          "Fashion design"}
                      </p>

                      <dl className="mt-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted">View</dt>
                          <dd className="text-right font-semibold text-muted">
                            {aiFashionResult.view === "front-back"
                              ? "Front + Back"
                              : aiFashionResult.view === "back"
                                ? "Back"
                                : "Front"}
                          </dd>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <dt className="text-muted">Reference</dt>
                          <dd className="text-right font-semibold text-muted">
                            {aiFashionResult.inputMode === "clean-garment"
                              ? "Clean garment board"
                              : "Canvas capture"}
                          </dd>
                        </div>

                        {aiFashionResult.width && aiFashionResult.height ? (
                          <div className="flex items-center justify-between gap-3">
                            <dt className="text-muted">Output</dt>
                            <dd className="text-right font-semibold text-muted">
                              {aiFashionResult.width} × {aiFashionResult.height}
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    </div>

                    {!designer && signedInUser?.role === "creator" && <ToolBookingAction tool="Fashion Editor" src={aiFashionResult.imageUrl} />}
                    {!designer && signedInUser?.role === "creator" && aiFashionResult.imageUrl && <TryOnButton imageUrl={aiFashionResult.imageUrl}
                      className="min-h-9 rounded-md border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-subtle" />}
                    <button
                      type="button"
                      onClick={handleOpenAiFashionImage}
                      className="flex min-h-9 items-center justify-center rounded-md bg-action px-4 text-sm font-bold text-on-action hover:bg-action hover:text-on-action"
                    >
                      Open Full Image
                    </button>

                    <button
                      type="button"
                      disabled={aiFashionSaving}
                      onClick={() => {
                        void handleSaveAiFashionImage();
                      }}
                      className="flex min-h-9 items-center justify-center rounded-md border border-line bg-subtle px-4 text-sm font-bold text-action transition hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {aiFashionSaving ? "Saving Image…" : "Save Image"}
                    </button>

                  </div>
                </div>
              ) : null}

              {!aiFashionGenerating && aiFashionError && (
                <p className="mt-4 rounded-md border border-line bg-subtle px-4 py-3 text-xs text-action">
                  {aiFashionError}
                </p>
              )}
            </div>
          </section>
        </div>
  );
}
