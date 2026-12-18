// Repair short gaps only where matching cloth surrounds the pixel on
// both axes. Preserve openings, contrasting details and body occlusions.
export function repairFabric(rgb,mask,protectedArea,w,h){
  const radius=Math.max(2,Math.round(Math.max(w,h)*.012));
  const supported=new Uint8Array(w*h);
  for(let i=0;i<w*h;i++)if(protectedArea[i])mask[i*4+3]=0;
  function scan(lines,length,stride,step,vertical){
    for(let line=0;line<lines;line++){
      let left=-1;
      for(let x=0;x<length;x++){
        const i=line*stride+x*step;
        if(protectedArea[i]){left=-1;continue;}
        if(mask[4*i+3]<215)continue;
        if(left>=0 && x-left>1 && x-left<=radius+1){
          const a=4*(line*stride+left*step),b=4*i;
          for(let j=left+1;j<x;j++){
            const p=line*stride+j*step,k=p*4;
            if(vertical && !supported[p])continue;
            let delta=0;
            for(let c=0;c<3;c++)delta+=Math.abs(rgb[k+c]-rgb[a+c])+Math.abs(rgb[k+c]-rgb[b+c]);
            if(delta>105)continue;
            if(vertical)mask[k+3]=Math.min(mask[a+3],mask[b+3]);
            else supported[p]=1;
          }
        }
        left=x;
      }
    }
  }
  scan(h,w,w,1,false);
  scan(w,h,1,w,true);
}

// Refine soft segmentation edges from nearby confident samples of the same
// colour. Work at model resolution and leave confident interiors alone.
export function refineEdges(rgb,mask,w,h){
  const alpha=mask.slice();
  const radius=Math.max(2,Math.round(Math.max(w,h)*.007));
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const k=(y*w+x)*4;
    const a=alpha[k+3];
    if(a===0)continue;
    if(a===255 && alpha[k-1]===255 && alpha[k+7]===255 &&
      alpha[k-w*4+3]===255 && alpha[k+w*4+3]===255)continue;
    let weight=.01,sum=.01*a;
    for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
      if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h||(!dx&&!dy))continue;
      const p=k+4*(dy*w+dx);
      if(alpha[p+3]!==255 && alpha[p+3]!==0)continue;
      const distance=(rgb[p]-rgb[k])**2+(rgb[p+1]-rgb[k+1])**2+(rgb[p+2]-rgb[k+2])**2;
      const similarity=1/((1+distance/500)*(1+dx*dx+dy*dy));
      sum+=similarity*alpha[p+3];weight+=similarity;
    }
    mask[k+3]=sum/weight;
  }
}

// Drop small, detached predictions below the main garment (e.g. shoes).
// Do not discard a separated skirt or trousers of substantial size.
export function removeFootwear(alpha,w,h){
  const queue=new Int32Array(w*h),seen=new Uint8Array(w*h);
  let total=0,first=h,last=0;
  for(let i=0;i<w*h;i++)if(alpha[i*4+3]>100){
    total++;first=Math.min(first,Math.floor(i/w));last=Math.floor(i/w);
  }
  let head,tail;
  function visit(i){
    if(seen[i]||alpha[4*i+3]<10)return;
    queue[tail++]=i;seen[i]=1;
  }
  for(let i=0;i<w*h;i++){
    if(seen[i]||alpha[4*i+3]<10)continue;
    head=tail=0;visit(i);
    while(head<tail){
      const k=queue[head++];
      if(k%w)visit(k-1);
      if(k%w<w-1)visit(k+1);
      if(k>=w)visit(k-w);
      if(k<w*h-w)visit(k+w);
    }
    if(tail<total*.0008 || (tail<total*.06 && Math.floor(i/w)>first+.78*(last-first))){
      for(let j=0;j<tail;j++)alpha[4*queue[j]+3]=0;
    }
  }
}

