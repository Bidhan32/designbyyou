import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,PlaneGeometry} from 'three';
import {bindMesh,validPulls} from '../src/pages/sketches/editor/meshLiquify.js';

test("edge vertices stay joined across separate mesh transforms and replay",()=>{
  const parent=new Group(),root=new Group();
  parent.scale.setScalar(4);parent.add(root);
  const left=new Mesh(new PlaneGeometry(1,1,4,4)),right=new Mesh(left.geometry.clone());
  left.position.x=-.5;right.position.x=.5;
  root.add(left,right);
  const a=left.geometry.attributes.position,b=right.geometry.attributes.position;
  const binding=bindMesh(root,2);
  const p=[0,0,0,.2,.05,0,.03];
  binding.preview(p);
  binding.preview([0,0,0,.2,-.05,0,0]);
  assert.ok(a.getX(14)<.41);
  binding.restore([]);
  assert.equal(a.getX(14),.5);
  binding.preview(p);
  assert.ok(a.getX(14)>.59);
  binding.restore([p]);
  assert.ok(Math.abs(a.getX(14)-1-b.getX(10))<1e-6);
  assert.equal(a.getZ(14),b.getZ(10));
  assert.equal(a.getZ(0),0);
  const after=a.array.slice();
  binding.restore([p,p]);binding.restore([p]);
  assert.deepEqual(a.array,after);
  binding.restore([]);
  assert.equal(a.getX(14),.5);
  assert.equal(b.getX(10),-.5);
  binding.restore(JSON.parse(JSON.stringify([p])));
  assert.deepEqual(a.array,after);
});
test("invalid and oversized stored brush strokes are rejected",()=>{
  const p=[0,0,0,.2,.04,0,0];
  assert.deepEqual(validPulls([null,{},[0,0,0,.1,1,0,0],[Infinity,...p.slice(1)],p]),[p]);
  assert.equal(validPulls(Array(1000).fill(p)).length,64);
});
