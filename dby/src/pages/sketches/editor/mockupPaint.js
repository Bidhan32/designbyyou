import { silhouette } from "./imageFabric.js";

// Coordinates belong to the two 768 x 1024 studio photographs.
export const mockups = {
  hoodie: {
    name:"Cropped hoodie",
    parts:{
      Hood:"M208 42 H562 V211 Q529 246 374 273 Q255 250 206 212 Z",
      Pocket:"M263 587 L505 587 L566 725 L550 807 L218 807 L200 725 Z",
      Waistband:"M181 808 Q380 796 589 808 L567 880 H190 Z",
      Cuffs:"M20 881 H164 V970 H20 Z M595 883 H737 V970 H595 Z",
      Sleeves:"M0 285 L166 282 Q200 330 169 702 L169 846 L148 881 H0 Z M602 280 L768 284 V883 H592 L575 835 Q633 727 588 552 Q579 335 602 280 Z",
    },
  },
  jacket:{
    name:"Canvas jacket",
    parts:{
      Collar:"M231 256 L276 89 H483 L533 256 L454 239 L476 272 L370 345 L286 276 L305 242 Z",
      Pockets:"M172 632 Q234 647 310 639 V836 L290 860 L168 847 Z M448 639 Q513 646 577 630 L591 840 L468 859 L448 840 Z",
      Cuffs:"M0 885 L119 898 V950 H0 Z M635 896 L768 884 V950 H635 Z",
      Sleeves:"M0 200 L124 212 Q200 338 174 625 L115 897 L0 886 Z M646 207 H768 V885 L638 897 L575 631 Q553 336 646 207 Z",
    },
  },
};

function surface(w,h) {
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  return canvas;
}

// Only resample pixels inside the brush footprint. Interpolate premultiplied
// colours to avoid black fringes where paint borders transparent pixels.
export function liquify(ctx,mode,x,y,dx,dy,radius,strength,original) {
  const {width:w,height:h}=ctx.canvas;
  const r=Math.max(2,radius);
  const left=Math.max(0,Math.floor(x-r)),top=Math.max(0,Math.floor(y-r));
  const width=Math.min(w,Math.ceil(x+r)+1)-left,height=Math.min(h,Math.ceil(y+r)+1)-top;
  if(width<1 || height<1)return;
  const pixels=ctx.getImageData(left,top,width,height);
  const dest=pixels.data, src=dest.slice();
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const u=i+left-x,v=j+top-y,d=(u*u+v*v)/(r*r);
    if(d>=1)continue;
    const k=4*(j*width+i),a=strength*(1-d)**2;
    let sx=i,sy=j;
    if(mode==="Push"){sx-=dx*a;sy-=dy*a;}
    else if(mode==="Twirl"){
      const angle=-a*.65;
      sx+=u*(Math.cos(angle)-1)-v*Math.sin(angle);
      sy+=u*Math.sin(angle)+v*(Math.cos(angle)-1);
    }else if(mode==="Expand" || mode==="Pinch"){
      const amount=(mode==="Expand"?-1:1)*a*.45;
      sx+=u*amount;sy+=v*amount;
    }else if(mode==="Restore"){
      const from=4*((j+top)*w+i+left);
      const currentAlpha=src[k+3]*(1-a),oldAlpha=original.data[from+3]*a;
      const total=currentAlpha+oldAlpha;
      dest[k+3]=total;
      for(let c=0;c<3;c++)dest[k+c]=total?(src[k+c]*currentAlpha+original.data[from+c]*oldAlpha)/total:0;
      continue;
    }else if(mode==="Smooth"){
      if(!i || !j || i===width-1 || j===height-1)continue;
      const top=k-width*4,bottom=k+width*4;
      const centre=src[k+3]*(1-a),left=src[k-1]*a/4,right=src[k+7]*a/4;
      const up=src[top+3]*a/4,down=src[bottom+3]*a/4,total=centre+left+right+up+down;
      dest[k+3]=total;
      for(let c=0;c<3;c++)dest[k+c]=total?(src[k+c]*centre+src[k+c-4]*left+src[k+c+4]*right+src[top+c]*up+src[bottom+c]*down)/total:0;
      continue;
    }
    sx=Math.max(0,Math.min(width-1,sx));sy=Math.max(0,Math.min(height-1,sy));
    const ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
    const p=4*(iy*width+ix),q=ix+1<width?p+4:p;
    const b=iy+1<height?p+width*4:p,e=b+q-p;
    const p0=(1-fx)*(1-fy)*src[p+3],p1=fx*(1-fy)*src[q+3],p2=(1-fx)*fy*src[b+3],p3=fx*fy*src[e+3];
    const alpha=p0+p1+p2+p3;
    dest[k+3]=alpha;
    for(let c=0;c<3;c++)dest[k+c]=alpha?(p0*src[p+c]+p1*src[q+c]+p2*src[b+c]+p3*src[e+c])/alpha:0;
  }
  ctx.putImageData(pixels,left,top);
}

