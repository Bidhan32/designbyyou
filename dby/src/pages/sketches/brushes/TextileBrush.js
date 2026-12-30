import { coutureTile } from "./CoutureTiles.js";
import {expanded,familyNames,originalFamily} from "./FabricCatalog.js";
import {fabricTile} from "./FabricRepeats.js";
import {finishRepeat,normalFinish} from "./FabricFinish.js";
import { finishes, surfaceFinish } from "./SurfaceFinish.js";

// Small, deterministic repeats shared by the live brush, PNG export and pattern masks.
export const textiles = [
  ["linen","Linen","#bc986d"], ["denim","Denim","#36577e"],
  ["stonewash","Stonewashed denim","#637fa2"], ["acidwash","Acid wash denim","#536f93"],
  ["distress","Distressed denim","#496082"],
  ["cotton","Cotton","#598574"], ["silk","Silk","#15735e"],
  ["satin","Satin","#963f58"], ["velvet","Velvet","#552d55"],
  ["charmeuse","Silk charmeuse","#856f8e"], ["duchess","Duchess satin","#9a4559"],
  ["crushed","Crushed velvet","#55264e"],
  ...Object.entries(finishes).filter(([id])=>id!=="plain").map(([id,name])=>[id,name,"#93889b","Finishes"]),
  ["knit","Rib knit","#c58559"], ["leather","Leather","#694134"],
  ["tweed","Bouclé tweed","#967663"], ["metallic","Metallic lamé","#c09550"],
  ["lace","Floral lace","#fff4da","Lace"], ["rosette","Rose lace","#b63456","Lace"],
  ["bridal","Bridal lace","#fff8ed","Lace"], ["vine","Vine embroidery","#c39546","Lace"],
  ["mesh","Sheer mesh","#354252","Sheer"], ["tulle","Fine tulle","#663951","Sheer"],
  ["chiffon","Chiffon","#c67488","Sheer"], ["organza","Organza","#a182be","Sheer"],
  ["gossamer","Ripple chiffon","#8c669d","Sheer"], ["veil","Veil lace","#d6b88b","Lace"],
  ["sequin","Sequins","#cb9636","Jewels"], ["glitter","Glitter","#c28c46","Jewels"],
  ["pearl-net","Pearl net","#f8ebd3","Jewels"], ["crystal","Rhinestones","#97b4d9","Jewels"],
].map(([id,name,color,family])=>({id,name,color,family:originalFamily(id,family),group:"Fabrics",size:96,spacing:1,opacity:1})).concat(expanded);

const byId=new Map(textiles.map(item=>[item.id,item]));
export const fabricFamilies=familyNames;
export const fabricFamily=id=>byId.get(id)?.family||familyNames[0];
export const isSheer=id=>!!byId.get(id)?.openwork||["Lace","Sheer","Jewels","Embroidery"].includes(fabricFamily(id))||id==="weave-voile";
export const repeatSize = id => id==="lace" ? 112 : fabricFamily(id)==="Lace" ? 156 : 92;

export const shading = [
  ["shadow","Soft shadow","#131322",.5,110],
  ["highlight","Highlight","#fff8df",.55,86],
  ["fold","Draped fold","#141629",.75,95],
  ["crease","Fine crease","#211728",.65,32],
  ["air","Airbrush","#c57b75",.48,135],
  ["gloss","Satin gloss","#fff2cf",.72,86],
  ["ridge","Curved fold","#351a31",.7,108],
  ["pleat","Knife pleats","#23182e",.75,136],
  ["tension","Tension lines","#311c2a",.8,62],
  ["cascade","Cascade drape","#351731",.75,158],
  ["silklight","Silk reflection","#4c2440",.78,108],
  ["pile","Velvet shadow","#211129",.8,134],
  ["smudge","Smudge","#846060",.72,72],
  ["blur","Soft blur","#846060",.82,82],
].map(([id,name,color,opacity,size])=>({id,name,color,opacity,size,group:"Shading",spacing:1}));

