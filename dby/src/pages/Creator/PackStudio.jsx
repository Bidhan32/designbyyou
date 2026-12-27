import {FabricInputs,ColourInputs} from "./PackMaterials";
import {swatches} from "./packFabrics";
import {DetailControls} from "./PackDetails";
import {useDetails,limit} from "./useDetails";
import {useRef,useState,useEffect} from "react";
import {ArrowUp,ArrowDown,Copy,Trash2,Minus,Plus,FileText} from "lucide-react";
import {PackPage} from "./PackSheet";
import {figuresFor,makePage,pageLimit,pagesFor,titles} from "./packPages";

const clamp = n => Math.min(250,Math.max(70,Math.round(n)));
const distance = ([a,b]) => Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);

function Thumbnail({pack,page,figures}){
  const entries=figuresFor(page,figures).slice(0,2);
  const rows=pack[page.kind];
  if(page.kind==="fabric"&&figures[page.view])return <span><img src={figures[page.view]} alt=""/></span>;
  if(page.kind==="colourway"&&page.colours.length)return <span aria-hidden="true"><i className="pf-mini">
    {page.colours.map((c,i)=><b key={i} style={{backgroundColor:c.hex}}/>)}</i></span>;
  return <span aria-hidden="true">
    {entries.length ? <i className="tp-mini-images">{entries.map(([label,src])=><img key={label} src={src} alt=""/>)}</i>
      : Array.isArray(rows) ? <i className="tp-mini-grid">{rows.slice(0,5).map((row,i)=><small key={i}>{row.join(" | ")}</small>)}</i>
      : (page.note || (page.kind==="construction" && pack.notes)) ? <i className="tp-mini-text">{page.note||pack.notes}</i> : <FileText/>}
  </span>;
}

function Canvas({page,index,total,pack,figures,editor}) {
  const [zoom,setZoom]=useState(100);
  const pinch=useRef(null);
  return <div className="tp-canvas">
    <div className="tp-controls">
      <span>Page {index+1} / {total}</span>
      {editor&&page.pins?.length>0&&page.pins.length<limit&&<button type="button" className="pd-place" aria-pressed={editor.placing}
        onClick={()=>editor.place(!editor.placing)}>{editor.placing?"Cancel":"+ Add marker"}</button>}
      <button type="button" aria-label="Zoom out" disabled={zoom<=70} onClick={()=>setZoom(clamp(zoom-10))}><Minus/></button>
      <button type="button" aria-label="Fit page width" onClick={()=>setZoom(100)}>{zoom}% · Fit</button>
      <button type="button" aria-label="Zoom in" disabled={zoom>=250} onClick={()=>setZoom(clamp(zoom+10))}><Plus/></button>
    </div>
    {editor&&<p className="pd-guidance" role="status">{editor.placing||!page.pins?.length?"Tap a garment feature to create a numbered close-up.":"Tap to reposition the selected target. Drag its number to adjust the arrow. Use Add marker for another detail."}</p>}
    <div className="tp-scroll" tabIndex={0} aria-label="Page preview"
      onTouchStart={e=>{if(e.touches.length===2)pinch.current=zoom/Math.max(1,distance(e.touches));}}
      onTouchMove={e=>{if(e.touches.length===2 && pinch.current)setZoom(clamp(distance(e.touches)*pinch.current));}}
      onTouchEnd={()=>{pinch.current=null;}} onTouchCancel={()=>{pinch.current=null;}}>
      <div style={{width:zoom+"%",margin:"auto"}}><PackPage {...{page,index,total,pack,figures,editor}}/></div>
    </div>
  </div>;
}

