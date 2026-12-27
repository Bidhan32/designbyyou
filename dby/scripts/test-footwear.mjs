import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {Box3} from "three";
import {accessories} from "../src/pages/sketches/editor/IllustrationAccessories.js";
import {footwearFit,makeShoes,fittedLegs} from "../src/pages/sketches/editor/shoeGeometry.js";

const styles=accessories.filter(item=>item.kind==="Shoes");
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
