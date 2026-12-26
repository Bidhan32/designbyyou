const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const {JSDOM}=require("jsdom");
const {build}=require("esbuild");

test("creator credit checkout rotates cancelled PayPal IDs, confirms the matching order and pages history",async t=>{
  const {window}=new JSDOM('<div id="root"></div>',{url:"https://dby.test/creator/wallet/credits",pretendToBeVisual:true});
  Object.assign(globalThis,{window,document:window.document,location:window.location,IS_REACT_ACT_ENVIRONMENT:true});
  const React=require("react");
  const {act,createElement:h}=React;
  const {MemoryRouter}=require("react-router-dom");
  const root=require("react-dom/client").createRoot(document.getElementById("root"));
  let buttons;
  const posts=[];
  window.paypal={Buttons:config=>{buttons=config;return {render:async()=>{},close(){}};}};
  globalThis.creditFixture={
    get:async(url,options)=>{
      if(url.endsWith("/config"))return {data:{enabled:true,clientId:"fixture"}};
      if(url.endsWith("/ai/credits"))return {data:{available:100}};
      const older=options.params.offset===12;
      return {data:{packs:{100:500},purchased:100,history:[{id:"item",credits:100,amount_cents:500,
        created_at:new Date().toISOString(),check_state:older?"expired":"review"}],hasMore:!older}};
    },
    post:async(url,body)=>{
      posts.push({url,body});
      return {data:{orderId:"ORDER"+posts.length,credits:100}};
    }
  };
  t.after(async()=>{await act(()=>root.unmount());window.close();});
  const out=await build({entryPoints:[path.resolve(__dirname,"../src/pages/Creator/CreditStore.jsx")],
    platform:"node",format:"cjs",bundle:true,packages:"external",write:false,jsx:"automatic",plugins:[{
      name:"fixture",setup(b){
        b.onResolve({filter:/api\/axios$/},()=>({path:"api",namespace:"mock"}));
        b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:"export default globalThis.creditFixture;"}));
      }
    }]});
  const mod={};
  new Function("module","require",out.outputFiles[0].text)(mod,require);
  await act(async()=>root.render(h(MemoryRouter,null,h(mod.exports.default))));
  assert.match(document.body.textContent,/Needs review/);
  await act(async()=>{await buttons.createOrder();buttons.onCancel();});
  assert.equal(posts[1].url,"/creators/credit-packs/"+posts[0].body.id+"/close");
  await act(async()=>{const orderID=await buttons.createOrder();await buttons.onApprove({orderID});});
  assert.notEqual(posts[0].body.id,posts[2].body.id);
  assert.equal(posts[3].url,"/creators/credit-packs/"+posts[2].body.id+"/confirm");
  assert.equal(posts[3].body.orderId,"ORDER3");
  await act(async()=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Next").click());
  assert.match(document.body.textContent,/Expired/);
  assert.equal(posts.length,4);
});
