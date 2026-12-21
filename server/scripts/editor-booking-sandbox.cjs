"use strict";
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const path = require("node:path");
const jwt = require("jsonwebtoken");
const { sandboxDatabase, sandboxToken } = require("./support/sandbox-database.cjs");
const { isolatedServer } = require("./support/isolated-app.cjs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });
let isolated, server, origin, created = 0;
const intents = new Map();
const stripe = { paymentIntents: {
  async create(options) { const pi = { ...options, id: `pi_mock_${++created}`, client_secret: "mock_secret", status: "requires_payment_method" }; intents.set(pi.id, pi); return pi; },
  async retrieve(id) { return intents.get(id); },
  async update(id, patch) {
    const pi=intents.get(id);
    assert.equal(pi.status,"requires_payment_method");
    pi.amount=patch.amount;
    Object.assign(pi.metadata,patch.metadata);
    return pi;
  },
  async cancel(id) { const pi = intents.get(id); pi.status = "canceled"; return pi; },
} };
const refunds = new Map();
stripe.refunds = {
  async create(options) { const refund = { ...options, id: `re_mock_${refunds.size + 1}`, amount: intents.get(options.payment_intent).amount, currency: 'usd', status: 'succeeded' }; refunds.set(refund.id, refund); return refund; },
  async retrieve(id) { return refunds.get(id); },
};
async function api(route, token, body, method = body === undefined ? "GET" : "POST") {
  const response = await fetch(origin + "/api/v1" + route, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
}
function expect(response, status) { assert.equal(response.status, status, JSON.stringify(response.body)); return response.body; }
async function fixture(role) {
  const id = crypto.randomUUID();
  await isolated.pool.query("INSERT INTO users(id,role,full_name,email,password_hash,is_email_verified,approval_status,token_version) VALUES($1,$2,'Booking Test',$3,'unused',true,'approved',0)", [id, role, `${id}@example.invalid`]);
  return { id, token: await sandboxToken(isolated.pool, id, process.env.JWT_SECRET) };
}
(async () => {
  try {
    isolated = await sandboxDatabase();
    const { app } = isolatedServer({ db: isolated.pool, stripe, overrides: { "utils/sendMail.js": async () => {} } }).load("index.js");
    server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    origin = `http://127.0.0.1:${server.address().port}`;
    const creator = await fixture("creator"), designer = await fixture("designer"), outsider = await fixture("creator");
    process.env.STRIPE_SECRET_KEY = "sk_test_booking_fixture";
    process.env.CREATOR_SUBSCRIPTION_BASIC_TEST_PRICE_ID = "price_basic_fixture";
    await isolated.pool.query("UPDATE users SET subscription_tier='monthly', subscription_status='active', stripe_subscription_price_id='price_basic_fixture', booking_reward_remainder=65000 WHERE id=$1",[creator.id]);
    const otherDesigner = await fixture("designer");
    await isolated.pool.query(`INSERT INTO registration_identity_reviews
      (user_id,registration_name,date_of_birth,city,country,phone,id_document,status)
      VALUES($1,'Booking Test','1990-01-01','Test','Test','+9779812345678',$2,'verified')`,
      [designer.id,Buffer.from("fixture")]);
    async function saveProfile(fields,status) {
      const form = new FormData();
      for (const [key,value] of Object.entries(fields)) form.append(key,value);
      const response = await fetch(origin + "/api/v1/designer/update-profile",{
        method:"PATCH",headers:{Authorization:"Bearer "+designer.token},body:form,
      });
      const json = await response.json();
      assert.equal(response.status,status,JSON.stringify(json));
      return json.data;
    }
    const studio = "नयाँ Studio";
    const renamed = await saveProfile({full_name:"  नयाँ   Studio  ",user_id:otherDesigner.id},200);
    assert.equal(renamed.full_name,studio);
    assert.equal(renamed.id,designer.id);
    for (const full_name of ["   ","X","!!!","a".repeat(121)]) await saveProfile({full_name},400);
    assert.equal((await saveProfile({bio:"New bio"},200)).full_name,studio);
    assert.equal(expect(await api("/auth/me",designer.token),200).data.full_name,studio);
    const review = await isolated.pool.query("SELECT registration_name,status FROM registration_identity_reviews WHERE user_id=$1",[designer.id]);
    assert.deepEqual(review.rows[0],{registration_name:"Booking Test",status:"verified"});
    const unverified = await fixture("designer");
    await isolated.pool.query("UPDATE users SET is_email_verified = false WHERE id = $1", [unverified.id]);
    const directory = expect(await api("/p2p-bookings/designers", creator.token), 200);
    assert.equal(directory.data.find(row=>row.id===designer.id).full_name,studio);
    assert.equal(directory.data.find(row=>row.id===otherDesigner.id).full_name,"Booking Test");
    console.log("PASS Designer public name persists after refresh and leaves identity review and other accounts unchanged");
    const expectedDesigners = [designer.id, otherDesigner.id].sort();
    assert.deepEqual(directory.data.map(row => row.id).sort(), expectedDesigners);
    const showcase = expect(await api("/creator-showcase/top-designers", creator.token), 200);
    assert.deepEqual(showcase.data.map(row => row.designer_id).sort(), expectedDesigners);
    console.log("PASS Top Designers and the booking directory include both verified designers and exclude the unverified designer");
    const project = { schemaVersion: 2, document: { name: "Private booking design", width: 1200, height: 1200 }, layers: [], objects: {}, bookingPreview: "data:image/png;base64,AAAA" };
    const savedResponse = expect(await api("/creators/editor-projects", creator.token, { title: project.document.name, project_data: project }), 201);
    const saved = savedResponse.data?.project || savedResponse.data || savedResponse.project;
    assert.ok(saved.id, JSON.stringify(savedResponse));
    const webp = await require("sharp")({ create: { width: 8, height: 8, channels: 3, background: "#abc" } }).webp().toBuffer();
    const reference = { tool: "Sketch to Image", images: [{ label: "Result", src: "data:image/webp;base64," + webp.toString("base64") }] };
    const { sanitizeReference } = require("../services/bookingToolReference");
    const annotated = await require("sharp")(webp).withMetadata().webp().toBuffer();
    const cleaned = await sanitizeReference({ ...reference, images: [
      { label: "Result", src: "data:image/webp;base64," + annotated.toString("base64") }
    ] });
    const cleanedBytes = Buffer.from(cleaned.images[0].src.split(",")[1], "base64");
    const cleanInfo = await require("sharp")(cleanedBytes).metadata();
    assert.ok(!cleanInfo.exif && !cleanInfo.icc && !cleanInfo.xmp);
    assert.equal(await sanitizeReference({ ...reference, images: [{ label: "Result", src: "https://example.invalid/image" }] }), false);
    assert.equal(await sanitizeReference({ ...reference, images: [...reference.images, ...reference.images] }), false);
    const uploaded = { ...reference.images[0], label: "Uploaded reference" };
    const body = { tool_reference: { ...reference, images: [...reference.images, uploaded] }, client_request_id: crypto.randomUUID(), receiver_id: designer.id, booking_type: "commission", editor_project_id: String(saved.id), editor_project_version: saved.version, brief_text: "Please create a prototype from this private design.", agreed_price: 100, deadline: new Date(Date.now() + 30 * 86400000).toISOString() };
    expect(await api("/p2p-bookings/create", outsider.token, body), 404);
    expect(await api("/p2p-bookings/create", creator.token, { ...body, editor_project_version: saved.version + 1 }), 409);
    assert.equal(created, 0);
    console.log("PASS Designer directory, project save, ownership and stale-version checks");
    const result = expect(await api("/p2p-bookings/create", creator.token, body), 201);
    const booking = result.booking;
    assert.equal(booking.design_id, null);
    assert.equal(created, 1);
    const retry = expect(await api("/p2p-bookings/create", creator.token, body), 200);
    expect(await api("/p2p-bookings/create", creator.token, { ...body, tool_reference: null }), 409);
    assert.equal(retry.booking.id, booking.id); assert.equal(created, 1);
    expect(await api("/p2p-bookings/create", creator.token, { ...body, editor_project_version: saved.version + 1 }), 409);
    console.log("PASS Booking creation attaches design atomically and retries do not duplicate payment");
    const endpoint = `/p2p-bookings/${booking.id}/design-snapshot`;
    expect(await api(endpoint, outsider.token), 404);
    expect(await api(endpoint, designer.token), 404);
    {
      const snapshot = expect(await api(endpoint, creator.token), 200).data;
      assert.deepEqual(snapshot.snapshot_data, project);
      const [savedReference] = snapshot.tool_references;
      assert.equal(savedReference.tool, reference.tool);
      assert.equal(savedReference.images[0].label, "Result");
      assert.equal(savedReference.images[1].label, "Uploaded reference");
      const preview = await require("sharp")(Buffer.from(savedReference.images[0].src.split(",")[1], "base64")).metadata();
      assert.equal(preview.width, 8);
      assert.equal(preview.format, "webp");
    }
    await isolated.pool.query("UPDATE editor_projects SET project_data = jsonb_set(project_data,'{document,name}','\"Changed\"'), version=version+1 WHERE id=$1", [saved.id]);
    assert.equal(expect(await api(endpoint, creator.token), 200).data.design_title, project.document.name);
    console.log("PASS Only the creator can read the unpaid design and later edits leave it intact");
    const saveKey = crypto.randomUUID();
    const saveBody = { title: "Autosaved design", project_data: project, client_save_id: saveKey };
    const concurrent = await Promise.all([api("/creators/editor-projects", creator.token, saveBody), api("/creators/editor-projects", creator.token, saveBody)]);
    assert.deepEqual(concurrent.map(r => r.status).sort(), [200, 201]);
    const cloud = concurrent[0].body.data;
    assert.equal(cloud.id, concurrent[1].body.data.id);
    const updated = expect(await api(`/creators/editor-projects/${cloud.id}`, creator.token, { title: "Updated design", project_data: project, expected_version: cloud.version }, "PUT"), 200).data;
    assert.equal(updated.version, cloud.version + 1);
    assert.equal(expect(await api("/creators/editor-projects", creator.token, saveBody), 200).data.id, cloud.id);
    expect(await api(`/creators/editor-projects/${cloud.id}`, creator.token, { project_data: project, expected_version: cloud.version }, "PUT"), 409);
    const listing = expect(await api("/creators/editor-projects", creator.token), 200).data;
    assert.ok(listing.some(row => row.id === cloud.id && row.title === "Updated design"));
    assert.equal(expect(await api("/creators/editor-projects", outsider.token), 200).data.length, 0);
    assert.equal(expect(await api(`/creators/editor-projects/${cloud.id}`, creator.token), 200).data.title, "Updated design");
    console.log("PASS Concurrent autosave creation, version-safe updates, private project listing and reopening");
    expect(await api("/p2p-bookings/verify-escrow", creator.token, { bookingId: booking.id }), 400);
    expect(await api(`/p2p-bookings/${booking.id}/check-payment`, creator.token, {expected_total_cents:10000,checkout_version:booking.stripe_payment_intent_id}), 200);
    const pi = intents.get(booking.stripe_payment_intent_id); pi.status = "succeeded"; pi.amount_received = pi.amount;
    assert.equal(result.payment.totalCharged, 100);
    assert.equal(pi.amount, 10000);
    expect(await api("/p2p-bookings/verify-escrow", outsider.token, { bookingId: booking.id }), 403);
    expect(await api("/p2p-bookings/verify-escrow", creator.token, { bookingId: booking.id }), 200);
    expect(await api("/p2p-bookings/verify-escrow", creator.token, { bookingId: booking.id }), 200);
    assert.equal((await isolated.pool.query("SELECT escrow_locked FROM bookings WHERE id=$1", [booking.id])).rows[0].escrow_locked, true);
    console.log("PASS Payment verification rejects unpaid/outsider requests and safely reconciles successful payments");

    const transition = async (action, user, data = {}) => expect(await api(`/p2p-bookings/${booking.id}/${action}`, user.token, data), 200);
    const state = async () => (await isolated.pool.query("SELECT * FROM bookings WHERE id=$1", [booking.id])).rows[0];
    await isolated.pool.query("INSERT INTO designer_profiles(user_id,portfolio_url,tier,total_completed_bookings,commission_rate) VALUES($1,'https://example.invalid/portfolio','bronze',0,10) ON CONFLICT(user_id) DO NOTHING", [designer.id]);
    expect(await api(`/p2p-bookings/${booking.id}/release`, creator.token, {}), 400);
    const tryOnRoute = `/p2p-bookings/${booking.id}/try-on-reference`;
    const update = { reference: { ...reference, tool: "Virtual Try-On" } };
    expect(await api(tryOnRoute, outsider.token, update, "PUT"), 404);
    expect(await api(tryOnRoute, designer.token, update, "PUT"), 403);
    expect(await api(tryOnRoute, creator.token, update, "PUT"), 204);
    expect(await api(tryOnRoute, creator.token, update, "PUT"), 204);
    assert.equal(expect(await api(endpoint, designer.token), 200).data.tool_references.length, 2);
    assert.equal(created, 1);
    console.log("PASS Private tool references, retry consistency and same-booking try-on updates");
    await transition('accept', designer);
    assert.equal((await state()).status, 'progress');
    expect(await api(`/p2p-bookings/${booking.id}/submit-final`, designer.token, { file_url: 'https://example.invalid/final.png' }), 400);
    await transition('submit-prototype', designer, { file_url: 'https://example.invalid/prototype.png', message: 'First prototype' });
    assert.equal((await state()).status, 'review_prototype');
    expect(await api(`/p2p-bookings/${booking.id}/approve-prototype`, outsider.token, {}), 403);
    await transition('request-revision', creator, { notes: 'Please adjust the collar.' });
    assert.equal((await state()).status, 'progress');
    await transition('submit-prototype', designer, { file_url: 'https://example.invalid/prototype-v2.png' });
    await transition('approve-prototype', creator);
    assert.equal((await state()).status, 'final_production');
    await transition('submit-final', designer, { file_url: 'https://example.invalid/final.png' });
    assert.equal((await state()).status, 'review_final');
    await transition('request-revision', creator, { notes: 'Please adjust the final hem.' });
    assert.equal((await state()).status, 'final_production');
    await transition('submit-final', designer, { file_url: 'https://example.invalid/final-v2.png' });
    expect(await api(`/p2p-bookings/${booking.id}/request-revision`, creator.token, { notes: "Third request." }),409);
    const releases = await Promise.all([transition('release', creator), transition('release', creator)]);
    assert.equal(releases.filter(row => row.idempotent === false).length, 1);
    assert.equal((await state()).status, 'completed');
    assert.equal((await state()).escrow_locked, false);
    const wallet = (await isolated.pool.query("SELECT * FROM designer_wallets WHERE user_id=$1", [designer.id])).rows[0];
    assert.equal(Number(wallet.available_balance), 10);
    assert.equal(Number(wallet.pending_escrow_balance), 0);
    assert.equal(Number((await isolated.pool.query("SELECT count(*) FROM transactions WHERE reference_id=$1 AND transaction_type='escrow_release'", [booking.id])).rows[0].count), 1);
    console.log('PASS Acceptance, prototype and final revisions, ownership, stage ordering and concurrent completion credit earnings once');
    // The creator has completed one $100 booking above. A second brings eligible spend to exactly $200.
    await isolated.pool.query(
      "INSERT INTO bookings(creator_id,designer_id,brief_text,agreed_price,deadline,status) VALUES($1,$2,'Earlier completed commission',100,now(),'completed')",
      [creator.id, designer.id],
    );
    const unpaid = expect(await api('/p2p-bookings/create', creator.token, { ...body, client_request_id: crypto.randomUUID(), editor_project_id: undefined, editor_project_version: undefined }), 201).booking;
    const resumed = expect(await api(`/p2p-bookings/${unpaid.id}/payment`, creator.token), 200);
    assert.equal(unpaid.membership_terms.discount_percent, 1);
    assert.equal(resumed.payment.totalCharged, 99);
    assert.equal(intents.get(unpaid.stripe_payment_intent_id).amount, 9900);
    assert.equal(resumed.booking.id, unpaid.id);
    assert.equal(resumed.clientSecret, 'mock_secret');
    expect(await api(`/p2p-bookings/${unpaid.id}/payment`, outsider.token), 404);
    expect(await api(`/p2p-bookings/${unpaid.id}/payment`, designer.token), 403);
    expect(await api(`/p2p-bookings/${unpaid.id}/cancel`, creator.token, { reason: 'Changed requirements' }), 200);
    assert.equal((await isolated.pool.query('SELECT status FROM bookings WHERE id=$1', [unpaid.id])).rows[0].status, 'cancelled');
    assert.equal(intents.get(unpaid.stripe_payment_intent_id).status, 'canceled');
    console.log('PASS Unpaid cancellation cancels the original payment intent');

    expect(await api(`/p2p-bookings/${unpaid.id}/payment`, creator.token), 409);
    assert.equal(Number((await state()).creator_reward_points), 1);
    assert.equal((await isolated.pool.query("SELECT booking_reward_remainder FROM users WHERE id=$1",[creator.id])).rows[0].booking_reward_remainder,15000);
    const paid = expect(await api('/p2p-bookings/create', creator.token, { ...body, client_request_id: crypto.randomUUID(), editor_project_id: undefined, editor_project_version: undefined }), 201).booking;
    const paidIntent = intents.get(paid.stripe_payment_intent_id); paidIntent.status = 'succeeded'; paidIntent.amount_received = paidIntent.amount;
    expect(await api('/p2p-bookings/verify-escrow', creator.token, { bookingId: paid.id }), 200);
    expect(await api(`/p2p-bookings/${paid.id}/reject`, designer.token, { reason: 'Unavailable for this project' }), 200);
    expect(await api(`/p2p-bookings/${paid.id}/cancel`, creator.token, { reason: 'Already rejected' }), 200);
    assert.equal(refunds.size, 1);
    const cancelled = (await isolated.pool.query('SELECT * FROM bookings WHERE id=$1', [paid.id])).rows[0];
    assert.equal(cancelled.status, 'cancelled'); assert.equal(cancelled.escrow_locked, false);
    const finalWallet = (await isolated.pool.query('SELECT * FROM designer_wallets WHERE user_id=$1', [designer.id])).rows[0];
    assert.equal(Number(finalWallet.pending_escrow_balance), 0);
    assert.equal(Number(finalWallet.available_balance), 10);
    console.log('PASS Private payment resume, cancelled-payment rejection, creator rewards and funded rejection/refund without duplicate refund or earnings');
    const designId = crypto.randomUUID();
    await isolated.pool.query(
      "INSERT INTO designs(id, owner_id, sku, slug, canvas_state, is_public, is_published) VALUES ($1,$2,'sample-shirt','sample-shirt','{}',true,true)",
      [designId, otherDesigner.id],
    );
    const designBooking = { client_request_id: crypto.randomUUID(), booking_type: "marketplace", design_id: designId, brief_text: body.brief_text, agreed_price: 100, deadline: body.deadline };
    // An upgrade affects the next quote, never a previously issued one.
    await isolated.pool.query("UPDATE users SET subscription_tier='free', subscription_status='free' WHERE id=$1",[creator.id]);
    const freeQuote = expect(await api("/p2p-bookings/create", creator.token, { ...designBooking, client_request_id: crypto.randomUUID(), receiver_id: otherDesigner.id }),201);
    assert.equal(freeQuote.payment.totalCharged,100);
    assert.equal(freeQuote.booking.membership_terms.alterations,1);
    expect(await api(`/p2p-bookings/${freeQuote.booking.id}/cancel`,creator.token,{reason:"Changed requirements"}),200);
    process.env.CREATOR_SUBSCRIPTION_PRO_TEST_PRICE_ID="price_pro_fixture";
    await isolated.pool.query("UPDATE users SET subscription_tier='monthly', subscription_status='active',stripe_subscription_price_id='price_pro_fixture' WHERE id=$1",[creator.id]);
    const booked = expect(await api("/p2p-bookings/create", creator.token, { ...designBooking, receiver_id: otherDesigner.id }), 201).booking;
    const checkout = expect(await api(`/p2p-bookings/${booked.id}/payment`, creator.token), 200);
    assert.equal(checkout.payment.totalCharged,98);
    assert.equal(booked.membership_terms.alterations,3);
    assert.equal(checkout.booking.designer_id, otherDesigner.id);
    assert.equal(booked.design_id, designId);
    assert.equal(expect(await api("/p2p-bookings/create", creator.token, { ...designBooking, client_request_id: crypto.randomUUID(), receiver_id: designer.id }), 409).code, "DESIGN_UNAVAILABLE");
    console.log("PASS Showcase checkout preserves the design and its owner and rejects a different designer");
    const start = new Date(Date.now()+5*86400000);
    start.setUTCHours(10,0,0,0);
    await isolated.pool.query("INSERT INTO designer_hours VALUES($1,'UTC','{1,2,3,4,5,6,7}','09:00','15:00','{}')",[otherDesigner.id]);
    const changePath="/p2p-bookings/"+booked.id+"/appointment";
    const resumePath="/p2p-bookings/"+booked.id+"/payment";
    const oldIntent=intents.get(booked.stripe_payment_intent_id);
    const nextMonth=new Date();
    nextMonth.setUTCDate(12);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);
    nextMonth.setUTCHours(10,0,0,0);
    const deadline=new Date(+nextMonth+86400000);
    const first=new Date(Date.UTC(nextMonth.getUTCFullYear(),nextMonth.getUTCMonth(),-1)).toISOString().slice(0,10);
    const calendar=expect(await api("/p2p-bookings/designers/"+otherDesigner.id+"/appointments?first="+first,creator.token),200);
    assert.ok(calendar.slots.some(s=>s.start===nextMonth.toISOString()&&s.available));
    let previous_slot=null, checkout_version=oldIntent.id;
    const edit=async data=>{
      const result=expect(await api(changePath,creator.token,{draft_only:true,previous_slot,checkout_version,...data}),200);
      previous_slot=data.scheduled_at;
      checkout_version=result.payment.checkoutVersion;
      return result;
    };
    const change={scheduled_at:nextMonth, ...(+deadline > +new Date(booked.deadline) ? {extend_deadline:deadline} : {})};
    const appointment=await edit(change);
    assert.equal(appointment.payment.totalCharged,103);
    assert.equal(oldIntent.status,"canceled");
    const current=intents.get(checkout_version);
    assert.equal(current.amount,10300);
    assert.equal(current.metadata.connection_fee_cents,"500");
    assert.equal(appointment.clientSecret,current.client_secret);
    await edit({scheduled_at:new Date(+nextMonth+1800000)});
    assert.equal(current.status,"canceled");
    expect(await api(changePath,creator.token,{scheduled_at:null,draft_only:true,checkout_version:current.id,previous_slot:nextMonth}),409);
    expect(await api("/p2p-bookings/"+booked.id+"/check-payment",creator.token,{expected_total_cents:10300,checkout_version:current.id}),409);
    assert.equal(expect(await api(resumePath,creator.token),200).payment.connectionFee,5);
    expect(await api("/p2p-bookings/"+booked.id+"/check-payment",creator.token,{expected_total_cents:9800,checkout_version}),409);
    expect(await api("/p2p-bookings/"+booked.id+"/check-payment",creator.token,{expected_total_cents:10300,checkout_version}),200);
    const projectQuote=await edit({scheduled_at:null});
    assert.equal(projectQuote.payment.totalCharged,98);
    const projectIntent=intents.get(checkout_version);
    assert.equal(projectIntent.amount,9800);
    assert.equal(projectIntent.metadata.connection_fee_cents,"0");
    assert.equal(projectIntent.metadata.total_charge_cents,"9800");
    assert.equal(expect(await api(resumePath,creator.token),200).payment.totalCharged,98);
    await isolated.pool.query("UPDATE bookings SET membership_terms=jsonb_set(membership_terms,'{fee_cents}','500') WHERE id=$1",[booked.id]);
    await stripe.paymentIntents.update(projectIntent.id,{amount:10300,metadata:{connection_fee_cents:"500",total_charge_cents:"10300"}});
    assert.equal(expect(await api(resumePath,creator.token),200).refreshProjectFee,true);
    assert.equal((await edit({scheduled_at:null,refresh_only:true})).payment.totalCharged,98);
    assert.equal(intents.get(checkout_version).amount,9800);
    console.log("PASS next-month availability, schedule switching, stale checkout and legacy Project Only repricing");
    const players = [await fixture("creator"), await fixture("creator")];
    const drafts = [];
    for (const player of players) {
      const draft = expect(await api("/p2p-bookings/create", player.token, {
        ...designBooking, client_request_id: crypto.randomUUID(), receiver_id:otherDesigner.id, scheduled_at:start,
      }),201).booking;
      drafts.push(draft);
      expect(await api(`/p2p-bookings/${draft.id}/check-payment`,player.token,{checkout_version:draft.stripe_payment_intent_id,expected_total_cents:intents.get(draft.stripe_payment_intent_id).amount}),200);
      const intent = intents.get(draft.stripe_payment_intent_id);
      Object.assign(intent,{status:"succeeded",amount_received:intent.amount});
    }
    const ids = drafts.map(d=>d.id);
    const mailCount = async () => (await isolated.pool.query("SELECT * FROM booking_emails WHERE booking_id=ANY($1::uuid[])",[ids])).rowCount;
    assert.equal(await mailCount(),0);
    await Promise.all(players.map(async (player,i) => {
      expect(await api("/p2p-bookings/verify-escrow",player.token,{bookingId:ids[i]}),200);
    }));
    const {rows:paidSlots} = await isolated.pool.query("SELECT * FROM bookings WHERE id=ANY($1::uuid[]) AND escrow_locked",[ids]);
    assert.equal(paidSlots.length,2);
    assert.equal(paidSlots.filter(b=>b.scheduled_at && b.request_sent_at).length,1);
    assert.equal(await mailCount(),2);
    const conflict = paidSlots.find(b=>b.needs_appointment);
    assert.ok(conflict && !conflict.request_sent_at && !conflict.scheduled_at);
    const owner = players.find(p=>p.id===conflict.creator_id);
    const updateSlot = `/p2p-bookings/${conflict.id}/appointment`;
    expect(await api(updateSlot,owner.token,{scheduled_at:start}),409);
    expect(await api(updateSlot,owner.token,{scheduled_at:new Date(+start+3600000)}),200);
    assert.equal(await mailCount(),4);
    expect(await api(updateSlot,owner.token,{scheduled_at:null}),409);
    await isolated.pool.query("UPDATE bookings SET created_at=now()-interval '25 hours' WHERE id=$1",[booked.id]);
    expect(await api(`/p2p-bookings/${booked.id}/check-payment`,creator.token,{checkout_version,expected_total_cents:9800}),409);
    console.log("PASS Private drafts, concurrent slot assignment, recovery without repaying and expired checkout");
    // A busy configuration endpoint must not consume another user's quota
    // or prevent the same user from verifying a completed payment.
    for (let i=0; i<20; i++) expect(await api("/p2p-bookings/paypal/config",outsider.token),200);
    expect(await api("/p2p-bookings/paypal/config",outsider.token),429);
    expect(await api("/p2p-bookings/paypal/config",creator.token),200);
    const checkPath = "/p2p-bookings/"+booked.id+"/check-payment";
    for (let i=0; i<15; i++) expect(await api(checkPath,outsider.token,{}),404);
    expect(await api(checkPath,outsider.token,{}),429);
    expect(await api(checkPath,creator.token,{expected_total_cents:9800,checkout_version}),409);
    expect(await api("/p2p-bookings/verify-escrow",outsider.token,{}),400);
    console.log("PASS payment rate limits isolate users and verification routes");
    console.log("Editor booking sandbox: PASSED (real HTTP and disposable PostgreSQL; Stripe mocked, no charges).");
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (isolated) { await isolated.dispose(); console.log(`Removed isolated database: ${isolated.name}`); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
