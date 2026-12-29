
export default function EditorShowcaseDialog({
    showcaseSharing,
    handleCloseShowcaseShare,
    cloudProjectId,
    handleShareToShowcase,
    showcaseShareError,
    showcaseMetadataError,
    showcaseMetadataLoading,
    loadShowcaseMetadata,
    showcasePreviewDataUrl,
    documentData,
    objectCount,
    SHOWCASE_MAX_TITLE_LENGTH,
    showcaseShareForm,
    handleShowcaseFormChange,
    SHOWCASE_MAX_DESCRIPTION_LENGTH,
    showcaseCategories,
    SHOWCASE_FORMAT_OPTIONS,
    selectedShowcaseCategory,
    showcaseDiscovery,
    handleToggleShowcaseOccasion,
    showcaseTags,
    SHOWCASE_MAX_TAGS,
    SHOWCASE_MAX_TAG_LENGTH,
    showcaseTagInput,
    setShowcaseTagInput,
    setShowcaseShareError,
    handleShowcaseTagKeyDown,
    normalizeShowcaseTag,
    handleAddShowcaseTag,
    setShowcaseTags,
    showcaseUploadProgress,
    showcaseMetadataReady
}) {
  return (
<div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/80 p-3 sm:p-4">
          <button
            type="button"
            aria-label="Close Share to Showcase"
            disabled={showcaseSharing}
            onClick={handleCloseShowcaseShare}
            className="absolute inset-0 h-full w-full cursor-default disabled:cursor-wait"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="showcase-share-title"
            className="relative z-10 flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-4 sm:px-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-action">
                    Showcase
                  </span>

                  <span className="rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                    {cloudProjectId
                      ? `Private project #${cloudProjectId}`
                      : "Cloud project created on share"}
                  </span>
                </div>

                <h2
                  id="showcase-share-title"
                  className="mt-2 text-base font-bold text-ink sm:text-lg"
                >
                  Share to Showcase
                </h2>

                <p className="mt-1 max-w-2xl text-[11px] leading-5 text-muted">
                  Publish a Showcase representation of this Fashion Editor
                  project. The editable source stays private in your account.
                </p>
              </div>

              <button
                type="button"
                disabled={showcaseSharing}
                onClick={handleCloseShowcaseShare}
                aria-label="Close Share to Showcase"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-lg text-muted transition hover:border-line hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleShareToShowcase}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
                {showcaseShareError && (
                  <div
                    role="alert"
                    className="mb-4 rounded-md border border-line bg-subtle px-4 py-3 text-xs leading-5 text-action"
                  >
                    {showcaseShareError}
                  </div>
                )}

                {showcaseMetadataError && (
                  <div className="mb-4 flex flex-col gap-3 rounded-md border border-line bg-subtle p-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-5 text-action">
                      {showcaseMetadataError}
                    </p>

                    <button
                      type="button"
                      disabled={showcaseMetadataLoading || showcaseSharing}
                      onClick={() => {
                        void loadShowcaseMetadata();
                      }}
                      className="min-h-9 shrink-0 rounded-md border border-line bg-surface px-3 text-[10px] font-bold uppercase tracking-wide text-action hover:bg-subtle disabled:opacity-40"
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
                  <div className="space-y-4">
                    <div className="overflow-hidden rounded-md border border-line bg-surface">
                      <div className="flex aspect-[4/5] items-center justify-center bg-black/40 p-3">
                        {showcasePreviewDataUrl ? (
                          <img
                            src={showcasePreviewDataUrl}
                            alt="Fashion Editor Showcase preview"
                            className="max-h-full max-w-full object-contain"
                            draggable={false}
                          />
                        ) : (
                          <div className="px-4 text-center">
                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-subtle text-lg font-semibold text-action">
                              FV
                            </div>

                            <p className="mt-3 text-xs font-semibold text-muted">
                              Preview prepared when sharing
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="border-t border-line px-3 py-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted">
                          Fashion Editor Preview
                        </p>

                        <p className="mt-1 text-[10px] leading-4 text-muted">
                          {documentData.width} × {documentData.height}px ·{" "}
                          {objectCount} object{objectCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-md border border-line bg-subtle p-3">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-action">
                        Private editable source
                      </p>

                      <p className="mt-2 text-[10px] leading-5 text-muted">
                        The Showcase receives this preview and discovery
                        metadata. Your full Fashion Editor project_data stays in
                        the private cloud project.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <label className="block">
                      <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                        Title
                      </span>

                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={SHOWCASE_MAX_TITLE_LENGTH}
                        value={showcaseShareForm.title}
                        disabled={showcaseSharing}
                        onChange={(event) => {
                          handleShowcaseFormChange("title", event.target.value);
                        }}
                        placeholder="e.g. Asymmetrical Silk Blazer"
                        className="h-11 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink outline-none placeholder:text-muted focus:border-line disabled:opacity-50"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Description
                        </span>

                        <span className="font-mono text-[11px] text-muted">
                          {showcaseShareForm.description.length}/
                          {SHOWCASE_MAX_DESCRIPTION_LENGTH}
                        </span>
                      </div>

                      <textarea
                        required
                        minLength={10}
                        maxLength={SHOWCASE_MAX_DESCRIPTION_LENGTH}
                        rows={4}
                        value={showcaseShareForm.description}
                        disabled={showcaseSharing}
                        onChange={(event) => {
                          handleShowcaseFormChange(
                            "description",
                            event.target.value,
                          );
                        }}
                        placeholder="Describe the silhouette, materials, inspiration, construction details, mood, or visual direction..."
                        className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2.5 text-sm leading-6 text-ink outline-none placeholder:text-muted focus:border-line disabled:opacity-50"
                      />
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Creative Category
                        </span>

                        <select
                          value={showcaseShareForm.category_id}
                          disabled={
                            showcaseSharing ||
                            showcaseMetadataLoading ||
                            showcaseCategories.length === 0
                          }
                          onChange={(event) => {
                            handleShowcaseFormChange(
                              "category_id",
                              event.target.value,
                            );
                          }}
                          className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                        >
                          <option value="">
                            {showcaseMetadataLoading
                              ? "Loading categories…"
                              : "Select category"}
                          </option>

                          {showcaseCategories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-2 block text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Creative Format
                        </span>

                        <select
                          value={showcaseShareForm.format}
                          disabled={showcaseSharing}
                          onChange={(event) => {
                            handleShowcaseFormChange(
                              "format",
                              event.target.value,
                            );
                          }}
                          className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                        >
                          {SHOWCASE_FORMAT_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {selectedShowcaseCategory?.description && (
                      <p className="-mt-2 text-[11px] leading-4 text-muted">
                        {selectedShowcaseCategory.description}
                      </p>
                    )}

                    <div className="rounded-md border border-line bg-subtle p-4">
                      <div className="mb-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-action">
                          Showcase Discovery
                        </p>

                        <p className="mt-1 text-[10px] leading-4 text-muted">
                          Choose one outfit type and one garment. Occasions are
                          optional and may include more than one.
                        </p>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="mb-2 block text-[10px] font-semibold text-muted">
                            Outfit type
                          </span>

                          <select
                            value={showcaseShareForm.style_term_id}
                            disabled={
                              showcaseSharing ||
                              showcaseMetadataLoading ||
                              showcaseDiscovery.styles.length === 0
                            }
                            onChange={(event) => {
                              handleShowcaseFormChange(
                                "style_term_id",
                                event.target.value,
                              );
                            }}
                            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                          >
                            <option value="">
                              {showcaseMetadataLoading
                                ? "Loading styles…"
                                : "Select outfit type"}
                            </option>

                            {showcaseDiscovery.styles.map((style) => (
                              <option key={style.id} value={style.id}>
                                {style.name}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="block">
                          <span className="mb-2 block text-[10px] font-semibold text-muted">
                            Garment
                          </span>

                          <select
                            value={showcaseShareForm.garment_term_id}
                            disabled={
                              showcaseSharing ||
                              showcaseMetadataLoading ||
                              showcaseDiscovery.garments.length === 0
                            }
                            onChange={(event) => {
                              handleShowcaseFormChange(
                                "garment_term_id",
                                event.target.value,
                              );
                            }}
                            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:opacity-50"
                          >
                            <option value="">
                              {showcaseMetadataLoading
                                ? "Loading garments…"
                                : "Select garment"}
                            </option>

                            {showcaseDiscovery.garments.map((garment) => (
                              <option key={garment.id} value={garment.id}>
                                {garment.emoji ? `${garment.emoji} ` : ""}
                                {garment.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {showcaseDiscovery.occasions.length > 0 && (
                        <div className="mt-4">
                          <span className="mb-2 block text-[10px] font-semibold text-muted">
                            Occasions · Optional
                          </span>

                          <div className="flex flex-wrap gap-2">
                            {showcaseDiscovery.occasions.map((occasion) => {
                              const selected =
                                showcaseShareForm.occasion_term_ids.includes(
                                  occasion.id,
                                );

                              return (
                                <button
                                  key={occasion.id}
                                  type="button"
                                  disabled={showcaseSharing}
                                  aria-pressed={selected}
                                  onClick={() => {
                                    handleToggleShowcaseOccasion(occasion.id);
                                  }}
                                  className={[
                                    "rounded-md border px-3 py-2 text-[10px] font-semibold transition disabled:opacity-40",
                                    selected
                                      ? "border-line bg-subtle text-action"
                                      : "border-line bg-surface text-muted hover:border-line hover:text-ink",
                                  ].join(" ")}
                                >
                                  {occasion.emoji ? `${occasion.emoji} ` : ""}
                                  {occasion.name}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted">
                          Tags · Optional
                        </span>

                        <span className="text-[11px] text-muted">
                          {showcaseTags.length}/{SHOWCASE_MAX_TAGS}
                        </span>
                      </div>

                      <div className="flex min-h-11 items-center gap-2 rounded-md border border-line bg-surface px-2 focus-within:border-line">
                        <input
                          type="text"
                          maxLength={SHOWCASE_MAX_TAG_LENGTH}
                          value={showcaseTagInput}
                          disabled={
                            showcaseSharing ||
                            showcaseTags.length >= SHOWCASE_MAX_TAGS
                          }
                          onChange={(event) => {
                            setShowcaseTagInput(event.target.value);
                            setShowcaseShareError("");
                          }}
                          onKeyDown={handleShowcaseTagKeyDown}
                          placeholder="silk, layered, modern…"
                          className="h-10 min-w-0 flex-1 bg-transparent px-1 text-xs text-ink outline-none placeholder:text-muted disabled:opacity-50"
                        />

                        <button
                          type="button"
                          disabled={
                            showcaseSharing ||
                            showcaseTags.length >= SHOWCASE_MAX_TAGS ||
                            !normalizeShowcaseTag(showcaseTagInput)
                          }
                          onClick={handleAddShowcaseTag}
                          className="h-8 rounded-md bg-subtle px-3 text-[10px] font-bold text-muted hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          Add
                        </button>
                      </div>

                      <p className="mt-1.5 text-[11px] text-muted">
                        Press Enter or comma to add a tag.
                      </p>

                      {showcaseTags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {showcaseTags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 rounded-md border border-line bg-surface py-1 pl-2.5 pr-1 text-[11px] text-muted"
                            >
                              #{tag}
                              <button
                                type="button"
                                disabled={showcaseSharing}
                                onClick={() => {
                                  setShowcaseTags((current) =>
                                    current.filter((item) => item !== tag),
                                  );
                                }}
                                className="flex h-5 w-5 items-center justify-center rounded-md text-muted hover:bg-subtle hover:text-ink disabled:opacity-40"
                                aria-label={`Remove ${tag} tag`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-subtle p-4">
                      <input
                        type="checkbox"
                        checked={showcaseShareForm.allow_remix}
                        disabled={showcaseSharing}
                        onChange={(event) => {
                          handleShowcaseFormChange(
                            "allow_remix",
                            event.target.checked,
                          );
                        }}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-action"
                      />

                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-action">
                          Allow Remix
                        </span>

                        <span className="mt-1 block text-[10px] leading-5 text-muted">
                          Creators can customize a private copy of your public preview.
                          Enable this to share the published project layers too.
                          Your original project stays private.
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-t border-line bg-subtle px-4 py-4 sm:px-5">
                {showcaseSharing && (
                  <div className="mb-3">
                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">
                      <span>Publishing to Showcase</span>
                      <span>{showcaseUploadProgress}%</span>
                    </div>

                    <div className="h-1.5 overflow-hidden rounded-full bg-subtle">
                      <div
                        className="h-full rounded-full bg-action transition-all text-on-action"
                        style={{
                          width: `${showcaseUploadProgress}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] leading-4 text-muted">
                    Sharing saves the latest editor state first. You stay in
                    Fashion Editor after publishing.
                  </p>

                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={showcaseSharing}
                      onClick={handleCloseShowcaseShare}
                      className="min-h-9 rounded-md border border-line bg-surface px-4 text-xs font-semibold text-muted hover:border-line hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Cancel
                    </button>

                    <button
                      type="submit"
                      disabled={
                        showcaseSharing ||
                        showcaseMetadataLoading ||
                        !showcaseMetadataReady
                      }
                      className="min-h-9 rounded-md bg-action px-5 text-xs font-semibold text-on-action transition hover:bg-action disabled:cursor-not-allowed disabled:bg-subtle disabled:text-muted hover:text-on-action"
                    >
                      {showcaseSharing
                        ? showcaseUploadProgress > 0
                          ? `Sharing ${showcaseUploadProgress}%`
                          : "Saving & Sharing…"
                        : showcaseMetadataLoading
                          ? "Loading Options…"
                          : "Share to Showcase"}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </section>
        </div>
  );
}
