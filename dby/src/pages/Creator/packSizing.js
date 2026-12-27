export const standardSizes=["XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL"];
export const measurementViews=["Front","Back","Front flat","Back flat","Side","Sketch"];
export const maxSizes=16;
export const sizingFor=pack=>pack.sizing??{
  sizes:["S","M","L"],base:"M",
  steps:pack.measurements.map(()=>""),arrows:pack.measurements.map(()=>null)
};

export function dimension(value,tolerance=false,signed=false){
  let s=value.trim();
  if(tolerance)s=s.replace(/^(?:±|\+\/-)\s*/,"");
  if(s.includes(",")&&!s.includes("."))s=s.replace(",",".");
  const fraction=s.match(/^(?:(\d+)\s+)?(\d+)\/([1-9]\d*)$/);
  if(fraction)return Number(fraction[1]||0)+Number(fraction[2])/Number(fraction[3]);
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)||(!signed&&s.startsWith("-")))return NaN;
  return Number(s);
}
function format(n){
  if(!Number.isFinite(n)||Math.abs(n)>1000000)throw new Error("Check the dimensions. A value is too large.");
  const rounded=Number(n.toFixed(6));
  if(n!==0&&!rounded)throw new Error("A dimension is too small to convert accurately.");
  return String(rounded);
}

export function convertChart(pack,units){
  if(units===pack.units)return pack;
  const sizing=sizingFor(pack);
  const headers=[...sizing.sizes,"Tolerance"];
  const convert=(value,i,label,tolerance=false,signed=false)=>{
    if(!value.trim())return value;
    const n=dimension(value,tolerance,signed);
    if(!Number.isFinite(n))throw new Error("Check row "+(i+1)+" ("+label+"). Enter a number without units. Nothing was converted.");
    const prefix=tolerance&&/^(±|\+\/-)/.test(value.trim())?"±":"";
    return prefix+format(units==="in"?n/2.54:n*2.54);
  };
  const measurements=pack.measurements.map((row,i)=>row.map((v,j)=>j?convert(v,i,headers[j-1],j===row.length-1):v));
  const steps=sizing.steps.map((v,i)=>convert(v,i,"Step",false,true));
  return {...pack,measurements,units,sizing:{...sizing,steps},verified:false};
}

// Column order defines the grading sequence. Match labels to keep values attached to sizes.
export function resizeChart(pack,sizes){
  const sizing=sizingFor(pack);
  const labels=sizes.map(s=>s.trim());
  if(!labels.length||labels.length>maxSizes||labels.some(s=>!s||s.length>16)||
    new Set(labels.map(s=>s.toUpperCase())).size!==labels.length)throw new Error("Use distinct size names, up to 16 characters each.");
  const measurements=pack.measurements.map(row=>[row[0],...labels.map(label=>{
    const index=sizing.sizes.indexOf(label);
    return index<0?"":row[index+1];
  }),row.at(-1)]);
  return {...pack,measurements,verified:false,sizing:{...sizing,sizes:labels,base:labels.includes(sizing.base)?sizing.base:labels[0]}};
}

export function gradedRow(pack,i,replace=false){
  const {sizes,base,steps}=sizingFor(pack);
  const origin=sizes.indexOf(base);
  const row=pack.measurements[i];
  const sample=dimension(row[origin+1]), step=dimension(steps[i],false,true);
  if(!(sample>0)||!Number.isFinite(step))throw new Error("Enter a positive "+base+" measurement and a numeric grade step.");
  return [row[0],...sizes.map((_,j)=>{
    if(j===origin||(!replace&&row[j+1].trim()))return row[j+1];
    const value=sample+(j-origin)*step;
    if(!(value>0))throw new Error("The grade would produce a zero or negative measurement.");
    return format(value);
  }),row.at(-1)];
}

export function chartProblems(pack,complete=false){
  const {base,sizes,steps}=sizingFor(pack);
  const issues=[];
  if(!pack.measurements.length)issues.push("Add a point of measure.");
  pack.measurements.forEach((row,i)=>{
    const label=row[0].trim()||"Row "+(i+1);
    if(!row[0].trim())issues.push(label+" needs a point name.");
    sizes.forEach((size,j)=>{
      const value=row[j+1];
      if(!complete&&size!==base&&value==="")return;
      const n=dimension(value);
      if(!Number.isFinite(n)||n<=0)issues.push(label+" ("+size+") needs a positive measurement.");
    });
    if(!Number.isFinite(dimension(row.at(-1),true)))issues.push(label+" needs a non-negative tolerance.");
    if(steps[i]&&!Number.isFinite(dimension(steps[i],false,true)))issues.push(label+" needs a numeric grade step.");
  });
  return issues;
}
export const sampleReady=pack=>chartProblems(pack).length===0;

export function replaceChart(pack,measurements){
  const next={...pack,measurements,units:"cm",verified:false};
  delete next.sizing;
  return next;
}
