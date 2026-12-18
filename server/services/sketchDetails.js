"use strict";
const sharp = require("sharp");

// Measure broad dark panels separately from fine pen strokes and paper shading.
// Directions are always from the viewer's perspective.
async function panelContrast(buffer) {
  const pixels = await sharp(buffer, {limitInputPixels:32000000}).resize(96,96,{fit:"fill"}).greyscale().raw().toBuffer();
  const paper = [...pixels].sort((a,b)=>a-b)[Math.floor(pixels.length * .90)];
  if (paper < 150) return "";
  function coverage(x0,y0,w,h) {
    let n=0;
    for(let y=y0;y<y0+h;y++) for(let x=x0;x<x0+w;x++) if(pixels[y*96+x]<paper*.50)n++;
    return n/(w*h);
  }
  const left=coverage(24,37,18,36), right=coverage(54,37,18,36);
  if(Math.abs(left-right)<.26) return "";
  return left>right ? "left" : "right";
}

async function describeSketch(buffer) {
  const side=await panelContrast(buffer);
  if(!side) return "";
  return "The viewer's "+side+" torso area contains substantially darker marks than the opposite side. Preserve these localized tones and their exact boundaries. Check sleeve colors independently; do not mirror the design.";
}

// Same centered grid as composeSheet, including the offset on a short final row.
function sheetPieces(url,count) {
  if (!Number.isInteger(count) || count<2 || count>5 || !url) return [];
  let parsed;
  try { parsed=new URL(url); } catch { return []; }
  if(parsed.hostname!=="res.cloudinary.com" || !parsed.pathname.includes("/image/upload/")) return [];
  const cols=count===4 ? 2 : Math.min(count,3);
  return Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/cols);
    const x=(cols-Math.min(cols,count-row*cols))*480+(i%cols)*960+20;
    const crop="c_crop,g_north_west,x_"+x+",y_"+(row*1200+20)+",w_920,h_1160";
    return url.replace("/image/upload/","/image/upload/"+crop+"/");
  });
}
module.exports={describeSketch,panelContrast,sheetPieces};
