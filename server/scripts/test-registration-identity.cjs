const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const sharp = require('sharp');
const identity = require('../services/registrationIdentity');
const { isolatedServer } = require('./support/isolated-app.cjs');

process.env.IDENTITY_DOCUMENT_KEY = crypto.randomBytes(32).toString('hex');
process.env.OTP_SECRET = crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const base = { full_name:'Test User', email:'test@example.invalid', password:'password123', confirm_password:'password123', date_of_birth:'1990-02-28', city:'Kathmandu', country:'Nepal', phone:'+9779812345678', portfolio_url:'https://example.com/portfolio' };
function res() { return { statusCode:200, status(c) { this.statusCode=c; return this; }, json(v) { this.body=v; return this; }, sendStatus(c) { this.statusCode=c; return this; }, set(v) { this.headers=v; return this; }, type(v) { this.mime=v; return this; }, send(v) { this.body=v; return this; } }; }

test('registration validates both account types and designer portfolio', () => {
  assert.equal(identity.validateDetails(base,'creator'), null);
  assert.equal(identity.validateDetails(base,'designer'), null);
  assert.match(identity.validateDetails({...base,date_of_birth:'2023-02-30'},'creator'), /date of birth/);
  assert.match(identity.validateDetails({...base,phone:'123'},'creator'), /country code/);
  assert.equal(identity.validateDetails({...base,portfolio_url:''},'designer'), null);
  for (const role of ['creator','designer']) assert.equal(identity.validateDetails({},role),null);
  assert.match(identity.validateDetails({...base,portfolio_url:'javascript:alert(1)'},'designer'), /portfolio/);
});

test('documents are validated, encrypted and authenticated', async () => {
  const bytes = await sharp({create:{width:2,height:2,channels:3,background:'#ffffff'}}).png().toBuffer();
  const doc = await identity.validateDocument({buffer:bytes});
  const sealed = identity.encrypt(doc);
  assert.notDeepEqual(sealed, bytes);
  assert.deepEqual(identity.decrypt(sealed), doc);
  const changed = Buffer.from(sealed); changed[changed.length - 1] ^= 1;
  assert.throws(() => identity.decrypt(changed));
  await assert.rejects(identity.validateDocument({buffer:Buffer.from('not an image')}), /JPG/);
  await assert.rejects(identity.validateDocument(), /Upload an ID/);
  const key = process.env.IDENTITY_DOCUMENT_KEY; delete process.env.IDENTITY_DOCUMENT_KEY;
  assert.throws(() => identity.encrypt(doc), { code:'IDENTITY_NOT_CONFIGURED' });
  process.env.IDENTITY_DOCUMENT_KEY = key;
});

test('registration saves encrypted ID for creators and designers in the registration transaction', async () => {
  const image = await sharp({create:{width:2,height:2,channels:3,background:'#ffffff'}}).png().toBuffer();
  for (const [role, migrated] of [['creator',true],['designer',true],['designer',false]]) {
    const calls = [], id = crypto.randomUUID();
    const client = { async query(sql, values) { calls.push({sql,values}); if (sql.includes('INSERT INTO users')) return {rows:[{id, role}]}; if (migrated && sql.includes("pg_attribute")) return {rows:[{}]}; return {rows:[]}; }, release() {} };
    const db = { async query() { return {rows:[]}; }, async connect() { return client; } };
    const loaded = isolatedServer({db, stripe:{}, overrides:{'utils/sendMail.js':async () => {}}});
    const response = res();
    const contact = migrated ? {whatsapp_number:base.phone,whatsapp_contact_enabled:"true"} : {};
    await loaded.load('controllers/authController.js').register({body:{...base,role,...contact},files:{identityDocument:[{buffer:image}],...(role === 'designer' ? {certificate:[{buffer:image}]} : {})}}, response);
    assert.deepEqual(calls.find(c => c.sql.includes("INSERT INTO users")).values.slice(8),
      migrated ? [base.phone,true] : [null,false]);
    assert.equal(response.statusCode,201);
    const saved = calls.find(c => c.sql.includes('INSERT INTO public.registration_identity_reviews'));
    assert.ok(saved); assert.deepEqual(identity.decrypt(saved.values[5]).bytes,image);
    assert.equal(Boolean(saved.values[6]),role === 'designer');
    assert.equal(saved.values[7], migrated ? base.full_name : undefined);
    assert.equal(saved.sql.includes("registration_name"),migrated);
    assert.ok(calls.some(c => c.sql === 'COMMIT'));
    assert.ok(calls.some(c => c.sql.includes(role === 'creator' ? 'INSERT INTO creator_profiles' : 'INSERT INTO designer_profiles')));
  }
});

