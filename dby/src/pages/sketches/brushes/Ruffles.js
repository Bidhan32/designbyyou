import {isCustomFabric} from "./CustomFabric.js";

export const ruffleFinishes={original:"Original",satin:"Satin",velvet:"Velvet",organza:"Organza",mesh:"Mesh",lace:"Lace",pearl:"Pearl edge",gold:"Gold piping"};

// Each preset has a stable project ID. Dimensions are fractions of brush size.
// ID, name, pitch, drop, hem shape, tiers, treatment, silhouette.
const families={
  Classic:[
    ["soft","Soft single",.58,.72,"round"],
    ["petite","Petite frill",.31,.36,"round"],
    ["wide","Wide hem",.86,.88,"round"],
    ["double","Double frill",.5,.8,"round",2],
    ["triple","Triple frill",.64,.88,"round",3],
    ["bell","Bell ruffle",.76,.76,"bell"],
    ["picot","Picot frill",.42,.52,"point",1,"picot"],
    ["rolled","Rolled hem",.66,.64,"wave",1,"piping"],
  ],
  Gathered:[
    ["tight","Tight gathers",.21,.62,"round"],
    ["loose","Loose gathers",.72,.68,"bell",1,"plain","uneven"],
    ["elastic","Elastic frill",.32,.52,"wave",1,"smock"],
    ["scrunch","Scrunched frill",.27,.71,"bell",1,"smock","uneven"],
    ["shirred","Shirred edge",.38,.8,"round",1,"smock"],
    ["puff","Puff gathers",.56,.68,"puff"],
    ["pinch","Pinched frill",.49,.74,"pinch",1,"stitch"],
    ["popcorn","Popcorn gathers",.36,.47,"puff",2,"plain","uneven"],
  ],
  Flounce:[
    ["circle","Circular flounce",1.24,.77,"wave"],
    ["spiral","Spiral flounce",.94,.83,"sweep",1,"plain","ramp"],
    ["cascade","Cascading flounce",.88,.92,"sweep",2,"plain","cascade"],
    ["asymmetry","Asymmetric flounce",1.1,.87,"slant",1,"plain","ramp"],
    ["fan","Fan flounce",.97,.84,"bell",1,"plain","fan"],
    ["petal","Petal flounce",.8,.85,"petal"],
    ["ripple","Ripple flounce",1.18,.74,"wave",1,"piping","swell"],
    ["handkerchief","Handkerchief edge",1.02,.91,"point",1,"plain","uneven"],
  ],
  Layered:[
    ["two-tier","Two-tier cascade",.73,.89,"bell",2,"plain","cascade"],
    ["three-tier","Three-tier cascade",.61,.9,"wave",3,"plain","cascade"],
    ["four-tier","Four-tier skirt",.8,.92,"round",4],
    ["waterfall","Waterfall tiers",1.08,.91,"sweep",3,"sheer","ramp"],
    ["overlap","Overlapping petals",.72,.88,"petal",2],
    ["peplum","Peplum tiers",1.28,.89,"bell",2,"piping","swell"],
    ["tier-points","Pointed tiers",.87,.9,"point",3],
    ["cloud","Cloud layers",.63,.85,"puff",3,"sheer","uneven"],
  ],
  Pleated:[
    ["knife","Knife pleat frill",.39,.79,"knife"],
    ["box","Box pleat frill",.64,.72,"box"],
    ["accordion","Accordion frill",.25,.81,"knife"],
    ["crystal","Crystal pleats",.18,.8,"knife",1,"satin"],
    ["inverted","Inverted box frill",.74,.82,"inverted"],
    ["sunray","Sunray pleats",.32,.9,"knife",1,"plain","fan"],
    ["fortuny","Fine silk pleats",.16,.62,"wave",1,"satin","swell"],
    ["tier-knife","Tiered knife pleats",.47,.85,"knife",2],
  ],
  Luxury:[
    ["satin","Satin ribbon",.78,.72,"wave",1,"satin"],
    ["chiffon","Chiffon flounce",.67,.86,"sweep",2,"sheer"],
    ["organza","Organza frill",.72,.83,"bell",1,"organza"],
    ["tulle","Tulle tiers",.38,.89,"round",3,"mesh"],
    ["velvet","Velvet ruffle",.69,.77,"puff",1,"velvet"],
    ["silk","Silk cascade",1.04,.9,"sweep",1,"satin","cascade"],
    ["taffeta","Taffeta fan",.53,.87,"box",1,"satin","fan"],
    ["mousseline","Mousseline layers",.91,.92,"petal",3,"organza","swell"],
  ],
  Decorative:[
    ["lace","Lace frill",.73,.74,"round",1,"lace"],
    ["scallop","Scalloped edge",.86,.72,"petal",1,"piping"],
    ["embroidered","Embroidered hem",.75,.79,"bell",1,"stitch"],
    ["pearl","Pearl edge",.7,.77,"wave",1,"pearl"],
    ["gold","Gold piping",.94,.79,"sweep",1,"gold"],
    ["eyelet","Eyelet lace",.63,.66,"bell",1,"eyelet"],
    ["beaded","Beaded petals",.76,.85,"petal",2,"pearl"],
    ["lace-tier","Double lace",.88,.83,"wave",2,"lace"],
  ],
  Contemporary:[
    ["dramatic","Dramatic cascade",1.38,.93,"slant",2,"piping","cascade"],
    ["sculpt","Sculptural folds",1.08,.9,"inverted",1,"satin","uneven"],
    ["oversize","Oversized ruffle",1.5,.92,"puff",1,"plain","swell"],
    ["uneven","Uneven cut",.81,.9,"slant",1,"plain","uneven"],
  ],
};

