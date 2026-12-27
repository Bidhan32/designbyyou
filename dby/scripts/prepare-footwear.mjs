// Bake only the lower legs of the two supplied basemeshes into compact
// indexed meshes. Run from dby after changing the mannequin assets.
import {MeshStandardMaterial} from "three";
import fs from "node:fs";
import {GLTFLoader} from "three/examples/jsm/loaders/GLTFLoader.js";
for(const sex of ["female","male"]){
  const source=fs.readFileSync("public/models/mannequins/"+sex+".glb");
  const loader=new GLTFLoader().register(()=>({name:"geometry-only",loadMaterial:async()=>new MeshStandardMaterial()}));
  const {scene}=await loader.parseAsync(source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength),"");
  let body;
  scene.traverse(node=>{
    if(node.geometry?.boundingBox?.min.y<.1)body=node.geometry;
  });
  const pos=body.attributes.position, indices=body.index.array;
  const mid=(body.boundingBox.min.x+body.boundingBox.max.x)/2;
  const remap=new Map(),points=[],triangles=[];
  for(let i=0;i<indices.length;i+=3){
    const face=indices.subarray(i,i+3);
    if(face.some(v=>pos.getY(v)>.48))continue;
    for(const v of face){
      if(!remap.has(v)){
        remap.set(v,remap.size);
        points.push(pos.getX(v)-mid,pos.getY(v)-body.boundingBox.min.y,pos.getZ(v));
      }
      triangles.push(remap.get(v));
    }
  }
  const pack=new Int16Array([points.length/3,...points.map(n=>Math.round(n*10000)),...triangles]);
  fs.writeFileSync("public/models/mannequins/"+sex+"-legs.bin",pack);
  console.log(sex,points.length/3,triangles.length/3,pack.byteLength);
}
