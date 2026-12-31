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

export function blendSource(source,backdrop,mode,x,y,w,h){
  const lut=getTable(mode);
  const rows=Math.max(1,Math.floor(262144/w));
  for(let row=0;row<h;row+=rows){
    const count=Math.min(rows,h-row);
    const image=source.getImageData(0,row,w,count),ink=image.data;
    const base=backdrop.getImageData(x,y+row,w,count).data;
    for(let i=0;i<ink.length;i+=4){
      if(!ink[i+3]||!base[i+3])continue;
      const alpha=base[i+3]/255;
      for(let j=i;j<i+3;j++){
        const combined=lut[(base[j]<<8)+ink[j]];
        ink[j]+=(combined-ink[j])*alpha;
      }
    }
    source.putImageData(image,0,row);
  }
}
