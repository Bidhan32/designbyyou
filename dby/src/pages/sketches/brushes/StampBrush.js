import {garmentLaces,paintLaces} from "./GarmentLaces.js";
import {studBrushes,paintStudPath} from "../editor/decorativeStuds.js";
import {ruffles,paintRuffle,ruffleById} from "./Ruffles.js";
import { coutureFamily, coutureStamp, coutureTrims } from "./CoutureTrims.js";
import { extraTrims, buttonStamp, stitchStamp, zipperStroke } from "./TrimStyles.js";
import { isCustomFabric } from "./CustomFabric.js";
import { textiles, shading, paintTextile, paintShade } from "./TextileBrush.js";
import { blendModes, paintDrape, paintMixer, samplesArtwork, shapedShade } from "./ShadingBrush.js";

// Geometry is in document units. Store the path and style, never a bitmap per repeat.
export const fashionBrushes = [
  ["zip", "Closed zipper", 26, .27, "#626971"],
  ["open", "Open zipper", 30, .26, "#957044"],
  ["pull", "Zipper pull", 42, 1.6, "#b39155"],
  ["stop", "Zipper stop", 19, 1.4, "#818891"],
  ["single", "Running stitch", 12, 1.2, "#433931"],
  ["double", "Double stitch", 16, .85, "#b58953"],
  ["zigzag", "Zigzag", 15, 1, "#526b64"],
  ["cross", "Cross stitch", 14, 1.15, "#a24a52"],
  ["overlock", "Overlock", 16, .54, "#645877"],
  ["pearl", "Pearls", 22, 1.06, "#f8ecdd"],
  ["chain", "Chain links", 21, .94, "#bf9243"],
  ["button", "Four-hole buttons", 32, 2, "#394a52"],
  ["snap", "Metal snaps", 22, 1.65, "#a6aab1"],
  ...extraTrims,
  ...coutureTrims,
].map(([id,name,size,pitch,color]) => ({id,name,size,pitch,color,group:"Trims",opacity:1,spacing:1}))
  .concat(studBrushes,garmentLaces,textiles,shading,ruffles);

export const fashionPreset = id => isCustomFabric(id)
  ? {id, name:"Custom fabric", group:"Fabrics", size:96, spacing:1, opacity:1, color:"#ffffff"}
  : fashionBrushes.find(item => item.id === id);
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export function fashionPath(points, straight) {
  if (!straight || points.length <= 4) return points;
  return [points[0], points[1], points.at(-2), points.at(-1)];
}

// Re-sample by distance, independent of pointer speed, pressure and screen zoom.
export function repeatAlong(points, pitch, visit) {
  let length = 0;
  const nodes = [];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i], y = points[i+1], prev = nodes.at(-1);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (prev) {
      const d = Math.hypot(x-prev.x, y-prev.y);
      if (d < .001 || !Number.isFinite(d)) continue;
      length += d;
    }
    nodes.push({x,y,length});
  }
  if (!nodes.length) return;
  if (nodes.length === 1) return visit(nodes[0].x,nodes[0].y,0,0,pitch);
  const count = clamp(Math.round(length / pitch), 0, 2500);
  const step = count ? length / count : pitch;
  let segment = 1;
  const closed = count>1 && nodes[0].x===nodes.at(-1).x && nodes[0].y===nodes.at(-1).y;
  for (let i = 0; i <= count-(closed?1:0); i++) {
    const at = count ? i * step : length / 2;
    while (segment < nodes.length-1 && nodes[segment].length < at) segment++;
    const a = nodes[segment-1], b = nodes[segment];
    const t = (at-a.length)/(b.length-a.length);
    visit(a.x+(b.x-a.x)*t, a.y+(b.y-a.y)*t, Math.atan2(b.y-a.y,b.x-a.x), i, step);
  }
}

