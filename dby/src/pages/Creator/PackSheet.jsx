import {tables} from "./studioDesign";
import "./DesignWorkspace.css";
const headings={materials:"Bill of materials",measurements:"Garment measurements"};
const text=value=>value||"—";

export default function PackSheet({pack,figures}){
  const count=Object.values(figures).filter(Boolean).length;
  return <article className="pack-sheet pack-print space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-current pb-3">
      <b className="font-serif text-xl tracking-wide">DESIGNBYYOU</b>
      <span className="text-xs font-bold uppercase tracking-widest">Technical pack · Rev {text(pack.version)}</span>
    </div>
    <h3 className="font-serif text-3xl">{pack.style||"Untitled style"}</h3>
    <p>Style code {text(pack.code)} · Season {text(pack.season)}</p>
    <div className="pack-figures grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3" data-count={count}>
      {Object.entries(figures).map(([label,src])=>src?<figure key={label}>
        <img className="h-52 w-full rounded-lg border border-line object-contain" alt={label} src={src}/>
        <figcaption className="py-1 text-xs font-bold">{label}</figcaption>
      </figure>:null)}
    </div>
    <p className="text-xs">Visual references only. Verify generated details, dimensions and construction with a sample before production.</p>
    <div className="specs space-y-4">
      <p className="border-b border-line pb-2 font-semibold">{text(pack.style)} / {text(pack.code)} · Rev {text(pack.version)}</p>
      {Object.keys(tables).map(name=><section key={name}>
        <h3 className="mb-2 font-serif text-xl">{headings[name]} {name==="measurements"?"("+pack.units+")":""}</h3>
        <table className="text-xs">
          <thead><tr>{tables[name].map(label=><th key={label}>{label}</th>)}</tr></thead>
          <tbody>{pack[name].map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{text(v)}</td>)}</tr>)}</tbody>
        </table>
      </section>)}
      <p className="text-sm font-bold">{pack.verified?"Measurements marked verified by the creator.":"Draft measurements · Verify on a physical sample before cutting."}</p>
      <h3 className="font-serif text-xl">Construction and finishing</h3>
      <p className="whitespace-pre-wrap">{text(pack.notes)}</p>
      <p className="text-xs">DesignByYou · dby.studio · A dash indicates an unspecified value.</p>
    </div>
  </article>;
}
