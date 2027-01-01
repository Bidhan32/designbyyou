import {surface,clip} from "./selectionArt.js";

export const cuts=["Dust","Diamond","Pearl","Star","Hexagon","Sequin","Crystal","Flake"];
export const metals={"Silver":"#dfebff","Gold":"#ffce58","Rose gold":"#ffad98","Champagne":"#ffedc6","Bronze":"#c58148","Rainbow":"#c79bff"};
export const presets=cuts.flatMap(cut=>Object.entries(metals).map(([metal,color])=>({cut,metal,color})));
export const initial={...presets[6],size:8,width:48,density:55,spacing:12,scatter:40,
  shine:85,opacity:100,variation:35,angle:0,glow:20,taper:0,rows:1,blend:"source-over"};
function gem({cut,color,shine,glow}){
  const c=surface(64,64),g=c.getContext("2d");
  g.translate(32,32);
  const grad=g.createRadialGradient(-7,-7,0,0,0,20);
  grad.addColorStop(0,"white");grad.addColorStop(.46,color);grad.addColorStop(1,"#190f20");
  g.fillStyle=grad;g.shadowColor=color;g.shadowBlur=glow*.1;
  g.beginPath();
  if(["Pearl","Sequin","Dust"].includes(cut)){
    g.arc(0,0,cut==="Dust"?10:19,0,Math.PI*2);
    if(cut==="Sequin"){g.moveTo(4,0);g.arc(0,0,4,0,Math.PI*2);}
  }else{
    const sides=({Diamond:4,Star:10,Hexagon:6,Crystal:8,Flake:7})[cut]||4;
    for(let j=0;j<sides;j++){
      const r=cut==="Star"&&j%2?8:cut==="Flake"?[15,20,11,18,14,10,20][j]:20;
      g.lineTo(r*Math.sin(j*2*Math.PI/sides),-r*Math.cos(j*2*Math.PI/sides));
    }
    g.closePath();
  }
  g.fill("evenodd");g.shadowBlur=0;g.globalAlpha=shine/100;g.fillStyle="white";
  if(cut==="Crystal"||cut==="Diamond"){
    g.beginPath();g.moveTo(-16,0);g.lineTo(0,-16);g.lineTo(5,4);g.fill();
  }
  g.translate(-6,-6);g.rotate(.28);
  g.fillRect(-12,-1,24,2);g.fillRect(-1,-12,2,24);
  return c;
}
export function drawJewels(ctx,{points,method,style:s,seed},mask){
  const {width:w,height:h}=ctx.canvas;
  let n=seed>>>0,budget=16000;
  const random=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  const sprites=(s.metal==="Rainbow"?Object.values(metals):[s.color]).map(color=>gem({...s,color}));
  ctx.save();ctx.globalCompositeOperation=s.blend;
  function stamp(x,y,direction=0,t=0,spread=false){
    if(--budget<0)return;
    const r=s.size*(1+(random()-.5)*s.variation/70)*(1-s.taper*t/110);
    const a=random()*Math.PI*2;
    const offset=spread?random()**2*s.width*s.scatter/100:0;
    ctx.save();ctx.translate(x+Math.sin(a)*offset,y+Math.cos(a)*offset);
    ctx.rotate(direction+s.angle*Math.PI/180+(spread?random()*Math.PI:0));
    ctx.globalAlpha=s.opacity/100*(spread ? .45+random()*.55 : 1);
    ctx.drawImage(sprites[Math.floor(random()*sprites.length)],-r,-r,2*r,2*r);
    ctx.restore();
  }
  if(method==="Fill"){
    const step=Math.max(2,s.size*.8*Math.sqrt(55/s.density),Math.sqrt(w*h/15500));
    for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step)stamp(x+random()*step,y+random()*step,0,y/h,true);
  }else if(method==="Outline"||method==="Edge fade"){
    const p=mask.getContext("2d").getImageData(0,0,w,h).data;
    const inside=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&p[4*(y*w+x)+3]>=128;
    const used=new Uint8Array(w*h),gap=Math.max(2,s.spacing);
    for(let y=0;y<h&&budget>0;y++)for(let x=0;x<w&&budget>0;x++){
      if(used[y*w+x]||!inside(x,y))continue;
      const dx=Number(inside(x+1,y))-Number(inside(x-1,y)),dy=Number(inside(x,y+1))-Number(inside(x,y-1));
      if(!dx&&!dy)continue;
      for(let j=Math.max(0,y-gap+1);j<Math.min(h,y+gap);j++){
        const d=Math.floor(Math.sqrt(gap*gap-(y-j)**2));
        used.fill(1,j*w+Math.max(0,x-d+1),j*w+Math.min(w,x+d));
      }
      const angle=Math.atan2(dy,dx);
      for(let i=0;i<(method==="Edge fade"?Math.ceil(s.density/5):s.rows);i++){
        const inset=s.size*(method==="Edge fade" ? .5 : i+.55);
        stamp(x+Math.cos(angle)*inset,y+Math.sin(angle)*inset,angle+Math.PI/2,y/h,method==="Edge fade");
      }
    }
  }else{
    const spray=method==="Spray"||method==="Gradient";
    const step=spray?Math.max(.75,45/s.density):s.spacing;
    const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]));
    const total=lengths.reduce((a,b)=>a+b,0);
    let travelled=0,next=0;
    for(let i=0;i<Math.max(1,lengths.length)&&budget>0;i++){
      const [x,y]=points[i], [u,v]=points[i+1]||points[i],a=Math.atan2(v-y,u-x);
      while(next<=travelled+(lengths[i]||0)&&budget>0){
        const t=next/(total||1),px=x+Math.cos(a)*(next-travelled),py=y+Math.sin(a)*(next-travelled);
        if(spray){if(method!=="Gradient"||random()>t)stamp(px,py,a,t,true);}
        else for(let row=0;row<s.rows;row++){
          const off=(row-(s.rows-1)/2)*s.size;
          stamp(px-Math.sin(a)*off,py+Math.cos(a)*off,a,t);
        }
        next+=step;
      }
      travelled+=lengths[i]||0;
    }
  }
  ctx.restore();
}
export function glitterLayer(source,mask,strokes,stay){
  const c=surface(source.width,source.height),ctx=c.getContext("2d");
  for(const stroke of strokes)drawJewels(ctx,stroke,mask||source);
  return stay?clip(c,mask||source):c;
}
