const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const React = require("react");
const { createRoot } = require("react-dom/client");
const { MemoryRouter } = require("react-router-dom");
const esbuild = require("esbuild");
const path = require("node:path");

async function run() {
  global.window = new JSDOM("<div id='root'></div>", {url:"http://localhost",pretendToBeVisual:true}).window;
  global.document = window.document;
  global.sessionStorage = window.sessionStorage;
  global.IS_REACT_ACT_ENVIRONMENT = true;
  window.HTMLElement.prototype.scrollIntoView = () => {};
  const root = createRoot(document.querySelector("#root"));
  for (const page of ["SketchToImage","TextToImage","VirtualTryOn","MultiViewGenerator"]) {
    const bundle = await esbuild.build({
      entryPoints: [path.resolve(__dirname, "../src/pages/Creator/Creator"+page+".jsx")],
      jsx:"automatic", loader:{".css":"empty"}, platform:"node", packages:"external", format:"cjs", write:false, bundle:true,
      plugins:[{name:"fixtures",setup(build){
        build.onResolve({filter:/components\/|api\/axios|DesignWorkspace$|MyImages$/}, args=>/generationImage$|useTrialPrompt$|statusTimer$/.test(args.path) ? undefined : ({path:args.path,namespace:"mock"}));
        build.onLoad({filter:/.*/,namespace:"mock"}, args=>({contents:args.path.includes("axios")
          ? "export default {get:(...args)=>global.mockApi.get(...args),post:(...args)=>global.mockApi.post(...args)}"
          : "export default function Stub(){return null}; export function WorkspaceTip(){return null}; export function ImagePicker(){return null}; export function useToolHandoff(){};export function useConfirmation(){};"}));
      }}]
    });
    const mod = {};
    new Function("module","require",bundle.outputFiles[0].text)(mod,require);
    const job = {id:"old", status:"completed",created_at:"2026-01-01",prompt:"saved design"};
    if(page==="SketchToImage"){
      job.result_urls=["https://example.invalid/sheet.png"];
      job.pieces=Array.from({length:5},(_,i)=>"https://example.invalid/look"+(i+1)+".png");
      job.originals=Array.from({length:5},(_,i)=>"https://example.invalid/source"+(i+1)+".png");
    }
    global.mockApi = {get:async()=>({data:{data:[job]}})};
    async function mount(key) {
      await React.act(async()=>root.render(React.createElement(MemoryRouter,{key}, React.createElement(mod.exports.default))));
    }
    if (["SketchToImage", "TextToImage"].includes(page)) {
      const tool = page === "SketchToImage" ? "sketch-to-image" : "text-to-image";
      const id = crypto.randomUUID();
      const prompt = "Keep the contrast sleeves and laced front";
      sessionStorage.setItem("dby:trial", JSON.stringify({tool, id, prompt, created: Date.now()}));
      window.history.replaceState({}, "", "/?trial=" + id);
      await mount(page+"-trial");
      assert.equal(document.querySelector(page === "SketchToImage" ? "#sketch-instruction" : "#t2i-prompt").value, prompt);
      assert.equal(sessionStorage.getItem("dby:trial"), null);
      window.history.replaceState({}, "", "/");
    }
    await mount(page);
    const toggle = Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("Saved results"));
    assert.equal(toggle.getAttribute("aria-expanded"),"false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls"));
    assert.equal(panel.childElementCount,0);
    await React.act(async()=>toggle.click());
    assert.equal(panel.querySelectorAll("article").length,1);
    await React.act(async()=>panel.querySelector("article button").click());
    assert.equal(panel.childElementCount,0);
    assert.equal(document.activeElement,toggle);
    if (page==="SketchToImage" || page==="TextToImage") {
      window.matchMedia=()=>({matches:true});
      await React.act(async()=>toggle.click());
      await React.act(async()=>{
        panel.querySelector("article button").click();
        await new Promise(resolve=>window.requestAnimationFrame(resolve));
      });
      const result=document.querySelector(".generation-panels > section");
      assert.ok(result);
      assert.equal(document.activeElement,result);
      const jump=async label=>React.act(async()=>Array.from(document.querySelectorAll("button"))
        .find(b=>b.textContent.includes(label)).click());
      await jump("Back to settings");
      assert.equal(document.activeElement,document.querySelector(".generation-panels > form"));
      await jump("View result");
      assert.equal(document.activeElement,result);
      delete window.matchMedia;
    }
    async function choose(id, files) {
      const input = document.getElementById(id);
      Object.defineProperty(input,"files",{configurable:true,value:files});
      await React.act(async()=>input.dispatchEvent(new window.Event("change",{bubbles:true})));
    }
    const file = (name,type="image/png")=>new File([new Uint8Array(128)],name,{type});
    const submit = () => React.act(async()=>document.querySelector("form").dispatchEvent(
      new window.Event("submit",{bubbles:true,cancelable:true})));
    if (page==="VirtualTryOn") {
      let finish, submitted;
      global.mockApi.post = async (url,form) => {
        if (url.endsWith("/generation-image-preview")) return new Promise(resolve=>{finish=resolve;});
        submitted=form.get("garment_image");
        return {data:{data:job}};
      };
      await choose("tryon-person",[file("person.png")]);
      await choose("tryon-garment",[file("old.png")]);
      await choose("tryon-garment",[file("new.heic","image/heic")]);
      assert.equal(document.querySelector("button[type=submit]").disabled,true);
      await submit();
      assert.equal(submitted,undefined);
      await React.act(async()=>finish({data:file("converted.png")}));
      await submit();
      assert.equal(submitted.name,"image.png");
      console.log("PASS blocked old garment during slow image preparation");
      let submissions=0;
      global.mockApi.post=async (url,form)=>{
        submissions++;
        const recovered={...job,id:"recovered",request_key:form.get("request_key")};
        global.mockApi.get=async()=>({data:{data:[recovered],allowance:{limit:7,remaining:0}}});
        throw new Error("Connection dropped");
      };
      await submit();
      assert.match(document.body.textContent,/0 of 7 try-ons remaining/);
      assert.doesNotMatch(document.body.textContent,/Connection dropped|Could not start Virtual Try-On/);
      assert.equal(document.querySelector("button[type=submit]").disabled,true);
      await submit();
      assert.equal(submissions,1);
      console.log("PASS recovered seventh fitting after lost response and blocked resubmission");
    }
    if (page==="SketchToImage") {
      const button=text=>[...document.querySelectorAll("button")].find(el=>el.textContent===text);
      assert.ok(!button("Add to Runway"));
      await React.act(async()=>button("Look 5").click());
      assert.equal(document.querySelector('img[alt="Rendered garment designs"]').src,job.pieces[4]);
      const savedFetch=global.fetch;
      let sent;
      try {
        global.fetch=async url=>new Response(new Blob([url],{type:"image/png"}));
        global.mockApi.post=async(path,body)=>{
          assert.equal(path,"/creators/runway/garments");
          sent=await body.get("garments").text();
        };
        await React.act(async()=>button("Add to Runway").click());
        assert.equal(sent,job.pieces[4]);
        await React.act(async()=>button("All").click());
        assert.equal(document.querySelector('img[alt="Rendered garment designs"]').src,job.result_urls[0]);
      } finally { global.fetch=savedFetch; }
      console.log("PASS selected only the fifth garment for Runway and restored the combined sheet");
      const interrupted=file("interrupted.heic","image/heic");
      let previews=0;
      global.mockApi.post = async path => {
        assert.equal(path,"/creators/generation-image-preview");
        if (++previews===1) throw new Error("Offline");
        return {data:new Blob([new Uint8Array(128)],{type:"image/webp"})};
      };
      await choose("sketch-upload",[file("original.png"),interrupted,file("last.png")]);
      assert.ok(button("Retry from sketch 2"));
      await submit();
      assert.equal(previews,1);
      await React.act(async()=>button("Retry from sketch 2").click());
      assert.equal(previews,2);
      assert.match(document.body.textContent,/Render 3 designs/);
      await mount("SketchToImage-fresh");
      const originals = Array.from({length:5},(_,i)=>file(i+".png"));
      let key, posts=0;
      global.mockApi.post = async (_,form,options) => {
        posts++;
        assert.equal(options.timeout,150000);
        assert.equal(form.getAll("sketch").length,5);
        if (posts===1) {
          key=form.get("request_key");
          global.mockApi.get=async()=>({data:{data:[{...job,status:"failed",request_key:key,
            retry:{count:5,attempt:1,missing:[3]}}]}});
          throw new Error("lost response");
        }
        assert.equal(form.get("request_key"),key);
        assert.equal(form.get("retry_attempt"),"1");
        global.mockApi.get=async()=>({data:{data:[job]}});
        return {data:{data:job}};
      };
      await choose("sketch-upload", originals);
      await submit();
      assert.match(document.body.textContent,/Retry failed sketches/);
      await submit();
      assert.equal(posts,2);
      assert.doesNotMatch(document.body.textContent,/Retry failed sketches/);
      console.log("PASS lost response recovered by request key, same five sketches retried");
    }
    let polls = 0;
    global.mockApi.get = async url => {
      if (url.endsWith("/history")) return {data:{data:[{...job,status:"processing"}]}};
      polls++;
      return {data:{data:job}};
    };
    await mount(page+"-active");
    await React.act(async()=>{await new Promise(resolve=>setTimeout(resolve,3800));});
    assert.ok(polls > 0, page+" should resume polling");
    console.log("PASS",page);
  }
  await React.act(async()=>root.unmount());
}
run().catch(error=>{console.error(error);process.exitCode=1});
