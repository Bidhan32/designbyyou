// Canvas 2D does not implement these separable blend functions.
// Compute each channel pair once, then let Canvas handle source alpha,
// destination clipping, and final compositing.
const formulas={
  "linear-dodge":(base,ink)=>base+ink,
  "linear-burn":(base,ink)=>base+ink-255,
  subtract:(base,ink)=>base-ink,
  divide:(base,ink)=>ink===0?255:base*255/ink,
  "linear-light":(base,ink)=>base+2*ink-255,
  "pin-light":(base,ink)=>ink<128?Math.min(base,2*ink):Math.max(base,2*ink-255),
  "hard-mix":(base,ink)=>base+ink<255?0:255,
  "vivid-light":(base,ink)=>ink<128?
    (base===255?255:ink===0?0:255-(255-base)*255/(2*ink)):
    (base===0?0:ink===255?255:base*255/(510-2*ink)),
};
export const advancedModes=Object.freeze(Object.keys(formulas));
export const isAdvanced=mode=>Object.hasOwn(formulas,mode);
const tables=new Map();
function getTable(mode){
  if(!isAdvanced(mode))throw new Error("Unknown blend mode");
  if(!tables.has(mode)){
    const lut=new Uint8ClampedArray(65536);
    const mix=formulas[mode];
    for(let i=0;i<lut.length;i++)lut[i]=mix(i>>8,i&255);
    tables.set(mode,lut);
  }
  return tables.get(mode);
}

export const blendAmount=value=>Number.isFinite(value)?Math.min(1,Math.max(0,value)):1;

// For intermediate strengths interpolate colour, never coverage. Compute
// native mode colours on opaque strips so edge alpha is applied only once.
const strips=new WeakMap();
function nativeColours(source,mode,w,h,base,ink){
  let pair=strips.get(source.canvas);
  if(!pair||pair[0].canvas.width<w||pair[0].canvas.height<h){
    pair=Array.from({length:2},()=>{
      const canvas=typeof document==="undefined"?new source.canvas.constructor(w,h):document.createElement("canvas");
      canvas.width=w;canvas.height=h;
      return canvas.getContext("2d",{willReadFrequently:true});
    });
    strips.set(source.canvas,pair);
  }
  const [mix,paint]=pair;
  const opaque=paint.createImageData(w,h);
  for(const [ctx,data] of [[mix,base],[paint,ink]]){
    opaque.data.set(data);
    for(let i=3;i<data.length;i+=4)opaque.data[i]=255;
    ctx.putImageData(opaque,0,0);
  }
  mix.globalCompositeOperation=mode;
  mix.drawImage(paint.canvas,0,0,w,h,0,0,w,h);
  return mix.getImageData(0,0,w,h).data;
}

export function blendSource(source,backdrop,mode,x,y,w,h,strength=1,masked=false){
  if(strength===0)return;
  const lut=isAdvanced(mode)?getTable(mode):null;
  const rows=Math.max(1,Math.floor(262144/w));
  for(let row=0;row<h;row+=rows){
    const count=Math.min(rows,h-row);
    const image=source.getImageData(0,row,w,count),ink=image.data;
    const base=backdrop.getImageData(x,y+row,w,count).data;
    const native=lut?null:nativeColours(source,mode,w,count,base,ink);
    for(let i=0;i<ink.length;i+=4){
      if(!ink[i+3]||!base[i+3])continue;
      const alpha=strength*(masked?1:base[i+3]/255);
      for(let j=i;j<i+3;j++){
        const combined=lut?lut[(base[j]<<8)+ink[j]]:native[j];
        ink[j]+=(combined-ink[j])*alpha;
      }
    }
    source.putImageData(image,0,row);
  }
}
