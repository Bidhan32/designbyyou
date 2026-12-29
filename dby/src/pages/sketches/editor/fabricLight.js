// Keep source light separate from the dye so a dark or saturated base can
// become a pale fabric. Reserve 256 for fully transparent source pixels.
export function sourceLight(ctx,w,h) {
  const pixels=ctx.getImageData(0,0,w,h).data;
  const light=new Uint16Array(w*h);
  for(let i=0,j=0;i<light.length;i++,j+=4){
    light[i]=pixels[j+3] ? (54*pixels[j]+183*pixels[j+1]+19*pixels[j+2]+128)>>8 : 256;
  }
  return light;
}

// Estimate a midtone within this selection, before applying the pattern.
// This keeps the lighting stable as transparent fabrics move or rotate.
export function regionTone(mask,light) {
  const counts=new Float64Array(256);
  let weight=0;
  for(let i=0,j=3;i<light.length;i++,j+=4){
    if(mask[j] && light[i]<256){
      counts[light[i]]+=mask[j];
      weight+=mask[j];
    }
  }
  let half=weight/2;
  for(let k=0;k<256;k++)if((half-=counts[k])<=0)return k;
  return 128;
}

export function lightFabric(ctx,light,mid,{shadows=90,highlights=65}) {
  const {width,height}=ctx.canvas;
  const frame=ctx.getImageData(0,0,width,height), pixels=frame.data;
  const gain=new Float32Array(257), lift=new Float32Array(257);
  for(let k=0;k<=255;k++){
    const amount=k<mid ? (mid-k)*shadows/(100*(mid+12)) : (k-mid)*highlights/(100*(275-mid));
    gain[k]=1-amount;
    lift[k]=k>mid ? amount*255 : 0;
  }
  for(let i=0,j=0;i<light.length;i++,j+=4){
    if(!pixels[j+3])continue;
    const value=light[i], scale=gain[value], add=lift[value];
    pixels[j]=pixels[j]*scale+add;
    pixels[j+1]=pixels[j+1]*scale+add;
    pixels[j+2]=pixels[j+2]*scale+add;
  }
  ctx.putImageData(frame,0,0);
}
