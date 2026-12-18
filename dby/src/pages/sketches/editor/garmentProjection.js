import * as THREE from "three";

export function projectPrint(meshesByRegion,bounds,size){
    // Keep a second UV set for full-garment prints. Adjacent panels sample
    // identical texels at the same position, even after the mesh is pulled.
    for(const [id,meshes] of meshesByRegion)for(const mesh of meshes){
      const pos=mesh.geometry.attributes.position;
      const uv=new Float32Array(pos.count*2),v=new THREE.Vector3();
      for(let i=0;i<pos.count;i++){
        v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld).sub(bounds.min);
        const u=v.x/Math.max(.00001,size.x);
        uv[i*2]=id.startsWith("back")?1-u:u;
        uv[i*2+1]=v.y/Math.max(.00001,size.y);
      }
      mesh.geometry.setAttribute("uv1",new THREE.BufferAttribute(uv,2));
    }
}