const tiles = new Map();
const tileLimit=typeof window!=="undefined"&&
  (window.matchMedia?.("(pointer: coarse)")?.matches||window.navigator?.deviceMemory<=4)?8:24;
const side = 192;
const tau = Math.PI*2;

function weave(ctx,id,color) {
  ctx.fillStyle=color;
  ctx.fillRect(0,0,side,side);
  const pixels=ctx.getImageData(0,0,side,side);
  const data=pixels.data;
  let seed=131;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296-.5);
  const yarn=Array.from({length:side},noise);
  const sin=Math.sin, cos=Math.cos;
  for(let y=0;y<side;y++) for(let x=0;x<side;x++) {
    const u=tau*x/side, v=tau*y/side;
    const fuzz=noise(), warp=yarn[x], weft=yarn[y];
    let light=0;
    switch(id) {
      case "gossamer": {
        const shine=(.5+.5*cos(2*u+.9*sin(v)+.5*sin(3*v)))**5;
        light=98*shine+fuzz*23-10;
        data[(y*side+x)*4+3]=42+52*shine+18*(x%3===0||y%3===0);
        break;
      }
      case "charmeuse":
      case "duchess": {
        const satin=id==="duchess";
        const phase=u+.6*sin(v)+.22*cos(3*v+u);
        light=(satin?104:82)*(.5+.5*cos(phase))**(satin?16:6)
          +32*(.5+.5*cos(phase*2+.7))**10-29*sin(phase)+warp*7+fuzz*10;
        break;
      }
      case "crushed": {
        const nap=sin(4*u+1.4*sin(3*v))+cos(3*v+sin(5*u));
        light=nap*18+22*cos(9*u-2*v+nap*2)+fuzz*56+weft*12;
        break;
      }
      case "chiffon":
      case "organza": {
        const crisp=id==="organza";
        const glint=Math.pow(.5+.5*cos(u*2-v+.35*sin(v)),5);
        light=(crisp?94:42)*glint+fuzz*21+warp*15+weft*10;
        data[(y*side+x)*4+3]=(crisp?75:52)+glint*48+(x%4===0 || y%4===0 ? 26 : 0);
        break;
      }
      case "metallic":
        light=60*cos(2*u+sin(v))+fuzz*94+36*sin(32*v)+23*warp;
        break;
      case "tweed":
        light=(x%24<5?35:0)+(y%32<6?24:0)+warp*58+weft*48+fuzz*68+
          19*cos(32*u+sin(12*v))*sin(24*v)-12;
        break;
      case "stonewash":
      case "acidwash":
      case "distress":
      case "denim": {
        const ridge=(x+y*2)%8;
        light=(ridge<2 ? 44 : ridge===2 ? -23 : -7)+warp*22+fuzz*52;
        if(id!=="denim"){
          const grain=sin(3*u+2*cos(4*v))+cos(5*v+sin(7*u))+sin(8*u-9*v+sin(13*v))*.55;
          if(id==="stonewash") light+=grain*18+weft*33+14;
          if(id==="acidwash") light+=112/(1+Math.exp(-6*(grain+fuzz*.8-.27)))-15;
          if(id==="distress"){
            const tear=Math.abs(sin(2*v+.08*sin(6*u)))+.6*(1-cos(u+v));
            light+=tear<.28+fuzz*.13 ? (y%3?116:-60) : grain*15;
          }
        }
        break;
      }
      case "linen":
        light=warp*39+weft*36+fuzz*27+9*cos(48*u)+10*sin(32*v)
          + (y%24===1 ? 15 : 0) - (x%32===0 ? 17 : 0);
        break;
      case "cotton":
        light=10*cos(48*u)*cos(48*v)+fuzz*26+(warp+weft)*8;
        break;
      case "leather": {
        const grain=cos(19*u+sin(8*v))+sin(18*v+sin(13*u))+cos(24*v+13*u);
        light=grain*4-26*Math.exp(-12*grain*grain)+fuzz*18+5*sin(u+v);
        break;
      }
      case "velvet":
        light=14*sin(u+sin(v))+6*cos(3*u-v)+fuzz*46+warp*9;
        break;
      case "silk":
      case "satin": {
        const glossy=id==="satin";
        const phase=u+sin(v)*.38+.17*sin(2*u-v);
        const sheen=Math.pow(.5+.5*cos(phase),glossy?10:4);
        light=(glossy?78:47)*sheen-15*sin(phase)+6*cos(3*u+v)+warp*10+fuzz*9;
        break;
      }
      default: light=fuzz*15;
    }
    const offset=(y*side+x)*4;
    for(let channel=0;channel<3;channel++) {
      const base=data[offset+channel];
      data[offset+channel]=base+light*(light>0 ? 1-base/320 : .32+base/250);
    }
  }
  ctx.putImageData(pixels,0,0);
  if(id!=="knit") return;
  ctx.lineCap="round";
  for(let y=-16;y<=side;y+=16) for(let x=0;x<side;x+=16) {
    for(const sign of [-1,1]) {
      for(const [ink,width,dy] of [["#10051466",7,1],[color,5,0],["#fff8e755",1.6,-1.5]]) {
        ctx.beginPath();
        ctx.moveTo(x+8+sign*5,y+dy);
        ctx.quadraticCurveTo(x+8+sign*6,y+10+dy,x+8+sign,y+16+dy);
        ctx.strokeStyle=ink;ctx.lineWidth=width;ctx.stroke();
      }
    }
  }
}

