const assert = require("node:assert/strict");
const test = require("node:test");
const { createAppServer } = require("./serve-app.cjs");

test("production shell gives each page its own nonce and serves real assets",async t=>{
  const server = createAppServer();
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  const get = path => fetch("http://127.0.0.1:"+server.address().port+path);
  const nonces = new Set();
  for (const url of ["/","/try/fashion-editor","/creator/bookings","/login"]) {
    const response = await get(url);
    assert.equal(response.status,200);
    const policy = response.headers.get("content-security-policy");
    const nonce = policy.match(/'nonce-([^']+)'/)[1];
    assert.ok(!nonces.has(nonce));
    nonces.add(nonce);
    assert.ok(!policy.includes("'unsafe-inline'"));
    assert.ok(policy.includes("frame-ancestors 'none'"));
    assert.equal(response.headers.get("cache-control"),"no-store");
    const html = await response.text();
    assert.ok(html.includes('nonce="'+nonce+'"'));
    assert.ok(html.includes(url==="/" ? "guest-login" : 'id="root"'));
    const script = html.match(/<script[^>]+src="([^"]+)"/)[1];
    const asset = await get(script);
    assert.match(asset.headers.get("content-type"),/javascript/);
    await asset.arrayBuffer();
  }
  assert.equal((await get("/assets/not-present.js")).status,404);
});

test("API client sends cookie credentials with CSRF header only to its own origin",async()=>{
  global.window={location:{origin:"https://dby.studio"}};
  global.localStorage={getItem:key=>key==="dby:csrf"?"session-proof":null};
  const result=await require("esbuild").build({entryPoints:[require.resolve("../src/api/axios.js")],
    bundle:true,write:false,platform:"node",format:"cjs",packages:"external",
    define:{"import.meta.env.VITE_API_URL":JSON.stringify("https://api.dby.studio/api/v1")}});
  const mod={};
  new Function("module","require",result.outputFiles[0].text)(mod,require);
  const api=mod.exports.default;
  let requests=0;
  api.defaults.adapter=async config=>{requests++;return {config,status:200,data:{}}};
  const {config}=await api.post("/auth/session/activity",{});
  assert.equal(config.withCredentials,true);
  assert.equal(config.headers.get("X-CSRF-Token"),"session-proof");
  assert.equal(config.headers.get("X-DBY-Request"),"web");
  assert.equal(config.headers.get("Authorization"),undefined);
  await assert.rejects(api.get("https://example.invalid/"),/Unexpected API destination/);
  assert.equal(requests,1);
});
