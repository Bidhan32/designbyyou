import { useCallback, useState } from "react";
import { PaintBucket } from "lucide-react";
import { outlineAssist } from "../tools/outlineAssist";
import { EDITOR_TOOLS, useFashionEditorStore } from "../useFashionEditorStore";

/*=========================================================
Reusable Components
=========================================================*/

function HeaderButton({
  children,
  onClick,
  disabled = false,
  active = false,
  title = "",
  className = "",
  display = "inline-flex",
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={typeof children !== "string" && title ? title : undefined}
      className={[
        display,
        "h-9 shrink-0 items-center justify-center rounded-md border text-xs font-semibold transition",
        "px-2",
        active
          ? "border-line bg-action text-on-action"
          : "border-line bg-subtle text-ink hover:border-line hover:bg-subtle",
        disabled
          ? "cursor-not-allowed opacity-40 hover:border-line hover:bg-subtle"
          : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}

function ToolButton({ tool, active, onClick }) {
  return (
    <button
      type="button"
      data-tool={tool.id} disabled={!tool.enabled}
      onClick={() => {
        if (tool.enabled) {
          onClick(tool.id);
        }
      }}
      title={
        tool.enabled
          ? `${tool.label} (${tool.shortcut})`
          : `${tool.label} — coming soon`
      }
      aria-pressed={active}
      className={[
        "flex h-8 w-full shrink-0 items-center gap-2 rounded-md border px-2 text-left transition focus-visible:outline-offset-[-2px]",
        active
          ? "border-line bg-action text-on-action"
          : "border-transparent bg-surface text-muted hover:border-line hover:bg-subtle hover:text-ink",
        !tool.enabled
          ? "cursor-not-allowed opacity-35 hover:border-transparent hover:bg-surface hover:text-muted"
          : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <tool.icon size={16} className="shrink-0" aria-hidden="true" />

      <span className="whitespace-nowrap text-xs font-medium">
        {tool.label}
      </span>
    </button>
  );
}

function OutlineControls() {
  const enabled = useFashionEditorStore(outlineAssist);
  const setFill = useFashionEditorStore(state => state.setFillSettings);
  const setTool = useFashionEditorStore(state => state.setActiveTool);
  return <div className="flex shrink-0 items-center gap-2 text-xs">
    <button type="button" aria-pressed={enabled} title="Smooth strokes and join the ends when you finish near the start"
      className="min-h-10 rounded-lg border border-line px-2 aria-pressed:bg-action aria-pressed:text-on-action"
      onClick={()=>setFill({autoClose:!enabled})}>Auto-close {enabled?"on":"off"}</button>
    <button type="button" onClick={()=>{setFill({mode:"solid",fillType:"solid",panelFabric:null});setTool(EDITOR_TOOLS.FILL);}}
      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line px-2 hover:bg-subtle">
      <PaintBucket size={15}/>Fill panel
    </button>
  </div>;
}

function PenControls() {
  const shape = useFashionEditorStore(state => state.shape);
  const setShape = useFashionEditorStore(state => state.setShapeSettings);
  const mode = shape.penMode || "freeform";
  const hints = { freeform: "Drag to draw a path.", curvature: "Tap to place anchors. Tap the last anchor again or press Enter to finish.",
    add: "Tap a pen path to insert an anchor. Drag an existing anchor to reshape it.", delete: "Tap an anchor to remove it. Each path needs two anchors." };
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    <select aria-label="Pen mode" className="h-9 rounded-md border border-line bg-surface px-2 text-ink"
      value={mode} onChange={e => setShape({ penMode: e.target.value })}>
      <option value="freeform">Freeform Pen</option><option value="curvature">Curvature Pen</option>
      <option value="add">Add Anchor Point</option><option value="delete">Delete Anchor Point</option>
    </select>
    {(mode==="freeform" || mode==="curvature") && <OutlineControls/>}
    {(mode === "freeform" || mode === "curvature") && <label>Width <input type="number" min="0.25" max="200" step="0.25"
      className="w-16 rounded border border-line bg-surface px-1" value={shape.strokeWidth}
      onChange={e => setShape({ strokeWidth: Math.max(0.25, Number(e.target.value)) })} /> px</label>}
    <span className="text-muted">{hints[mode]}</span>
  </div>;
}

function PanelSection({ title, children, action = null }) {
  return (
    <section className="border-b border-line p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
          {title}
        </h3>

        {action}
      </div>

      {children}
    </section>
  );
}

function SliderField({
  label,
  value,
  minimum,
  maximum,
  step = 1,
  suffix = "",
  onChange,
  onStart = null,
  onEnd = null,
  disabled = false,
}) {
  return (
    <label
      className={["block", disabled ? "opacity-50" : ""]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-muted">{label}</span>

        <span className="min-w-12 text-right text-xs font-semibold text-ink">
          {value}
          {suffix}
        </span>
      </div>

      <input
        type="range"
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(Number(event.target.value));
        }}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onBlur={onEnd}
        className="h-1.5 w-full cursor-pointer accent-action disabled:cursor-not-allowed"
      />
    </label>
  );
}

function LayerNameField({ layer, renameLayer }) {
  const [name, setName] = useState(layer.name);

  const [source, setSource] = useState({ id: layer.id, name: layer.name });
  if (source.id !== layer.id || source.name !== layer.name) {
    setSource({ id: layer.id, name: layer.name });
    setName(layer.name);
  }

  const commitName = useCallback(() => {
    const cleanedName = name.trim();

    if (!cleanedName) {
      setName(layer.name);

      return;
    }

    if (cleanedName !== layer.name) {
      renameLayer(layer.id, cleanedName);
    }
  }, [name, layer.id, layer.name, renameLayer]);

  return (
    <input
      aria-label={"Rename "+layer.name}
      value={name}
      onChange={(event) => {
        setName(event.target.value);
      }}
      onBlur={commitName}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }

        if (event.key === "Escape") {
          setName(layer.name);

          event.currentTarget.blur();
        }
      }}
      onClick={(event) => {
        event.stopPropagation();
      }}
      className="min-w-0 flex-1 border-none bg-transparent text-xs font-semibold text-ink outline-none"
    />
  );
}

function DocumentNameField({ documentData, setDocumentName }) {
  const [name, setName] = useState(documentData.name);

  const [source, setSource] = useState({ id: documentData.id, name: documentData.name });
  if (source.id !== documentData.id || source.name !== documentData.name) {
    setSource({ id: documentData.id, name: documentData.name });
    setName(documentData.name);
  }

  const commitName = useCallback(() => {
    const cleanedName = name.trim();

    if (!cleanedName) {
      setName(documentData.name);

      return;
    }

    if (cleanedName !== documentData.name) {
      setDocumentName(cleanedName);
    }
  }, [name, documentData.name, setDocumentName]);

  return (
    <input
      value={name}
      onChange={(event) => {
        setName(event.target.value);
      }}
      onBlur={commitName}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }

        if (event.key === "Escape") {
          setName(documentData.name);

          event.currentTarget.blur();
        }
      }}
      className="h-7 w-full min-w-0 truncate rounded-md border border-transparent bg-transparent px-1 text-base font-semibold text-ink outline-none hover:border-line focus:border-line focus:bg-surface md:text-sm"
      aria-label="Document name"
    />
  );
}

export {
  HeaderButton,
  ToolButton,
  OutlineControls,
  PenControls,
  PanelSection,
  SliderField,
  LayerNameField,
  DocumentNameField
};
