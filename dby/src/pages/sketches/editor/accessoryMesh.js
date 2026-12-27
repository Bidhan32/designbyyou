import * as T from "three";
import {mergeGeometries} from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {accessoryById,drawAccessory} from "./IllustrationAccessories.js";

// Replay the same catalogue outlines as bevelled solids, rounded gems and
// tubular wires. Coordinates stay local to the surface pin, including flips.
export function accessoryMesh(item,frame) {
  const style=accessoryById(item.style);
  const transform=new T.Matrix4().makeScale(1,-1,1);
  transform.setPosition(-style.w/2,style.h/2,0);
  const stack=[],parts=[];
  const point=(x,y)=>new T.Vector3(x,y,0).applyMatrix4(transform);
  let paths,curve,ellipse,z=0;
  function add(geometry,paint) {
    const solid=geometry.index ? geometry.toNonIndexed() : geometry;
    if(solid!==geometry)geometry.dispose();
    solid.deleteAttribute("uv");
    const colour=new T.Color(paint.base || paint);
    const values=new Float32Array(solid.attributes.position.count*3);
    for(let i=0;i<values.length;i+=3)colour.toArray(values,i);
    solid.setAttribute("color",new T.BufferAttribute(values,3));
    parts.push(solid);
  }
  const gradient=()=>({addColorStop(at,value){if(at===0 || at===.53)this.base=value;}});
  const pen={
    save(){stack.push(transform.clone());},
    restore(){transform.copy(stack.pop());},
    scale(x,y){transform.multiply(new T.Matrix4().makeScale(x,y,1));},
    rotate(angle){transform.multiply(new T.Matrix4().makeRotationZ(angle));},
    translate(x,y){transform.multiply(new T.Matrix4().makeTranslation(x,y,0));},
    createLinearGradient:gradient,createRadialGradient:gradient,
    beginPath(){paths=[];ellipse=null;},
    moveTo(x,y){curve=new T.Shape();paths.push(curve);const p=point(x,y);curve.moveTo(p.x,p.y);},
    lineTo(x,y){const p=point(x,y);curve.lineTo(p.x,p.y);},
    closePath(){curve.closePath();},
    quadraticCurveTo(a,b,x,y){const q=point(a,b),p=point(x,y);curve.quadraticCurveTo(q.x,q.y,p.x,p.y);},
    bezierCurveTo(a,b,c,d,x,y){
      const q=point(a,b),r=point(c,d),p=point(x,y);
      curve.bezierCurveTo(q.x,q.y,r.x,r.y,p.x,p.y);
    },
    ellipse(x,y,rx,ry){
      ellipse={x,y,rx,ry};
      for(let i=0;i<24;i++){
        const angle=i*Math.PI/12;
        this[i?"lineTo":"moveTo"](x+rx*Math.cos(angle),y+ry*Math.sin(angle));
      }
      this.closePath();
    },
    fill(){
      if(typeof this.fillStyle==="string" && this.fillStyle.length===9)return;
      z+=.55;
      if(ellipse){
        const {x,y,rx,ry}=ellipse;
        const g=new T.SphereGeometry(1,12,8).scale(rx,ry,Math.min(rx,ry,10)).translate(x,y,0);
        g.applyMatrix4(transform).translate(0,0,z+3);
        // A reflected sphere needs its winding corrected.
        if(transform.determinant()<0){
          const idx=g.index.array;
          for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]];
        }
        add(g,this.fillStyle);
      } else for(const shape of paths){
        const g=new T.ExtrudeGeometry(shape,{depth:z+5,curveSegments:8,
          bevelEnabled:true,bevelThickness:1,bevelSize:.65,bevelSegments:2});
        add(g,this.fillStyle);
      }
    },
    stroke(){
      const paint=this.strokeStyle;
      if(typeof paint==="string" && (paint.length===9 || this.lineWidth<2))return;
      for(const shape of paths){
        const points=shape.getPoints(8).map(p=>new T.Vector3(p.x,p.y,z+6));
        if(points.length<2)continue;
        const closed=points[0].equals(points.at(-1));
        if(closed)points.pop();
        const wire=new T.CatmullRomCurve3(points,closed,"catmullrom",.12);
        add(new T.TubeGeometry(wire,Math.max(8,points.length*2),this.lineWidth/2,6,closed),paint);
      }
    },
  };
  drawAccessory(pen,style,item);
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  geometry.applyMatrix4(frame);
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true,metalness:style.kind==="Jewellery"?.68:.24,roughness:.38,
  }));
  mesh.name=style.name;
  mesh.raycast=()=>{};
  return mesh;
}
