import * as T from "three";
import {fitSettings,finishes} from "./shoeFit.js";
import {shoeStyle} from "./shoeStyles.js";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";

// All coordinates in millimetres, toe along +Z. Match the neutral ankle
// centres on the two basemeshes, then apply the same lift to feet and lasts.
const soles={wrap:8,pump:7,flat:6,boot:13,sandal:9,loafer:14,platform:37,high:22,western:13,trainer:20};
const point=(x,y,z)=>new T.Vector3(x,y,z);

// Small repeatable height field. Each fitting preview owns a single texture,
// including when the user scrubs heel height or changes shoe styles.
export function shoeGrain(){
  const size=128, data=new Uint8Array(size*size*4);
  const texture=new T.DataTexture(data,size,size);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  return texture;
}

export function applyShoeFinish(material,texture,finish){
  const key=Object.hasOwn(finishes,finish)?finish:"leather";
  const {roughness,metalness}=finishes[key];
  material.roughness=roughness;
  material.metalness=metalness;
  material.bumpScale={leather:.54,patent:.06,suede:.81,canvas:.94,metallic:.18}[key];
  material.bumpMap=texture;
  if(texture.name===key)return;
  texture.name=key;
  const {data,width}=texture.image;
  let seed=31;
  for(let y=0;y<width;y++)for(let x=0;x<width;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/4294967296-.5;
    const weave=Math.cos(x*Math.PI/4)*Math.cos(y*Math.PI/4);
    const grain=key==="canvas"?weave*.42+noise*.13:key==="suede"?noise:
      .44*noise+.16*Math.sin(x*Math.PI/4+weave)*Math.cos(y*Math.PI/8);
    const k=(y*width+x)*4;
    data[k]=data[k+1]=data[k+2]=Math.round(128+grain*240);
    data[k+3]=255;
  }
  texture.needsUpdate=true;
}
export function footwearFit(id,sex,settings){
  const {heelMm:rise,widthPct,lengthPct}=fitSettings(id,settings);
  const {base,profile}=shoeStyle(id);
  const sole=profile==="bold"?soles[base]+(base==="sandal"?22:9):
    profile==="slim"?Math.max(5,Math.round(soles[base]*.68)):soles[base];
  const lift=z=>rise*(1-T.MathUtils.smoothstep(z,-52,81));
  return {rise,sole,lift,centre:sex==="male"?156:159,width:widthPct/100,length:lengthPct/100};
}

export function fittedLegs(buffer,fit){
  const data=new Int16Array(buffer),n=data[0];
  if(!(n>0 && n<6000 && data.length>1+n*3 && (data.length-1)%3===0))throw Error("Invalid fitting mesh");
  const xyz=new Float32Array(n*3);
  for(let i=0;i<n*3;i+=3){
    const x=data[i+1]/10,y=data[i+2]/10,z=data[i+3]/10;
    xyz[i]=(x-Math.sign(x)*fit.centre)*fit.width+Math.sign(x)*95;
    xyz[i+1]=y+fit.sole+T.MathUtils.lerp(fit.lift(z),fit.rise,T.MathUtils.smoothstep(y,50,152));
    xyz[i+2]=z*fit.length;
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.BufferAttribute(xyz,3));
  geometry.setIndex(new T.BufferAttribute(new Uint16Array(data.subarray(1+n*3)),1));
  geometry.computeVertexNormals();
  return geometry;
}

