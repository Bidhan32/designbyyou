import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Box3} from "three";
import {accessories} from "../src/pages/sketches/editor/IllustrationAccessories.js";
import {footwearFit,makeShoes,fittedLegs} from "../src/pages/sketches/editor/shoeGeometry.js";
import {figurePlacement,fitSettings,footAnchors,heelRange} from "../src/pages/sketches/editor/shoeFit.js";
import {poses} from "../src/pages/sketches/editor/croquis.js";

const styles=accessories.filter(item=>item.kind==="Shoes");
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
    assert.equal(styles.length,10);
    for(const item of styles){
      const fit=footwearFit(item.id,sex);
      const legs=fittedLegs(data,fit);
      assert.ok(legs.index.array.every(i=>i<legs.attributes.position.count));
      const {root,materials}=makeShoes(item.id,fit,item.colour,"#dcba82");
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
