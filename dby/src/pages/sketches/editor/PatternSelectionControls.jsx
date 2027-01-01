import { PATTERN_REPEAT_OPTIONS } from "./editorOptions";
import { numberOr } from "./editorHelpers";
import { SliderField } from "./EditorControls";

export default function PatternSelectionControls({
  beginHistoryTransaction, commitHistoryTransaction, patternImporting,
  selectedPatternObject, selectedPatternLocked, selectedPatternWidth,
  selectedPatternHeight, selectedPatternRepeat, selectedPatternScaleX,
  selectedPatternScaleY, selectedPatternRotation, selectedPatternOpacity,
  selectedPatternOffsetX, selectedPatternOffsetY, selectedPatternCornerRadius,
  selectedPatternSmoothing, selectedPatternBackground, selectedPatternMaskShape,
  selectedPatternMaskLocked, selectedPatternMaskActive, selectedPatternMaskRepeat,
  selectedPatternMaskScaleX, selectedPatternMaskScaleY, selectedPatternMaskRotation,
  selectedPatternMaskOpacity, selectedPatternMaskOffsetX, selectedPatternMaskOffsetY,
  selectedPatternMaskSmoothing, selectedPatternMaskBackground, showToast,
  handleChoosePattern, updateSelectedPattern, handleSelectedPatternDimensionChange,
  handleSelectedPatternRepeatChange, handleFitSelectedPatternToDocument, removePatternMasksFromObjects,
  updateSelectedPatternMask
}){
  return <>
    {selectedPatternMaskShape && (
      <div className="space-y-5 rounded-md border border-line bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink">
              {selectedPatternMaskShape.name ||
                "Selected shape"}
            </p>

            <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">
              Shape pattern mask
            </p>
          </div>

          <span
            className={[
              "shrink-0 rounded-md border px-2 py-1 text-[11px] font-bold uppercase tracking-wide",
              selectedPatternMaskLocked
                ? "border-line bg-subtle text-action"
                : selectedPatternMaskActive
                  ? "border-line bg-subtle text-action"
                  : "border-line bg-surface text-muted",
            ].join(" ")}
          >
            {selectedPatternMaskLocked
              ? "Locked"
              : selectedPatternMaskActive
                ? "Active"
                : "No Pattern"}
          </span>
        </div>

        {!selectedPatternMaskActive ? (
          <button
            type="button"
            disabled={
              selectedPatternMaskLocked || patternImporting
            }
            onClick={() => {
              handleChoosePattern("mask-selection", null, [
                selectedPatternMaskShape.id,
              ]);
            }}
            className="min-h-9 w-full rounded-md bg-action px-3 py-2 text-xs font-bold text-on-action hover:bg-action disabled:cursor-not-allowed disabled:opacity-40 hover:text-on-action"
          >
            Apply Fabric Texture
          </button>
        ) : (
          <>
            <label className="block">
              <span className="mb-2 block text-xs font-medium text-muted">
                Repeat mode
              </span>

              <select
                value={selectedPatternMaskRepeat}
                disabled={selectedPatternMaskLocked}
                onChange={(event) => {
                  const repeat = event.target.value;

                  updateSelectedPatternMask(
                    {
                      repeat,
                      repeatMode: repeat,
                      patternRepeat: repeat,

                      style: {
                        repeat,
                        repeatMode: repeat,
                        patternRepeat: repeat,
                      },
                    },
                    "Change shape pattern repeat",
                  );
                }}
                className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
              >
                {PATTERN_REPEAT_OPTIONS.map((option) => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <SliderField
              label="Opacity"
              value={selectedPatternMaskOpacity}
              minimum={0}
              maximum={100}
              suffix="%"
              disabled={selectedPatternMaskLocked}
              onStart={() => {
                beginHistoryTransaction(
                  "Change shape pattern opacity",
                );
              }}
              onEnd={() => {
                commitHistoryTransaction();
              }}
              onChange={(value) => {
                const opacity = value / 100;

                updateSelectedPatternMask(
                  {
                    patternOpacity: opacity,
                    fillOpacity: opacity,

                    style: {
                      patternOpacity: opacity,
                      fillOpacity: opacity,
                    },
                  },
                  "Change shape pattern opacity",
                );
              }}
            />

            <SliderField
              label="Scale X"
              value={Math.round(
                selectedPatternMaskScaleX * 100,
              )}
              minimum={2}
              maximum={500}
              suffix="%"
              disabled={selectedPatternMaskLocked}
              onChange={(value) => {
                const scaleX = value / 100;

                updateSelectedPatternMask(
                  {
                    patternScaleX: scaleX,

                    style: {
                      patternScaleX: scaleX,
                    },
                  },
                  "Change shape pattern scale",
                );
              }}
            />

            <SliderField
              label="Scale Y"
              value={Math.round(
                selectedPatternMaskScaleY * 100,
              )}
              minimum={2}
              maximum={500}
              suffix="%"
              disabled={selectedPatternMaskLocked}
              onChange={(value) => {
                const scaleY = value / 100;

                updateSelectedPatternMask(
                  {
                    patternScaleY: scaleY,

                    style: {
                      patternScaleY: scaleY,
                    },
                  },
                  "Change shape pattern scale",
                );
              }}
            />

            <SliderField
              label="Rotation"
              value={selectedPatternMaskRotation}
              minimum={0}
              maximum={360}
              suffix="°"
              disabled={selectedPatternMaskLocked}
              onChange={(value) => {
                updateSelectedPatternMask(
                  {
                    patternRotation: value,

                    style: {
                      patternRotation: value,
                    },
                  },
                  "Rotate shape pattern",
                );
              }}
            />

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-2 block text-xs font-medium text-muted">
                  Offset X
                </span>

                <input
                  type="number"
                  step="1"
                  value={selectedPatternMaskOffsetX}
                  disabled={selectedPatternMaskLocked}
                  onChange={(event) => {
                    const value =
                      Number(event.target.value) || 0;

                    updateSelectedPatternMask(
                      {
                        patternOffsetX: value,

                        style: {
                          patternOffsetX: value,
                        },
                      },
                      "Move shape pattern",
                    );
                  }}
                  className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-xs font-medium text-muted">
                  Offset Y
                </span>

                <input
                  type="number"
                  step="1"
                  value={selectedPatternMaskOffsetY}
                  disabled={selectedPatternMaskLocked}
                  onChange={(event) => {
                    const value =
                      Number(event.target.value) || 0;

                    updateSelectedPatternMask(
                      {
                        patternOffsetY: value,

                        style: {
                          patternOffsetY: value,
                        },
                      },
                      "Move shape pattern",
                    );
                  }}
                  className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>
            </div>

            <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
              Smooth fabric
              <input
                type="checkbox"
                checked={selectedPatternMaskSmoothing}
                disabled={selectedPatternMaskLocked}
                onChange={(event) => {
                  const enabled = event.target.checked;

                  updateSelectedPatternMask(
                    {
                      imageSmoothingEnabled: enabled,

                      style: {
                        imageSmoothingEnabled: enabled,
                      },
                    },
                    "Change shape pattern smoothing",
                  );
                }}
                className="h-5 w-5 accent-action disabled:cursor-not-allowed"
              />
            </label>

            <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
              Transparent background
              <input
                type="checkbox"
                checked={
                  selectedPatternMaskBackground ===
                  "transparent"
                }
                disabled={selectedPatternMaskLocked}
                onChange={(event) => {
                  const background = event.target.checked
                    ? "transparent"
                    : "#ffffff";

                  updateSelectedPatternMask(
                    {
                      patternBackground: background,

                      style: {
                        patternBackground: background,
                      },
                    },
                    "Change shape pattern background",
                  );
                }}
                className="h-5 w-5 accent-action disabled:cursor-not-allowed"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={
                  selectedPatternMaskLocked || patternImporting
                }
                onClick={() => {
                  handleChoosePattern("mask-selection", null, [
                    selectedPatternMaskShape.id,
                  ]);
                }}
                className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
              >
                Replace Fabric
              </button>

              <button
                type="button"
                disabled={selectedPatternMaskLocked}
                onClick={() => {
                  const removedIds =
                    removePatternMasksFromObjects([
                      selectedPatternMaskShape.id,
                    ]);

                  if (removedIds.length > 0) {
                    showToast("Pattern removed from shape.");
                  }
                }}
                className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
              >
                Remove Pattern
              </button>
            </div>
          </>
        )}
      </div>
    )}

    {selectedPatternObject && (
      <div className="space-y-5 rounded-md border border-line bg-surface p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink">
              {selectedPatternObject.fileName ||
                selectedPatternObject.name ||
                "Imported pattern"}
            </p>

            <p className="mt-1 text-[11px] uppercase tracking-wide text-muted">
              Pattern texture
            </p>
          </div>

          {selectedPatternLocked && (
            <span className="shrink-0 rounded-md border border-line bg-subtle px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-action">
              Locked
            </span>
          )}
        </div>

        <label className="block">
          <span className="mb-2 block text-xs font-medium text-muted">
            Repeat mode
          </span>

          <select
            value={selectedPatternRepeat}
            disabled={selectedPatternLocked}
            onChange={(event) => {
              handleSelectedPatternRepeatChange(
                event.target.value,
              );
            }}
            className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
          >
            {PATTERN_REPEAT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <SliderField
          label="Opacity"
          value={selectedPatternOpacity}
          minimum={0}
          maximum={100}
          suffix="%"
          disabled={selectedPatternLocked}
          onStart={() => {
            beginHistoryTransaction("Change pattern opacity");
          }}
          onEnd={() => {
            commitHistoryTransaction();
          }}
          onChange={(value) => {
            const opacity = value / 100;

            updateSelectedPattern(
              {
                opacity,

                patternOpacity: opacity,

                style: {
                  opacity,

                  patternOpacity: opacity,
                },
              },
              "Change pattern opacity",
            );
          }}
        />

        <SliderField
          label="Scale X"
          value={Math.round(selectedPatternScaleX * 100)}
          minimum={2}
          maximum={500}
          suffix="%"
          disabled={selectedPatternLocked}
          onStart={() => {
            beginHistoryTransaction("Change pattern scale");
          }}
          onEnd={() => {
            commitHistoryTransaction();
          }}
          onChange={(value) => {
            const scaleX = value / 100;

            updateSelectedPattern(
              {
                patternScaleX: scaleX,

                tileWidth:
                  numberOr(
                    selectedPatternObject.naturalWidth,
                    128,
                  ) * scaleX,

                style: {
                  patternScaleX: scaleX,

                  tileWidth:
                    numberOr(
                      selectedPatternObject.naturalWidth,
                      128,
                    ) * scaleX,
                },
              },
              "Change pattern scale",
            );
          }}
        />

        <SliderField
          label="Scale Y"
          value={Math.round(selectedPatternScaleY * 100)}
          minimum={2}
          maximum={500}
          suffix="%"
          disabled={selectedPatternLocked}
          onStart={() => {
            beginHistoryTransaction("Change pattern scale");
          }}
          onEnd={() => {
            commitHistoryTransaction();
          }}
          onChange={(value) => {
            const scaleY = value / 100;

            updateSelectedPattern(
              {
                patternScaleY: scaleY,

                tileHeight:
                  numberOr(
                    selectedPatternObject.naturalHeight,
                    128,
                  ) * scaleY,

                style: {
                  patternScaleY: scaleY,

                  tileHeight:
                    numberOr(
                      selectedPatternObject.naturalHeight,
                      128,
                    ) * scaleY,
                },
              },
              "Change pattern scale",
            );
          }}
        />

        <SliderField
          label="Pattern rotation"
          value={selectedPatternRotation}
          minimum={0}
          maximum={360}
          suffix="°"
          disabled={selectedPatternLocked}
          onStart={() => {
            beginHistoryTransaction("Rotate pattern");
          }}
          onEnd={() => {
            commitHistoryTransaction();
          }}
          onChange={(value) => {
            updateSelectedPattern(
              {
                patternRotation: value,

                style: {
                  patternRotation: value,
                },
              },
              "Rotate pattern",
            );
          }}
        />

        <SliderField
          label="Corner radius"
          value={Math.round(selectedPatternCornerRadius)}
          minimum={0}
          maximum={Math.max(
            0,
            Math.round(
              Math.min(
                selectedPatternWidth,
                selectedPatternHeight,
              ) / 2,
            ),
          )}
          suffix="px"
          disabled={selectedPatternLocked}
          onStart={() => {
            beginHistoryTransaction(
              "Change pattern corner radius",
            );
          }}
          onEnd={() => {
            commitHistoryTransaction();
          }}
          onChange={(value) => {
            updateSelectedPattern(
              {
                cornerRadius: value,

                style: {
                  cornerRadius: value,
                },
              },
              "Change pattern corner radius",
            );
          }}
        />

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">
              Width
            </span>

            <input
              type="number"
              min="1"
              max="100000"
              step="1"
              value={Math.round(selectedPatternWidth)}
              disabled={selectedPatternLocked}
              onChange={(event) => {
                handleSelectedPatternDimensionChange(
                  "width",
                  Number(event.target.value),
                );
              }}
              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">
              Height
            </span>

            <input
              type="number"
              min="1"
              max="100000"
              step="1"
              value={Math.round(selectedPatternHeight)}
              disabled={selectedPatternLocked}
              onChange={(event) => {
                handleSelectedPatternDimensionChange(
                  "height",
                  Number(event.target.value),
                );
              }}
              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">
              Offset X
            </span>

            <input
              type="number"
              step="1"
              value={selectedPatternOffsetX}
              disabled={selectedPatternLocked}
              onChange={(event) => {
                const value = Number(event.target.value) || 0;

                updateSelectedPattern(
                  {
                    patternOffsetX: value,

                    style: {
                      patternOffsetX: value,
                    },
                  },
                  "Move pattern texture",
                );
              }}
              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">
              Offset Y
            </span>

            <input
              type="number"
              step="1"
              value={selectedPatternOffsetY}
              disabled={selectedPatternLocked}
              onChange={(event) => {
                const value = Number(event.target.value) || 0;

                updateSelectedPattern(
                  {
                    patternOffsetY: value,

                    style: {
                      patternOffsetY: value,
                    },
                  },
                  "Move pattern texture",
                );
              }}
              className="h-11 w-full rounded-md border border-line bg-surface px-3 text-xs text-ink outline-none focus:border-line disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>
        </div>

        <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
          Smooth pattern
          <input
            type="checkbox"
            checked={selectedPatternSmoothing}
            disabled={selectedPatternLocked}
            onChange={(event) => {
              const enabled = event.target.checked;

              updateSelectedPattern(
                {
                  imageSmoothingEnabled: enabled,

                  style: {
                    imageSmoothingEnabled: enabled,
                  },
                },
                "Change pattern smoothing",
              );
            }}
            className="h-5 w-5 accent-action disabled:cursor-not-allowed"
          />
        </label>

        <label className="flex min-h-11 items-center justify-between gap-4 text-xs text-muted">
          Transparent background
          <input
            type="checkbox"
            checked={
              selectedPatternBackground === "transparent"
            }
            disabled={selectedPatternLocked}
            onChange={(event) => {
              const background = event.target.checked
                ? "transparent"
                : "#ffffff";

              updateSelectedPattern(
                {
                  background,

                  style: {
                    background,
                  },
                },
                "Change pattern background",
              );
            }}
            className="h-5 w-5 accent-action disabled:cursor-not-allowed"
          />
        </label>

        {selectedPatternBackground !== "transparent" && (
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">
              Background colour
            </span>

            <input
              type="color"
              value={
                /^#[0-9a-f]{6}$/i.test(
                  selectedPatternBackground,
                )
                  ? selectedPatternBackground
                  : "#ffffff"
              }
              disabled={selectedPatternLocked}
              onChange={(event) => {
                const background = event.target.value;

                updateSelectedPattern(
                  {
                    background,

                    style: {
                      background,
                    },
                  },
                  "Change pattern background",
                );
              }}
              className="h-11 w-full cursor-pointer rounded-md border border-line bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-50"
            />
          </label>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={selectedPatternLocked || patternImporting}
            onClick={() => {
              handleChoosePattern(
                "replace",
                selectedPatternObject.id,
              );
            }}
            className="min-h-9 rounded-md border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-line hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
          >
            Replace Texture
          </button>

          <button
            type="button"
            disabled={selectedPatternLocked}
            onClick={handleFitSelectedPatternToDocument}
            className="min-h-9 rounded-md border border-line bg-subtle px-3 py-2 text-xs font-semibold text-action hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-40"
          >
            Fit to Document
          </button>
        </div>
      </div>
    )}
  </>;
}
