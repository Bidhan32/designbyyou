// Keep source light separate from the dye so a dark or saturated base can
// become a pale fabric. Reserve 256 for fully transparent source pixels.
// Bound each scratch RGBA buffer to about 2 MiB, even for 3072px exports.
function stripRows(width){
  return Math.max(1,Math.floor(524288/width));
}

export function sourceLight(ctx,w,h) {
  const light=new Uint16Array(w*h);
  const rows=stripRows(w);
  for(let y=0;y<h;y+=rows){
    const pixels=ctx.getImageData(0,y,w,Math.min(rows,h-y)).data;
    for(let i=y*w,j=0;j<pixels.length;i++,j+=4){
      light[i]=pixels[j+3] ? (54*pixels[j]+183*pixels[j+1]+19*pixels[j+2]+128)>>8 : 256;
    }
  }
  return light;
}

// Estimate a midtone within this selection, before applying the pattern.
// This keeps the lighting stable as transparent fabrics move or rotate.
export function regionTone(ctx,light) {
  const {width:w,height:h}=ctx.canvas;
  const rows=stripRows(w);
  const counts=new Float64Array(256);
  let weight=0;
  for(let y=0;y<h;y+=rows){
    const mask=ctx.getImageData(0,y,w,Math.min(rows,h-y)).data;
    for(let i=y*w,j=3;j<mask.length;i++,j+=4){
      if(!mask[j])continue;
      if(!light)return 0;
      if(light[i]<256){
        counts[light[i]]+=mask[j];
        weight+=mask[j];
      }
    }
  }
  if(!weight)return null;
  let half=weight/2;
  for(let k=0;k<256;k++)if((half-=counts[k])<=0)return k;
  return 128;
}

export function lightFabric(ctx,light,mid,{shadows=90,highlights=65}) {
  const {width,height}=ctx.canvas;
  const rows=stripRows(width);
  const gain=new Float32Array(257), lift=new Float32Array(257);
  for(let k=0;k<=255;k++){
    const amount=k<mid ? (mid-k)*shadows/(100*(mid+12)) : (k-mid)*highlights/(100*(275-mid));
    gain[k]=1-amount;
    lift[k]=k>mid ? amount*255 : 0;
  }
  for(let y=0;y<height;y+=rows){
    const frame=ctx.getImageData(0,y,width,Math.min(rows,height-y)),pixels=frame.data;
    for(let i=y*width,j=0;j<pixels.length;i++,j+=4){
      if(!pixels[j+3])continue;
      const value=light[i], scale=gain[value], add=lift[value];
      pixels[j]=pixels[j]*scale+add;
      pixels[j+1]=pixels[j+1]*scale+add;
      pixels[j+2]=pixels[j+2]*scale+add;
    }
    ctx.putImageData(frame,0,y);
  }
}
