import {silhouette} from "./garmentSilhouette.js";

const analyses=new WeakMap();
async function detectClothes(image){
  const {clothingMask}=await import("../editor/clothingMask.js");
  return clothingMask(image);
}

function canvasOf(w,h){
  const canvas=document.createElement("canvas");
  canvas.width=w;canvas.height=h;
  return canvas;
}

// Keep the source alpha and reject nearly full-frame clothing predictions.
function cleanPrediction(mask,source){
  if(!mask)return null;
  const ctx=mask.getContext("2d"),{width:w,height:h}=mask;
  const data=ctx.getImageData(0,0,w,h);
  if(data.data.length!==source.length)return null;
  let count=0;
  for(let k=3;k<source.length;k+=4){
    data.data[k]=Math.min(source[k],data.data[k]);
    if(data.data[k]>=128)count++;
  }
  if(count<32||count>w*h*.96)return null;
  ctx.putImageData(data,0,0);
  return mask;
}

// Start once per decoded image. Never retain the editor, project or pointer
// while loading the optional local model.
export function preparePhoto(image,detect=detectClothes){
  if(analyses.has(image))return analyses.get(image);
  const outline=silhouette(image);
  const {width:w,height:h}=outline;
  const canvas=canvasOf(w,h),ctx=canvas.getContext("2d");
  ctx.drawImage(image,0,0,w,h);
  const rgb=ctx.getImageData(0,0,w,h).data;
  const alpha=outline.getContext("2d").getImageData(0,0,w,h).data;
  let visible=0,border=0,clear=0;
  for(let i=0;i<w*h;i++){
    if(rgb[i*4+3]<32)clear++;
    if(alpha[i*4+3]<128)continue;
    visible++;
    if(i<w||i>=w*(h-1)||i%w===0||i%w===w-1)border++;
  }
  const busy=border>(w+h)*.18||visible>w*h*.94;
  const result={w,h,mask:visible&&!busy?outline:null,model:null,pending:null,rgb};
  analyses.set(image,result);
  if(clear<w*h*.05&&(busy||Math.max(w,h)>=128)){
    let timer;
    result.pending=Promise.race([
      Promise.resolve().then(()=>detect(image)),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),10000);})
    ]).then(mask=>{result.model=cleanPrediction(mask,rgb);})
      .catch(()=>{}).finally(()=>{clearTimeout(timer);result.pending=null;});
  }
  return result;
}

// A faint but continuous change across neighbouring rows or columns
// is stronger evidence of a seam than isolated grain or a smooth fold.
function seam(info,i,j,tight){
  const {w,h,rgb}=info;
  const horizontal=Math.abs(i-j)===1;
  const step=horizontal?w:1;
  const pos=horizontal?Math.floor(i/w):i%w;
  const extent=horizontal?h:w;
  const a=4*i,b=4*j;
  const delta=rgb[a]+2*rgb[a+1]+rgb[a+2]-rgb[b]-2*rgb[b+1]-rgb[b+2];
  const threshold=tight?28:48;
  if(Math.abs(delta)<threshold)return false;
  const sign=delta<0?-1:1;
  let agree=0,total=0;
  for(let n=Math.max(-3,-pos);n<=Math.min(3,extent-pos-1);n++){
    const p=a+4*n*step,q=b+4*n*step;
    if(info.mean&&(!info.mean[p+3]||!info.mean[q+3]))continue;
    const diff=rgb[p]+2*rgb[p+1]+rgb[p+2]-rgb[q]-2*rgb[q+1]-rgb[q+2];
    if(sign*diff>=threshold*.7)agree++;
    total++;
  }
  return agree>=4&&agree>=total*.7;
}

