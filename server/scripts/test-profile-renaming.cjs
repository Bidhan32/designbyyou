// Use local schema and temporary tables. No production accounts or persisted writes.
const assert = require("node:assert/strict");
const test = require("node:test");
const {randomUUID} = require("node:crypto");
const db = require("../config/db");
const creator = require("../controllers/userController");
const designer = require("../controllers/designerController");

test("creator and designer profile edits preserve other fields", async t=>{
  assert.ok(["localhost","127.0.0.1","::1"].includes(db.options.host));
  const conn = await db.connect();
  const originalConnect = db.connect;
  t.after(async()=>{
    db.connect=originalConnect;
    await conn.query("ROLLBACK");
    conn.release(true);
    await db.end();
  });
  await conn.query("BEGIN");
  for(const table of ["users","creator_profiles","designer_profiles"]) {
    await conn.query("CREATE TEMP TABLE "+table+" (LIKE public."+table+" INCLUDING ALL) ON COMMIT DROP");
  }
  const client={
    query(sql,args){
      const command={BEGIN:"SAVEPOINT edit",COMMIT:"RELEASE SAVEPOINT edit",ROLLBACK:"ROLLBACK TO SAVEPOINT edit"}[sql];
      return conn.query(command || sql,args);
    },
    release(){}
  };
  db.connect=async()=>client;
  const originalQuery=db.query;
  db.query=client.query;
  t.after(()=>{db.query=originalQuery});
  for(const role of ["creator","designer"]) {
    const id=randomUUID();
    await conn.query("INSERT INTO users(id,full_name,email,role,password_hash) VALUES ($1,'Before',$2,$3,'fixture')",[id,id+"@example.invalid",role]);
    if(role==="creator") await conn.query("INSERT INTO creator_profiles(user_id,company_name) VALUES ($1,'Studio')",[id]);
    else await conn.query("INSERT INTO designer_profiles(user_id,city,starting_rate,portfolio_url,address_line,country,bio) VALUES ($1,'City',250,'https://example.org','Street','Nepal','Bio')",[id]);
    const update=async(body,expected=200)=>{
      const res={status(code){this.code=code;return this},json(data){this.data=data}};
      await (role==="creator"?creator:designer).updateProfile({user:{id,role},body},res);
      assert.equal(res.code,expected,JSON.stringify(res.data));
      return res.data.data;
    };
    await update({full_name:"!?"},400);
    const result=await update({full_name:"  New    Name  "});
    assert.equal(result.full_name,"New Name");
    if(role==="creator"){
      assert.equal(result.company_name,"Studio");
      assert.equal((await update({company_name:"Updated"})).full_name,"New Name");
    }else{
      assert.equal(result.city,"City");
      assert.equal(Number(result.starting_rate),250);
      await update({starting_rate:"199"},400);
      assert.equal((await update({city:"Updated"})).full_name,"New Name");
    }
  }
});
