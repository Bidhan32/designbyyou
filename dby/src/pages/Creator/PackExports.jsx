import {useState} from "react";

export default function PackExports({pack,root,index,prepare,disabled,className}){
  const [error,say]=useState("");
  const [busy,lock]=useState(false);
  const name=[pack.code,pack.style,pack.version].filter(Boolean).join("-").replace(/[^\p{L}\p{N} ._-]/gu,"").slice(0,110)||"Technical pack";
  async function output(kind){
    say("");lock(true);
    try{
      if(kind==="excel"){
        (await import("./packExcel")).downloadExcel(pack,name);
        return;
      }
      prepare?.();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const pages=[...root.current.querySelectorAll(".pack-print .tp-paper")];
      const selected=kind==="page"?[pages[index]]:pages;
      if(!selected.length||!selected[0])throw new Error();
      await Promise.all(selected.flatMap(p=>[...p.querySelectorAll("img")].map(img=>img.decode())));
      const title=document.title;
      try{
        document.title=name+(kind==="page"?"-page-"+(index+1):"");
        pages.forEach(p=>p.classList.toggle("no-print",!selected.includes(p)));
        window.print();
      }finally{
        document.title=title;
        pages.forEach(p=>p.classList.remove("no-print"));
      }
    }catch{say("Export failed. Check that your images loaded and try again.");}
    finally{lock(false);}
  }
  return <>
    <button type="button" disabled={busy||disabled} className={className} onClick={()=>output("pdf")}>Print / Save PDF</button>
    {index!=null&&<button type="button" disabled={busy||disabled} className={className} onClick={()=>output("page")}>PDF page {index+1}</button>}
    <button type="button" disabled={busy} className={className} onClick={()=>output("excel")}>Export Excel</button>
    {error&&<span role="alert">{error}</span>}
  </>;
}
