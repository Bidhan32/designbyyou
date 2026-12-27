import UZIP from "uzip";
import {pagesFor,titles} from "./packPages.js";
import {fabricFields} from "./packFabrics.js";
import {sampleReady,sizingFor} from "./packSizing.js";

const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const mime="application/vnd.openxmlformats-officedocument.spreadsheetml";
const escape=value=>String(value??"").replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,"")
  .replace(/_x[\da-f]{4}_/gi,s=>"_x005F_"+s.slice(1)).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function rows(pack,p){
  const data=[[p.title||titles[p.kind],p.view]];
  switch(p.kind){
    case "materials": data.push(["Component","Material / finish","Colour / code","Quantity"],...pack.materials);break;
    case "measurements":{
      const {base,sizes,steps,arrows}=sizingFor(pack);
      data.push(["Units",pack.units,"Sample size",base,pack.verified&&sampleReady(pack)?"Sample checked ("+base+") only":"Unverified"],
        ["Point of measure",...sizes,"Tolerance","Step","View"]);
      pack.measurements.forEach(([label,...cells],i)=>data.push([label,...cells,steps[i],arrows[i]?.view].map((v,j)=>
        j&&j<=sizes.length&&/^-?\d+(\.\d+)?$/.test(v)&&v.length<16?Number(v):v)));
      break;
    }
    case "construction":data.push(["Instructions",pack.notes]);break;
    case "fabric":for(const [key,title] of Object.entries(fabricFields))data.push([title,p.fabric[key]]);break;
    case "colourway": data.push(["Placement","Name","Code","Hex"],...p.colours.map(c=>[c.placement,c.name,c.code,c.hex]));break;
    case "detail":data.push(["Marker","Label","Instructions","X (%)","Y (%)"],...(p.pins||[]).map((pin,i)=>[i+1,pin.label,pin.note,pin.x,pin.y]));break;
    case "overview":case "drawings":case "cover":data.push(["Images","See the corresponding PDF page."]);break;
  }
  if(p.note)data.push(["Notes",p.note]);
  return data;
}
function sheet(data){
  // Only numeric dimensions and coordinates become numbers. User strings are never formulas.
  return '<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="32" customWidth="1"/><col min="2" max="2" width="45" customWidth="1"/><col min="3" max="20" width="23" customWidth="1"/></cols><sheetData>'+
    data.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{
      const cell='<c r="'+String.fromCharCode(65+j)+(i+1)+'"';
      return typeof v==="number"?cell+'><v>'+v+'</v></c>':cell+' t="inlineStr"><is><t xml:space="preserve">'+escape(v)+'</t></is></c>';
    }).join("")+'</row>').join("")+'</sheetData></worksheet>';
}
export function workbook(pack){
  const tabs=[["Style",[["Style",pack.style],["Brand",pack.brand?.name],["Contact",pack.brand?.contact],["Code",pack.code],["Season",pack.season],["Revision",pack.version],["Production","Verify against a physical sample."]]],
    ...pagesFor(pack).map((p,i)=>[(i+1)+" "+titles[p.kind],rows(pack,p)])];
  const files={};
  const put=(path,xml)=>{files[path]=new TextEncoder().encode(xml);};
  const links=items=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+items.map(([type,target],i)=>'<Relationship Id="r'+i+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join("")+'</Relationships>';
  const path=i=>"worksheets/sheet"+i+".xml";
  put("_rels/.rels",links([["officeDocument","xl/workbook.xml"]]));
  put("xl/_rels/workbook.xml.rels",links(tabs.map((_,i)=>["worksheet",path(i)])));
  put("xl/workbook.xml",'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets>'+tabs.map(([name,data],i)=>{
    put("xl/"+path(i),sheet(data));
    return '<sheet name="'+name.slice(0,31)+'" sheetId="'+(i+1)+'" r:id="r'+i+'"/>';
  }).join("")+'</sheets></workbook>');
  put("[Content_Types].xml",'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="'+mime+'.sheet.main+xml"/>'+tabs.map((_,i)=>'<Override PartName="/xl/'+path(i)+'" ContentType="'+mime+'.worksheet+xml"/>').join("")+'</Types>');
  return UZIP.encode(files,true);
}
export function downloadExcel(pack,name){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([workbook(pack)],{type:mime+".sheet"}));
  a.download=name+".xlsx";
  document.body.append(a);
  a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