// Flat lays without a model mask use connected colour and reject large floods.
function fabricPatch(info,u,v,mode){
  const {w,h,rgb}=info;
  if(!rgb)return null;
  const x=Math.floor(u*w),y=Math.floor(v*h),seed=y*w+x;
  if(x<0||x>=w||y<0||y>=h||rgb[seed*4+3]<128)return null;
  const tight=mode==="tight"||(mode==="auto"&&Math.max(rgb[seed*4],rgb[seed*4+1],rgb[seed*4+2])<55);
  if(info.patch?.mode===mode&&info.patch.pixels[seed*4+3])return info.patch.canvas;
  const canvas=canvasOf(w,h),ctx=canvas.getContext("2d"),data=ctx.createImageData(w,h);
  const pixels=data.data,queue=new Uint32Array(w*h);
  const distance=(a,b)=>Math.max(Math.abs(rgb[a]-rgb[b]),Math.abs(rgb[a+1]-rgb[b+1]),Math.abs(rgb[a+2]-rgb[b+2]));
  let head=0,tail=1,border=0;
  queue[0]=seed;pixels[seed*4+3]=255;
  function add(i,from){
    const k=i*4;
    if(pixels[k+3]||rgb[k+3]<128||distance(k,4*from)>(tight?25:42)||distance(k,4*seed)>(tight?55:100)||(mode!=="whole"&&seam(info,i,from,tight)))return;
    pixels[k+3]=255;
    queue[tail++]=i;
  }
  while(head<tail){
    const i=queue[head++],col=i%w;
    if(i<w||i>=w*(h-1)||!col||col===w-1)border++;
    if(border>(w+h)*.16||tail>w*h*.9)return null;
    if(col)add(i-1,i);
    if(col+1<w)add(i+1,i);
    if(i>=w)add(i-w,i);
    if(i+w<w*h)add(i+w,i);
  }
  if(tail<Math.max(24,w*h*.0004))return null;
  ctx.putImageData(data,0,0);
  info.patch={canvas,pixels,mode};
  return canvas;
}

// Average neighbouring pixels so fabric grain and shallow folds do not
// behave like seams. Ignore skin, transparent holes and the background.
function materialMap(info,base){
  const {w,h,rgb}=info;
  const alpha=base.getContext("2d").getImageData(0,0,w,h).data;
  const radius=Math.max(1,Math.round(Math.max(w,h)/40));
  const mean=new Uint8ClampedArray(w*h*4);
  const counts=new Uint16Array(w*h);
  const sums=new Uint32Array((w+1)*(h+1));
  const stride=w+1;
  for(const c of [3,0,1,2]){
    for(let y=0;y<h;y++){
      let sum=0;
      for(let x=0;x<w;x++){
        const i=4*(y*w+x);
        if(alpha[i+3]>=128)sum+=c===3?1:rgb[i+c];
        sums[(y+1)*stride+x+1]=sum+sums[y*stride+x+1];
      }
    }
    for(let y=0;y<h;y++){
      const top=Math.max(0,y-radius)*stride,bottom=Math.min(h,y+radius+1)*stride;
      for(let x=0;x<w;x++){
        const i=4*(y*w+x);
        if(alpha[i+3]<128)continue;
        const left=Math.max(0,x-radius),right=Math.min(w,x+radius+1);
        const total=sums[bottom+right]-sums[bottom+left]-sums[top+right]+sums[top+left];
        if(c===3){counts[i/4]=total;mean[i+3]=255;}
        else mean[i+c]=total/counts[i/4];
      }
    }
  }
  return mean;
}

