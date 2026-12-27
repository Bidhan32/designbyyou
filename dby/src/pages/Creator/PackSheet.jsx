import {MeasurementSheet} from "./PackMeasurements";
import {FabricSheet,ColourSheet} from "./PackMaterials";
import {DetailFigure} from "./PackDetails";
import {tables} from "./studioDesign";
import {pagesFor, figuresFor, titles} from "./packPages";
import "./DesignWorkspace.css";
import "./PackStudio.css";

const num = n => String(n).padStart(2,"0");

export function PackPage({pack, figures, page, index, total, editor}) {
  const views = figuresFor(page,figures);
  const table = page.kind === "materials";
  return <section className="tp-paper">
    <div className="tp-brand"><strong>{pack.brand?.logo&&figures["Brand logo"]&&<img className="tp-logo" src={figures["Brand logo"]} alt="Brand logo"/>}{pack.brand?.name.trim()||"DESIGNBYYOU"}</strong><span>TECHNICAL PACK &nbsp; / &nbsp; {num(index+1)} of {num(total)}</span></div>
    <h3>{pack.style || "Untitled style"}</h3>
    <dl>{[["Style code",pack.code],["Season",pack.season],["Revision",pack.version]].map(([k,v])=>
      <div key={k}><dt>{k}</dt><dd>{v||"—"}</dd></div>)}</dl>
    <h4>{page.title.trim() || titles[page.kind]}{page.kind==="measurements" && " ("+pack.units+")"}</h4>
    {page.kind==="fabric" && <FabricSheet {...{page,figures}}/>}
    {page.kind==="colourway" && <ColourSheet page={page}/>}
    {page.kind==="detail" && views.length && (editor || page.pins?.length) ?
      <DetailFigure src={views[0][1]} page={page} editor={editor}/> :
      views.length>0 && <div className="tp-views" data-count={views.length}>
      {views.map(([label,src])=><figure key={label}><img alt={label} src={src}/><figcaption>{label}</figcaption></figure>)}
    </div>}
    {page.kind==="drawings" && !views.length && <p>Add technical flats on the garment views page.</p>}
    {page.kind==="detail" && !views.length && <p>Missing reference — {page.view}</p>}
    {table && <table>
      <thead><tr>{tables[page.kind].map(col=><th key={col}>{col}</th>)}</tr></thead>
      <tbody>{pack[page.kind].map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v||"—"}</td>)}</tr>)}</tbody>
    </table>}
    {page.kind==="measurements" && <MeasurementSheet {...{pack,figures}}/>}
    {page.kind==="construction" && <p>{pack.notes||"Construction details pending."}</p>}
    {page.note && <p>{page.note}</p>}
    <div className="tp-foot">{pack.brand?.contact.trim()||"dby.studio"} &nbsp; / &nbsp; Verify materials, dimensions and construction against a sample before production.</div>
  </section>;
}

export default function PackSheet({pack,figures}) {
  const pages = pagesFor(pack);
  return <article className="pack-sheet pack-print">
    {pages.map((page,index)=><PackPage key={index} {...{pack,figures,page,index,total:pages.length}}/>)}
  </article>;
}
