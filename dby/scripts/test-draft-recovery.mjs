import test from "node:test";
import assert from "node:assert/strict";
import { createDraftWriter, draftStorage } from "../src/pages/sketches/editor/localDrafts.js";
function memory() {
  const rows = new Map();
  return { rows, put: async row => rows.set(row.key,structuredClone(row)), remove: async key => rows.delete(key) };
}
const state = (revision, id = "doc") => ({ revision, persistence:{dirty:true}, document:{id,name:`Design ${revision}`},layers:[],objects:[],symmetry:{} });
test("latest dirty work survives failed cloud save and recreating the editor", async () => {
  const storage=memory(), writer=createDraftWriter({owner:"alice",instance:"one",storage});
  writer.capture(state(1)); writer.capture(state(2)); await writer.settled();
  assert.equal(storage.rows.size,1); assert.equal([...storage.rows.values()][0].revision,2);
  createDraftWriter({owner:"alice",instance:"two",storage});
  assert.equal(storage.rows.size,1);
});
test("acknowledging an older save preserves newer changes; current acknowledgement removes only its draft",async()=>{
  const storage=memory(), writer=createDraftWriter({owner:"alice",instance:"one",storage});
  await writer.capture(state(1)); await writer.capture(state(2)); await writer.saved("doc",1);
  assert.equal(storage.rows.size,1);
  await writer.saved("doc",2); assert.equal(storage.rows.size,0);
});
test("account, tab and document boundaries cannot delete another draft",async()=>{
  const storage=memory();
  const a=createDraftWriter({owner:"alice",instance:"one",storage});
  const b=createDraftWriter({owner:"bob",instance:"one",storage});
  const c=createDraftWriter({owner:"alice",instance:"two",storage});
  await a.capture(state(1)); await b.capture(state(1)); await c.capture(state(1)); await a.capture(state(1,"other"));
  await a.saved("doc",1); assert.equal(storage.rows.size,3);
  assert.equal([...storage.rows.values()].filter(row=>row.owner==="bob").length,1);
});
test("storage failures are reported and later writes can recover",async()=>{
  const storage=memory(); let fail=true, errors=0;
  const writer=createDraftWriter({owner:"alice",instance:"one",storage:{...storage,put:row=>{if(fail)throw Error("quota");return storage.put(row);}},onError:()=>errors++});
  await writer.capture(state(1)); assert.equal(errors,1);
  fail=false; await writer.capture(state(2)); assert.equal(storage.rows.size,1);
});
test("clean loads create no draft and a late write cannot resurrect an acknowledged draft",async()=>{
  const storage=memory(), writer=createDraftWriter({owner:"alice",instance:"one",storage});
  await writer.capture({...state(1),persistence:{dirty:false}}); assert.equal(storage.rows.size,0);
  writer.capture(state(1)); await writer.saved("doc",1); assert.equal(storage.rows.size,0);
});

test("browser listing limits reads to the owner and keeps heavy project data out of the list",async t=>{
  const rows=new Map(), seen=[];
  const payload="data:image/png;base64,"+"A".repeat(1024*1024);
  for(const owner of ["alice","alice2","bob"])for(let i=0;i<12;i++){
    const key=JSON.stringify([owner,"tab",i]);
    rows.set(key,{key,owner,revision:i,updatedAt:i,project:{document:{name:"Look "+i},objects:{photo:{src:payload}},layers:[]}});
  }
  const store={
    openCursor({low,high}){
      const request={};
      const keys=[...rows.keys()].filter(key=>key>=low && key<=high);
      const advance=()=>queueMicrotask(()=>{
        const key=keys.shift();
        if(key)seen.push(key);
        request.result=key?{value:rows.get(key),continue:advance}:null;
        request.onsuccess();
        if(!key)tx.oncomplete();
      });
      advance();
      return request;
    },
    get(key){
      const request={result:rows.get(key)};
      queueMicrotask(()=>{request.onsuccess?.();tx.oncomplete();});
      return request;
    },
    delete(key){rows.delete(key);}
  };
  const tx={objectStore:()=>store};
  const db={transaction:()=>tx};
  const prior=[globalThis.indexedDB,globalThis.IDBKeyRange];
  t.after(()=>{[globalThis.indexedDB,globalThis.IDBKeyRange]=prior;});
  globalThis.IDBKeyRange={bound:(low,high)=>({low,high})};
  globalThis.indexedDB={open(){const req={result:db};queueMicrotask(()=>req.onsuccess());return req;}};
  const list=await draftStorage.list("alice");
  assert.equal(seen.length,12);
  assert.equal(list.length,12);
  assert.equal(list[0].name,"Look 11");
  assert.ok(list.every(row=>row.owner==="alice" && !row.project));
  assert.equal((await draftStorage.get(list[0].key)).project.objects.photo.src,payload);
  const stale=list[0];
  rows.get(stale.key).revision++;
  assert.equal(await draftStorage.discardSnapshot(stale),false);
  assert.ok(rows.has(stale.key));
  const current={...stale,revision:stale.revision+1};
  assert.equal(await draftStorage.discardSnapshot({...current,owner:"bob"}),false);
  assert.equal(await draftStorage.discardSnapshot(current),true);
  assert.equal(rows.has(stale.key),false);
  db.onclose();
});

test("a slow database queues just the latest draft per document during a burst",async()=>{
  let resume;
  const writes=[];
  const writer=createDraftWriter({owner:"a",instance:"tab",storage:{
    async put(row){
      writes.push(row.revision);
      if(row.revision===1)await new Promise(resolve=>{resume=resolve;});
    }
  }});
  writer.capture(state(1));
  await Promise.resolve();
  const pending=new Set();
  for(let i=2;i<=300;i++)pending.add(writer.capture(state(i)));
  assert.equal(pending.size,1);
  writer.capture(state(301,"another"));
  resume();
  await writer.settled();
  assert.deepEqual(writes,[1,300,301]);
});
