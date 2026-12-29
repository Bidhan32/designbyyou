import useShowcaseEditor from "./useShowcaseEditor";

export default function CustomizeDesign({designId}) {
  const {openEditor,openingEditor,editorError}=useShowcaseEditor(designId);
  return <>
    <button type="button" className="mt-3 min-h-11 w-full rounded-md border border-action px-2 py-2 text-sm font-semibold text-action hover:bg-subtle disabled:opacity-60" disabled={openingEditor}
      onClick={()=>openEditor()}>{openingEditor?"Opening editor...":"Customize in Fashion Editor"}</button>
    {editorError && <p role="alert" className="mt-2 break-words text-xs text-action">{editorError}</p>}
  </>;
}