export const ruffleFamilies=Object.keys(families);
const colours=["#bd6278","#a95845","#9967b3","#56869d","#567899","#906595","#b57c55","#54857a"];
export const ruffles=Object.entries(families).flatMap(([family,rows],index)=>
  rows.map(([key,name,pitch,drop,shape,tiers=1,finish="plain",profile="even"])=>({
    id:"ruffle-"+key,name,pitch,drop,shape,tiers,material:finish,profile,ruffleFamily:family,
    size:family==="Contemporary"?82:family==="Layered"?72:56,
    color:colours[index],opacity:1,spacing:1,group:"Trims"
  })));
const byId=new Map(ruffles.map(item=>[item.id,item]));
export const ruffleById=id=>byId.get(id);


function fullness(profile,t,i){
  switch(profile){
    case "ramp":return .38+.62*t;
    case "cascade":return .46+.54*(i%4)/3;
    case "fan":return .4+.6*Math.sin(Math.PI*t);
    case "swell":return .79+.21*Math.cos(t*4*Math.PI);
    case "uneven":return .61+.39*Math.sin(i*7.31+2)**2;
    default:return 1;
  }
}

// Depth at the left and right sides, plus the two control points of the hem.
// Angular styles use straight segments through the control points.
const hems={
  round:[.84,.84,.17,1.04,.83,1.04],
  bell:[.76,.76,-.07,1.08,1.07,1.08],
  wave:[.85,.85,.25,1.31,.75,.39],
  sweep:[.93,.63,.8,1.19,.26,.45],
  slant:[.98,.53,.35,.84,.7,.67,true],
  petal:[.58,.58,.05,1.13,.95,1.13],
  point:[.62,.62,.5,1,.5,1,true],
  puff:[.7,.7,-.36,1.08,1.36,1.08],
  pinch:[.96,.96,.42,.54,.58,.54],
  knife:[.95,.95,.69,.95,.51,.79,true],
  box:[.78,.78,.18,1,.82,1,true],
  inverted:[.96,.96,.37,.75,.63,.75,true],
};

