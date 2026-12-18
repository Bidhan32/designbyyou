import {repairFabric,outfitWindows,recoverEdges} from '../src/pages/sketches/editor/outfitSelection.js';
import {projectPrint} from '../src/pages/sketches/editor/garmentProjection.js';
import {Box3,Vector3} from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Mesh,PlaneGeometry} from 'three';
import {bindMesh,validPulls,strokeCount} from '../src/pages/sketches/editor/meshLiquify.js';

test("edge vertices stay joined across separate mesh transforms and replay",()=>{
  const parent=new Group(),root=new Group();
  parent.scale.setScalar(4);parent.add(root);
  const left=new Mesh(new PlaneGeometry(1,1,4,4)),right=new Mesh(left.geometry.clone());
  left.position.x=-.5;right.position.x=.5;
  root.add(left,right);
  const box=new Box3().setFromObject(root);
  projectPrint(new Map([['frontLeft',[left]],['frontRight',[right]]]),box,box.getSize(new Vector3()));
  assert.equal(left.geometry.attributes.uv1.getX(14),right.geometry.attributes.uv1.getX(10));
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
  assert.equal(validPulls(Array(1000).fill(p)).length,512);
});
test("mask recovery distinguishes cloth gaps from skin, holes and contrasting objects",()=>{
  const rgb=new Uint8Array(9*9*4).fill(100),mask=new Uint8Array(9*9*4).fill(255);
  const protectedArea=new Uint8Array(81);
  for(const i of [20,24,56,4])mask[4*i+3]=0;
  protectedArea[24]=1;
  rgb[56*4]=250;
  repairFabric(rgb,mask,protectedArea,9,9);
  assert.equal(mask[20*4+3],255);
  for(const i of [24,56,4])assert.equal(mask[i*4+3],0);
});

test("1,025 pulls survive repeated compaction, undo, reset and reload",()=>{
  const make=()=>{
    const mesh=new Mesh(new PlaneGeometry(1,1,6,6));
    return {b:bindMesh(mesh,1),pos:mesh.geometry.attributes.position};
  };
  const {b,pos}=make(),reference=make(),all=[];
  let shape=[],previous;
  for(let i=0;i<1025;i++){
    const pull=[0,0,0,.35,(i%2?-.002:.0021),.00003,0];
    previous=shape;
    shape=b.nextStroke(shape,pull);b.restore(shape);all.push(pull);
    assert.equal(strokeCount(shape),i+1);
    assert.ok(shape.length<=129);
  }
  reference.b.restore(all);
  for(let i=0;i<pos.array.length;i++)assert.ok(Math.abs(pos.array[i]-reference.pos.array[i])<.00005);
  const after=pos.array.slice();
  b.restore(previous);assert.notDeepEqual(pos.array,after);
  b.restore(shape);assert.deepEqual(pos.array,after);
  const reopened=make();
  reopened.b.restore(validPulls(JSON.parse(JSON.stringify(shape))));
  assert.deepEqual(reopened.pos.array,after);
  b.restore([]);assert.equal(pos.getX(24),0);
});

test("group crops stay separate and edge recovery respects skin and gaps",()=>{
  const w=160,h=120,mask=new Uint8ClampedArray(4*w*h);
  for(let y=20;y<90;y++)for(let x=20;x<140;x++)
    if(x<50||x>100)mask[4*(y*w+x)+3]=255;
  const windows=outfitWindows(mask,w,h);
  assert.equal(windows.length,2);
  assert.ok(windows[0].left+windows[0].cw<=windows[1].left);
  const skin=new Uint8Array(w*h),i=42*w+50;
  skin[i+w]=1;
  recoverEdges(mask,new Float32Array(w*h).fill(.28),new Float32Array(w*h).fill(.97),skin,w,h);
  assert.ok(mask[4*i+3]>150);
  assert.equal(mask[4*(i+1)+3],0);
  assert.equal(mask[4*(i+w)+3],0);
});
