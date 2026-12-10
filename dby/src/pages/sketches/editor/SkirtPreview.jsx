import React, { useEffect, useMemo } from "react";
import { Box3, BufferAttribute, BufferGeometry, DoubleSide, Vector3 } from "three";
import { Line } from "@react-three/drei";
import { posedRing, section } from "./mannequinMeasurements";
import { skirtFields } from "./skirtSettings";

const segments = 64;

// Sample each body section at matching angles so both panels meet at the sides.
function profile(points, extraCm) {
  const center = new Box3().setFromPoints(points).getCenter(new Vector3());
  const ring = Array.from({length: segments}, (_, i) => {
    const angle = i * Math.PI * 2 / segments;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    let radius = 0;
    points.forEach((a,j) => {
      const b = points[(j+1) % points.length];
      const ex = b.x-a.x, ez = b.z-a.z;
      const determinant = dx*ez-dz*ex;
      if (Math.abs(determinant)<1e-10) return;
      const x = a.x-center.x, z = a.z-center.z;
      const t = (x*dz-z*dx)/determinant;
      if (t>=0 && t<=1) radius = Math.max(radius,(x*ez-z*ex)/determinant);
    });
    return new Vector3(dx*radius,0,dz*radius);
  });
  const perimeter = ring.reduce((total,p,i)=>total+p.distanceTo(ring[(i+1)%segments]),0);
  return ring.map(p=>p.multiplyScalar(1+extraCm/(100*perimeter)).add(center));
}

export function SkirtPreview({rig,settings,revision}) {
  const sections = useMemo(()=>{
    const [hips,waist] = rig.calibration.levels;
    return [waist.ring,...[.25,.5,.75].map(t=>section(rig.neutral.geometry,
      waist.y+(hips.y-waist.y)*t,rig.calibration.center.x)),hips.ring];
  },[rig]);
  const {rings,geometry} = useMemo(()=>{
    const contours = sections.map(edges=>posedRing(rig.mesh,edges));
    const rings = contours.map(points=>profile(points,settings.ease));
    const hem = profile(contours.at(-1),settings.ease+settings.flare);
    hem.forEach(p=>{p.y=rings[0][0].y-settings.length/100;});
    rings.push(hem);
    const positions = new Float32Array(rings.flat().flatMap(p=>p.toArray()));
    const indices = [];
    for(let row=0;row<rings.length-1;row++){
      for(let i=0;i<segments;i++){
        const a=row*segments+i,b=row*segments+(i+1)%segments;
        indices.push(a,b,a+segments,b,b+segments,a+segments);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position',new BufferAttribute(positions,3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return {rings,geometry};
  },[sections,rig,settings,revision]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <>
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#526b87" side={DoubleSide} roughness={.9} polygonOffset polygonOffsetFactor={1}/>
    </mesh>
    {[rings[0],rings.at(-1)].map((ring,i)=><Line key={i} points={[...ring,ring[0]]} color="#283d54" lineWidth={1.5}/>)}
    {[0,segments/2].map(i=><Line key={i} points={rings.map(ring=>ring[i])} color="#283d54" lineWidth={1.5}/>)}
  </>;
}

export function SkirtControls({settings,onChange,button}) {
  if(!settings) return <button className={button} onClick={()=>onChange(Object.fromEntries(skirtFields.map(f=>[f.key,f.initial])))}>Add starter skirt</button>;
  return <form className="flex flex-wrap items-end gap-3" onSubmit={event=>{
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    onChange(Object.fromEntries(skirtFields.map(f=>[f.key,Number(fields.get(f.key))])));
  }}>
    {skirtFields.map(f=><label key={f.key}>{f.label} (cm)
      <input className="ml-1 w-16 rounded border border-line bg-surface p-1" name={f.key} type="number" required min={f.min} max={f.max} step=".1" defaultValue={settings[f.key]}/>
    </label>)}
    <button className={button}>Apply fit</button>
    <button type="button" className={button} onClick={()=>onChange(null)}>Remove skirt</button>
  </form>;
}
