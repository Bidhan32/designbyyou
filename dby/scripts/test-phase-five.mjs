import test from "node:test";
import assert from "node:assert/strict";
import {guidePlacement} from "../src/components/guidePlacement.js";
import {nextAttempt} from "../src/components/guidePreferences.js";

test("undo suggestions require three matching attempts inside 30 seconds",()=>{
  const two=nextAttempt(nextAttempt(null,"paint",0),"paint",1000);
  assert.equal(nextAttempt(two,"paint",29999).count,3);
  assert.equal(nextAttempt(two,"paint",30000).count,1);
  assert.equal(nextAttempt(two,"drawing",2000).count,1);
});
test("guide fits a phone keyboard viewport and moves beside a tall landscape target",()=>{
  const view={x:0,y:80,w:320,h:280,layoutHeight:610};
  const {panel}=guidePlacement({top:300,bottom:340,left:12,right:80},view,false,true);
  assert.equal(panel.width,304);
  assert.ok(view.layoutHeight-panel.bottom-panel.maxHeight>=88);
  assert.equal(guidePlacement(null,view,false,false).panel.maxHeight,264);
  const side=guidePlacement({top:85,bottom:345,left:10,right:280},{...view,w:700},false,true);
  assert.ok(side.panel.left>280 && side.panel.left+side.panel.width<=700);
});