function tint(colour,amount){
  const rgb=parseInt(colour.slice(1),16);
  const channels=[rgb>>16,(rgb>>8)&255,rgb&255].map(v=>Math.round(v*(1-Math.abs(amount))+255*Math.max(0,amount)));
  return "rgb("+channels.join(",")+")";
}
function foldColours(style,colour,strength){
  const shine=style.material==="satin"?.83:style.material==="velvet"?.13:.36;
  const depth=style.material==="velvet"?-.74:-.48;
  let stops=[[0,depth],[.12,-.22],[.3,0],[.44,shine],[.61,.11],[.82,-.08],[1,depth]];
  if(style.shape==="knife")stops=[[0,depth],[.19,-.22],[.2,0],[.78,shine],[.8,depth],[1,-.12]];
  if(["box","inverted"].includes(style.shape)){
    const sign=style.shape==="box"?1:-1;
    stops=[[0,0],[.18,depth*sign],[.2,shine*sign],[.77,0],[.79,depth*sign],[1,0]];
  }
  return stops.map(([pos,tone])=>[pos,tint(colour,Math.max(-.95,Math.min(.97,tone*strength)))]);
}

function decorate(ctx,point,material,size){
  const ink="#37192999",light="#fff4db";
  ctx.lineWidth=size*.014;
  if(material==="smock"||material==="mesh"||material==="stitch"){
    ctx.strokeStyle=material==="mesh"?"#ffffff75":ink;
    if(material==="stitch")ctx.setLineDash([size*.04,size*.035]);
    const rows=material==="smock"?[.14,.23,.32]:material==="mesh"?[.25,.5,.75]:[.89];
    for(const y of rows){
      ctx.beginPath();ctx.moveTo(...point(0,y));
      for(let j=1;j<=12;j++)ctx.lineTo(...point(j/12,y));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if(material==="stitch"){
      ctx.fillStyle=light;
      for(let i=0;i<5;i++){
        ctx.beginPath();ctx.ellipse(...point((i+.5)/5,.79),size*.038,size*.016,i%2?.75:-.75,0,Math.PI*2);
        ctx.fill();
      }
    }
    if(material==="mesh"){
      ctx.beginPath();ctx.moveTo(...point(0,0));ctx.lineTo(...point(1,.9));
      ctx.moveTo(...point(1,0));ctx.lineTo(...point(0,.9));ctx.stroke();
    }
  }
  if(["pearl","picot","lace","eyelet"].includes(material)){
    const count=material==="picot"?6:3;
    const r=size*(material==="picot"?.022:.047);
    for(let n=0;n<count;n++){
      const t=(n+.5)/count;
      const [x,y]=point(t,material==="eyelet"?.8:.97);
      ctx.beginPath();
      ctx.arc(x,y,r,0,Math.PI*2);
      ctx.fillStyle=material==="eyelet"?ink:light;
      if(material!=="lace")ctx.fill();
      ctx.strokeStyle=["lace","eyelet"].includes(material)?light:ink;
      ctx.stroke();
      if(material==="pearl"){
        ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(x-r*.32,y-r*.32,r*.46,0,Math.PI*2);ctx.fill();
      }
    }
  }
}

export function paintRuffle(ctx,points,style,colour,width,pitch,repeat,raw,tile){
  const opts=ruffleOptions(style.id,raw);
  const nodes=[];
  repeat(points,pitch,(x,y,angle)=>nodes.push({x,y,angle}));
  if(!nodes.length)return;
  const closed=nodes.length>1 && points[0]===points.at(-2)&&points[1]===points.at(-1);
  if(nodes.length===1){
    const {x,y,angle}=nodes[0],dx=pitch*.5*Math.cos(angle),dy=pitch*.5*Math.sin(angle);
    nodes[0]={x:x-dx,y:y-dy,angle};
    nodes.push({x:x+dx,y:y+dy,angle});
  }
  // Keep a full-width middle when a short stroke tapers at both ends.
  if(!closed&&nodes.length===2&&opts.start<100&&opts.end<100){
    const [a,b]=nodes;
    nodes.splice(1,0,{x:(a.x+b.x)/2,y:(a.y+b.y)/2,angle:a.angle});
  }
  const count=nodes.length-(closed?0:1);
  const material=opts.finish==="original"?style.material:opts.finish;
  const print=opts.fabricId&&tile?.width&&tile.height&&opts.mix?ctx.createPattern(tile,"repeat"):null;
  const stops=foldColours({...style,material},/^#[0-9a-f]{6}$/i.test(colour)?colour:style.color,opts.depth/100);
  const {tiers}=opts;
  const {drop,shape,profile}=style;
  const [left,right,u1,v1,u2,v2,angular]=hems[shape];
  const sheer={sheer:.52,organza:.67,mesh:.38,lace:.72}[material]??1;
  const alpha=ctx.globalAlpha;
  // Average tangents across shared vertices so adjacent folds meet on a curve.
  const flow=opts.flow/100,variation=opts.variation/100;
  // Preserve the seam and sample a wider tangent around tight bends.
  const neighbour=i=>nodes[closed?(i+nodes.length)%nodes.length:Math.max(0,Math.min(nodes.length-1,i))];
  const edges=nodes.map(({x,y,angle},i)=>{
    const prev=nodes[i-1]||(closed?nodes.at(-1):nodes[i]);
    const next=nodes[i+1]||(closed?nodes[0]:nodes[i]);
    const far=neighbour(i+2),back=neighbour(i-2);
    const vx=next.x-prev.x+flow*.32*(far.x-back.x),vy=next.y-prev.y+flow*.32*(far.y-back.y);
    const dir=vx||vy?Math.atan2(vy,vx):angle;
    const t=i/count;
    const taper=closed?1:Math.min(1,(opts.start/100)+t*2.5,(opts.end/100)+(1-t)*2.5);
    const dx=-Math.sin(dir)*width*drop*taper,dy=Math.cos(dir)*width*drop*taper;
    const wave=1+opts.wave*.003*Math.sin(2*Math.PI*t*Math.max(1,Math.round(count/5)));
    const ripple=1+variation*(.14*Math.sin(1.39*i)+.07*Math.cos(3.78*i));
    const fall=flow*width*drop*taper*(.12+.18*Math.sin(2*Math.PI*t));
    return {x:x-dx*.46,y:y-dy*.46,dx,dy:dy+fall,depth:ripple*wave*fullness(profile,i/count,i)*(angular?1:.957+.043*Math.cos(i*2.4))};
  });
  for(let tier=0;tier<tiers;tier++){
    const length=1-tier*.82/tiers;
    for(let i=0;i<count;i++){
      const a=edges[i],b=edges[(i+1)%edges.length];
      const point=(t,v)=>{
        const z=v*length;
        return [(1-t)*(a.x+a.dx*a.depth*z)+t*(b.x+b.dx*b.depth*z),
          (1-t)*(a.y+a.dy*a.depth*z)+t*(b.y+b.dy*b.depth*z)];
      };
      const spread=opts.fullness/100*(1+variation*.14*Math.sin(i*2.73+tier));
      const spreadX=u=>.5+(u-.5)*spread;
      const push=(spread-1)*.26;
      const start=point(0,left),end=point(1,right);
      const c1=point(spreadX(u1),v1+push),c2=point(spreadX(u2),v2+push);
      function rim(){
        if(angular){ctx.lineTo(...c1);ctx.lineTo(...c2);ctx.lineTo(...end);}
        else ctx.bezierCurveTo(...c1,...c2,...end);
      }
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(...start);rim();ctx.lineTo(b.x,b.y);ctx.closePath();
      const alt=(i+tier)%2 && !angular;
      const grad=ctx.createLinearGradient(...point(alt?1:0,.45),...point(alt?0:1,.45));
      for(const [at,ink] of stops)grad.addColorStop(at,ink);
      ctx.globalAlpha=alpha*sheer;
      ctx.fillStyle=grad;ctx.fill();
      if(print){
        // The current path is already in canvas coordinates. Transform only
        // the print so its repeat stays continuous across adjacent folds.
        ctx.save();
        ctx.translate(points[0],points[1]);
        ctx.rotate(opts.angle*Math.PI/180);
        const scale=width*opts.scale/100/Math.max(tile.width,tile.height);
        ctx.scale(scale,scale);
        ctx.globalAlpha=alpha*sheer*opts.mix/100;
        ctx.fillStyle=print;
        ctx.fill();
        ctx.restore();
        // Restore highlights and shadows over the print without tinting the canvas.
        const relief=ctx.createLinearGradient(...point(alt?1:0,.45),...point(alt?0:1,.45));
        relief.addColorStop(0,material==="velvet"?"#120722dc":"#160e2588");
        relief.addColorStop(.29,"#160e2500");
        relief.addColorStop(.44,material==="satin"?"#ffffffbd":material==="velvet"?"#ffffff18":"#ffffff54");
        relief.addColorStop(.68,"#ffffff00");
        relief.addColorStop(1,"#1b142576");
        ctx.globalAlpha=alpha*sheer*opts.mix/100*Math.min(1,opts.depth/100);
        ctx.fillStyle=relief;ctx.fill();
        ctx.globalAlpha=alpha*sheer;
      }
      ctx.strokeStyle="#21142159";ctx.lineWidth=width*.012;ctx.stroke();
      // A gathered seam casts a soft shadow, as does the hem of each upper tier.
      const shade=ctx.createLinearGradient(...point(.5,0),...point(.5,1));
      shade.addColorStop(0,"#18061988");shade.addColorStop(.31,"#18061900");
      shade.addColorStop(.86,"#fff2dc19");shade.addColorStop(1,"#331a322f");
      ctx.fillStyle=shade;ctx.fill();
      if(opts.relief&&width>7){
        const sheen=ctx.createLinearGradient(...point(0,.35),...point(1,.35));
        const ridge=.5+.16*Math.sin(i*1.86+tier)*variation;
        sheen.addColorStop(0,"#170b2980");
        sheen.addColorStop(ridge-.13,"#1a102400");
        sheen.addColorStop(ridge,material==="satin"?"#fff8eec0":"#fff6ed6e");
        sheen.addColorStop(ridge+.14,"#ffffff00");
        sheen.addColorStop(1,"#140d25a0");
        ctx.globalAlpha=alpha*sheer*opts.relief/100;
        ctx.fillStyle=sheen;ctx.fill();
        ctx.globalAlpha=alpha*sheer;
      }
      // Tapered creases pinch at the seam. Alternate the direction and
      // length to break up cylindrical highlights across a run of gathers.
      if(!angular && width>=8 && opts.depth){
        ctx.save();
        ctx.clip();
        ctx.globalAlpha=Math.min(1,alpha*sheer*opts.depth/100);
        const crease=(t,v)=>point(alt?1-t:t,v);
        const reach=.46*spread+.18*Math.sin(2.7*i+tier);
        ctx.beginPath();
        ctx.moveTo(...crease(.14,0));
        ctx.bezierCurveTo(...crease(.33,.16),...crease(.05,.23),...crease(.26,reach));
        ctx.quadraticCurveTo(...crease(.12,.21),...crease(.36,0));
        ctx.fillStyle="#140a2044";ctx.fill();
        ctx.beginPath();ctx.moveTo(...crease(.37,0));
        ctx.quadraticCurveTo(...crease(.19,.24),...crease(.36,reach*.8));
        ctx.quadraticCurveTo(...crease(.31,.21),...crease(.51,0));
        ctx.fillStyle="#fff6df42";ctx.fill();
        ctx.beginPath();ctx.moveTo(...point(.99,1));
        ctx.bezierCurveTo(...point(.81,.83),...point(.98,.41),...point(.64,.29));
        ctx.quadraticCurveTo(...point(.88,.52),...point(.73,.99));
        ctx.fillStyle="#1a0c2440";ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();ctx.moveTo(...start);rim();
      ctx.lineWidth=width*(tier?.054:.026);ctx.strokeStyle="#1c0c254d";ctx.stroke();
      ctx.lineWidth=width*(["piping","gold"].includes(material)?.039:.012);
      ctx.strokeStyle=material==="gold"?"#f3cb69":material==="velvet"?"#482543":"#fff1daa0";ctx.stroke();
      const pointOnFold=(t,v)=>{
        const s=1-t;
        if(angular)return point(t,v*(left*s+right*t));
        const top=point(t,0);
        return top.map((value,j)=>value*(1-v)+v*(s**3*start[j]+3*s*s*t*c1[j]+3*s*t*t*c2[j]+t**3*end[j]));
      };
      decorate(ctx,pointOnFold,material,width);
    }
  }
  ctx.globalAlpha=alpha;
  ctx.beginPath();ctx.moveTo(edges[0].x,edges[0].y);
  for(const edge of edges)ctx.lineTo(edge.x,edge.y);
  if(closed)ctx.closePath();
  ctx.strokeStyle="#211225aa";ctx.lineWidth=width*.045;ctx.stroke();
  ctx.strokeStyle=colour;ctx.lineWidth=width*.024;ctx.stroke();
}

// Persist only normalized controls, never preview pixels or sampled curves.
export function ruffleOptions(id,raw,straight=false){
  const preset=ruffleById(id);
  const number=(key,min,max,fallback)=>Number.isFinite(raw?.[key])
    ?Math.min(max,Math.max(min,raw[key])):fallback;
  const from=number("from",0,99,0);
  return {
    from,to:number("to",from+1,100,100),offset:number("offset",-100,100,0),
    finish:typeof raw?.finish==="string"&&Object.hasOwn(ruffleFinishes,raw.finish)?raw.finish:"original",
    fabricId:isCustomFabric(raw?.fabricId)?raw.fabricId:null,
    scale:number("scale",20,300,100),angle:number("angle",-180,180,0),mix:number("mix",0,100,85),
    path:["straight","curve","freehand","edge"].includes(raw?.path)?raw.path:straight?"straight":"freehand",
    bend:number("bend",-65,65,32),bias:number("bias",10,90,50),
    depth:number("depth",0,150,100),fullness:number("fullness",40,150,100),
    flow:number("flow",0,100,0),variation:number("variation",0,100,0),
    relief:number("relief",0,100,0),
    wave:number("wave",0,100,0),tiers:Math.round(number("tiers",1,5,preset?.tiers??1)),
    start:number("start",0,100,100),end:number("end",0,100,100)
  };
}

// Compute the control point in chord coordinates. Moving, scaling or
// rotating a stroke therefore preserves the curve relative to its ends.
// Keep the full sampled seam in the project so shortening is reversible.
function seamSection(points,{from,to,offset},width){
  if(!from&&to===100&&!offset)return points;
  const d=[0];
  for(let i=2;i<points.length;i+=2)
    d.push(d.at(-1)+Math.hypot(points[i]-points[i-2],points[i+1]-points[i-1]));
  const total=d.at(-1),start=total*from/100,end=total*to/100;
  if(!total)return points;
  const closed=points[0]===points.at(-2)&&points[1]===points.at(-1);
  const out=[];
  function add(i,t){
    const j=i*2;
    const x=points[j]+(points[j+2]-points[j])*t,y=points[j+1]+(points[j+3]-points[j+1])*t;
    if(!offset){out.push(x,y);return;}
    const k=t>.5?j+2:j;
    const a=k===0?(closed?points.length-4:0):k-2;
    const b=k===points.length-2?(closed?2:k):k+2;
    const dx=points[b]-points[a],dy=points[b+1]-points[a+1];
    const shift=offset*width/100/(Math.hypot(dx,dy)||1);
    out.push(x-dy*shift,y+dx*shift);
  }
  for(let i=0;i<d.length-1;i++){
    const length=d[i+1]-d[i];
    if(!length||d[i+1]<=start||d[i]>=end)continue;
    if(!out.length)add(i,Math.max(0,(start-d[i])/length));
    add(i,Math.min(1,(end-d[i])/length));
  }
  return out.length>=4?out:points;
}

export function rufflePath(points,options,width=1){
  if(!options || options.path==="freehand" || points.length<4)return points;
  if(options.path==="edge")return seamSection(points,options,width);
  const [x,y]=points,ex=points.at(-2),ey=points.at(-1);
  const dx=ex-x,dy=ey-y;
  if(!dx&&!dy)return points;
  if(options.path==="straight")return [x,y,ex,ey];
  const cx=dx*options.bias/100-dy*options.bend/100;
  const cy=dy*options.bias/100+dx*options.bend/100;
  const steps=Math.max(16,Math.min(192,Math.ceil(Math.hypot(dx,dy)/5)));
  const result=[];
  for(let i=0;i<=steps;i++){
    const t=i/steps,k=2*t*(1-t);
    result.push(x+cx*k+dx*t*t,y+cy*k+dy*t*t);
  }
  return result;
}
