"use strict";

const sharp = require("sharp");

const closeUps=["Close-up 1","Close-up 2","Close-up 3","Close-up 4"];
const swatches=Array.from({length:6},(_,i)=>"Swatch "+(i+1));
const views = {
  "Technical pack": ["Front","Side","Back","Sketch","Front flat","Back flat","Detail","Campaign reference","Brand logo",...closeUps,...swatches],
  "Image to 3D": ["Result"],
  "Text to Image": ["Result"],
  "Sketch to Image": ["Result"],
  "Background Remover": ["Result"],
  "Pattern Extractor": ["Result"],
  "Costume Extractor": ["Front View", "Back View", "Left Side", "Right Side"],
  "Multi-View Generator": ["Front", "Front (original)", "Right Side", "Back"],
  "Virtual Try-On": ["Result"],
  "Uploaded design": ["Result"],
  "Fashion Editor": ["Result"],
};

async function sanitizeReference(reference, { allowUpload = false } = {}) {
  if (!reference || typeof reference.tool !== "string" || !Object.hasOwn(views, reference.tool)) return false;
  const { images } = reference;
  const technical = reference.tool === "Technical pack";
  if (technical && (!allowUpload || !validSpecs(reference.pack) || Object.keys(reference).length !== 3)) return false;
  if (!Array.isArray(images) || !images.length || images.length > (technical ? views["Technical pack"].length+1 : allowUpload ? 5 : 4)) return false;
  const labels = new Set();
  // Reject malformed references before starting any image decoders.
  for (const image of images) {
    const uploaded = allowUpload && (image?.label === "Uploaded reference" ||
      (!technical && ["Uploaded reference 2","Uploaded reference 3"].includes(image?.label)));
    if ((!uploaded && !views[reference.tool].includes(image?.label)) || labels.has(image.label)) return false;
    if (Object.keys(image).length !== 2 || typeof image.src !== "string" || image.src.length > 380000) return false;
    labels.add(image.label);
  }
  if (technical) {
    if (!!reference.pack.brand?.logo!==labels.has("Brand logo") || !labels.has("Front")) return false;
    if(reference.pack.sizing?.arrows.some(a=>a&&!labels.has(a.view)))return false;
    const details=new Set(reference.pack.pages?.filter(p=>p.view).map(p=>p.view));
    if([...details].some(view=>!labels.has(view)) || [...closeUps,...swatches].some(view=>labels.has(view)&&!details.has(view)))return false;
  }
  const cleanImages = [];
  for (const image of images) {
    const src = image.src;
    const match = /^data:image\/(webp|png|jpe?g|avif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(src);
    if (!match) return false;
    try {
      const [, format, payload] = match;
      const bytes = Buffer.from(payload, "base64");
      if ((format === "jpg" || format === "jpeg") && bytes.subarray(-2).toString("hex") !== "ffd9") return false;
      if (format === "webp" && (bytes.length < 12 || bytes.toString("ascii", 0, 4) !== "RIFF" ||
          bytes.toString("ascii", 8, 12) !== "WEBP" || bytes.readUInt32LE(4) !== bytes.length - 8)) return false;
      if (format === "png" && (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
          bytes.subarray(-12).toString("hex") !== "0000000049454e44ae426082")) return false;
      const decoder = sharp(bytes, { limitInputPixels: 1280 * 1280, failOn: "warning" });
      const info = await decoder.metadata();
      const expectedFormat = { jpg: "jpeg", avif: "heif" }[format] || format;
      if (info.format !== expectedFormat || (format === "avif" && info.compression !== "av1") ||
          info.width > 1280 || info.height > 1280 || info.pages > 1) return false;
      // Decode and re-encode so the stored preview contains only rendered pixels.
      const cleaned = await decoder.rotate().webp({ quality: 82 }).toBuffer();
      const data = "data:image/webp;base64," + cleaned.toString("base64");
      if (data.length > 380000) return false;
      cleanImages.push({ label: image.label, src: data });
    } catch { return false; }
  }
  if (technical) {
    return { tool:reference.tool, images:cleanImages, pack:reference.pack };
  }
  return Object.keys(reference).length === 2 && { tool: reference.tool, images: cleanImages };
}

function validSpecs(pack) {
  const text = (v,n) => typeof v === "string" && v.length <= n && !v.includes("\0") && !/[\ud800-\udfff]/u.test(v);
  const rows = (v,n) => Array.isArray(v) && v.length <= 50 &&
    v.every(row=>Array.isArray(row) && row.length===n && row.every(cell=>text(cell,100)));
  if (!pack || typeof pack!=="object" || Array.isArray(pack)) return false;
  const position=(value,min)=>Number.isFinite(value)&&value>=min&&value<=100-min;
  function validPage(page){
    if(page.kind==="fabric"){
      const fields=["name","placement","composition","weight","thickness","stretch","weave","code","supplier","consumption","care"];
      return Object.keys(page).length===5 && (page.view===""||swatches.includes(page.view)) &&
        page.fabric && Object.keys(page.fabric).length===fields.length &&
        fields.every(key=>text(page.fabric[key],key==="care"?400:120));
    }
    if(page.kind==="colourway"){
      return Object.keys(page).length===5 && page.view==="" && Array.isArray(page.colours) && page.colours.length<=12 &&
        page.colours.every(row=>row&&Object.keys(row).length===4&&text(row.hex,7)&&/^#[0-9a-f]{6}$/i.test(row.hex)&&
          ["placement","name","code"].every(k=>text(row[k],80)));
    }
    if(!["overview","materials","measurements","construction","cover","drawings","detail","notes"].includes(page.kind))return false;
    if(page.kind==="detail"?!views["Technical pack"].includes(page.view)||page.view==="Brand logo"||swatches.includes(page.view):page.view!=="")return false;
    if(!Object.hasOwn(page,"pins"))return Object.keys(page).length===4;
    return page.kind==="detail" && Object.keys(page).length===5 && Array.isArray(page.pins) &&
      page.pins.length<=4 && page.pins.every(pin=>pin && Object.keys(pin).length===7 &&
        position(pin.x,0) && position(pin.y,0) && position(pin.bx,6) && position(pin.by,6) &&
        Number.isFinite(pin.zoom) && pin.zoom>=2 && pin.zoom<=8 && Number.isInteger(pin.zoom*2) &&
        text(pin.label,64) && text(pin.note,400));
  }
  const layout=Object.hasOwn(pack,"pages");
  if(layout){
    const pages=pack.pages;
    if(!Array.isArray(pages) || pages.length<1 || pages.length>20 ||
      !pages.every(p=>p && validPage(p) && text(p.title,64) && text(p.note,1500)) ||
      !pages.some(p=>p.kind==="overview")) return false;
  }
  const custom=Object.hasOwn(pack,"sizing");
  if(custom){
    const chart=pack.sizing;
    if(!chart || Object.keys(chart).length!==4 || !Array.isArray(pack.measurements))return false;
    const {sizes,base,steps,arrows}=chart;
    if(!Array.isArray(sizes)||!sizes.length||sizes.length>16||
      !sizes.every(v=>text(v,16)&&v.length&&v===v.trim())||!sizes.includes(base)||
      new Set(sizes.map(v=>v.toUpperCase())).size!==sizes.length||
      !Array.isArray(steps)||steps.length!==pack.measurements.length||!steps.every(v=>text(v,24))||
      !Array.isArray(arrows)||arrows.length!==steps.length||!arrows.every(a=>a===null||(
        a&&Object.keys(a).length===5&&["Front","Back","Front flat","Back flat","Side","Sketch"].includes(a.view)&&
        [a.x1,a.y1,a.x2,a.y2].every(n=>position(n,0))&&Math.hypot(a.x1-a.x2,a.y1-a.y2)>=1
      )))return false;
  }
  if(pack.verified && !checkedMeasurements(pack))return false;
  const branded=Object.hasOwn(pack,"brand");
  if(branded&&(!pack.brand||Object.keys(pack.brand).length!==3||!text(pack.brand.name,60)||
    !text(pack.brand.contact,90)||typeof pack.brand.logo!=="boolean"))return false;
  return Object.keys(pack).length===9+Number(layout)+Number(custom)+Number(branded) &&
    ["style","season","code","version"].every(k=>text(pack[k],64)) &&
    ["cm","in"].includes(pack.units) && text(pack.notes,3000) &&
    typeof pack.verified==="boolean" && rows(pack.materials,4) && rows(pack.measurements,custom?pack.sizing.sizes.length+2:5);
}
function checkedMeasurements(pack){
  const {sizes,base,steps}=pack.sizing||{sizes:["S","M","L"],base:"M",steps:[]};
  function valid(raw,kind){
    if(typeof raw!=="string"||raw.length>100)return false;
    let v=raw.trim().replace(",",".");
    if(kind==="tolerance")v=v.replace(/^(?:\u00b1|\+\/-)\s*/,"");
    if(kind!=="step"&&v.startsWith("-"))return false;
    const parts=v.match(/^(?:(\d+)\s+)?(\d+)\/([1-9]\d*)$/);
    const n=parts?Number(parts[1]||0)+Number(parts[2])/Number(parts[3]):
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)?Number(v):NaN;
    return Number.isFinite(n)&&(kind!=="size"||n>0);
  }
  return Array.isArray(pack.measurements)&&pack.measurements.length>0&&pack.measurements.every((row,i)=>
    Array.isArray(row)&&row.length===sizes.length+2&&typeof row[0]==="string"&&row[0].trim()&&
    sizes.every((size,j)=>(size!==base&&row[j+1]==="")||valid(row[j+1],"size"))&&
    valid(row.at(-1),"tolerance")&&(!steps[i]||valid(steps[i],"step")));
}
module.exports = { sanitizeReference, validSpecs, checkedMeasurements };
