import test from "node:test";
import assert from "node:assert/strict";
import { scheduleStatus } from "../src/components/statusTimer.js";
import { createZoomQueue } from "../src/pages/Creator/runwayZoom.js";
import { watchTextLayout } from "../src/pages/sketches/editor/watchTextLayout.js";
import { Group } from "konva/lib/Group.js";

test("hidden status reads slow down, resume only when due and never replay", t=>{
  t.mock.timers.enable({apis:["setTimeout","Date"], now:1000});
  global.document=new EventTarget();
  t.after(()=>delete global.document);
  const show=visible=>{
    document.hidden=!visible;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  let runs=0;
  const tick=ms=>t.mock.timers.tick(ms);
  scheduleStatus(()=>runs++,3500);
  tick(500);show(false);tick(10000);
  assert.equal(runs,0);
  show(true);tick(1);
  assert.equal(runs,1);
  show(false);tick(31000);
  assert.equal(runs,1);
  scheduleStatus(()=>runs++,1400);
  tick(29999);assert.equal(runs,1);
  tick(1);assert.equal(runs,2);
  const stop=scheduleStatus(()=>runs++,1500);
  stop();show(true);tick(40000);assert.equal(runs,2);
  scheduleStatus(()=>runs++,3500);
  tick(500);show(false);tick(500);show(true);
  tick(2499);assert.equal(runs,2);
  tick(1);assert.equal(runs,3);
});

function frames(t) {
  const queue=new Map();
  let index=0;
  global.window=new EventTarget();
  global.requestAnimationFrame=window.requestAnimationFrame=cb=>{queue.set(++index,cb);return index;};
  global.cancelAnimationFrame=window.cancelAnimationFrame=id=>queue.delete(id);
  t.after(()=>{delete global.window;delete global.requestAnimationFrame;delete global.cancelAnimationFrame;});
  return ()=>{const callbacks=[...queue.values()];queue.clear();callbacks.forEach(cb=>cb());return callbacks.length;};
}

test("runway retains gesture deltas and zoom focal point with one layout read per frame", t=>{
  const flush=frames(t);
  let reads=0;
  const output=[];
  const initial={scale:1,x:0,y:0};
  const view=createZoomQueue({getBoundingClientRect(){
    reads++;
    return {left:0,top:0,width:300,height:400};
  }},initial,v=>output.push(v));
  view.move(2,0,0,200,250);
  for(let n=0;n<100;n++)view.move(1,1,-1);
  assert.equal(flush(),1);
  assert.equal(reads,1);
  assert.deepEqual(output,[{scale:2,x:50,y:-150}]);
  view.move(8,5000,5000);flush();
  assert.deepEqual(output.at(-1),{scale:4,x:450,y:600});
  view.move(0.7);view.reset();assert.equal(flush(),0);
  assert.deepEqual(output.at(-1),initial);
  view.move(2);view.cancel();assert.equal(flush(),0);
});

test("text editing follows nested transforms, scroll and resizing without idle frames",t=>{
  const flush=frames(t);
  const layer=new Group(),node=new Group();
  layer.add(node);
  let count=0;
  const stop=watchTextLayout(node,{},()=>count++);
  flush();assert.equal(count,1);assert.equal(flush(),0);
  layer.x(30);layer.scaleX(2);node.rotation(15);
  flush();assert.equal(count,2);
  window.dispatchEvent(new Event("scroll"));window.dispatchEvent(new Event("resize"));
  flush();assert.equal(count,3);
  node.x(4);stop();layer.y(15);
  assert.equal(flush(),0);
  layer.destroy();
});
