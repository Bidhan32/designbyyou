// Masks and artwork share a bounded pixel grid. Selection history stores gestures, not bitmaps.
export function surface(w,h) {
  const c=document.createElement("canvas");
  c.width=w;c.height=h;
  return c;
}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function wand(image,x,y,tolerance,smart=false){
  const {width:w,height:h}=image, n=w*h;
  const pixels=image.getContext("2d").getImageData(0,0,w,h).data;
  const result=surface(w,h),ctx=result.getContext("2d"),out=ctx.createImageData(w,h);
  const queue=new Int32Array(n),seen=new Uint8Array(n);
  let head=0,tail=0;
  const start=clamp(Math.floor(y),0,h-1)*w+clamp(Math.floor(x),0,w-1);
  function diff(a,b){
    a*=4;b*=4;
    return Math.max(Math.abs(pixels[a]-pixels[b]),Math.abs(pixels[a+1]-pixels[b+1]),
      Math.abs(pixels[a+2]-pixels[b+2]),Math.abs(pixels[a+3]-pixels[b+3]));
  }
  function visit(i,prev){
    if(seen[i]||diff(i,start)>tolerance*(smart?2:1)||smart&&diff(i,prev)>tolerance*.55)return;
    seen[i]=1;queue[tail++]=i;out.data[i*4+3]=255;
  }
  visit(start,start);
  while(head<tail){
    const i=queue[head++];
    if(i%w)visit(i-1,i);
    if(i%w<w-1)visit(i+1,i);
    if(i>=w)visit(i-w,i);
    if(i<n-w)visit(i+w,i);
  }
  ctx.putImageData(out,0,0);
  return result;
}
export function shape(ctx,tool,points){
  const [x,y]=points[0],[a,b]=points.at(-1);
  ctx.beginPath();
  if(tool==="Rectangle")ctx.rect(x,y,a-x,b-y);
  else if(tool==="Ellipse")ctx.ellipse((x+a)/2,(y+b)/2,Math.abs(x-a)/2,Math.abs(y-b)/2,0,0,Math.PI*2);
  else {ctx.moveTo(x,y);for(const p of points.slice(1))ctx.lineTo(...p);ctx.closePath();}
}
export function selectArea(image,ops,previous){
  const {width:w,height:h}=image,mask=surface(w,h),ctx=mask.getContext("2d");
  if(previous)ctx.drawImage(previous,0,0);
  for(const {tool,mode,points,tolerance,saved} of ops){
    if(mode==="Replace")ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation=mode==="Subtract"?"destination-out":"source-over";
    if(tool==="Garment")ctx.drawImage(saved,0,0,w,h);
    else if(tool==="Invert"){ctx.globalCompositeOperation="xor";ctx.fillRect(0,0,w,h);}
    else if(tool==="Wand"||tool==="Smart")ctx.drawImage(wand(image,...points[0],tolerance,tool==="Smart"),0,0);
    else {shape(ctx,tool,points);ctx.fill("evenodd");}
  }
  return mask;
}
// Separable dilation, erosion and box blur work on mobile browsers without canvas filters.
export function refine(mask,grow,soft){
  if(!grow&&!soft)return mask;
  const {width:w,height:h}=mask, result=surface(w,h),ctx=result.getContext("2d");
  const data=mask.getContext("2d").getImageData(0,0,w,h);
  let a=new Uint8Array(w*h),b=new Uint8Array(w*h);
  for(let i=0;i<a.length;i++)a[i]=data.data[4*i+3];
  function pass(radius,vertical,blur){
    const step=vertical?w:1,len=vertical?h:w;
    for(let line=0;line<(vertical?w:h);line++){
      const offset=vertical?line:line*w;
      for(let j=0;j<len;j++){
        let v=blur||grow>0?0:255;
        for(let k=Math.max(0,j-radius);k<=Math.min(len-1,j+radius);k++){
          const t=a[offset+k*step];
          v=blur?v+t:grow>0?Math.max(v,t):Math.min(v,t);
        }
        b[offset+j*step]=blur?Math.round(v/(Math.min(len-1,j+radius)-Math.max(0,j-radius)+1)):v;
      }
    }
    [a,b]=[b,a];
  }
  if(grow){pass(Math.abs(grow),false,false);pass(Math.abs(grow),true,false);}
  if(soft){pass(soft,false,true);pass(soft,true,true);}
  for(let i=0;i<a.length;i++)data.data[4*i+3]=a[i];
  ctx.putImageData(data,0,0);return result;
}
export function clip(image,mask,out=false){
  const c=surface(image.width,image.height),ctx=c.getContext("2d");
  ctx.drawImage(image,0,0);
  ctx.globalCompositeOperation=out?"destination-out":"destination-in";
  ctx.drawImage(mask,0,0);return c;
}
export function trim(image){
  const {width:w,height:h}=image,p=image.getContext("2d").getImageData(0,0,w,h).data;
  let x=w,y=h,r=-1,b=-1;
  for(let i=0;i<w*h;i++)if(p[4*i+3]){
    const u=i%w,v=Math.floor(i/w);
    x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v);
  }
  if(r<0)throw Error("Select a visible area first.");
  const c=surface(r-x+1,b-y+1);
  c.getContext("2d").drawImage(image,-x,-y);
  return {canvas:c,x,y};
}
export function transform(base,{flipX,flipY,bend,perspective}){
  const {width:w,height:h}=base;
  const pad=Math.ceil(Math.abs(bend)*w/100),c=surface(w+pad,h),ctx=c.getContext("2d");
  ctx.translate(flipX?c.width:0,flipY?h:0);ctx.scale(flipX?-1:1,flipY?-1:1);
  if(!bend&&!perspective)ctx.drawImage(base,0,0);
  else for(let y=0;y<h;y++){
    const t=(y+.5)/h,curve=4*t*(1-t),inset=w*Math.abs(perspective)/200*(perspective>0?t:1-t);
    ctx.drawImage(base,0,y,w,1,inset+pad*(bend<0?1-curve:curve),y,w-2*inset,1);
  }
  return c;
}
