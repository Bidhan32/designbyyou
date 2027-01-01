const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {JSDOM}=require("jsdom");
const {build}=require("esbuild");
const dir=path.resolve(__dirname,"..");

test("offline editor answers route to the correct texture, clone and blend guides",async()=>{
  const result=await build({entryPoints:[path.join(dir,"src/components/helpAnswers.js")],bundle:true,format:"cjs",platform:"node",write:false});
  const mod={};
  new Function("module",result.outputFiles[0].text)(mod);
  const topics=["inside","ruffles","clone","textures","blending","finishes","mask","fabrics","shade"].map(id=>({id}));
  const samples=[["inside","Brush goes outside fabric"],["inside","rang bahira jancha"],["inside","रङ बाहिर गयो"],["ruffles","How do I add ruffles with velvet finish?"],["ruffles","frill kasari rakhne?"],["ruffles","\u0930\u092b\u0932"],["clone","How to clone a fabric texture?"],["textures","Adjust perspective on denim"],
    ["finishes","Silk sheen"],["blending","Advanced blend modes"],["blending","Blend strength kasari milauchha?"],["textures","Denim preset"],["textures","Fit print to selection"],["textures","Follow folds"],["fabrics","Fabric finish"]];
  for(const [guide,question] of samples){
    for(const lang of ["en","mixed","ne"]){
      const reply=mod.exports.localReply(question,topics,lang,null,"editor");
      assert.equal(reply.guide,guide);
      assert.ok(reply.answer.length>15);
    }
  }
});

test("homepage guidance never submits a prompt or opens registration",()=>{
  const {window}=new JSDOM(fs.readFileSync(path.join(dir,"public/home.html"),"utf8"),{
    url:"https://dby.test/",runScripts:"outside-only"
  });
  try{
    const {document}=window;
    window.matchMedia=()=>({matches:true,addEventListener(){}});
    window.Element.prototype.scrollIntoView=()=>{};
    window.eval(fs.readFileSync(path.join(dir,"public/home.js"),"utf8"));
    const card=document.querySelector("#home-tour");
    const [back,exit,next]=card.querySelectorAll("button");
    const start=document.querySelector("#start-tour");
    start.click();
    assert.equal(card.hidden,false);
    for(const target of ['#tools a[href="/try/fashion-editor"]','#sketch-to-image','#text-to-image','#journey a[href="/register"]','.signin']){
      assert.ok(document.querySelector(target).classList.contains("home-guide-focus"));
      next.click();
    }
    assert.ok(card.hidden);
    assert.equal(window.location.pathname,"/");
    start.click();next.click();back.click();exit.click();
    assert.equal(document.querySelector(".home-guide-focus"),null);
  }finally{window.close();}
});

