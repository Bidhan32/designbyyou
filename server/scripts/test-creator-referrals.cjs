"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { sandboxDatabase } = require("./support/sandbox-database.cjs");
const { isolatedServer } = require("./support/isolated-app.cjs");

test("referrals award both creators exactly once after both verifications, in either order", async () => {
  require("dotenv").config({quiet:true});
  const sandbox = await sandboxDatabase(), db = sandbox.pool;
  try {
    const referral = isolatedServer({db}).load("services/creatorReferrals.js");
    const sender=crypto.randomUUID(), first=crypto.randomUUID(), second=crypto.randomUUID();
    for (const id of [sender,first,second]) {
      await db.query("INSERT INTO users(id,role,full_name,email,password_hash,approval_status,is_email_verified) VALUES($1,'creator','Fixture',$2,'fixture','approved',$3)",[id,id+"@example.invalid",id===sender]);
      await db.query("INSERT INTO creator_profiles(user_id,xp_points) VALUES($1,0)",[id]);
      await db.query("INSERT INTO registration_identity_reviews(user_id,date_of_birth,city,country,phone,id_document) VALUES($1,'1990-01-01','Test','Test','+9779812345678',$2)",[id,Buffer.from('fixture')]);
    }
    const code = await referral.ensureCode(sender);
    assert.equal(await referral.ensureCode(sender),code);
    const client = await db.connect();
    try {
      await assert.rejects(referral.attachReferral(client,first,"bad"),/invalid/);
      await referral.attachReferral(client,first,code);
      await referral.attachReferral(client,second,code);
      await assert.rejects(referral.attachReferral(client,first,code), {code:"23505"});
      await assert.rejects(referral.attachReferral(client,sender,code),/unavailable/);
    } finally { client.release(); }
    await db.query("UPDATE users SET is_email_verified=true WHERE id=$1",[first]);
    assert.equal(await referral.processOne(first),false);
    await db.query("UPDATE registration_identity_reviews SET status='verified' WHERE user_id=$1",[first]);
    const outcomes=await Promise.all(Array.from({length:8},()=>referral.processOne(first)));
    assert.equal(outcomes.filter(Boolean).length,1);
    await db.query("UPDATE registration_identity_reviews SET status='verified' WHERE user_id=$1",[second]);
    assert.equal(await referral.processOne(second),false);
    await db.query("UPDATE users SET is_email_verified=true WHERE id=$1",[second]);
    await referral.reconcile();
    const {rows} = await db.query("SELECT user_id,xp_points FROM creator_profiles WHERE user_id=ANY($1::uuid[])",[[sender,first,second]]);
    const points=Object.fromEntries(rows.map(row=>[row.user_id,row.xp_points]));
    assert.equal(points[sender],20); assert.equal(points[first],5); assert.equal(points[second],5);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM creator_referrals WHERE status='rewarded'")).rows[0].n,2);
  } finally { await sandbox.dispose(); }
});
