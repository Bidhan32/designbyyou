import * as T from "three";
import {fitSettings} from "./shoeFit.js";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";

// All coordinates in millimetres, toe along +Z. Match the neutral ankle
// centres on the two basemeshes, then apply the same lift to feet and lasts.
const soles={wrap:8,pump:7,flat:6,boot:13,sandal:9,loafer:14,platform:37,high:22,western:13,trainer:20};
const point=(x,y,z)=>new T.Vector3(x,y,z);
export function footwearFit(id,sex,settings){
  const {heelMm:rise,widthPct,lengthPct}=fitSettings(id,settings);
  const sole=soles[id];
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

export function makeShoes(id,fit,colour,accent){
  const {rise,sole,lift}=fit;
  const boot=id==="boot"||id==="western", sport=id==="high"||id==="trainer";
  const open=id==="wrap"||id==="sandal", pointed=["pump","platform","western"].includes(id);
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
  // z, half width, crown, opening, medial offset
  const rim=sport||boot?120:id==="loafer"?93:65;
  const last=[
    [-117,1,62,0,0],[-111,26,70,0,0],[-99,37,rim,.18,0],
    [-79,43,rim,.78,0],[-50,45,rim,1,0],[-25,46,rim,.98,1],
    [0,49,126,boot||sport?.7:.96,3],[22,52,109,boot||sport?0:.95,5],
    [48,56,91,boot||sport||id==="loafer"?0:.89,6],
    [70,57,78,0,6],[96,55,66,0,5],[125,50,56,0,3],
    [148,39,48,0,1],[162,22,35,0,0],[pointed?199:170,1,pointed?9:19,0,0],
  ];
  const base=z=>sole+lift(z);
  // Keep a continuous side wall under the ankle opening. An opening at
  // the full half-width would collapse the upper to the outsole.
  const wall=boot||id==="high"?80:sport?68:id==="loafer"?56:32;
  for(let i=2;i<10;i++){
    const row=last[i];
    if(!row[3])continue;
    const height=wall+(i===2?(sport||boot?12:24):i===3?9:0);
    row[3]=Math.min(.985,Math.sqrt(1-Math.min(.99,height/row[2])**(2/.62)));
  }
  function arch(row,t){
    const [z,width,h,,dx]=row,a=Math.PI*t;
    return point(dx+width*Math.cos(a),base(z)-1+h*Math.pow(Math.max(0,Math.sin(a)),.62),z);
  }
  // Layered outsole with rolled edge, leather lining and contrasting welt.
  const profile=[[0,0],[.94,0],[1,.15],[1,.88],[.97,1],[0,1]];
  add(surface(last.length-1,10,(i,t)=>{
    const [z,w,,,dx]=last[i],j=Math.round(t*10),[scale,h]=profile[j<=5?j:10-j];
    return point(dx+(j<=5?1:-1)*scale*(w+2),lift(z)+sole*h,z);
  }),2);
  for(const row of [last[0],last.at(-1)]){
    const [z,w]=row;
    band([[-1,1].map(s=>point(s*(w+2),lift(z),z)),[-1,1].map(s=>point(s*(w+2),base(z),z))],2);
  }
  for(const side of [1,-1]){
    cord(last.map(([z,w,,,dx])=>point(dx+side*(w+1),base(z)-2,z)),1.6);
    if(!open){
      function upper(i,t){
        const edge=.5-Math.asin(last[i][3])/Math.PI;
        return arch(last[i],side===1?t*edge:1-t*edge);
      }
      add(surface(last.length-1,12,upper));
      cord(last.slice(2,10).map((_,i)=>upper(i+2,1)),2.2);
    }
  }
  if(heel || id==="loafer"){
    const block=boot || id==="loafer";
    const height=rise+2;
    const heelMesh=new T.CylinderGeometry(block?38:27,block?34:6,height,20);
    heelMesh.scale(1,1,block?1.05:.75).translate(0,height/2,-76);
    add(heelMesh,2);
  }
  if(open){
    for(const z of [80,116]){
      const rows=Array.from({length:21},(_,i)=>[-1,1].map(sign=>{
        const depth=z+sign*(id==="wrap"?5:12);
        return arch([depth,z===80?58:54,z===80?70:53,0,4],i/20);
      }));
      band(rows);cord(rows.map(a=>a[0]),1.4);
    }
    const turns=id==="wrap"?3:1;
    for(const side of [-1,1]){
      const path=[point(side*44,base(-44),-44),point(side*43,base(-45)+45,-45),
        point(side*42,base(-48)+88,-48)];
      for(let i=0;i<=turns*32;i++){
        const a=i*Math.PI/16;
        path.push(point(side*36*Math.cos(a),base(-52)+97+i*1.18,-52+side*42*Math.sin(a)));
      }
      cord(path,id==="wrap"?3:6,0);
    }
  }
  if(boot || id==="high"){
    const height=id==="western"?300:id==="boot"?195:159;
    const shaft=(v,t)=>{
      const a=t*2*Math.PI,flare=v*v;
      return point((47+flare*10)*Math.cos(a),base(-55)+47+(height-47)*v-
        (id==="western"?24*flare*Math.abs(Math.sin(a)):0),-48+(64-9*v)*Math.sin(a));
    };
    add(surface(9,32,(i,t)=>shaft(i/9,t)));
    for(const v of [1,.46])cord(Array.from({length:33},(_,i)=>shaft(v,i/32)),2.6);
    if(id==="western")for(const side of [0,.5]){
      cord([shaft(.87,side-.12),shaft(.56,side),shaft(.87,side+.12)],3);
    }
  }
  if(sport || id==="loafer" || id==="flat"){
    const n=sport?5:1;
    for(let i=0;i<n;i++){
      const z=sport?23+i*12:id==="flat"?84:55;
      const top=sport?112-i*7:id==="flat"?76:91;
      const arc=Array.from({length:11},(_,j)=>arch([z,56,top,0,5],.26+j*.048));
      cord(arc,id==="loafer"?7:2.7);
    }
    if(id==="flat")for(const s of [1,-1])
      cord([point(5,76,84),point(29*s,80,74),point(27*s,79,89),point(5,76,84)],3);
  }
  const root=new T.Group();
  // In a front-facing illustration the drawn foot must show through the
  // straps. This inset last only writes depth, never skin or image pixels.
  let inset=null;
  if(open){
    const shape=surface(last.length-1,16,(i,t)=>{
      const [z,w,h,,dx]=last[i];
      return arch([z,w*.91,h*.83,0,dx],t);
    });
    inset=new T.Mesh(shape,new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide}));
    inset.visible=false;
    inset.renderOrder=-1;
  }
  const materials=[new T.MeshStandardMaterial({color:colour,roughness:sport?.78:.39}),
    new T.MeshStandardMaterial({color:accent,metalness:sport?.08:.5,roughness:.42}),
    new T.MeshStandardMaterial({color:sport?"#ece6d9":"#392b2a",roughness:.79})];
  for(const [i,parts] of pieces.entries()){
    if(!parts.length)continue;
    const merged=mergeGeometries(parts);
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