test("creator and designer guidance stays within role and asks before switching pages",async t=>{
  const {window}=new JSDOM('<div id="root"></div>',{url:"https://dby.test/",pretendToBeVisual:true});
  for(const key of ["document","window","HTMLElement","MutationObserver","localStorage","requestAnimationFrame","cancelAnimationFrame","innerWidth","innerHeight"])global[key]=window[key];
  global.getComputedStyle=window.getComputedStyle.bind(window);
  global.IS_REACT_ACT_ENVIRONMENT=true;
  global.ResizeObserver=class {observe(){} disconnect(){}};
  window.Element.prototype.scrollIntoView=()=>{};
  window.Element.prototype.getClientRects=()=>[{}];
  window.Element.prototype.getBoundingClientRect=()=>({left:20,top:140,right:200,bottom:182});
  const React=require("react");
  const {act,createElement:h}=React;
  const {MemoryRouter,useLocation}=require("react-router-dom");
  const root=require("react-dom/client").createRoot(document.querySelector("#root"));
  t.after(async()=>{await act(()=>root.unmount());window.close();});
  const out=await build({stdin:{contents:'export {WorkspaceTip} from "./GuideTip";export {default as Help} from "./WorkspaceHelp";export {workspaceTopics} from "./workspaceTopics";',resolveDir:path.join(dir,"src/components")},
    platform:"node",format:"cjs",bundle:true,packages:"external",plugins:[{name:"assistant-fixture",setup(b){
      b.onResolve({filter:/api\/axios$/},()=>({path:"assistant",namespace:"mock"}));
      b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:"export default {post:(...args)=>global.mockAssistant(...args)}"}));
    }}],write:false,jsx:"automatic",loader:{".css":"empty"}});
  const mod={};
  new Function("module","require",out.outputFiles[0].text)(mod,require);
  const {Help,workspaceTopics,WorkspaceTip}=mod.exports;
  let current;
  function App({role}){
    current=useLocation().pathname;
    return h("main",null,h("input",{"aria-label":"Search designs"}),h(Help,{role,userId:"user"},h(WorkspaceTip,{id:"projects"},"Find a folder")));
  }
  async function click(label){
    const el=Array.from(document.querySelectorAll("button")).find(n=>n.getAttribute("aria-label")===label || n.textContent.startsWith(label));
    assert.ok(el,label);
    await act(async()=>el.click());
  }
  async function ask(question){
    const box=document.querySelector('[aria-label="Ask DBY"]');
    await act(async()=>{
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,"value").set.call(box,question);
      box.dispatchEvent(new window.Event("input",{bubbles:true}));
    });
    await click("Send question");
  }
  const calls=[];
  global.mockAssistant=async(path,body)=>{
    calls.push({path,body});
    if(body.question.includes("timed out"))throw new Error("offline");
    if(body.question.includes("request limit"))throw Object.assign(new Error("quota"),{response:{status:429}});
    return {data:{answer:"Choose a clear image",guide:"https://invalid.example"}};
  };
  for(const role of ["creator","designer"]){
    const initial="/"+role+"/projects";
    const all=workspaceTopics(role,initial);
    assert.equal(all[0].id,"projects");
    assert.ok(all.every(x=>x.path.startsWith("/"+role+"/")&&x.steps.length));
    assert.equal(all.some(x=>x.id==="tools"),role==="creator");
    assert.equal(all.some(x=>x.id==="inventory"),role==="designer");
    const detail=workspaceTopics(role,"/"+role+"/bookings/abc");
    assert.equal(detail[0].id,"tracking");
    for(const topic of detail)for(const step of topic.steps)document.querySelector(step.target);
    await act(async()=>root.render(h(MemoryRouter,{key:role,initialEntries:[initial]},h(App,{role}))));
    await click("Start tour");
    assert.match(document.querySelector(".dby-help-panel").textContent,/Step 1/);
    await click("Exit guide");
    assert.equal(document.querySelector('[aria-label="Getting started"]'),null);
    await click("Don't show again");
    assert.equal(document.querySelector('[aria-label="Suggested guide"]'),null);
    await click("Help and walkthroughs");
    const enabled=document.querySelector('details input');
    await act(async()=>enabled.click());
    assert.equal(JSON.parse(localStorage.getItem("dby.help.v1."+role+".user")).muted,true);
    await click("Exit guide");
    await click("Help and walkthroughs");
    await click("Restore dismissed tips");
    const prefs=JSON.parse(localStorage.getItem("dby.help.v1."+role+".user"));
    assert.deepEqual(prefs.hidden,[]);
    assert.equal(prefs.muted,true);
    await act(async()=>document.querySelector('details input').click());
    await click("Ask DBY");
    const language=document.querySelector('[aria-label="Answer language"]');
    assert.equal(language.value,"auto");
    await act(async()=>{language.value="ne";language.dispatchEvent(new window.Event("change",{bubbles:true}));});
    await click("Exit guide");
    await click("Help and walkthroughs");
    await click("Ask DBY");
    const saved=document.querySelector('[aria-label="Answer language"]');
    assert.equal(saved.value,"ne");
    await act(async()=>{saved.value="auto";saved.dispatchEvent(new window.Event("change",{bubbles:true}));});
    const count=calls.length;
    assert.equal(all.some(topic=>topic.id==="wallet/credits"),role==="creator");
    const logText=()=>document.querySelector('[role="log"]').textContent;
    for(const [question,expected] of [
      ["How do I change my name?",/Save Profile/],
      ["Where is the fabric library?",/Thread density|thread density/],
      ["fabric panel ma kasari lagaune?",/Choose fabric/],
      ["बाहुला कसरी फेर्ने?",/Garment Builder/],
      ["how do I save variations?",/only in this browser/],
      ["delete selected objects",/Unlock the item/],
      ["Where are shoes?",/Accessories/],
      ["Pen only",/Stylus only/],
      ["How to add shadows?",/Multiply/],
      ["clipping mask",/Clip paint to layer/],
      ["compare changes",/Set before view/],
      ...(role==="creator"?[
        ["How to open technical pack views?",/separate layers/],
        ["how do I remove the background?",/AI Background Remover/],
        ["where is my generation history?",/My Images/],
        ["campaign studio",/model photo/],
        ["body measurements",/Save measurements/],
        ["open gallery design in editor",/original designer/],
        ["change subscription",/one-time purchase/]
      ]:[["published designs",/Published designs/]])
    ]){
      await ask(question);
      assert.match(logText(),expected,question);
      assert.equal(calls.length,count);
      await click("Clear conversation");
    }
    assert.equal(current,initial);
    await ask("Why is my credit top-up missing?");
    assert.match(logText(),role==="creator"?/Purchase history/:/not available in this workspace/);
    await ask("How do I book a designer for Project Only?");
    assert.match(logText(),role==="creator"?/no appointment fee/:/not available in this workspace/);
    await ask("How do I place a flat 2D zipper?");
    assert.match(logText(),/Accessories/);
    await ask("Why is this failing at example.xyz?");
    assert.doesNotMatch(logText(),/example.xyz/);
    await click("Clear conversation");
    assert.equal(calls.length,count);
    await ask("zip kasari add garne");
    assert.match(document.querySelector('[role="log"]').textContent,/thichnus/);
    await click("Kasari garne dekhaunus");
    assert.equal(current,initial);
    await click("Stay here");
    await click("Clear conversation");
    await ask("\u092e\u093e\u0938\u094d\u0915 \u0915\u0938\u0930\u0940?");
    assert.match(document.querySelector('[role="log"]').textContent,/[\u0900-\u097f]+.*Pattern Mask/);
    await click("Clear conversation");
    await ask("password: 12345678");
    assert.ok(!document.querySelector('[role="log"]').textContent.includes("12345678"));
    await ask("my OTP is 1234");
    await ask("Bearer private-token-value");
    assert.doesNotMatch(document.querySelector('[role="log"]').textContent,/private-token-value|1234/);
    assert.equal(calls.length,count);
    await ask("Why is my upload failing?");
    await ask("Why is my upload failing?");
    assert.equal(calls.length,count+1);
    assert.equal(calls.at(-1).body.page,"projects");
    assert.equal(calls.at(-1).path,"/users/assistant");
    assert.match(document.querySelector('[role="log"]').textContent,/Choose a clear image/);
    assert.equal(document.querySelector('[role="log"] a'),null);
    await ask("Why has my zipper timed out?");
    assert.match(document.querySelector('[role="log"]').textContent,/AI is unavailable/);
    assert.match(document.querySelector('[role="log"]').textContent,/3D hardware/);
    await click("Show me how");
    assert.match(document.querySelector(".dby-help-panel").textContent,/Open page and guide/);
    await click("Stay here");
    await ask("Why is my request limit reached?");
    assert.match(logText(),/reached its request limit/);
    const afterLimit=calls.length;
    await ask("Why is my upload failing again?");
    assert.equal(calls.length,afterLimit);
    await click("Clear conversation");
    assert.doesNotMatch(document.querySelector('[role="log"]').textContent,/timed out/);
    await click("Guides");
    await click("Browse Design Gallery");
    assert.equal(current,initial);
    await click("Stay here");
    await click("Browse Design Gallery");
    await click("Open page and guide");
    assert.equal(current,"/"+role+"/designs");
    assert.match(document.querySelector(".dby-help-panel").textContent,/Step 1 of 2/);
    assert.ok(document.querySelector(".dby-help-focus"));
    await click("Next");
    await click("Finish");
    assert.ok(document.querySelector('[aria-label="Completed"]'));
    await click("Exit guide");
    assert.equal(document.querySelector(".dby-help"),null);
    await click("Help and walkthroughs");
    await click("Ask DBY");
    await ask("Fabric finish");
    await click("Ask AI for more detail");
    assert.equal(calls.at(-1).body.detail,true);
    assert.equal(calls.at(-1).body.previous,"fabrics");
    await click("Show me how");
    assert.equal(current,"/"+role+"/designs");
    await click("Open page and guide");
    assert.equal(current,"/"+role+"/fashion-editor");
    assert.equal(document.querySelector(".dby-help"),null);
  }
  assert.deepEqual(workspaceTopics("guest","/"),[]);
});