export default function PackStudio({pack,figures,index,select,change,children,uploadDetail}){
  const pages=pagesFor(pack), page=pages[index],full=pages.length>=pageLimit;
  const rail=useRef(null);
  useEffect(()=>{
    const list=rail.current, item=list.children[index];
    if(!item)return;
    if(list.scrollWidth>list.clientWidth)list.scrollLeft=item.offsetLeft-(list.clientWidth-item.offsetWidth)/2;
    else list.scrollTop=item.offsetTop-(list.clientHeight-item.offsetHeight)/2;
  },[index,pages.length]);
  function go(i,next){
    controls.select(0);
    if(next)change({...pack,pages:next},i);
    else select(i);

  }
  function insert(item){
    const next=pages.slice();
    next.splice(index+1,0,item);
    go(index+1,next);
  }
  function move(by){
    const next=pages.slice();
    next.splice(index,1);
    next.splice(index+by,0,page);
    go(index+by,next);
  }
  function edit(data){
    change({...pack,pages:pages.map((p,i)=>i===index?{...p,...data}:p)},index);
  }
  const controls=useDetails(page,edit);
  const editor=page.kind==="detail" && figures[page.view]?controls:null;
  const marked=!!page.pins?.length;
  const uniqueCover=page.kind==="overview" && pages.filter(p=>p.kind==="overview").length===1;
  const action=(label,Icon,disabled,click)=><button type="button" title={label} aria-label={label} disabled={disabled} onClick={click}><Icon size={17}/></button>;
  return <div className="tp-layout">
    <div className="tp-pages">
      <label><span className="sr-only">Add page</span>
        <select aria-label="Add page" value="" disabled={full} onChange={e=>insert(makePage(e.target.value,e.target.value==="detail"?"Front":""))}>
          <option value="" disabled>{full?"20 pages":"+ Add page"}</option>
          {Object.entries(titles).map(([k,title])=><option key={k} value={k}>{title}</option>)}
        </select>
      </label>
      <div ref={rail} className="tp-list" role="group" aria-label="Pages">
        {pages.map((p,i)=>{

          return <button key={i} type="button" aria-current={i===index?"page":undefined} onClick={()=>go(i)}>
            <Thumbnail pack={pack} page={p} figures={figures}/>
            <b>{String(i+1).padStart(2,"0")} · {p.title.trim()||titles[p.kind]}</b>
          </button>;
        })}
      </div>
    </div>
    <Canvas key={index} {...{pack,figures,index,page,total:pages.length,editor}}/>
    <aside key={"settings-"+index} className="tp-inspector space-y-3">
      {page.kind!=="detail"&&<button type="button" className="pd-add w-full" disabled={full}
        onClick={()=>insert({...makePage("detail","Front"),title:"Construction details"})}>+ Add construction details</button>}
      <div className="tp-controls">
        <strong>Page {index+1}</strong>
        {action("Move page earlier",ArrowUp,!index,()=>move(-1))}
        {action("Move page later",ArrowDown,index===pages.length-1,()=>move(1))}
        {action("Duplicate page",Copy,full,()=>insert({...page,title:(page.title+" copy").slice(0,64)}))}
        {action("Delete page",Trash2,uniqueCover,()=>go(Math.min(index,pages.length-2),pages.filter((_,i)=>i!==index)))}
      </div>
      <label>Page title<input maxLength={64} value={page.title} onChange={e=>edit({title:e.target.value})}/></label>
      {page.kind==="fabric" && <FabricInputs {...{page,edit,figures}} upload={file=>uploadDetail(file,true)}/>}
      {page.kind==="colourway" && <ColourInputs {...{page,edit,figures}}/>}
      {page.kind==="detail" && <>
      <label>Reference<select value={page.view} onChange={e=>{
        if(!marked||window.confirm("Change image and clear the markers on this page?"))edit({view:e.target.value,pins:[]});
      }}>
        {!figures[page.view] && <option disabled>{page.view}</option>}
        {Object.keys(figures).filter(k=>figures[k]&&k!=="Brand logo"&&!swatches.includes(k)).map(k=><option key={k}>{k}</option>)}
      </select></label>
      <label>Upload a close-up<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
        const file=e.target.files[0];e.target.value="";
        if(file&&(!marked||window.confirm("Replace this image and clear its markers?")))uploadDetail(file);
      }}/></label>
      {editor&&<DetailControls page={page} editor={editor} src={figures[page.view]}/>}
      </>}
      <label>Page notes<textarea rows={3} maxLength={1500} value={page.note} onChange={e=>edit({note:e.target.value})}/></label>
      <p className="text-xs text-muted">Fabric and colourway copies are independent. Other copies share garment specifications.{uniqueCover?" Keep one garment views page for booking.":""}</p>
      {children}
    </aside>
  </div>;
}