export function mockupPainter(canvas,image,kind) {
  const ratio=Math.min(1,1536/Math.max(image.naturalWidth,image.naturalHeight));
  const w=canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
  const h=canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
  const out=canvas.getContext("2d");
  const art=surface(w,h), ctx=art.getContext("2d",{willReadFrequently:true});
  const composite=surface(w,h).getContext("2d");
  const mask=kind?image:silhouette(image);
  const light=surface(w,h), shade=light.getContext("2d");
  shade.drawImage(image,0,0,w,h);
  const pixels=shade.getImageData(0,0,w,h), data=pixels.data;
  // Neutralise the existing dye, retaining local luminance, seams and folds.
  for(let i=0;i<data.length;i+=4){
    const luma=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    data[i]=data[i+1]=data[i+2]=Math.min(255,Math.max(0,128+(luma-(kind?192:135))*.96));
  }
  shade.putImageData(pixels,0,0);
  const undo=[],redo=[];
  const limit=Math.max(3,Math.min(14,Math.floor(32000000/(w*h*4))));
  const snap=()=>ctx.getImageData(0,0,w,h);
  let baseline=null;
  function begin(warp=false){
    const before=snap();
    undo.push({pixels:before,baseline});if(undo.length>limit)undo.shift();
    redo.length=0;
    if(!warp)baseline=null;
    else baseline ||= before;
  }
  function history(back){
    const [source,target]=back?[undo,redo]:[redo,undo];
    if(!source.length)return;
    target.push({pixels:snap(),baseline});
    const previous=source.pop();
    ctx.putImageData(previous.pixels,0,0);baseline=previous.baseline;
  }
  function clip(part){
    const path=mockups[kind]?.parts[part];
    if(path)ctx.clip(new Path2D(path));
  }
  function paint(opt,from,to){
    const {tool,color,size,part,strength}=opt;
    const radius=size*Math.max(w,h)/200;
    const pad=Math.ceil(radius)+2;
    const dirty=()=>[Math.floor(Math.min(from.x,to.x))-pad,Math.floor(Math.min(from.y,to.y))-pad,
      Math.ceil(Math.abs(from.x-to.x))+2*pad,Math.ceil(Math.abs(from.y-to.y))+2*pad];
    if(opt.warp){
      const dx=to.x-from.x,dy=to.y-from.y;
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(3,radius*.35)));
      for(let i=1;i<=steps;i++)liquify(ctx,tool,from.x+i*dx/steps,from.y+i*dy/steps,dx/steps,dy/steps,radius,strength/100,baseline);
      return dirty();
    }
    ctx.save();clip(part);
    ctx.fillStyle=ctx.strokeStyle=color;
    ctx.lineWidth=radius*2;
    ctx.lineCap="round";
    if(tool==="Fill")ctx.fillRect(0,0,w,h);
    else if(tool==="Stripes"){
      ctx.translate(w/2,h/2);ctx.rotate(opt.angle*Math.PI/180);
      const length=Math.hypot(w,h);
      for(let x=-length;x<length;x+=radius*2+opt.gap*Math.max(w,h)/100)ctx.fillRect(-length,x,length*2,radius*2);
    }else{
      if(tool==="Erase")ctx.globalCompositeOperation="destination-out";
      ctx.beginPath();ctx.moveTo(from.x,from.y);ctx.lineTo(to.x+.01,to.y);ctx.stroke();
    }
    ctx.restore();
    if(tool==="Brush" || tool==="Erase")return dirty();
  }
  function render({texture,opacity,detect},compare=false,dirty=null){
    // Restrict compositing to the swept brush area on drag frames.
    if(dirty && !compare)for(const layer of [out,composite]){
      layer.save();layer.beginPath();layer.rect(...dirty);layer.clip();
    }
    out.clearRect(0,0,w,h);out.drawImage(image,0,0,w,h);
    if(compare)return;
    composite.clearRect(0,0,w,h);
    composite.drawImage(art,0,0);
    composite.globalCompositeOperation="hard-light";
    composite.globalAlpha=texture/100;
    composite.drawImage(light,0,0);
    composite.globalAlpha=1;
    composite.globalCompositeOperation="destination-in";
    composite.drawImage(art,0,0);
    composite.drawImage(detect?mask:image,0,0,w,h);
    composite.globalCompositeOperation="source-over";
    out.globalAlpha=opacity/100;out.globalCompositeOperation="source-atop";
    out.drawImage(composite.canvas,0,0);
    out.globalCompositeOperation="source-over";out.globalAlpha=1;
    if(dirty){out.restore();composite.restore();}
  }
  return {begin,paint,render,history,counts:()=>[undo.length,redo.length]};
}
