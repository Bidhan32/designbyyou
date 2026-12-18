"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");
const { isolatedServer } = require("./support/isolated-app.cjs");
require("dotenv").config({ path: require("node:path").join(__dirname, "../.env"), quiet: true });

test("preview reservations, retries, provider failures, and rolling limits", async (t) => {
  delete process.env.FASHION_PREVIEW_DAILY_BUDGET_CREDITS;
  process.env.FASHION_PREVIEW_USER_DAILY_LIMIT = "2";
  process.env.FASHION_PREVIEW_GLOBAL_DAILY_LIMIT = "3";
  const sandbox = await sandboxDatabase();
  t.after(() => sandbox.dispose());
  const { renderOnce } = isolatedServer({ db: sandbox.pool }).load("services/ai/fashionPreviewQuota.js");
  const user = randomUUID();
  let calls = 0;
  const generate = async () => ({ requestId: String(++calls) });
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const first = renderOnce(user, "one", async () => {
    started.resolve();
    await finish.promise;
    return generate();
  });
  await started.promise;
  try {
    assert.equal((await renderOnce(user, "one", generate)).status, 409);
    assert.equal((await renderOnce(user, "two", generate)).status, 409);
  } finally {
    finish.resolve();
  }
  assert.deepEqual(await first, await renderOnce(user, "one", generate));
  assert.equal(calls, 1);
  await assert.rejects(renderOnce(user, "two", async () => {
    calls++;
    throw new Error("unconfirmed dispatch");
  }), /unconfirmed dispatch/);
  assert.equal((await renderOnce(user, "two", generate)).status, 409);
  assert.equal((await renderOnce(user, "three", generate)).status, 429);
  const race = await Promise.all([1, 2, 3].map(() => renderOnce(randomUUID(), "one", generate)));
  assert.equal(race.filter(item => item.status === 429).length, 2);
  assert.equal(calls, 3);
  await sandbox.pool.query("UPDATE fashion_preview_attempts SET created_at=now()-interval '25 hours'");
  assert.ok((await renderOnce(user, "one", generate)).result);
  assert.equal(calls, 4);
});

test("creator previews use credits beyond four and share an optional rolling budget", async t => {
  delete process.env.FASHION_PREVIEW_GLOBAL_DAILY_LIMIT;
  delete process.env.FASHION_PREVIEW_DAILY_BUDGET_CREDITS;
  process.env.FASHION_PREVIEW_USER_DAILY_LIMIT = "4";
  const sandbox = await sandboxDatabase();
  t.after(() => sandbox.dispose());
  const db = sandbox.pool;
  const { renderOnce } = isolatedServer({db}).load("services/ai/fashionPreviewQuota.js");
  const owner = randomUUID(), other = randomUUID();
  for (const id of [owner,other]) {
    await db.query("INSERT INTO users(id,role,full_name,email,password_hash) VALUES($1,'creator','Creator',$2,'test')", [id,id+"@example.invalid"]);
  }
  const balance = async id => (await db.query("SELECT available FROM ai_image_balance($1,false)",[id])).rows[0].available;
  let calls = 0;
  const preview = async () => ({requestId:String(++calls)});
  assert.equal(await balance(owner),50);
  await assert.rejects(renderOnce(owner,"first",async()=>{
    assert.equal(await balance(owner),40);
    assert.equal((await renderOnce(owner,"parallel",preview)).code,"PREVIEW_PENDING");
    throw Object.assign(new Error("declined"),{code:"PREVIEW_REJECTED"});
  }),{code:"PREVIEW_REJECTED"});
  assert.equal(await balance(owner),50);
  const first = await renderOnce(owner,"first",preview);
  for(let i=2;i<=5;i++) assert.ok((await renderOnce(owner,String(i),preview)).result);
  assert.equal(await balance(owner),0);
  assert.deepEqual(await renderOnce(owner,"first",preview),first);
  await assert.rejects(renderOnce(owner,"six",preview),{code:"DB402"});
  assert.equal(calls,5);
  process.env.FASHION_PREVIEW_DAILY_BUDGET_CREDITS="50";
  assert.equal((await renderOnce(other,"blocked",preview)).code,"PREVIEW_BUDGET_EXHAUSTED");
  assert.equal(await balance(other),50);
  await db.query("UPDATE fashion_preview_attempts SET created_at=now()-interval '25 hours'");
  await assert.rejects(renderOnce(other,"unknown",async()=>{throw new Error("timeout");}),{code:"PREVIEW_UNCONFIRMED"});
  assert.equal(await balance(other),50);
  assert.equal((await renderOnce(other,"unknown",preview)).code,"PREVIEW_UNCONFIRMED");
  await db.query("INSERT INTO fashion_preview_attempts(user_id,fingerprint,created_at) VALUES($1,'crash',now()-interval '12 minutes')",[other]);
  assert.equal(await balance(other),40);
  assert.ok((await renderOnce(other,"fresh",preview)).result);
  assert.equal(await balance(other),40);
});
