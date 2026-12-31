import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Box3,MeshStandardMaterial} from "three";
import {applyShoeFinish,shoeGrain} from "../src/pages/sketches/editor/shoeGeometry.js";
import {finishes,moveShoes,placementLimits} from "../src/pages/sketches/editor/shoeFit.js";
import {accessories,paintAccessory} from "../src/pages/sketches/editor/IllustrationAccessories.js";
import {createCanvas} from "canvas";
import {createHash} from "node:crypto";
import {shoeFamilies,shoeStyle} from "../src/pages/sketches/editor/shoeStyles.js";
import {footwearFit,makeShoes,fittedLegs} from "../src/pages/sketches/editor/shoeGeometry.js";
import {figurePlacement,fitSettings,footAnchors,heelRange} from "../src/pages/sketches/editor/shoeFit.js";
import {poses} from "../src/pages/sketches/editor/croquis.js";

const styles=accessories.filter(item=>item.kind==="Shoes");
test("180 distinct illustrations and 3D shapes even when recoloured alike",()=>{
  const drawings=new Set(),shapes=new Set(),canvas=createCanvas(1,1);
  assert.equal(new Set(styles.map(item=>item.id)).size,180);
  assert.equal(new Set(styles.map(item=>item.name)).size,180);
  for(const family of shoeFamilies)
    assert.equal(styles.filter(item=>shoeStyle(item.id).base===family.base).length,18);
  for(const {id} of styles){
    paintAccessory(canvas,{id,colour:"#664433",accent:"#e7bd76"},1);
    drawings.add(createHash("sha256").update(canvas.toBuffer()).digest("hex"));
    const {root,materials,inset}=makeShoes(id,footwearFit(id,"female"),"#664433","#e7bd76");
    const hash=createHash("sha256");
    for(const g of new Set(root.children.map(mesh=>mesh.geometry))){
      hash.update(g.attributes.position.array);
      g.dispose();
    }
    shapes.add(hash.digest("hex"));
    materials.forEach(m=>m.dispose());
    inset.geometry.dispose();
    inset.material.dispose();
  }
  assert.equal(drawings.size,180);
  assert.equal(shapes.size,180);
});
test("shoe gestures preserve focal point, aspect ratio and canvas bounds",()=>{
  const scene={width:300,height:500},box={x:40,y:70,width:80,height:120};
  const start={x:60,y:100};
  assert.deepEqual(placementLimits(scene,box),{min:18,max:300});
  assert.deepEqual(moveShoes(scene,box,start,{x:75,y:84}),{...box,x:55,y:54});
  assert.deepEqual(moveShoes(scene,box,start,{x:90,y:120},2),{x:50,y:60,width:160,height:240});
  assert.deepEqual(moveShoes(scene,box,start,{x:600,y:800},10),{x:0,y:50,width:300,height:450});
  assert.deepEqual(moveShoes(scene,box,start,{x:-10,y:-20},.01),{x:0,y:0,width:18,height:27});
});
test("finish previews reuse their texture and preserve the upper colour",()=>{
  const material=new MeshStandardMaterial({color:"#417599"});
  const texture=shoeGrain();
  const scales=new Set();
  for(const [finish,values] of Object.entries(finishes)){
    applyShoeFinish(material,texture,finish);
    assert.equal(material.bumpMap,texture);
    assert.equal(material.color.getHexString(),"417599");
    assert.equal(material.roughness,values.roughness);
    assert.equal(material.metalness,values.metalness);
    scales.add(material.bumpScale);
    const version=texture.version;
    applyShoeFinish(material,texture,finish);
    assert.equal(texture.version,version);
  }
  assert.equal(scales.size,5);
  applyShoeFinish(material,texture,"invalid");
  assert.equal(texture.name,"leather");
  texture.dispose();
  material.dispose();
});

