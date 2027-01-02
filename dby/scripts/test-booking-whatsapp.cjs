const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const { window } = new JSDOM("<form></form>", {pretendToBeVisual:true});
Object.assign(global, {window, document:window.document, IS_REACT_ACT_ENVIRONMENT:true});
const React = require("react");
const {createRoot} = require("react-dom/client");
const {build} = require("esbuild");

test("WhatsApp setup is optional, saves independently and resets consent on replacement", async t => {
  const bundle = await build({
    entryPoints:[require("path").join(__dirname,"../src/components/BookingWhatsApp.jsx")],
    jsx:"automatic", platform:"node", packages:"external", bundle:true, write:false,
    plugins:[{name:"contact",setup(b){
      b.onResolve({filter:/axios|AuthContext/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export default fixture.api; export const useAuth = () => fixture"}));
    }}],
  });
  const requests=[];
  const fixture = {
    user:{id:"me",whatsapp_number:"+9779812345678",whatsapp_contact_enabled:true},
    setUser(update){ fixture.user=update(fixture.user); },
    api:{
      async get(url){ assert.equal(url,"/users/me/registration-phone"); return {data:{phone:"+971501234567"}}; },
      async put(url,body){ requests.push({url,body}); return {data:{data:{id:"me",...body}}}; },
    },
  };
  const m={exports:{}};
  new Function("require","module","exports","fixture",bundle.outputFiles[0].text)(require,m,m.exports,fixture);
  const form=document.querySelector("form");
  let submits=0;
  form.onsubmit=e=>{e.preventDefault();submits++;};
  const root=createRoot(form);
  t.after(()=>React.act(async()=>root.unmount()));
  await React.act(async()=>root.render(React.createElement(m.exports.default)));
  const click=selector=>React.act(async()=>form.querySelector(selector).click());
  assert.equal(requests.length,0);
  await click("button");
  const consent=form.querySelector("input[type=checkbox]");
  assert.equal(consent.checked,true);
  await click("fieldset button");
  assert.equal(consent.checked,false);
  assert.equal(requests.length,0);
  await click("input[type=checkbox]");
  await click("fieldset > button");
  assert.deepEqual(requests,[{url:"/users/profile",body:{whatsapp_number:"+971501234567",whatsapp_contact_enabled:true}}]);
  assert.equal(submits,0);
  assert.equal(fixture.user.whatsapp_number,"+971501234567");
});

test("contact card gates requests, handles both roles and ignores stale responses", async t => {
  const bundle = await build({
    entryPoints:[require("path").join(__dirname,"../src/components/BookingContactCard.jsx")],
    jsx:"automatic", platform:"node", packages:"external", bundle:true, write:false,
    plugins:[{name:"card",setup(b){
      b.onResolve({filter:/axios/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export default api"}));
    }}],
  });
  const calls=[];
  const api={get:(path,{signal})=>new Promise(resolve=>calls.push({path,signal,resolve}))};
  const m={exports:{}};
  new Function("require","module","exports","api",bundle.outputFiles[0].text)(require,m,m.exports,api);
  const form=document.querySelector("form");
  const root=createRoot(form);
  t.after(()=>React.act(async()=>root.unmount()));
  function render(status,role="creator",id="abcdef12",extra={}) {
    const booking={status,id,creator_id:"c",designer_id:"d"};
    return React.act(async()=>root.render(React.createElement(m.exports.default,{
      booking,role,userId:role==="creator"?"c":"d",routeId:id,name:"Partner",avatar:"/avatar.jpg",...extra,
    })));
  }
  const resolve=(index,data)=>React.act(async()=>calls[index].resolve({data:{data}}));
  const contact={available:true,participant:{role:"designer",display_name:"Alice"},message_url:"https://wa.me/9779812345678?text=Hi"};
  for(const status of ["funded","pending","awaiting_payment","cancelled","cancellation_pending","refunded"]) {
    await render(status);
    await render(status,"designer");
  }
  await render("progress","creator","abcdef12",{userId:"other"});
  await render("progress","designer","abcdef12",{routeId:"wrong"});
  assert.equal(calls.length,0);
  await render("progress");
  assert.equal(calls[0].path,"/p2p-bookings/abcdef12/whatsapp-contact");
  const video = "https://wa.me/9779812345678?text=Video%20call%3F";
  await resolve(0,{...contact,video_call_url:video});
  assert.match(form.textContent,/Chat with Designer/);
  assert.match(form.textContent,/#ABCDEF12/);
  assert.equal(form.querySelector("img").getAttribute("src"),"/avatar.jpg");
  assert.equal(form.querySelectorAll("a").length,2);
  assert.deepEqual([...form.querySelectorAll("a")].map(a=>a.href),[contact.message_url,video]);
  assert.match(form.querySelector("details").textContent,/Video call\?/);
  await render("progress","designer");
  assert.equal(form.querySelector("a"),null);
  await resolve(1,{...contact,video_call_url:"https://wa.me/971501234567",participant:{role:"creator",display_name:"John"}});
  assert.equal(form.querySelectorAll("a")[1].href,contact.message_url);
  assert.match(form.textContent,/Chat with Creator/);
  await render("completed","creator","second");
  await render("progress","creator","third");
  assert.equal(calls[2].signal.aborted,true);
  await resolve(2,contact);
  await resolve(3,{available:false});
  assert.match(form.textContent,/unavailable/);
  assert.equal(form.querySelector("a"),null);
  await React.act(async()=>form.querySelector("button").click());
  await resolve(4,{...contact,message_url:"https://wa.me.example.org/9779812345678"});
  assert.equal(form.querySelector("a"),null);
  await render("cancelled");
  assert.equal(form.textContent,"");
});

test("notices route to the correct workspace, dismiss per user and never store contact data", async t => {
  const bundle = await build({
    entryPoints:[require("path").join(__dirname,"../src/components/BookingContactNotice.jsx")],
    jsx:"automatic", platform:"node", packages:"external", bundle:true, write:false,
    plugins:[{name:"notice",setup(b){
      b.onResolve({filter:/axios/},args=>({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export default api"}));
    }}],
  });
  const id="abcdef12-1111-4111-8111-123456789abc";
  const api={get:async path=>{assert.equal(path,"/p2p-bookings/contact-notices");return {data:{data:[id]}};}};
  const saved=new Map();
  const storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  const m={exports:{}};
  new Function("require","module","exports","api","localStorage",bundle.outputFiles[0].text)(require,m,m.exports,api,storage);
  const form=document.querySelector("form");
  const root=createRoot(form);
  const {MemoryRouter}=require("react-router-dom");
  t.after(()=>React.act(async()=>root.unmount()));
  for (const role of ["creator","designer"]) {
    await React.act(async()=>root.render(React.createElement(MemoryRouter,{key:role},
      React.createElement(m.exports.default,{role,userId:role}))));
    assert.equal(form.querySelector("a").getAttribute("href"),"/"+role+"/bookings/"+id);
    await React.act(async()=>form.querySelector("button").click());
    assert.equal(form.textContent,"");
    assert.equal(saved.get("dby:booking-notices:"+role),JSON.stringify([id]));
  }
});
