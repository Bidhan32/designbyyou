import {useLayoutEffect, useRef, useState} from "react";
import useModalFocus from "../../../components/useModalFocus";
import {createImageObject, loadImageAsset} from "../tools/ImageTool";
import {useFashionEditorStore} from "../useFashionEditorStore";
import {drawFigure, poses, tones} from "./croquis";

function Preview({options}) {
  const ref = useRef(null);
  useLayoutEffect(()=>drawFigure(ref.current, options),[options]);
  return <canvas ref={ref} width={192} height={480} className="mx-auto h-36 w-auto sm:h-48"/>;
}

function renderAsset(options) {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 2400;
  drawFigure(canvas,options);
  return {name: options.pose+" figure", dataUrl:canvas.toDataURL(), naturalWidth:960, naturalHeight:2400};
}

const button = "min-h-11 rounded-lg border border-line px-3 text-sm font-semibold hover:bg-subtle";
export default function IllustrationLibrary({guide, onClose, onDone}) {
  const dialog = useModalFocus(true,onClose);
  const layer = useFashionEditorStore(state=>state.layers.find(item=>item.id===guide?.layerId));
  const previous = guide?.metadata.croquis;
  const [frame,setFrame] = useState(previous?.frame || "Feminine");
  const [hair,setHair] = useState(previous?.hair || "Bun");
  const [tone,setTone] = useState(previous?.tone ?? 1);
  const [pose,setPose] = useState(previous?.pose || poses[0]);
  const [opacity,setOpacity] = useState(layer?.opacity ?? .85);
  const [upload,setUpload] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const input = useRef(null);
  const custom = pose==="Upload";
  const source = upload?.dataUrl || (previous?.pose==="Upload" ? guide.src : null);
  async function chooseFile(event) {
    const file = event.target.files?.[0];
    event.target.value="";
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      if(!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG or WebP image.");
      setUpload(await loadImageAsset(file));
      setPose("Upload");
    } catch(e) { setError(e.message || "Unable to open this image."); }
    finally { setBusy(false); }
  }
  function apply(){
    try {
      const settings = {frame,hair,tone,pose,opacity};
      const asset = custom ? upload || {dataUrl:source,naturalWidth:guide.naturalWidth,naturalHeight:guide.naturalHeight,name:"Uploaded figure"} : renderAsset(settings);
      const state = useFashionEditorStore.getState();
      const doc = state.document;
      const scale = .96*Math.min(doc.width/asset.naturalWidth,doc.height/asset.naturalHeight);
      const width = asset.naturalWidth*scale, height = asset.naturalHeight*scale;
      const image = createImageObject({id:"guide",layerId:state.activeLayerId,asset,
        bounds:{x:(doc.width-width)/2,y:(doc.height-height)/2,width,height}});
      state.setIllustrationFigure(image,settings);
      onDone();
    } catch(e) {setError(e.message || "Could not add the figure.");}
  }
  return <div className="fixed inset-0 z-[210] grid place-items-center bg-black/60 sm:p-3">
    <section ref={dialog} role="dialog" aria-modal="true" aria-label="Fashion Illustration" tabIndex={-1}
      className="flex max-h-dvh w-full max-w-3xl flex-col overflow-hidden border border-line bg-surface pt-[env(safe-area-inset-top)] text-ink shadow-2xl sm:max-h-[94dvh] sm:rounded-2xl">
      <header className="flex items-center justify-between border-b border-line px-4 py-2">
        <h2 className="font-semibold">Fashion Illustration</h2>
        <button className={button} onClick={onClose}>Close</button>
      </header>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain p-4 text-sm">
        <p className="text-muted">Draw over a locked figure. Use Layers to hide it before exporting. Changing the pose keeps your strokes in place.</p>
        <div className="grid grid-cols-2 gap-3">
          {[[ "Body shape",frame,setFrame,["Feminine","Curvy","Masculine"] ],["Hair",hair,setHair,["Bun","Short","Waves","None"]]].map(([label,value,set,items])=>
            <label key={label}>{label}<select className={button+" mt-1 block w-full bg-surface"} value={value}
              onChange={e=>{set(e.target.value); if(custom)setPose("Front");}}>
              {items.map(item=><option key={item}>{item}</option>)}</select></label>)}
        </div>
        <fieldset><legend>Skin tone</legend>
          <div className="flex">{tones.map((color,i)=><button key={color} aria-label={"Tone "+(i+1)} aria-pressed={!custom && tone===i}
            onClick={()=>{setTone(i);if(custom)setPose("Front");}} className="grid size-11 place-items-center">
            <span style={{backgroundColor:color}} className={"size-7 rounded-full border border-line "+(!custom && tone===i?"ring-2 ring-ink ring-offset-2":"")}/>
          </button>)}</div>
        </fieldset>
        <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 sm:grid-cols-5">
          {poses.map(item=><button key={item} aria-pressed={pose===item} onClick={()=>setPose(item)}
            className="overflow-hidden rounded-xl border border-line bg-subtle pb-2 font-medium aria-pressed:ring-2 aria-pressed:ring-action">
            <span className="mb-2 block bg-[#faf5ee]"><Preview options={{frame,tone,hair,pose:item}}/></span>
            {item}{pose===item?" ✓":""}
          </button>)}
        </div>
        <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseFile}/>
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={busy} className={button} onClick={()=>input.current.click()}>{busy?"Opening…":"Upload your own figure"}</button>
          {source && <button className={button+" flex items-center gap-2"} aria-pressed={custom} onClick={()=>setPose("Upload")}>
            <img className="h-14 w-14 object-contain" alt="" src={source}/>My figure {custom?"✓":""}</button>}
        </div>
        <label className="flex flex-wrap items-center gap-x-3">Figure opacity {Math.round(opacity*100)}%
          <input className="h-11 min-w-28 flex-1" type="range" min="10" max="100" value={Math.round(opacity*100)} onChange={e=>setOpacity(Number(e.target.value)/100)}/>
        </label>
        {guide && <button className={button} onClick={()=>{useFashionEditorStore.getState().setIllustrationFigure(null);onClose();}}>Remove figure</button>}
      </div>
      {error && <p role="alert" className="px-4 py-2 text-sm">{error}</p>}
      <footer className="flex items-center justify-between gap-2 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-sm">
        <span>{custom?"My figure":pose}</span>
        <button className="min-h-11 rounded-lg bg-action px-4 font-semibold text-on-action disabled:opacity-50" disabled={busy} onClick={apply}>
          {guide?"Update figure":"Start drawing"}</button>
      </footer>
    </section>
  </div>;
}
