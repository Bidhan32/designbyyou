// One displacement per distinct garment-space vertex. Duplicated panel
// boundaries share the same value. Only moved points consume six bytes.
const MAX_POINTS=200000;
export function readSnapshot(s){
  if(s?.version!==1 || !Number.isSafeInteger(s.strokes) || s.strokes<1 ||
    !Number.isInteger(s.points)||s.points<1||s.points>MAX_POINTS||
    !Number.isInteger(s.layout)||s.layout<0||s.layout>0xffffffff||
    !Number.isFinite(s.unit)||s.unit<=0||s.unit>4/32767||
    typeof s.data!=="string"||s.data.length%4||
    s.data.length>4*Math.ceil((Math.ceil(s.points/8)+6*s.points)/3)||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(s.data))return null;
  return {version:1,strokes:s.strokes,points:s.points,layout:s.layout,unit:s.unit,data:s.data};
}

export function indexShape(meshes){
  const count=meshes.reduce((n,m)=>n+m.base.length/3,0);
  const size=2**Math.ceil(Math.log2(Math.max(2,count*2)));
  const table=new Uint32Array(size),xyz=new Int32Array(count*3);
  let points=0,layout=2166136261;
  for(const mesh of meshes){
    const ids=mesh.pointIds=new Uint32Array(mesh.base.length/3);
    for(let i=0;i<ids.length;i++){
      const x=Math.round(mesh.base[3*i]*1e6),y=Math.round(mesh.base[3*i+1]*1e6),z=Math.round(mesh.base[3*i+2]*1e6);
      const hash=Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791);
      layout=Math.imul(layout^hash,16777619);
      let slot=hash&(size-1);
      while(table[slot]){
        const offset=3*(table[slot]-1);
        if(xyz[offset]===x&&xyz[offset+1]===y&&xyz[offset+2]===z)break;
        slot=(slot+1)&(size-1);
      }
      if(!table[slot]){
        xyz[3*points]=x;xyz[3*points+1]=y;xyz[3*points+2]=z;
        table[slot]=++points;
      }
      ids[i]=table[slot]-1;
    }
  }
  return {points,layout:layout>>>0};
}

export function packShape(meshes,index,strokes){
  const {points,layout}=index;
  const delta=new Float32Array(points*3);
  let peak=1e-6;
  for(const {base,current,pointIds} of meshes){
    for(let i=0;i<pointIds.length;i++)for(let c=0;c<3;c++){
      const d=current[3*i+c]-base[3*i+c];
      delta[3*pointIds[i]+c]=d;
      peak=Math.max(peak,Math.abs(d));
    }
  }
  const unit=peak/32767;
  let at=Math.ceil(points/8);
  const bytes=new Uint8Array(at+points*6),view=new DataView(bytes.buffer);
  for(let i=0;i<points;i++){
    const j=i*3;
    if(!delta[j]&&!delta[j+1]&&!delta[j+2])continue;
    bytes[i>>3]|=1<<(i&7);
    for(let c=0;c<3;c++,at+=2)view.setInt16(at,Math.round(delta[j+c]/unit),true);
  }
  let raw="";
  for(let i=0;i<at;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,Math.min(i+8192,at)));
  return readSnapshot({version:1,strokes,points,layout,unit,data:btoa(raw)});
}

export function unpackShape(index,s){
  if(!readSnapshot(s)||s.layout!==index.layout||s.points!==index.points)return null;
  const bytes=Uint8Array.from(atob(s.data),c=>c.charCodeAt(0));
  const view=new DataView(bytes.buffer),delta=new Float32Array(s.points*3);
  let at=Math.ceil(s.points/8);
  for(let i=0;i<s.points;i++){
    if(!(bytes[i>>3]&(1<<(i&7))))continue;
    if(at+6>bytes.length)return null;
    for(let c=0;c<3;c++,at+=2)delta[3*i+c]=view.getInt16(at,true)*s.unit;
  }
  return at===bytes.length?delta:null;
}
