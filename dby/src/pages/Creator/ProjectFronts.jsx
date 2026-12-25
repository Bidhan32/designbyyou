import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import API from "../../api/axios";
import { getGarment3DConfig } from "../sketches/templates/GarmentTemplateRegistry";

const Snapshot = lazy(() => import("../sketches/editor/Garment3DViewer").then(module => ({ default: module.GarmentFrontSnapshot })));
const root = "/creators/runway";

// Render one model at a time. Later visits use the stored image.
function PrepareFront({ item, finish }) {
  const [data, setData] = useState(null);
  const [image, setImage] = useState(null);
  const ended=useRef(false);
  const complete=useCallback(success=>{
    if(ended.current)return;
    ended.current=true;
    finish(success);
  },[finish]);
  const failed = useCallback(() => complete(false), [complete]);
  const ready = useCallback(url => url ? setImage(url) : failed(), [failed]);
  useEffect(() => {
    const controller = new AbortController();
    API.get(root + "/project-front-data", { params: item, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setData(data); })
      .catch(() => { if (!controller.signal.aborted) failed(); });
    const timeout = setTimeout(failed, 60000);
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [item, failed]);

  useEffect(() => {
    if (!image) return;
    const controller = new AbortController();
    async function save() {
      const blob = await (await fetch(image, { signal: controller.signal })).blob();
      const form = new FormData();
      for (const key of ["project_id", "object_key", "appearance"]) form.append(key, item[key]);
      form.append("image", blob, "front.png");
      await API.post(root + "/project-fronts", form, { signal: controller.signal });
      if (!controller.signal.aborted) complete(true);
    }
    save().catch(() => { if (!controller.signal.aborted) failed(); });
    return () => controller.abort();
  }, [image, item, complete, failed]);

  if (!data || image) return null;
  return <div className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" aria-hidden="true">
    <div style={{ width: 768, height: 960 }}><Suspense fallback={null}>
      <Snapshot modelUrl={getGarment3DConfig(data.model).url} templateId={data.model}
        hardware={data.hardware} shape={data.shape} colours={data.colours} artwork={data.artwork} ready={ready} failed={failed} />
    </Suspense></div>
  </div>;
}

export default function ProjectFronts({ onSaved }) {
  const [queue, setQueue] = useState([]);
  const [errors, setErrors] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const hasSaved = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    if(!window.WebGL2RenderingContext)return;
    API.get(root + "/pending-project-fronts", { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setQueue(data.filter(item => getGarment3DConfig(item.model)?.url)); })
      .catch(() => { if (!controller.signal.aborted) setErrors(true); });
    return () => controller.abort();
  }, [attempt]);
  const finish = useCallback(saved => {
    if (saved) hasSaved.current = true;
    else setErrors(true);
    setQueue(items => items.slice(1));
  }, []);
  useEffect(() => {
    if (!queue.length && hasSaved.current) {
      hasSaved.current = false;
      onSaved();
    }
  }, [queue, onSaved]);
  const item = queue[0];
  return item ? <>
    <p role="status">Preparing project garment fronts…</p>
    <PrepareFront key={JSON.stringify(item)} item={item} finish={finish} />
  </> : errors ? <p role="status">Some project fronts could not load. <button onClick={() => { setErrors(false); setAttempt(n => n + 1); }}>Retry</button></p> : null;
}