function openwork(ctx,id,color) {
  ctx.strokeStyle=color;
  ctx.fillStyle=color;
  ctx.lineCap="round";
  ctx.globalAlpha=id==="mesh" ? .8 : .33;
  ctx.lineWidth=id==="mesh" ? 2.1 : 1.25;
  const pitch=id==="mesh"?24:12;
  ctx.beginPath();
  for(let i=-side;i<=side*2;i+=pitch) {
    ctx.moveTo(i,0);ctx.lineTo(i+side,side);
    ctx.moveTo(i,0);ctx.lineTo(i-side,side);
  }
  ctx.stroke();
  ctx.globalAlpha=1;
  if(id==="mesh") return;
  // Wrap each vine and petal over the tile edges to keep the join invisible.
  function petal(length,radius) {
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.bezierCurveTo(-radius,-length*.5,-radius,-length,0,-length);
    ctx.bezierCurveTo(radius,-length,radius,-length*.5,0,0);
    ctx.lineWidth=2.6;ctx.stroke();
    ctx.lineWidth=1.4;
    for(let j=1;j<7;j++) {
      const y=length*j/8;
      const w=radius*.57*Math.sin(j*Math.PI/8);
      ctx.beginPath();ctx.moveTo(-w,-y);ctx.lineTo(w,-y-2);ctx.stroke();
    }
  }
  for(let i=-1;i<=2;i++) for(let j=-1;j<=2;j++) {
    ctx.save();
    ctx.translate(48+i*96,48+j*96);
    ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(90,0,6,96,96,96);
    ctx.lineWidth=3.2;ctx.stroke();
    ctx.translate(48,48);
    ctx.save();ctx.rotate(-1.12);petal(37,12);ctx.rotate(Math.PI);petal(37,12);ctx.restore();
    ctx.translate(-48,-48);
    ctx.rotate((i+j)%2*Math.PI/8);
    for(let k=0;k<8;k++) {
      ctx.rotate(tau/8);ctx.save();ctx.translate(0,-7);petal(28,10);ctx.restore();
    }
    ctx.beginPath();ctx.arc(0,0,7,0,tau);ctx.fill();
    ctx.restore();
  }
}