// Join successive rings or open strips. Shared vertices keep highlights smooth.
function surface(rows,steps,fn){
  const vertices=[],indices=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<=steps;j++){
    vertices.push(...fn(i,j/steps).toArray());
    if(i && j){
      const k=i*(steps+1)+j;
      indices.push(k-steps-2,k-1,k,k-steps-2,k,k-steps-1);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function makeShoes(styleId,fit,colour,accent){
  const {base:id,profile:cut,detail}=shoeStyle(styleId);
  const slim=cut==="slim",bold=cut==="bold";
  const {rise,sole,lift}=fit;
  const boot=id==="boot"||id==="western", sport=id==="high"||id==="trainer";
  const open=id==="wrap"||id==="sandal", pointed=!bold && (["pump","platform","western"].includes(id) ||
    slim && ["flat","loafer","boot"].includes(id));
  const heel=rise>20;
  const pieces=[[],[],[]];
  function add(g,index=0){
    g.deleteAttribute("uv");
    pieces[index].push(g.index?g.toNonIndexed():g);
    if(g.index)g.dispose();
  }
  function cord(points,r,index=1){
    add(new T.TubeGeometry(new T.CatmullRomCurve3(points),Math.max(10,points.length*2),r,6,false),index);
  }
  function band(vertices,index=0){
    add(surface(vertices.length-1,1,(i,t)=>vertices[i][t]),index);
  }
  function stitches(path){
    const curve=new T.CatmullRomCurve3(path);
    const count=Math.floor(curve.getLength()/7);
    for(let i=0;i<count;i++){
      const a=curve.getPointAt(i/count),b=curve.getPointAt((i+.62)/count);
      const thread=new T.CylinderGeometry(.76,.76,a.distanceTo(b),4,1,true);
      thread.applyQuaternion(new T.Quaternion().setFromUnitVectors(point(0,1,0),b.clone().sub(a).normalize()));
      const mid=a.lerp(b,.5);
      add(thread.translate(mid.x,mid.y,mid.z),1);
    }
  }
  // Cross sections from the heel counter to the toe. The fourth value
  // is the height of the cut edge. A closed section meets at the crown.
  const loafer=id==="loafer", flat=id==="flat", tall=boot||id==="high";
  const back=tall?112:sport?93:loafer?82:flat?53:73;
  const waist=tall?86:sport?72:loafer?56:flat?25:30;
  const archHeight=(z,h)=>h+(rise-lift(z))*T.MathUtils.smoothstep(h,50,152);
  const last=[
    [-117,1,back-12,0,0],[-114,17,back-5,0,0],[-108,29,back,0,0],
    [-99,37,back+3,back-3,0],[-82,43,back+4,back-10,0],
    [-61,45,back+6,(back+waist)/2,0],[-39,44,119,waist,0],
    [-21,44,126,waist-3,1],[-6,46,128,tall?110:waist,2],
    [6,49,124,tall?0:sport?93:waist+3,4],
    [19,52,114,boot||sport?0:loafer?85:waist+5,5],
    [33,54,103,boot||sport||loafer?0:waist+8,6],
    [46,56,92,boot||sport||loafer?0:waist+14,6],
    [56,57,85,boot||sport||loafer?0:57,6],
    [65,57,boot||sport||loafer?79:73,0,6],[82,57,68,0,6],[102,55,60,0,5],[121,51,54,0,4],
  ];
  if(pointed){
    const tip=slim?182:id==="western"?190:id==="platform"?184:199;
    last.push([139,42,47,0,3],[155,31,37,0,2],[172,17,23,0,1],
      [tip-4,7,12,0,0],[tip,1,4,0,0]);
  }else{
    const boxy=bold||(!slim&&(sport||loafer||boot));
    last.push([140,boxy?47:43,46,0,2],[153,boxy?40:34,39,0,1],
      [163,boxy?29:22,29,0,0],[169,boxy?17:11,18,0,0],[172,1,4,0,0]);
  }
  const spring=sport?13:boot?10:flat||open?4:7;
  const bottom=z=>lift(z)+spring*T.MathUtils.smoothstep(z,119,pointed?190:177);
  const base=z=>sole+bottom(z);
  const exponent=(sport||loafer) ? .53 : .62;
  function arch(row,t){
    const [z,width,h,,dx]=row,a=Math.PI*t;
    return point(dx+width*Math.cos(a),base(z)-1+archHeight(z,h)*Math.pow(Math.max(0,Math.sin(a)),exponent),z);
  }
  // Interpolate on the same surface as the vamp so detailing follows heel adjustments.
  function onVamp(z,t){
    const i=last.findIndex(row=>row[0]>=z);
    const a=last[i-1],b=last[i];
    return arch(a,t).lerp(arch(b,t),(z-a[0])/(b[0]-a[0]));
  }
  // Layered outsole with rolled edge, leather lining and contrasting welt.
  const profile=[[0,0],[.94,0],[1,.15],[1,.31],[.974,.38],[1,.45],[1,.88],[.97,1],[0,1]];
  const half=profile.length-1;
  add(surface(last.length-1,2*half,(i,t)=>{
    const [z,w,,,dx]=last[i],j=Math.round(t*2*half),[scale,h]=profile[j<=half?j:2*half-j];
    return point(dx+(j<=half?1:-1)*scale*(w+2),bottom(z)+sole*h,z);
  }),2);
  for(const row of [last[0],last.at(-1)]){
    const [z,w]=row;
    band([[-1,1].map(s=>point(s*(w+2),bottom(z),z)),[-1,1].map(s=>point(s*(w+2),base(z),z))],2);
    if(!open)add(surface(1,16,(i,t)=>i?arch(row,t):point(0,base(z)-1,z)));
  }
  for(const side of [1,-1]){
    cord(last.map(([z,w,,,dx])=>point(dx+side*(w+1),base(z)-2,z)),1.6);
    if(!open){
      function upper(i,t){
        const [z,,h,cut]=last[i];
        const edge=cut?Math.asin((cut/archHeight(z,h))**(1/exponent))/Math.PI:.5;
        return arch(last[i],side===1?t*edge:1-t*edge);
      }
      add(surface(last.length-1,12,upper));
      stitches(last.slice(2,-2).map((_,i)=>upper(i+2,.14)));
      const throat=last.findIndex((row,i)=>i>3&&!row[3]);
      cord(last.slice(2,throat+1).map((_,i)=>upper(i+2,1)),2.2);
    }
  }
  if(heel || loafer){
    // Heel slices [height fraction, half width, half depth, longitudinal centre].
    // Conform the seat to the arch, with a flat contact patch at floor level.
    const block=bold||boot||loafer, western=id==="western", platform=id==="platform";
    const rings=block?[
      [0,32,30,western?-68:-76],[.08,33,31,western?-68:-76],
      [.75,37,34,-76],[1,38,35,-76],
    ]:[
      [0,platform?12:6,platform?11:6,-76],[.12,platform?12:6,platform?11:6,-76],
      [.56,platform?16:8,platform?14:7,-77],[.77,platform?21:12,platform?19:11,-78],
      [.9,platform?28:20,platform?25:18,-78],[1,36,32,-76],
    ];
    const contour=v=>Math.sign(v)*Math.abs(v)**(block ? .74 : 1);
    add(surface(rings.length,24,(i,t)=>{
      if(!i)return point(0,0,rings[0][3]);
      const [f,w,d,cz]=rings[i-1],a=t*2*Math.PI;
      const z=cz+d*contour(Math.sin(a));
      return point(w*contour(Math.cos(a)),f*(lift(z)+1),z);
    }),2);
  }
  if(open){
    const wrap=id==="wrap";
    for(const dir of [-1,1]){
      const rows=Array.from({length:25},(_,i)=>[-1,1].map(sign=>{
        const t=i/24,z=97+dir*(wrap?29*(2*t-1):19)+sign*(wrap?7:13)*(slim?.65:bold?1.25:1);
        const p=onVamp(z,t);
        p.y+=Math.sin(Math.PI*t)*(dir===1?3:0);
        return p;
      }));
      band(rows);cord(rows.map(a=>a[0]),1.4);
      stitches(rows.map(([a,b])=>a.clone().lerp(b,.8)));
    }
    // Curved heel sling, with diagonal ties anchored on opposite sides.
    const sling=Array.from({length:25},(_,i)=>{
      const a=Math.PI*i/24;
      return [0,1].map(k=>point((44-4*k)*Math.cos(a),base(-55)+k*(83-29*Math.sin(a)),
        -29-83*Math.sin(a)-9*k+17*k*Math.sin(a)));
    });
    band(sling);cord(sling.map(row=>row[1]),1.6);
    for(const side of [-1,1]){
      const path=[point(side*46,base(0),0),point(side*44,base(-26)+56,-26),sling[side===1?0:24][1]];
      const count=wrap?(slim?32:bold?80:56):16;
      for(let i=0;i<=count;i++){
        const a=i*Math.PI/16;
        const radius=48+14*(1-T.MathUtils.smoothstep(i,0,20));
        path.push(point(side*37*Math.cos(a),base(-52)+105+(wrap?i*1.48:0),
          -49+(wrap?1:side)*radius*Math.sin(a)));
      }
      if(!wrap)path.push(sling[side===1?24:0][1]);
      cord(path,wrap?3.3:5,0);
    }
    if(!wrap){
      const buckle=new T.TorusGeometry(10,1.9,6,20);
      add(buckle.scale(1.28,.86,1).rotateY(-Math.PI/2).translate(-42,base(-52)+105,-49),1);
      add(new T.BoxGeometry(3,3,16).translate(-43,base(-52)+105,-54),1);
    }
  }
  if(tall){
    // Height, lateral radius, fore-aft radius, centre. Shape the ankle
    // independently of the widening calf and the collar.
    const western=id==="western";
    const sections=[[42,41,60,-48],[74,44,62,-48],[99,43,58,-48],
      [122,40,52,-49],...(western?[[159,39,47,-53],[202,43,50,-57],
        [253,51,54,-61],[302,61,59,-64]]:boot?[[149,38,46,-51],[176,40,46,-54],
        [196,44,49,-55]]:[[144,43,52,-50],[162,44,54,-51]])];
    const shaft=(i,t)=>{
      const [h,w,d,cz]=sections[i],a=t*2*Math.PI;
      const dip=western?31*Math.abs(Math.sin(a)):sport?8-14*Math.sin(a):5*Math.sin(a);
      const fraction=i/(sections.length-1);
      const height=h+(slim?-.24:bold?.1:0)*h*fraction*fraction;
      return point((w+(bold?4*fraction:0))*Math.cos(a),base(-55)+height-dip*fraction**4,cz+d*Math.sin(a));
    };
    const top=sections.length-1;
    add(surface(top,32,shaft));
    stitches(Array.from({length:33},(_,j)=>shaft(top,j/32).lerp(shaft(top-1,j/32),.22)));
    for(const i of [top,3])cord(Array.from({length:33},(_,j)=>shaft(i,j/32)),sport?4:2.6);
    if(western)for(const side of [0,.5]){
      cord([shaft(6,side-.12),shaft(4,side),shaft(6,side+.12)],3);
    }
  }
  if(sport){
    for(let i=0;i<5;i++){
      const arc=Array.from({length:11},(_,j)=>onVamp(21+i*13+(j-5)*(i%2?-1:1),.29+j*.042));
      cord(arc,2.8);
      for(const j of [0,10]){
        const centre=arc[j],normal=point(j?-.65:.65,1,.6).normalize();
        const ring=new T.TorusGeometry(4.6,1.2,4,10);
        ring.applyQuaternion(new T.Quaternion().setFromUnitVectors(point(0,0,1),normal));
        add(ring.translate(centre.x,centre.y,centre.z),1);
      }
    }
  }else if(loafer){
    const strap=Array.from({length:21},(_,j)=>[45,69].map(z=>onVamp(z,.14+j*.036)));
    band(strap,1);
    for(const edge of [0,1])cord(strap.map(row=>row[edge]),1.6);
  }else if(flat){
    for(const s of [1,-1]){
      const loop=[[74,.5],[68,.5+s*.135],[82,.5+s*.12],[74,.5]];
      cord(loop.map(([z,t])=>onVamp(z,t).add(point(0,3,0))),3);
    }
  }
  // Follow the actual upper or front strap, including its curved edges.
  function trimPoint(t,offset){
    const z=id==="wrap"?97+29*(2*t-1):id==="sandal"?116:113;
    const p=onVamp(z+offset*(open?.32:1),t);
    p.y+=open?4:1.2;
    return p;
  }
  if(detail==="beads"||detail==="stud"){
    for(let i=0;i<9;i++){
      const t=.18+i*.08, p=trimPoint(t,0);
      const gem=detail==="beads"?new T.SphereGeometry(4.8,7,4):new T.OctahedronGeometry(6);
      add(gem.rotateZ(Math.PI*(t-.5)).translate(p.x,p.y,p.z),1);
    }
  }else if(detail!=="plain"){
    const stripe=detail==="stripe",cross=detail==="cross";
    for(const side of detail==="band"?[0]:[-1,1]){
      const rows=Array.from({length:25},(_,i)=>{
        const t=.06+i*.88/24;
        const centre=side*(cross?32*(2*t-1):7);
        return [-1,1].map(sign=>trimPoint(t,centre+sign*(stripe?2.7:cross?4:11)));
      });
      band(rows,1);
    }
  }
  const root=new T.Group();
  // Depth only. Keep the illustrated leg visible inside collars and straps.
  const masks=[];
  if(!tall){
    masks.push(surface(last.length-1,16,(i,t)=>{
      const [z,w,h,,dx]=last[i];
      return arch([z,open?w*.91:Math.min(w*.72,33),h*.83,0,dx],t);
    }));
  }
  masks.push(surface(3,24,(i,t)=>{
    const a=t*2*Math.PI;
    const [h,r,d,z]=[[24,27,36,-50],[99,33,42,-50],[175,34,41,-54],[340,44,46,-62]][i];
    return point(r*Math.cos(a),base(-52)+h,z+d*Math.sin(a));
  }));
  const inset=new T.Mesh(mergeGeometries(masks),new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide}));
  masks.forEach(g=>g.dispose());
  inset.visible=false;
  inset.renderOrder=-1;
  const materials=[new T.MeshStandardMaterial({color:colour,roughness:sport?.78:.39}),
    new T.MeshStandardMaterial({color:accent,metalness:sport?.08:.5,roughness:.42}),
    new T.MeshStandardMaterial({color:sport?"#ece6d9":"#392b2a",roughness:.79})];
  for(const [i,parts] of pieces.entries()){
    if(!parts.length)continue;
    const merged=mergeGeometries(parts);
    if(i===0){
      // Project each triangle along its dominant normal to keep the weave
      // visible on both vertical boot shafts and horizontal toe boxes.
      const {position,normal}=merged.attributes,uv=[];
      for(let j=0;j<position.count;j+=3){
        const nx=Math.abs(normal.getX(j)),ny=Math.abs(normal.getY(j)),nz=Math.abs(normal.getZ(j));
        for(let k=j;k<j+3;k++){
          const x=position.getX(k),y=position.getY(k),z=position.getZ(k);
          uv.push((nx>ny&&nx>nz?z:x)/36,(ny>=nx&&ny>=nz?z:y)/36);
        }
      }
      merged.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
    }
    for(const part of parts)part.dispose();
    materials[i].side=T.DoubleSide;
    for(const side of [-1,1]){
      const shoe=new T.Mesh(merged,materials[i]);
      shoe.scale.set(side*fit.width,1,fit.length);
      shoe.position.x=side*95;
      shoe.name=side===1?"Left":"Right";
      root.add(shoe);
    }
  }
  return {root,materials,inset};
}