export function paintFashion(ctx, points, settings) {
  const {id, size, spacing, color, tile} = settings;
  const preset = fashionPreset(id);
  if (!preset || !points.length || (isCustomFabric(id) && !tile)) return;
  if (preset.group==="Trims" && settings.reverse) {
    const reversed=[];
    for(let i=points.length-2;i>=0;i-=2) reversed.push(points[i],points[i+1]);
    points=reversed;
  }
  const width = clamp(Number(size) || preset.size, 2, 300);
  const pitch = width * preset.pitch * clamp(Number(spacing) || 1, .55, 3);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (preset.group !== "Trims") {
    const amount=clamp(Number(spacing)||1,.25,3);
    try {
    if(preset.group==="Fabrics") return paintTextile(ctx,points,id,color || preset.color,width,amount,tile,settings.fabricAngle,settings.finish);
      if(samplesArtwork(id)) return paintMixer(ctx,points,id,width,amount,settings.strength);
      if(Object.hasOwn(blendModes,settings.blendMode) && settings.blendMode!=="source-over") {
        ctx.globalCompositeOperation=settings.blendMode;
      }
      if(shapedShade(id)) return paintDrape(ctx,points,{...settings,color:color || preset.color},width,amount);
      paintShade(ctx,points,id,color || preset.color,width,amount);
    } finally { ctx.restore(); }
    return;
  }
  const ruffle=ruffleById(id);
  if(ruffle){
    try {paintRuffle(ctx,points,ruffle,color||ruffle.color,width,pitch,repeatAlong,settings.ruffle,tile);}
    finally {ctx.restore();}
    return;
  }
  if(id.startsWith("cord-")){
    try { paintLaces(ctx,points,settings,width,pitch,repeatAlong); }
    finally { ctx.restore(); }
    return;
  }
  if(id.startsWith("stud-")){
    try { paintStudPath(ctx,points,settings,width,pitch,repeatAlong); }
    finally { ctx.restore(); }
    return;
  }
  if (id.startsWith("zip-")) {
    try { zipperStroke(ctx,points,settings,width,pitch,repeatAlong); }
    finally { ctx.restore(); }
    return;
  }
  const threadWeight = clamp(Number(settings.weight)||1,.5,2);
  const lineFactor = ["single","double","zigzag","cross","overlock"].includes(id) ? threadWeight : 1;
  function line(x,y,u,v,ink,weight) {
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v);
    ctx.strokeStyle = ink; ctx.lineWidth = weight*lineFactor; ctx.stroke();
  }
  function oval(x,y,rx,ry,fill,stroke,weight) {
    ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = weight; ctx.stroke(); }
  }
  const dark = "rgba(12,15,20,.64)", light = "rgba(255,255,255,.8)";
  // Draw one uninterrupted base so rounded stamp ends never break up the leather.
  if ((id==="strap" || id==="piping") && points.length>=4) {
    ctx.beginPath();
    ctx.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);
    ctx.strokeStyle=dark;ctx.lineWidth=width;ctx.stroke();
    ctx.strokeStyle=color||preset.color;ctx.lineWidth=width*.91;ctx.stroke();
  }
  if (id === "open") {
    // Separate ribbons leave the underlying fabric visible between the teeth.
    for (const sign of [-1,1]) {
      ctx.beginPath();
      for (let i=0;i<points.length;i+=2) {
        const a = Math.max(0,i-2), b = Math.min(points.length-2,i+2);
        const angle = Math.atan2(points[b+1]-points[a+1],points[b]-points[a]);
        const offset = sign*width*.38;
        const x = points[i]-Math.sin(angle)*offset;
        const y = points[i+1]+Math.cos(angle)*offset;
        if (i) ctx.lineTo(x,y);
        else ctx.moveTo(x,y);
      }
      ctx.strokeStyle=color;
      ctx.lineWidth=width*.24;
      ctx.stroke();
    }
  } else if (id === "zip") {
    ctx.beginPath();
    ctx.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2) ctx.lineTo(points[i],points[i+1]);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.lineWidth = width * .48;
    ctx.strokeStyle = dark;
    ctx.stroke();
  }
  repeatAlong(points,pitch,(x,y,angle,index,step) => {
    ctx.save();
    ctx.translate(x,y);
    const round = id.startsWith("btn-") || ["pearl","button","snap"].includes(id);
    if (!round) ctx.rotate(angle);
    ctx.scale(width,width);
    const span = Math.min(3,step/width);
    if (coutureFamily(id)) {
      coutureStamp(ctx,id,color || preset.color,span,index,line,oval,points.length<4);
    } else if (id.startsWith("btn-")) {
      buttonStamp(ctx,id,color,line,oval,settings.buttonDetail);
    } else if (id.startsWith("seam-")) {
      stitchStamp(ctx,id,color,span,index,threadWeight,line,oval);
    } else if (id === "zip" || id === "open") {
      const gap = id === "open" ? .16 : -.025;
      for (const sign of [-1,1]) {
        const dx = sign*span*.22;
        line(dx,sign*.35,dx,sign*gap,"#22262d",.145);
        line(dx,sign*.35,dx,sign*gap,"#bcc0c5",.11);
        line(dx-.025,sign*.34,dx-.025,sign*gap,light,.038);
      }
    } else if (id === "single" || id === "double") {
      for (const row of id === "single" ? [0] : [-.31,.31]) {
        const len = span*.31;
        line(-len,row,len,row,color,.14);
        line(-len,row-.035,len,row-.035,"#ffffff66",.035);
        oval(-len,row,.08,.08,dark);
      }
    } else if (id === "zigzag" || id === "cross" || id === "overlock") {
      const side = span/2;
      if (id === "zigzag") {
        line(-side,.38,0,-.38,color,.11); line(0,-.38,side,.38,color,.11);
      } else {
        line(-side,-.36,side,.36,color,.11);
        if (id === "cross") line(-side,.36,side,-.36,color,.11);
        else {
          line(-side,-.36,-side,.36,color,.1);
          for(const y of [-.36,.36]) line(-side,y,side,y,color,.09);
        }
      }
    } else {
      const metal = ctx.createLinearGradient(0,-.5,0,.5);
      metal.addColorStop(0,color); metal.addColorStop(.28,"#ffffff");
      metal.addColorStop(.55,color); metal.addColorStop(1,"#33343a");
      if (id === "chain") {
        const h = index%2 ? .2 : .39;
        oval(0,0,.64,h,null,dark,.23);
        oval(0,0,.64,h,null,metal,.16);
      } else if (id === "pull") {
        oval(-.34,0,.24,.32,metal,dark,.035);
        oval(.17,0,.42,.18,null,dark,.19);
        oval(.17,0,.42,.18,null,metal,.13);
      } else if (id === "stop") {
        ctx.fillStyle=metal;ctx.fillRect(-.23,-.46,.46,.92);
        ctx.strokeStyle=dark;ctx.lineWidth=.04;ctx.strokeRect(-.23,-.46,.46,.92);
      } else if (id === "pearl") {
        const glow=ctx.createRadialGradient(-.17,-.19,.025,-.08,-.07,.58);
        glow.addColorStop(0,"white"); glow.addColorStop(.48,color);
        glow.addColorStop(.84,"#686474"); glow.addColorStop(1,color);
        oval(0,0,.49,.49,glow,dark,.025);
        oval(-.16,-.18,.09,.064,light);
      } else {
        oval(0,0,.47,.47,metal,dark,.05);
        oval(0,0,.35,.35,color,dark,.03);
        if (id === "button") {
          for (const a of [-.11,.11]) for (const b of [-.11,.11]) oval(a,b,.057,.057,"#16171c",light,.018);
        } else oval(0,0,.18,.18,metal,dark,.035);
      }
    }
    ctx.restore();
  });
  ctx.restore();
}
