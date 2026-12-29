import {simplify,penTransform} from "../tools/PenTool.js";

// Follow exposed pixel edges clockwise, keeping fabric on the right.
// At diagonal contacts turn right first so separate pieces stay separate.
export function traceGarment({w,h,labels,alpha},part=0,detail=2){
  const stride=w+1, edges=new Uint8Array(stride*(h+1));
  const inside=i=>labels[i] && (!part || labels[i]===part) && alpha[i]>=96;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x,p=y*stride+x;
    if(!inside(i))continue;
    if(!y || !inside(i-w))edges[p]|=1;
    if(x===w-1 || !inside(i+1))edges[p+1]|=2;
    if(y===h-1 || !inside(i+w))edges[p+stride+1]|=4;
    if(!x || !inside(i-1))edges[p+stride]|=8;
  }
  const step=[1,stride,-1,-stride], loops=[];
  // Judge dust relative to the selected part, not the entire photograph.
  let selected=0;
  if(part)for(let i=0;i<labels.length;i++)if(inside(i))selected++;
  const minimum=Math.max(8,Math.min(w*h*.00035,part ? selected*.01 : Infinity));
  for(let start=0;start<edges.length;start++){
    while(edges[start]){
      let p=start,d=31-Math.clz32(edges[start]),area=0;
      const points=[];
      do{
        const x=p%stride,y=Math.floor(p/stride);
        if(points.length<16000)points.push({x,y});
        edges[p]&=~(1<<d);
        area+=d===1?x:d===3?-x:0;
        p+=step[d];
        if(p===start)break;
        const available=edges[p];
        d=available&(1<<((d+1)%4)) ? (d+1)%4 : available&(1<<d) ? d : (d+3)%4;
      }while(edges[p]&(1<<d));
      if(p!==start || Math.abs(area)<minimum || points.length>=16000)continue;
      loops.push({area:Math.abs(area),points});
    }
  }
  const paths=[];
  let budget=600;
  for(const {points,area} of loops.sort((a,b)=>b.area-a.area).slice(0,12)){
    points.push(points[0]);
    let tolerance=Math.max(.8,Math.min(Math.max(w,h)*detail/768,Math.sqrt(area)*.08));
    let nodes=simplify(points,tolerance);
    if(nodes.length<4 && tolerance>.8)nodes=simplify(points,.8);
    while(nodes.length>160)nodes=simplify(points,tolerance*=1.5);
    if(nodes.length<4 || nodes.length>budget)continue;
    budget-=nodes.length;
    paths.push(nodes.map(({x,y})=>({x:x/w,y:y/h})));
  }
  return paths;
}

export function sketchPaths(image,paths,{colour,width}){
  const transform=penTransform(image);
  return paths.map((path,i)=>{
    const penNodes=path.map(({x,y})=>transform.point({x:x*image.width,y:y*image.height}));
    return {type:"brush",objectKind:"pen",renderMode:"line",name:"Garment outline "+(i+1),
      stroke:colour,color:colour,strokeWidth:width,strokeOpacity:1,lineCap:"round",lineJoin:"round",
      penNodes,points:penNodes.map(({x,y})=>({x,y})),flatPoints:penNodes.flatMap(({x,y})=>[x,y])};
  });
}