export function textileTile(id,color,canvas,settings) {
  const finish=normalFinish(settings);
  const key=id+color+(finish?JSON.stringify(finish):"");
  if(tiles.has(key)){
    const cached=tiles.get(key);
    tiles.delete(key);
    tiles.set(key,cached);
    return cached;
  }
  const tile=typeof document!=="undefined" ? document.createElement("canvas") : new canvas.constructor(side,side);
  tile.width=tile.height=side;
  const ctx=tile.getContext("2d");
  const entry=byId.get(id);
  if(finish)finishRepeat(ctx,textileTile(id,color,canvas),color,finish,isSheer(id));
  else if(entry?.recipe)fabricTile(ctx,entry,color);
  else if(Object.hasOwn(finishes,id)){
    ctx.fillStyle=color;
    ctx.fillRect(0,0,side,side);
    surfaceFinish(ctx,id);
  }
  else if(id==="veil"){
    ctx.save();ctx.scale(.5,.5);
    for(const x of [0,side])for(const y of [0,side]){
      ctx.save();ctx.translate(x,y);openwork(ctx,"lace",color);ctx.restore();
    }
    ctx.restore();
  }
  else if(id==="lace" || id==="mesh") openwork(ctx,id,color);
  else if(id==="gossamer") weave(ctx,id,color);
  else if(isSheer(id) && id!=="chiffon" && id!=="organza") coutureTile(ctx,id,color);
  else weave(ctx,id,color);
  if(tiles.size>=tileLimit) tiles.delete(tiles.keys().next().value);
  tiles.set(key,tile);
  return tile;
}

function path(ctx,points) {
  ctx.beginPath();ctx.moveTo(points[0],points[1]);
  for(let i=2;i<points.length;i+=2) ctx.lineTo(points[i],points[i+1]);
  if(points.length===2) ctx.lineTo(points[0]+.01,points[1]);
}

export function paintTextile(ctx,points,id,color,width,scale,customTile,angle=0,finish) {
  const tile=customTile || textileTile(id,color,ctx.canvas,finish);
  const pattern=ctx.createPattern(tile,"repeat");
  // Establish the path first so only the weave scales, never the stroke.
  path(ctx,points);
  const ratio=scale*repeatSize(id)/Math.max(tile.width,tile.height);
  if (Number.isFinite(angle) && angle) ctx.rotate(angle*Math.PI/180);
  ctx.scale(ratio,ratio);
  ctx.lineWidth=width/ratio;
  ctx.strokeStyle=pattern;
  ctx.stroke();
}

// Concentric passes soften both edges without browser-specific blur filters.
export function paintShade(ctx,points,id,color,width,softness) {
  const alpha=ctx.globalAlpha;
  const angle=Math.atan2(points.at(-1)-points[1],points.at(-2)-points[0]);
  function band(ink,diameter,offset,strength) {
    ctx.save();
    ctx.translate(-Math.sin(angle)*offset,Math.cos(angle)*offset);
    path(ctx,points);
    const length=Math.hypot(points.at(-2)-points[0],points.at(-1)-points[1]);
    if((id==="fold" || id==="crease") && length>width && /^#[a-f0-9]{6}$/i.test(ink)) {
      const gradient=ctx.createLinearGradient(points[0],points[1],points.at(-2),points.at(-1));
      const fade=Math.min(.35,width*.8/length);
      gradient.addColorStop(0,ink+"00");
      gradient.addColorStop(fade,ink);
      gradient.addColorStop(1-fade,ink);
      gradient.addColorStop(1,ink+"00");
      ctx.strokeStyle=gradient;
    } else ctx.strokeStyle=ink;
    const passes=Math.min(48,Math.max(12,Math.ceil(diameter/3)));
    for(let i=passes;i>=1;i--) {
      const t=i/passes;
      ctx.lineWidth=Math.max(.3,diameter*t);
      // Keep density at the centre while varying the softness of the edge.
      ctx.globalAlpha=1-Math.exp(-alpha*strength*2*(1-t**(3/softness))/passes);
      ctx.stroke();
    }
    ctx.restore();
  }
  if(id==="fold" || id==="crease") {
    const sharp=id==="crease";
    band(color,width*.86,0,.42);
    band(color,width*(sharp ? .18 : .45),width*.04,1.28);
    band("#fff9ea",width*(sharp ? .24 : .65),-width*.17,sharp ? .78 : 1.1);
  } else band(color,width,0,id==="air" ? .85 : 1.25);
}
