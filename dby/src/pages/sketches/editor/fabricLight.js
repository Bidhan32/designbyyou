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

export function lightFabric(ctx,light,mid,{shadows=90,highlights=65,foldDetail=0},field) {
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
      let value=light[i];
      if(value===256)continue;
      if(field&&foldDetail>0){
        const detail=value-field(i%width,Math.floor(i/width));
        value=Math.max(0,Math.min(255,Math.round(value+Math.max(-36,Math.min(36,detail))*Math.min(100,foldDetail)/100)));
      }
      const scale=gain[value], add=lift[value];
      pixels[j]=pixels[j]*scale+add;
      pixels[j+1]=pixels[j+1]*scale+add;
      pixels[j+2]=pixels[j+2]*scale+add;
    }
    ctx.putImageData(frame,0,y);
  }
}

// A bounded, mask-weighted field keeps the background and cutouts out of
// the local lighting estimate. It is derived from the original, never the dye.
export function foldField(ctx,light,mid){
  const {width:w,height:h}=ctx.canvas;
  const ratio=Math.min(1,256/Math.max(w,h));
  const cols=Math.ceil(w*ratio),rows=Math.ceil(h*ratio),n=cols*rows;
  const sums=new Float32Array(n),weights=new Float32Array(n);
  const step=stripRows(w);
  for(let start=0;start<h;start+=step){
    const pixels=ctx.getImageData(0,start,w,Math.min(step,h-start)).data;
    for(let i=0;i<pixels.length/4;i++){
      const a=pixels[i*4+3],tone=light[start*w+i];
      if(!a||tone===256)continue;
      const k=Math.floor((start+Math.floor(i/w))*ratio)*cols+Math.floor(i%w*ratio);
      sums[k]+=a*tone;weights[k]+=a;
    }
  }
  const blurred=new Float32Array(n);
  // Smooth light and coverage together, then normalize at the edges.
  for(const data of [sums,weights]){
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const i=y*cols+x;
      let sum=0;
      for(let j=-3;j<=3;j++)if(x+j>=0&&x+j<cols)sum+=data[i+j]*(4-Math.abs(j));
      blurred[i]=sum;
    }
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const i=y*cols+x;
      let sum=0;
      for(let j=-3;j<=3;j++)if(y+j>=0&&y+j<rows)sum+=blurred[i+j*cols]*(4-Math.abs(j));
      data[i]=sum;
    }
  }
  for(let i=0;i<n;i++)sums[i]=weights[i]?sums[i]/weights[i]:mid;
  const dx=new Float32Array(n),dy=new Float32Array(n);
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const i=y*cols+x;
    if(x&&x+1<cols&&weights[i-1]&&weights[i+1])dx[i]=Math.tanh((sums[i+1]-sums[i-1])/48);
    if(y&&y+1<rows&&weights[i-cols]&&weights[i+cols])dy[i]=Math.tanh((sums[i+cols]-sums[i-cols])/48);
  }
  return function sample(x,y,channel=0){
    const values=channel===1?dx:channel===2?dy:sums;
    const u=Math.max(0,(x+.5)*ratio-.5),v=Math.max(0,(y+.5)*ratio-.5);
    const a=Math.floor(u),b=Math.floor(v),i=b*cols+a;
    const r=a<cols-1?1:0,d=b<rows-1?cols:0;
    const fx=u-a,fy=v-b;
    return (values[i]*(1-fx)+values[i+r]*fx)*(1-fy)+(values[i+d]*(1-fx)+values[i+d+r]*fx)*fy;
  };
}
