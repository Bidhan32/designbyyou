const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];

export function perimeterPoint(poly, target, pick=false){
  const lengths=poly.map((p,i)=>distance(p,poly[(i+1)%poly.length]));
  const total=lengths.reduce((sum,n)=>sum+n,0);
  let best=null, walked=0;
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],len=lengths[i];
    if(!len)continue;
    const t=pick?Math.max(0,Math.min(1,((target[0]-a[0])*(b[0]-a[0])+(target[1]-a[1])*(b[1]-a[1]))/(len*len))):
      Math.max(0,Math.min(1,(target*total-walked)/len));
    const point=lerp(a,b,t),delta=pick?distance(point,target):Math.abs(walked+t*len-target*total);
    if(!best || delta<best.delta)best={point,delta,index:i,fraction:(walked+t*len)/total};
    walked+=len;
  }
  return best;
}

export function insideRegion(poly,[x,y]){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}

export function divideRegion(poly,cut){
  const [a,b]=[cut.from,cut.to].sort((x,y)=>x-y).map(t=>perimeterPoint(poly,t));
  if(!a || !b || distance(a.point,b.point)<.012)return null;
  const dx=b.point[0]-a.point[0],dy=b.point[1]-a.point[1];
  const winding=Math.sign(poly.reduce((sum,p,i)=>{const q=poly[(i+1)%poly.length];return sum+p[0]*q[1]-q[0]*p[1];},0));
  const curve=[];
  for(let i=1;i<48;i++){
    const t=i/48,p=lerp(a.point,b.point,t),k=4*t*(1-t)*(cut.bend||0)*winding;
    p[0]-=dy*k;p[1]+=dx*k;
    if(!insideRegion(poly,p))return null;
    curve.push(p);
  }
  const halves=[[a.point,...poly.slice(a.index+1,b.index+1),b.point,...curve.slice().reverse()],
    [b.point,...poly.slice(b.index+1),...poly.slice(0,a.index+1),a.point,...curve]];
  const area=points=>Math.abs(points.reduce((sum,p,i)=>{const q=points[(i+1)%points.length];return sum+p[0]*q[1]-q[0]*p[1];},0));
  return halves.every(points=>area(points)>1e-6)?halves:null;
}

export function panelRegions(boundary,cuts){
  const regions=new Map([["r",boundary]]);
  for(const cut of cuts||[]){
    const poly=regions.get(cut.region);
    const halves=poly && divideRegion(poly,cut);
    if(!halves)continue;
    regions.delete(cut.region);
    halves.forEach((p,i)=>regions.set(cut.region+i,p));
  }
  return regions;
}
