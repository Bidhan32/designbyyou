const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const fs=require("node:fs");
const asset=name=>fs.readFileSync(require.resolve("../public/"+name),"utf8");

function setup(t,replies) {
  const {window:w}=new JSDOM(asset("home.html"),{url:"https://dby.studio",runScripts:"outside-only"});
  t.after(()=>w.close());
  const doc=w.document;
  const paths=[];
  w.matchMedia=()=>({matches:true,addEventListener(){}});
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.URL.createObjectURL=()=>"blob:test";
  w.setTimeout=fn=>queueMicrotask(fn);
  w.fetch=async(url,options)=>{
    paths.push(url.split("/").pop());
    assert.equal(options.credentials,"include");
    assert.equal(options.headers["X-DBY-Request"],"web");
    const result=replies.shift();
    if(result==="offline") throw Error();
    return new Response(result===200?"image":result==="session"?JSON.stringify({existing:false}):null,
      {status:result==="session"?200:result,headers:{"Content-Type":"image/webp","Content-Disposition":'inline; filename="guest-12345678-abcd-4123-8abc-123456789012.webp"'}});
  };
  w.eval(asset("guest-image.js")+"\n"+asset("home.js"));
  const field=doc.querySelector("#text-to-image");
  field.value="A velvet coat with gold buttons";
  const button=field.form.querySelector("button");
  const click=async()=>{button.click();button.click();await new Promise(setImmediate);};
  return {doc,button,paths,click};
}
test("one generation, enlarged preview, account gates and no sketch submission",async t=>{
  const {doc,paths,click}=setup(t,["session",202,202,200]);
  await click();
  assert.deepEqual(paths,["session","generate","status","status"]);
  assert.equal(doc.querySelector(".trial-ready img").src,"blob:test");
  assert.ok(!doc.querySelector("#guest-login").open);
  doc.querySelector("#trial-expand").click();
  assert.ok(doc.querySelector("#trial-preview").open);
  for(const action of doc.querySelectorAll("[data-account]")){
    action.click();
    assert.ok(doc.querySelector("#guest-login").open);
    doc.querySelector("#guest-login").open=false;
  }
  await click();
  assert.ok(doc.querySelector("#guest-login").open);
  doc.querySelector("#guest-login").open=false;
  doc.querySelector("#sketch-to-image").form.querySelector("button").click();
  assert.ok(doc.querySelector("#guest-login").open);
  doc.querySelector("[data-account]").click();
  const register=Array.from(doc.querySelectorAll("#guest-login a")).find(a=>a.pathname==="/register");
  register.addEventListener("click",e=>e.preventDefault());
  register.click();
  const trial=JSON.parse(doc.defaultView.sessionStorage.getItem("dby:trial"));
  assert.equal(trial.guestImage,"12345678-abcd-4123-8abc-123456789012");
  assert.ok(!register.href.includes(trial.guestImage));
  assert.equal(paths.length,4);
});
test("uncertain response retries status without spending a second trial",async t=>{
  const {button,paths,click}=setup(t,["session","offline","session",200]);
  await click();
  assert.equal(button.textContent,"Check preview");
  await click();
  assert.deepEqual(paths,["session","generate","session","status"]);
});
test("guest budget reached offers sign-in",async t=>{
  const {doc,click}=setup(t,["session",429,204]);
  await click();
  assert.ok(doc.querySelector("#guest-login").open);
});
