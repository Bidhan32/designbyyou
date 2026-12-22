import { pickArea } from "./paintSelection.js";
import { panelGeometry, extractPaint, padPanel } from "./studioPanels.js";
import { waistSeam,outfitWindows } from "./outfitSelection.js";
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

export function mockupPainter(canvas,image,kind,config={}) {
  const ratio=Math.min(1,1536/Math.max(image.naturalWidth,image.naturalHeight));
  const w=canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
  const h=canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
  const out=canvas.getContext("2d");
  const composite=surface(w,h).getContext("2d");
  const stack=surface(w,h).getContext("2d");
  const scratch=surface(w,h).getContext("2d");
  const mask=surface(w,h);
  const layout=config.layout;
  const panels=layout?panelGeometry(layout.svg,layout.regions,w,h):[];
  const paths=Object.fromEntries(panels.map(panel=>[panel.label,panel.path]));
  const parts=[...Object.keys(mockups[kind]?.parts||{}),...Object.keys(paths)];
  const base=mask.getContext("2d",{willReadFrequently:true});
  if(Object.keys(paths).length){
    for(const panel of panels)base.fill(panel.path,panel.rule);
  }else base.drawImage(config.mask || (kind?image:silhouette(image)),0,0,w,h);
  const light=surface(w,h), shade=light.getContext("2d");
  shade.drawImage(image,0,0,w,h);
  const pixels=shade.getImageData(0,0,w,h), data=pixels.data;
  const detectedAlpha=config.mask?base.getImageData(0,0,w,h).data:null;
  const outfits=detectedAlpha?outfitWindows(detectedAlpha,w,h):[];
  const groupPhoto=outfits.length>1;
  if(groupPhoto)for(const outfit of outfits){
    const {left,top,cw,ch}=outfit;
    outfit.seam=waistSeam(shade.getImageData(left,top,cw,ch).data,
      base.getImageData(left,top,cw,ch).data,cw,ch);
  }
  const seam=detectedAlpha && !groupPhoto?waistSeam(data,detectedAlpha,w,h):null;
  if(seam)parts.push("Upper garment","Lower garment");
  function garmentArea(ctx,lower){
    ctx.save();ctx.beginPath();ctx.moveTo(0,lower?h:0);
    for(let x=0;x<w;x++)ctx.lineTo(x,seam[x]);
    ctx.lineTo(w,seam[w-1]);ctx.lineTo(w,lower?h:0);ctx.closePath();ctx.clip();
    ctx.drawImage(mask,0,0);ctx.restore();
  }
  let neutral=192;
  if(!kind){
    // Estimate the dye tone on fabric only, so colour on dark cloth stays legible.
    const coverage=base.getImageData(0,0,w,h).data;
    let sum=0,count=0;
    for(let i=0;i<data.length;i+=16)if(coverage[i+3]>160){
      sum+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];count++;
    }
    if(count)neutral=sum/count;
  }
  for(let i=0;i<data.length;i+=4){
    const luma=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    data[i]=data[i+1]=data[i+2]=Math.min(255,Math.max(0,128+(luma-neutral)*(kind ? .96 : .62)));
  }
  shade.putImageData(pixels,0,0);
  const fresh=(name,paint,selection,hidden=false)=>{
    const art=surface(w,h).getContext("2d",{willReadFrequently:true});
    if(paint)art.drawImage(paint,0,0,w,h);
    const area=surface(w,h).getContext("2d",{willReadFrequently:true});
    if(!selection && seam)garmentArea(area,false);
    else area.drawImage(selection||mask,0,0,w,h);
    if(paint && config.removed?.length){
      art.globalCompositeOperation="destination-out";
      for(const panel of panels)if(config.removed.includes(panel.id))art.fill(panel.path,panel.rule);
      art.globalCompositeOperation="source-over";
    }
    return {art,area,name,hidden,painted:!!paint};
  };
  const maxLayers=Math.max(3,Math.min(8,Math.floor(64000000/(w*h*8))));
  let layers=config.layers?.length?config.layers.slice(0,maxLayers).map(l=>fresh(l.name,l.paint,l.selection,l.hidden)):[fresh("Artwork 1")];
  let index=0,baseline=null;
  const undo=[],redo=[];
  const limit=Math.max(3,Math.min(14,Math.floor(32000000/(w*h*4))));
  function snapshot(channel){
    return {layers:layers.map(l=>({...l})),index,baseline,channel,
      pixels:channel?layers[index][channel].getImageData(0,0,w,h):null};
  }
  function begin(warp=false,channel="art"){
    const before=snapshot(channel);
    undo.push(before);if(undo.length>limit)undo.shift();
    redo.length=0;
    if(!warp)baseline=null;else baseline ||= before.pixels;
  }
  function history(back){
    const [source,target]=back?[undo,redo]:[redo,undo];
    if(!source.length)return;
    const prev=source.pop();
    const current=index;
    index=prev.index;
    const next=snapshot(prev.channel);
    next.index=current;
    target.push(next);
    layers=prev.layers;baseline=prev.baseline;
    if(prev.channel)layers[index][prev.channel].putImageData(prev.pixels,0,0);
  }
  function layer(action,value){
    if(action==="select"){index=value;baseline=null;return;}
    if(action==="name"){layers[index].name=value;return;}
    if(action==="add" && layers.length<maxLayers){
      begin(false,null);layers.push(fresh("Artwork "+(layers.length+1)));index=layers.length-1;
    }else if(action==="remove" && layers.length>1){
      begin(false,null);layers.splice(index,1);index=Math.min(index,layers.length-1);
    }else if(action==="toggle"){
      begin(false,null);layers[index].hidden=!layers[index].hidden;
    }else if(action==="clear"){
      begin();layers[index].art.clearRect(0,0,w,h);layers[index].painted=false;
    }
  }
  function setArea(value){
    begin(false,"area");
    const area=layers[index].area;
    area.clearRect(0,0,w,h);
    if(value==="Entire image")area.drawImage(image,0,0,w,h);
    else if(value==="Detected")area.drawImage(mask,0,0);
    else if(seam && ["Upper garment","Lower garment"].includes(value))garmentArea(area,value==="Lower garment");
    else if(paths[value])area.fill(paths[value]);
    else if(mockups[kind]?.parts[value])area.fill(new Path2D(mockups[kind].parts[value]));
  }
  function paint(opt,from,to,samples=[]){
    const {tool,color,size,strength}=opt;
    const active=layers[index];
    const ctx=opt.masking?active.area:active.art;
    const radius=size*Math.max(w,h)/200;
    const pad=Math.ceil(radius)+2;
    const dirty=()=>{
      let x=Math.min(from.x,to.x), y=Math.min(from.y,to.y);
      let right=Math.max(from.x,to.x), bottom=Math.max(from.y,to.y);
      for(const p of samples){
        x=Math.min(x,p.x);y=Math.min(y,p.y);
        right=Math.max(right,p.x);bottom=Math.max(bottom,p.y);
      }
      return [Math.floor(x)-pad,Math.floor(y)-pad,Math.ceil(right-x)+2*pad,Math.ceil(bottom-y)+2*pad];
    };
    if(tool==="Pick" || tool==="Item"){
      scratch.clearRect(0,0,w,h);scratch.drawImage(image,0,0,w,h);
      const allowed=base.getImageData(0,0,w,h);
      if(tool==="Item"){
        const item=groupPhoto?outfits.find(o=>to.x>=o.left&&to.x<o.left+o.cw):{seam,left:0,top:0,cw:w};
        if(item?.seam){
          const lower=to.y>=item.top+item.seam[Math.floor(to.x)-item.left];
          for(let x=item.left;x<item.left+item.cw;x++){
            const boundary=item.top+item.seam[x-item.left];
            for(let y=lower?0:boundary;y<(lower?boundary:h);y++)allowed.data[4*(y*w+x)+3]=0;
          }
        }
      }
      if(pickArea(scratch.getImageData(0,0,w,h),allowed,to.x,to.y,tool==="Item"?255:opt.tolerance))ctx.putImageData(allowed,0,0);
      return;
    }
    if(opt.warp){
      const dx=to.x-from.x,dy=to.y-from.y;
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(3,radius*.35)));
      for(let i=1;i<=steps;i++)liquify(ctx,tool,from.x+i*dx/steps,from.y+i*dy/steps,dx/steps,dy/steps,radius,strength/100,baseline);
      return dirty();
    }
    if(!opt.masking && tool!=="Erase")active.painted=true;
    ctx.save();
    ctx.fillStyle=ctx.strokeStyle=opt.masking?"#000":color;
    ctx.lineWidth=radius*2;
    ctx.lineCap="round";
    if(tool==="Fill")ctx.fillRect(0,0,w,h);
    else if(tool==="Stripes"){
      ctx.translate(w/2,h/2);ctx.rotate(opt.angle*Math.PI/180);
      const length=Math.hypot(w,h);
      for(let x=-length;x<length;x+=radius*2+opt.gap*Math.max(w,h)/100)ctx.fillRect(-length,x,length*2,radius*2);
    }else{
      if(tool==="Erase" || tool==="Subtract")ctx.globalCompositeOperation="destination-out";
      ctx.lineJoin="round";
      ctx.beginPath();ctx.moveTo(from.x,from.y);
      for(const p of samples)ctx.lineTo(p.x,p.y);
      ctx.lineTo(to.x+.01,to.y);ctx.stroke();
    }
    ctx.restore();
    if(tool!=="Fill" && tool!=="Stripes")return dirty();
  }
  function render({texture,opacity,masking},compare=false,dirty=null){
    out.save();
    if(dirty)for(const layer of [out,composite,stack,scratch]){
      layer.save();layer.beginPath();layer.rect(...dirty);layer.clip();
    }
    out.clearRect(0,0,w,h);out.drawImage(image,0,0,w,h);
    if(!compare){
      stack.clearRect(0,0,w,h);
      for(const l of layers){
        if(l.hidden || !l.painted)continue;
        scratch.clearRect(0,0,w,h);
        scratch.drawImage(l.art.canvas,0,0);
        scratch.globalCompositeOperation="destination-in";
        scratch.drawImage(l.area.canvas,0,0);
        scratch.globalCompositeOperation="source-over";
        stack.drawImage(scratch.canvas,0,0);
      }
      composite.clearRect(0,0,w,h);
      composite.drawImage(stack.canvas,0,0);
      composite.globalCompositeOperation="hard-light";
      composite.globalAlpha=texture/100;
      composite.drawImage(light,0,0);
      composite.globalAlpha=1;
      composite.globalCompositeOperation="destination-in";
      composite.drawImage(stack.canvas,0,0);
      composite.globalCompositeOperation="source-over";
      out.globalAlpha=opacity/100;out.globalCompositeOperation="source-atop";
      out.drawImage(composite.canvas,0,0);
      if(masking){
        scratch.clearRect(0,0,w,h);
        scratch.fillStyle="#00e7b2";scratch.fillRect(0,0,w,h);
        scratch.globalCompositeOperation="destination-in";
        scratch.drawImage(layers[index].area.canvas,0,0);
        scratch.globalCompositeOperation="source-over";
        out.globalAlpha=.48;out.drawImage(scratch.canvas,0,0);
      }
    }
    if(dirty)for(const layer of [out,composite,stack,scratch])layer.restore();
    out.restore();
  }
  function serialize(){
    return layers.map(l=>({name:l.name,hidden:l.hidden,
      paint:l.painted?l.art.canvas.toDataURL("image/png"):null,selection:l.area.canvas.toDataURL("image/png")}));
  }
  function info(){
    return {index,maxLayers,parts,photo:!!config.mask,groupPhoto:!!groupPhoto,split:!!seam,names:layers.map(l=>l.name),hidden:layers[index].hidden,painted:layers[index].painted};
  }
  const detected=()=>config.mask?mask.toDataURL("image/png"):null;
  // Use the composited mask, including subtract strokes and transparent
  // cutouts. Extend pixels only beyond the template, never across a mask hole.
  function continuous(opacity){
    if(!panels.length || !layers.some(l=>l.painted&&!l.hidden))return;
    const sides={};
    for(const side of new Set(panels.map(p=>p.side))){
      const points=panels.filter(p=>p.side===side).flatMap(({transform:m,box:b})=>[
        m.transformPoint({x:b.x,y:b.y}),m.transformPoint({x:b.x+b.width,y:b.y+b.height})]);
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      const x=Math.min(...xs),y=Math.min(...ys);
      const crop=surface(Math.ceil(Math.max(...xs)-x),Math.ceil(Math.max(...ys)-y));
      const c=crop.getContext("2d");
      c.translate(-x,-y);
      for(const p of panels)if(p.side===side)c.fill(p.path,p.rule);
      const inside=c.getImageData(0,0,crop.width,crop.height).data;
      c.clearRect(x,y,crop.width,crop.height);
      // Extend selection weights, never stripe colours. Nearest-colour
      // padding creates steps where the model extends beyond the SVG.
      const buffer=surface(crop.width,crop.height);
      const layer=buffer.getContext("2d",{willReadFrequently:true});
      layer.translate(-x,-y);
      for(const l of layers){
        if(!l.painted||l.hidden)continue;
        layer.globalCompositeOperation="copy";
        layer.drawImage(l.area.canvas,0,0);
        const pixels=layer.getImageData(0,0,crop.width,crop.height);
        // Cancel antialiasing at the outer silhouette only. A half-covered
        // boundary texel must not tint a whole strip of the neighbouring seam.
        for(let k=3;k<inside.length;k+=4)if(inside[k]>128 && inside[k]<255)
          pixels.data[k]=255*pixels.data[k]/inside[k];
        padPanel(pixels.data,inside.slice(),crop.width,crop.height);
        layer.putImageData(pixels,0,0);
        layer.globalCompositeOperation="source-in";
        layer.drawImage(l.art.canvas,0,0);
        c.drawImage(buffer,x,y);
      }
      if(opacity!==100){
        c.globalCompositeOperation="destination-in";
        c.globalAlpha=opacity/100;c.fillRect(x,y,crop.width,crop.height);
      }
      sides[side]=crop.toDataURL("image/png");
    }
    return sides;
  }
  const project=opacity=>extractPaint(stack.canvas,panels,opacity);
  return {begin,paint,render,history,counts:()=>[undo.length,redo.length],info,serialize,layer,setArea,detected,continuous,project};
}