test('admin review only changes pending records and delivers decrypted files as attachments', async () => {
  const id = crypto.randomUUID(), admin = crypto.randomUUID();
  const original = Buffer.from('%PDF-example');
  const sealed = identity.encrypt({mime:'application/pdf',bytes:original});
  const calls=[];
  const db={async query(sql, values) { calls.push({sql,values}); if (sql.startsWith('SELECT id_document')) return {rows:[{document:sealed}]}; return {rowCount:1,rows:[{status:'verified'}]}; }};
  const controller=isolatedServer({db,stripe:{}}).load('controllers/registrationIdentityController.js');
  let response=res(); await controller.document({params:{id,kind:'identity'}},response);
  assert.deepEqual(response.body,original); assert.equal(response.mime,'application/pdf'); assert.match(response.headers['Content-Disposition'],/attachment/);
  response=res(); await controller.review({params:{id},body:{status:'verified'},user:{id:admin}},response);
  assert.equal(response.body.data.status,'verified'); assert.match(calls[1].sql,/status='pending'/); assert.equal(calls[1].values[2],admin);
  response=res(); await controller.review({params:{id},body:{status:'approved'},user:{id:admin}},response); assert.equal(response.statusCode,400);
});
test('registration accepts just the core fields for creators and designers in the registration transaction', async () => {
  for (const [role, migrated] of [['creator',true],['designer',true],['designer',false]]) {
    const calls = [], id = crypto.randomUUID();
    const client = { async query(sql, values) { calls.push({sql,values}); if (sql.includes('INSERT INTO users')) return {rows:[{id, role}]}; if (migrated && sql.includes("pg_attribute")) return {rows:[{}]}; return {rows:[]}; }, release() {} };
    const db = { async query() { return {rows:[]}; }, async connect() { return client; } };
    const loaded = isolatedServer({db, stripe:{}, overrides:{'utils/sendMail.js':async () => {}}});
    const response = res();
    await loaded.load('controllers/authController.js').register({body:{full_name:base.full_name,email:base.email,password:base.password,confirm_password:base.confirm_password,role}}, response);
    assert.equal(response.statusCode,201);
    const saved = calls.find(c => c.sql.includes('INSERT INTO public.registration_identity_reviews'));
    assert.ok(saved); assert.deepEqual(saved.values.slice(1,7),Array(6).fill(null));
    assert.match(saved.sql,/not_submitted/);
    assert.equal(saved.values[7], migrated ? base.full_name : undefined);
    assert.equal(saved.sql.includes("registration_name"),migrated);
    assert.ok(calls.some(c => c.sql === 'COMMIT'));
    assert.ok(calls.some(c => c.sql.includes(role === 'creator' ? 'INSERT INTO creator_profiles' : 'INSERT INTO designer_profiles')));
  }
});

test("WhatsApp sharing needs explicit consent and a valid number", () => {
  for (const role of ["creator","designer"]) {
    assert.equal(identity.validateDetails({whatsapp_number:base.phone,whatsapp_contact_enabled:"false"},role),null);
    for (const value of [undefined,"123", [base.phone]]) {
      assert.match(identity.validateDetails({phone:base.phone,whatsapp_number:value,whatsapp_contact_enabled:"true"},role),/WhatsApp/);
    }
    assert.match(identity.validateDetails({whatsapp_number:base.phone,whatsapp_contact_enabled:"yes"},role),/WhatsApp/);
  }
});

test("mobile reuse reads only the signed-in user's number", async () => {
  const id = crypto.randomUUID();
  const calls = [];
  const db = {async query(sql,params) { calls.push(params); return {rows:[{phone:base.phone,city:"private"}]}; }};
  const {getRegistrationPhone} = isolatedServer({db,stripe:{}}).load("controllers/userController.js");
  const response = res();
  await getRegistrationPhone({},response);
  assert.equal(response.statusCode,401);
  assert.equal(calls.length,0);
  const own = res();
  await getRegistrationPhone({user:{id},query:{id:crypto.randomUUID()}},own);
  assert.deepEqual(calls,[[id]]);
  assert.deepEqual(own.body,{phone:base.phone});
});

test("changing the number without a sharing flag revokes prior consent", async () => {
  const id = crypto.randomUUID();
  let update;
  const client = {
    async query(sql,params) {
      if (sql.includes("UPDATE users")) update = params;
      return {rows:[{id,role:"creator",whatsapp_number:base.phone,whatsapp_contact_enabled:true}]};
    },
    release() {},
  };
  const db = {connect:async()=>client};
  const controller = isolatedServer({db,stripe:{}}).load("controllers/userController.js");
  const reply = res();
  await controller.updateProfile({user:{id},body:{whatsapp_number:"+971501234567"}},reply);
  assert.equal(reply.statusCode,200);
  assert.deepEqual(update.slice(4),[true,"+971501234567",true,false,id]);
});
