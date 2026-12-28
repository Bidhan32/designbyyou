import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {comparisonKey,createComparisonStorage} from "../src/pages/sketches/editor/comparisonStorage.js";

function fixture(){
  const rows=new Map();
  const store=createComparisonStorage({
    put:row=>rows.set(row.key,row),
    get:key=>rows.get(key),
    remove:key=>rows.delete(key),
  },blob=>blob.text());
  return {rows,store};
}
const user={id:17,role:"creator"};
const key=comparisonKey(user,24);
const png=new Blob(["sample"],{type:"image/png"});
const snapshot={width:320,height:480,background:"#123456",image:{toBlob:fn=>fn(png)}};

test("a saved comparison is scoped to one role, account and project",async()=>{
  const {store,rows}=fixture();
  for(const invalid of [comparisonKey(null,24),comparisonKey(user,null),comparisonKey({role:"guest",id:17},24)]){
    assert.equal(invalid,null);
    await store.save(invalid,snapshot);
  }
  assert.equal(rows.size,0);
  await store.save(key,snapshot);
  assert.deepEqual(await store.load(comparisonKey(user,"24")),{...snapshot,image:"sample"});
  assert.equal(await store.load(comparisonKey({...user,id:18},24)),null);
  assert.equal(await store.load(comparisonKey({...user,role:"designer"},24)),null);
  assert.equal(await store.load(comparisonKey(user,25)),null);
  await store.clear(key);
  assert.equal(await store.load(key),null);
});

test("clear waits for pending compression and failed writes do not block retries",async()=>{
  const {store}=fixture();
  let finish;
  const saving=store.save(key,{...snapshot,image:{toBlob:fn=>{finish=fn;}}});
  const clearing=store.clear(key);
  await Promise.resolve();
  finish(png);
  await Promise.all([saving,clearing]);
  assert.equal(await store.load(key),null);
  await assert.rejects(store.save(key,{...snapshot,image:{toBlob:fn=>fn(null)}}));
  await store.save(key,snapshot);
  assert.equal((await store.load(key)).image,"sample");
});

test("Fashion Editor source stays under Babel's automatic compact threshold",async()=>{
  const source=await readFile(new URL("../src/pages/sketches/editor/FashionEditor.jsx",import.meta.url),"utf8");
  assert.ok(source.replace(/\r?\n/g,"\r\n").length<500000);
});
