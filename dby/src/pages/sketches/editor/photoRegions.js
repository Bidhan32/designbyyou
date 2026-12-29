import {outfitWindows,waistSeam} from "./outfitSelection.js";

// The person model identifies cloth, not garment construction. Use visible
// changes in the silhouette and colour only when there is enough evidence.
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
function partition(rgb,mask,w,h,assign){
  const inside=(x,y)=>mask[4*(y*w+x)+3]>80;
  const rows=[];
  let left=w,right=0;
  for(let y=0;y<h;y++){
    let a=0,b=w-1;
    while(a<w && !inside(a,y))a++;
    while(b>=a && !inside(b,y))b--;
    if(b-a<3)continue;
    rows.push({a,b,y});
    left=Math.min(left,a);right=Math.max(right,b);
  }
  if(!rows.length)return;
  const seam=waistSeam(rgb,mask,w,h);
  const top=rows[0].y, bottom=rows.at(-1).y;
  // Separate vertically spaced flat lays even when both pieces have the same colour.
  const gap=rows.find((row,i)=>i>rows.length*.2 && i<rows.length*.78 &&
    row.y-rows[i-1].y>Math.max(3,(bottom-top)*.035));
  const split=gap?.y ?? (seam?median(Array.from(seam)):bottom+1);
  const upper=rows.filter(row=>row.y<split);
  const height=split-top;
  const lower=upper.slice(Math.floor(upper.length*.52),Math.ceil(upper.length*.83));
  const centre=lower.length ? Math.round(median(lower.map(({a,b})=>(a+b)/2))) : 0;

  // Follow the connected torso through gaps between hanging sleeves and the body.
  const sides=[];
  for(const {y} of lower){
    if(!inside(centre,y))continue;
    let a=centre,b=centre;
    while(a>0 && inside(a-1,y))a--;
    while(b<w-1 && inside(b+1,y))b++;
    sides.push({a,b});
  }
  let sleeve,neck;
  if(height>=30 && sides.length>lower.length*.6){
    const a=median(sides.map(r=>r.a)),b=median(sides.map(r=>r.b)),width=b-a+1;
    const shoulders=upper.filter(r=>r.y>=top+.07*height && r.y<top+.45*height);
    const wide=shoulders.filter(r=>a-r.a>width*.1 && r.b-b>width*.1);
    if(width>10 && width>(right-left)*.28 && wide.length>shoulders.length*.26 && wide.length>=3){
      // The shoulder evidence window starts below the top edge. Include
      // contiguous sleeve pixels above it so the shoulder isn't left behind.
      let start=wide[0].y;
      for(let i=upper.indexOf(wide[0])-1;i>=0;i--){
        const row=upper[i];
        if(row.y!==start-1 || (row.a>=a-width*.1 && row.b<=b+width*.1))break;
        start=row.y;
      }
      // End the sleeve at a sustained return to torso width. Avoid skirt flare.
      let end=split,run=0;
      for(const row of upper){
        if(row.y<wide.at(-1).y)continue;
        run=row.a>=a-width*.06 && row.b<=b+width*.06 ? run+1 : 0;
        if(run>=3){end=row.y-2;break;}
      }
      sleeve={a,b,start,end};
    }
    // A central dip between two higher shoulders suggests a visible neckline.
    const ridge=x=>{
      for(let y=top;y<split;y++)if(inside(x,y))return y;
      return split;
    };
    const shoulderY=Math.max(ridge(a+Math.round(width*.18)),ridge(b-Math.round(width*.18)));
    const depth=ridge(centre)-shoulderY;
    if(depth>=Math.max(3,height*.035) && depth<height*.29 && shoulderY<top+height*.16){
      const edge=new Int32Array(w).fill(-1);
      for(let x=a;x<=b;x++){
        const y=ridge(x);
        if(y>shoulderY+depth*.12 && y<top+height*.36)edge[x]=y+Math.max(2,Math.round(height*.048));
      }
      neck=edge;
    }
  }

  // A fitted waist with a wider hem suggests a skirt. Avoid imposing
  // a waistline on a straight, single-colour garment.
  let flare;
  if(!gap && !seam && rows.length>=48){
    const middle=rows.slice(Math.floor(rows.length*.35),Math.ceil(rows.length*.63));
    const waist=middle.reduce((best,row)=>row.b-row.a<best.b-best.a?row:best);
    const width=waist.b-waist.a;
    const widths=range=>median(range.map(row=>row.b-row.a));
    if(width>8 && widths(rows.slice(Math.floor(rows.length*.83)))>width*1.36 &&
      widths(rows.slice(Math.floor(rows.length*.16),Math.floor(rows.length*.32)))>width*1.12 &&
      rows.slice(-8).every(row=>inside(centre,row.y)))flare=waist.y;
  }

  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const alpha=mask[4*(y*w+x)+3];
    if(!alpha)continue;
    let name="Body";
    if(flare!==undefined && y>=flare)name="Skirt area";
    else if(gap || seam)name=y>=(gap?.y ?? seam[x])?"Lower garment":"Upper garment";
    if(y<split && name!=="Skirt area" && name!=="Lower garment"){
      if(neck && y<=neck[x])name="Neckline";
      else if(sleeve && y>=sleeve.start && y<sleeve.end){
        if(x<sleeve.a)name="Left sleeve";
        if(x>sleeve.b)name="Right sleeve";
      }
    }
    assign(x,y,name,alpha);
  }
}

export function detectRegions(rgb,mask,w,h){
  const groups=outfitWindows(mask,w,h);
  const labels=new Uint8Array(w*h),alpha=new Uint8Array(w*h);
  const parts=[];
  const crop=(pixels,{left,top,cw,ch})=>{
    const out=new Uint8ClampedArray(cw*ch*4);
    for(let y=0;y<ch;y++){
      const start=((top+y)*w+left)*4;
      out.set(pixels.subarray(start,start+cw*4),y*cw*4);
    }
    return out;
  };
  groups.forEach((group,index)=>{
    const {left,top,cw,ch}=group;
    const ids=new Map();
    partition(crop(rgb,group),crop(mask,group),cw,ch,(x,y,name,value)=>{
      const i=(y+top)*w+x+left;
      if(!rgb[i*4+3])return;
      if(!ids.has(name)){
        const id=parts.length+1;
        ids.set(name,id);
        parts.push({id,name:groups.length>1?(index+1)+" / "+name:name});
      }
      labels[i]=ids.get(name);
      alpha[i]=value;
    });
  });
  return {parts,labels,alpha,w,h};
}