test("profile faces left and runway anchors follow both stride transforms",()=>{
  assert.ok(footAnchors("Profile").every(a=>a.yaw===90));
  const [far,near]=footAnchors("Runway");
  assert.equal(far.y,580*.93+16+4-444);
  assert.equal(near.y,580*1.03-7+4-444);
  assert.ok(far.lean<0 && near.lean>0);
  assert.equal(footAnchors("Back runway")[0].side,near.side);
  assert.equal(figurePlacement({metadata:{croquis:{pose:"Front"}},height:0}),null);
});
test("shoe profiles keep a raised toe, ground contact and compact meshes at both fit limits",()=>{
  for(const {id,colour} of styles){
    for(const limit of [-999,999]){
      const fit=footwearFit(id,"female",{widthPct:limit,lengthPct:limit,heelMm:limit});
      const {root,materials,inset}=makeShoes(id,fit,colour,"#dcba82");
      const sole=root.children.find(mesh=>mesh.material===materials[2]).geometry;
      sole.computeBoundingBox();
      const {max}=sole.boundingBox;
      const p=sole.attributes.position;
      let toe=Infinity,heel=Infinity,ball=Infinity;
      for(let i=0;i<p.count;i++){
        const z=p.getZ(i),y=p.getY(i);
        if(z===max.z)toe=Math.min(toe,y);
        if(z< -45)heel=Math.min(heel,y);
        if(z>=81 && z<=115)ball=Math.min(ball,y);
      }
      assert.equal(ball,0,id);
      assert.ok(toe>=3 && toe<=15,id);
      if(heelRange[id])assert.equal(heel,0,id);
      for(const geometry of new Set(root.children.map(m=>m.geometry))){
        assert.ok(geometry.attributes.position.count<20000,id);
        geometry.dispose();
      }
      inset?.geometry.dispose();
      inset?.material.dispose();
      materials.forEach(m=>m.dispose());
    }
  }
});

test("legacy footwear retains its shape, adjustable heels stay supported and fits stay bounded",()=>{
  for(const {id,colour} of styles){
    const initial=fitSettings(id);
    assert.equal(initial.widthPct,100);
    assert.equal(initial.lengthPct,100);
    assert.equal(initial.heelMm,footwearFit(id,"female").rise);
    for(const limit of [-999,999]){
      const fit=footwearFit(id,"female",{widthPct:limit,lengthPct:limit,heelMm:limit});
      assert.equal(fit.width,limit<0?.8:1.2);
      assert.equal(fit.length,limit<0?.85:1.15);
      assert.equal(fit.rise,heelRange[id]?.[limit<0?0:1]??initial.heelMm);
      const {root,materials}=makeShoes(id,fit,colour,"#dcba82");
      for(const mesh of root.children){
        assert.equal(Math.abs(mesh.scale.x),fit.width);
        assert.equal(mesh.scale.z,fit.length);
        assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
        mesh.geometry.dispose();
      }
      materials.forEach(m=>m.dispose());
    }
  }
  assert.deepEqual(fitSettings("pump",{finish:"unknown",widthPct:NaN,heelMm:Infinity}),fitSettings("pump"));
});

test("built-in figure shoes align separately, uploads and transformed figures use manual placement",()=>{
  const figure={x:20,y:10,width:240,height:600,metadata:{croquis:{pose:"Front"}}};
  assert.deepEqual(figurePlacement(figure),{pose:"Front",x:62,y:454,width:156,height:156});
  for(const pose of poses){
    const pair=footAnchors(pose);
    assert.equal(new Set(pair.map(item=>item.side)).size,2);
    assert.ok(pair.every(({x,y})=>x>0 && x<156 && y>0 && y<156));
  }
  assert.ok(footAnchors("Runway")[0].y<footAnchors("Runway")[1].y);
  assert.notEqual(footAnchors("Back")[0].side,footAnchors("Front")[0].side);
  assert.equal(figurePlacement({...figure,rotation:20}),null);
  assert.equal(figurePlacement({...figure,metadata:{croquis:{pose:"Upload"}}}),null);
  assert.equal(figurePlacement(null),null);
});
for(const sex of ["male","female"]){
  test("left and right shoes share geometry and fit the "+sex+" fitting mesh",async()=>{
    const bytes=await readFile(new URL("../public/models/mannequins/"+sex+"-legs.bin",import.meta.url));
    assert.ok(bytes.length<25000);
    const data=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
    assert.equal(styles.length,180);
    for(const item of styles){
      const fit=footwearFit(item.id,sex);
      const legs=fittedLegs(data,fit);
      assert.ok(legs.index.array.every(i=>i<legs.attributes.position.count));
      const {root,materials,inset}=makeShoes(item.id,fit,item.colour,"#dcba82");
      assert.equal(inset.material.colorWrite,false);
      assert.equal(inset.visible,false);
      inset.geometry.dispose();
      inset.material.dispose();
      const upper=root.children[0].geometry.attributes;
      assert.equal(upper.uv.count,upper.position.count);
      assert.equal(root.children.length,6);
      for(let i=0;i<6;i+=2){
        const mesh=root.children[i];
        assert.equal(mesh.geometry,root.children[i+1].geometry);
        const box=new Box3().setFromObject(mesh);
        assert.ok(box.max.x<0 && box.max.y>0 && box.min.y>=-2,item.id);
        assert.ok(mesh.geometry.attributes.position.count<20000);
        for(const attr of Object.values(mesh.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
        mesh.geometry.dispose();
      }
      assert.equal(materials[0].color.getHexString(),item.colour.slice(1));
      materials.forEach(material=>material.dispose());
      legs.dispose();
    }
  });
}