// Only split when two substantial colour fields meet along a coherent seam.
// A one-piece dress, striped top or ambiguous junction keeps its whole mask.
export function waistSeam(rgb,alpha,w,h){
  const rows=[],minPixels=Math.max(4,w*.035);
  for(let y=0;y<h;y++){
    const mean=[0,0,0];let n=0;
    for(let i=y*w*4,end=i+w*4;i<end;i+=4){
      if(alpha[i+3]<160)continue;
      for(let c=0;c<3;c++)mean[c]+=rgb[i+c];
      n++;
    }
    if(n>=minPixels)rows.push({y,colour:mean.map(v=>v/n)});
  }
  const n=rows.length;
  if(n<50)return null;
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const average=(lo,hi)=>[0,1,2].map(c=>{
    let sum=0;
    for(let i=lo;i<hi;i++)sum+=rows[i].colour[c];
    return sum/(hi-lo);
  });
  const band=Math.max(3,Math.floor(n*.06));
  let best=0,mid;
  for(let i=Math.floor(n*.2);i<=n*.64;i++){
    const contrast=distance(average(i-band,i),average(i,i+band));
    if(contrast>best){best=contrast;mid=i;}
  }
  if(best<78)return null;
  const upper=average(band,mid-band),lower=average(mid+band,n-band);
  const gap=distance(upper,lower);
  if(gap<82 || gap<best*.55)return null;
  let consistent=0;
  for(let i=0;i<n;i++)if(distance(rows[i].colour,i<mid?upper:lower)<gap*.45)consistent++;
  if(consistent<n*.8)return null;

  // Find a continuous minimum-cost cut through the waist band. Match each
  // column against both materials, allowing curved hems and tilted waists.
  const centre=rows[mid].y;
  const top=Math.max(1,centre-band*2),bottom=Math.min(h-1,centre+band*2);
  const len=bottom-top+1,path=new Int8Array(w*len);
  let prev=new Float32Array(len);
  const cost=(i,colour)=>Math.min(1,Math.hypot(rgb[i]-colour[0],rgb[i+1]-colour[1],rgb[i+2]-colour[2])/gap);
  for(let x=0;x<w;x++){
    const next=new Float32Array(len);
    let delta=0;
    for(let j=0;j<len;j++){
      let k=j;
      if(j>0 && prev[j-1]+.12<prev[k])k=j-1;
      if(j+1<len && prev[j+1]+.12<prev[k]+(j!==k ? .12 : 0))k=j+1;
      path[x*len+j]=k-j;
      next[j]=prev[k]+delta+Math.abs(k-j)*.12+.12*Math.abs(top+j-centre)/band;
      const p=((top+j)*w+x)*4;
      if(alpha[p+3]>80)delta+=cost(p,upper)-cost(p,lower);
    }
    prev=next;
  }
  const seam=new Uint16Array(w);
  let j=prev.indexOf(Math.min(...prev));
  for(let x=w-1;x>=0;x--){
    seam[x]=top+j;j+=path[x*len+j];
  }
  return seam;
}

// Split a group photo at persistent gaps between silhouettes. Treat a
// separate top and trousers at the same x position as a single outfit.
export function outfitWindows(alpha,w,h){
  const cols=new Uint16Array(w),top=new Uint16Array(w).fill(h),bottom=new Uint16Array(w);
  for(let i=0;i<w*h;i++)if(alpha[4*i+3]>80){
    const x=i%w,y=Math.floor(i/w);
    cols[x]++;top[x]=Math.min(top[x],y);bottom[x]=y;
  }
  const groups=[];
  const gap=Math.max(3,Math.ceil(.012*w));
  for(let x=0;x<w;x++){
    if(cols[x]<2)continue;
    let g=groups.at(-1);
    if(!g || x-g.end>gap){
      g={left:x,top:h,end:x,bottom:0,count:0};groups.push(g);
    }
    g.end=x;g.count+=cols[x];g.top=Math.min(g.top,top[x]);g.bottom=Math.max(g.bottom,bottom[x]);
  }
  return groups.filter(g=>g.count>Math.max(32,w*h*.002))
    .sort((a,b)=>b.count-a.count).slice(0,4).sort((a,b)=>a.left-b.left)
    .map((g,i,all)=>{
      const pad=Math.ceil(Math.max(g.end-g.left,g.bottom-g.top)*.19);
      const left=Math.max(i?Math.ceil((all[i-1].end+g.left)/2):0,g.left-pad);
      const right=Math.min(i+1<all.length?Math.ceil((all[i+1].left+g.end)/2):w,g.end+pad+1);
      const y=Math.max(0,g.top-pad);
      return {left,top:y,cw:right-left,ch:Math.min(h,g.bottom+pad+1)-y};
    });
}

// Recover weak fabric evidence only where a high-confidence close-up
// touches the detected garment. Never grow across a body or a clear gap.
export function recoverEdges(alpha,original,close,protectedArea,w,h){
  const seed=alpha.slice();
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    const i=y*w+x,k=4*i+3;
    if(seed[k]>120||protectedArea[i]||original[i]<.14||close[i]<.8)continue;
    if(Math.max(seed[k-4],seed[k+4],seed[k-4*w],seed[k+4*w])<165)continue;
    alpha[k]=Math.max(seed[k],Math.round(255*(.35*original[i]+.65*close[i])));
  }
}
