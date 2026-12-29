import { useEffect, useState } from "react";
import { Upload } from "lucide-react";
import BookingReferenceGallery from "./BookingReferenceGallery";

function Photo({file,index,remove}){
  const [src,setSrc]=useState("");
  useEffect(()=>{
    const url=URL.createObjectURL(file);
    // File identity changes when removing an earlier photo.
    const ready=requestAnimationFrame(()=>setSrc(url));
    return ()=>{cancelAnimationFrame(ready);URL.revokeObjectURL(url);};
  },[file]);
  return <div>
    <BookingReferenceGallery compact title={"Photo "+(index+1)} images={[{label:"Photo "+(index+1),src}]}/>
    <button type="button" className="min-h-11 underline" onClick={remove}>Remove image {index+1}</button>
  </div>;
}

export default function BookingReferenceInput({ file, onChange, disabled, limit=3 }) {
  const [error,setError]=useState("");
  const files=file || [];
  return <fieldset disabled={disabled} className="mt-4 min-w-0 space-y-2 text-sm">
    <legend className="font-semibold">Reference images (optional)</legend>
    <p className="text-muted">Share up to {limit} {limit===1?"photo":"photos"} with your designer. JPG, PNG or WebP.</p>
    {files.length<limit && <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md bg-action px-5 py-2.5 font-semibold text-on-action focus-within:ring-4">
      <Upload size={17} aria-hidden="true" />
      {files.length?"Add another image":"Upload reference image"}
      <input className="sr-only" type="file" multiple={limit-files.length>1} accept="image/jpeg,image/png,image/webp"
        onChange={event=>{
          const selected=Array.from(event.target.files);
          event.target.value="";
          if(!selected.length)return;
          if(files.length+selected.length>limit)return setError("Choose up to "+limit+" photos in total.");
          if(selected.some(f=>!f.size || !["image/jpeg","image/png","image/webp"].includes(f.type)))
            return setError("Choose a JPG, PNG or WebP image.");
          setError("");
          onChange([...files,...selected]);
        }}/>
    </label>}
    {error && <p role="alert" className="text-action">{error}</p>}
    <div className="flex flex-wrap gap-3">{files.map((item,i)=><Photo key={i} file={item} index={i}
      remove={()=>{onChange(files.filter((_,j)=>i!==j));setError("");}}/>)}</div>
  </fieldset>;
}
