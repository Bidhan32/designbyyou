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

test("arrows fit on either side of a tall target after viewport panning",()=>{
  const view={x:80,y:60,w:780,h:310,layoutHeight:480};
  for(const left of [100,590]){
    const box={left,right:left+200,top:75,bottom:350};
    const {panel,side,arrow}=guidePlacement(box,view,false,true);
    assert.equal(side,left===100?"right":"left");
    assert.ok(panel.left>=view.x && panel.left+panel.width<=view.x+view.w);
    assert.ok(arrow.top>=view.y && arrow.top+26<=view.y+view.h);
    assert.ok(side==="right"?arrow.left>=box.right:arrow.left+26<=box.left);
    assert.ok(!guidePlacement(box,view,true,true).arrow);
  }
});
test("portrait guide arrows remain visible near phone edges",()=>{
  const view={x:20,y:100,w:320,h:310,layoutHeight:660};
  for(const top of [102,360]){
    const box={top,bottom:top+44,left:20,right:48};
    const {panel,arrow,below}=guidePlacement(box,view,false,true);
    assert.equal(below,top===102);
    assert.ok(arrow.left>=view.x && arrow.left+26<=view.x+view.w);
    assert.ok(panel.left>=view.x && panel.left+panel.width<=view.x+view.w);
    assert.ok(below?panel.top>box.bottom:view.layoutHeight-panel.bottom<box.top);
  }
});
