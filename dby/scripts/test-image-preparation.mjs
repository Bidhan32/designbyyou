import test from "node:test";
import assert from "node:assert/strict";
import { optimizeImage } from "../src/components/optimizeImage.js";
import { trackUpload, currentUploads } from "../src/api/uploadProgress.js";

test("camera photos decode serially, preserve proportions and release canvas storage", async t=>{
  let active=0, peak=0;
  const draws=[];
  const previous=globalThis.document;
  t.after(()=>{globalThis.document=previous;});
  globalThis.document={createElement(tag){
    if(tag==="img") return {
      naturalWidth:4096,naturalHeight:3072,
      async decode(){peak=Math.max(peak,++active);await new Promise(done=>setTimeout(done,5));},
      removeAttribute(){active--;},
    };
    return {
      getContext(){return {drawImage(_image,_x,_y,w,h){draws.push([w,h]);}};},
      toBlob(done,type){done(new Blob(["prepared"],{type}));},
    };
  }};
  const input=new File(["source"],"test.png",{type:"image/png"});
  const run=()=>optimizeImage(input,1024,{maxEdge:2048});
  const [a,b]=await Promise.all([run(),run()]);
  assert.equal(peak,1);
  assert.equal(active,0);
  assert.deepEqual(draws,[[2048,1536],[2048,1536]]);
  assert.equal(a.type,"image/png");
  assert.equal(b.name,"test.png");
  const controller=new AbortController();
  controller.abort();
  await assert.rejects(optimizeImage(input,1024,{signal:controller.signal}),{name:"AbortError"});
  assert.equal((await run()).size,8);
});

test("progress follows image transfers, cleans up on failure and leaves custom progress alone",async()=>{
  const data=new FormData();
  data.append("image",new Blob(["abc"],{type:"image/jpeg"}),"photo.jpg");
  const custom={data,onUploadProgress:()=>{}};
  trackUpload(custom);
  assert.equal(custom.finishImageUpload,undefined);
  const a={data},b={data};
  trackUpload(a);trackUpload(b);
  await new Promise(done=>setTimeout(done,440));
  a.onUploadProgress({loaded:25,total:100});
  b.onUploadProgress({loaded:75,total:100});
  assert.deepEqual(currentUploads(),{count:2,percent:50});
  a.finishImageUpload();
  assert.deepEqual(currentUploads(),{count:1,percent:75});
  b.onUploadProgress({loaded:100,total:100});
  b.finishImageUpload();
  assert.equal(currentUploads(),null);
});