// Break thin contact points between otherwise similar fabrics. Keep only
// the connected interior under the brush, then restore its visible rim.
// Skip erosion for seeds on narrow details so those can still be painted.
function separateContacts(pixels,w,h,queue,count,seed,tight){
  const radius=Math.max(1,Math.round(Math.min(w,h)/(tight?36:50)));
  const depth=new Uint8Array(w*h);
  let left=w,right=0,top=h,bottom=0;
  for(let n=0;n<count;n++){
    const i=queue[n],x=i%w,y=Math.floor(i/w);
    depth[i]=radius+1;
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  for(let y=top;y<=bottom;y++)for(let i=y*w+left;i<=y*w+right;i++){
    if(depth[i])depth[i]=Math.min(depth[i],1+Math.min(i%w?depth[i-1]:0,i>=w?depth[i-w]:0));
  }
  for(let y=bottom;y>=top;y--)for(let i=y*w+right;i>=y*w+left;i--){
    if(depth[i])depth[i]=Math.min(depth[i],1+Math.min((i+1)%w?depth[i+1]:0,depth[i+w]||0));
  }
  if(depth[seed]<=radius)return;
  for(let n=0;n<count;n++)pixels[4*queue[n]+3]=0;
  let head=0,tail=1;
  queue[0]=seed;
  pixels[4*seed+3]=255;
  function add(i,limit){
    if(depth[i]>limit&&!pixels[4*i+3]){
      pixels[4*i+3]=255;
      queue[tail++]=i;
    }
  }
  for(let limit=radius;limit>=0;limit--){
    const end=limit===radius?count:tail;
    while(head<tail&&head<end){
      const i=queue[head++];
      if(i%w)add(i-1,limit);
      if((i+1)%w)add(i+1,limit);
      if(i>=w)add(i-w,limit);
      if(i+w<w*h)add(i+w,limit);
    }
    if(limit===radius)head=0;
  }
}

function materialAt(info,base,u,v,mode){
  const {w,h,rgb}=info;
  const x=Math.floor(u*w),y=Math.floor(v*h),seed=y*w+x;
  if(x<0||y<0||x>=w||y>=h)return null;
  const mean=info.mean??=materialMap(info,base);
  if(!mean[seed*4+3])return null;
  if(info.piece?.mode===mode&&info.piece.pixels[seed*4+3])return info.piece.canvas;
  // Dark jackets and accessories often share colour and meet at the collar.
  const tight=mode==="tight"||Math.max(mean[seed*4],mean[seed*4+1],mean[seed*4+2])<55;
  const canvas=canvasOf(w,h),ctx=canvas.getContext("2d"),data=ctx.createImageData(w,h);
  const pixels=data.data,queue=new Uint32Array(w*h);
  let head=0,tail=1;
  queue[0]=seed;pixels[seed*4+3]=255;
  function visit(i,previous){
    const k=4*i,j=4*previous,s=4*seed;
    if(pixels[k+3]||!mean[k+3])return;
    const r=mean[k]-mean[s],g=mean[k+1]-mean[s+1],b=mean[k+2]-mean[s+2];
    const hue=Math.max(r,g,b)-Math.min(r,g,b);
    const shade=Math.abs(r+g+b)/3;
    const edge=Math.max(Math.abs(rgb[k]-rgb[j]),Math.abs(rgb[k+1]-rgb[j+1]),Math.abs(rgb[k+2]-rgb[j+2]));
    if(hue>(tight?15:23)||shade>(tight?36:60)||edge>(tight?24:38)||seam(info,i,previous,tight))return;
    pixels[k+3]=255;
    queue[tail++]=i;
  }
  while(head<tail){
    const i=queue[head++],col=i%w;
    if(col)visit(i-1,i);
    if(col+1<w)visit(i+1,i);
    if(i>=w)visit(i-w,i);
    if(i+w<w*h)visit(i+w,i);
  }
  if(tail<8)return null;
  separateContacts(pixels,w,h,queue,tail,seed,tight);
  ctx.putImageData(data,0,0);
  info.piece={canvas,pixels,mode};
  return canvas;
}

export function smartPhotoMask(photo){
  const info=preparePhoto(photo.image);
  if(info.pending)return info.pending;
  // A tap outside detected clothes must not fall back to skin/background.
  const base=info.model||info.mask;
  if(!base)return fabricPatch(info,photo.u,photo.v,photo.mode??"auto");
  if(photo.mode==="whole")return base;
  return materialAt(info,base,photo.u,photo.v,photo.mode??"auto");
}
