const test=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const esbuild=require("esbuild");
const path=require("node:path");

const {window}=new JSDOM("<div id='root'></div>",{url:"http://localhost",pretendToBeVisual:true});
Object.assign(global,{window,document:window.document,FormData:window.FormData,URL:window.URL,IS_REACT_ACT_ENVIRONMENT:true});
URL.createObjectURL=()=>"blob:test";
URL.revokeObjectURL=()=>{};
const React=require("react");
const {createRoot}=require("react-dom/client");
const {MemoryRouter}=require("react-router-dom");

for (const role of ["Creator","Designer"]) test(role+" can rename with a photo and an unchanged legacy field",async t=>{
  const calls=[];
  const user={role:role.toLowerCase(),id:"fixture",full_name:"Original",email:"test@example.invalid",
    portfolio_url:"legacy.invalid",starting_rate:100,whatsapp_number:"legacy",city:"Kathmandu"};
  global.fixture={
    api:{defaults:{baseURL:"/api"},get:async url=>url==="/creators/measurements"
      ? {data:{cm:{},unit:"cm",revision:0}} : {data:{data:url==="/auth/me"?{...user}:{}}},
      async save(path,data){
        calls.push([path,...data.keys()]);
        user.full_name=data.get("full_name");
        return {data:{data:{...user}}};
      }},
    useAuth:()=>({user,setUser:()=>{}}),
    optimize:async file=>{if(fixture.fail) throw Error("Test image failure"); return file}
  };
  fixture.api.put=fixture.api.patch=fixture.api.save;
  const filename=role==="Designer"?"DesignerProfileSettings":"CreatorSettings";
  const bundle=await esbuild.build({
    entryPoints:[path.resolve(__dirname,"../src/pages",role,filename+".jsx")],
    jsx:"automatic",bundle:true,write:false,platform:"node",format:"cjs",packages:"external",define:{"import.meta.env":"{}"},
    loader:{".css":"empty"},
    plugins:[{name:"profiles",setup(build){
      build.onResolve({filter:/^\.\.\//},a=>({path:a.path,namespace:"mock"}));
      build.onLoad({filter:/.*/,namespace:"mock"},a=>({contents:
        a.path.includes("axios")?"export default global.fixture.api":
        a.path.includes("AuthContext")?"export const useAuth=global.fixture.useAuth":
        a.path.includes("optimizeImage")?"export const optimizeImage=global.fixture.optimize":
        "export default function Avatar(){return null}"}));
    }}]
  });
  const m={exports:{}};
  new Function("require","module","exports",bundle.outputFiles[0].text)(require,m,m.exports);
  const root=createRoot(document.querySelector("#root"));
  t.after(()=>React.act(async()=>root.unmount()));
  await React.act(async()=>root.render(React.createElement(MemoryRouter,null,React.createElement(m.exports.default))));
  const name=document.querySelector("input[name=full_name]");
  const photo=name.form.querySelector("input[type=file]");
  await React.act(async()=>{
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,"value").set.call(name,"New Name");
    name.dispatchEvent(new window.Event("input",{bubbles:true}));
  });
  await React.act(async()=>{
    Object.defineProperty(photo,"files",{value:[new window.File(["photo"],"photo.png",{type:"image/png"})]});
    photo.dispatchEvent(new window.Event("change",{bubbles:true}));
  });
  assert.equal(name.value,"New Name");
  fixture.fail=true;
  const log=console.error;
  try {
    console.error=(...args)=>{if(args[1]?.message!=="Test image failure") log(...args)};
    await React.act(async()=>name.form.requestSubmit());
  } finally {console.error=log}
  assert.equal(calls.length,0);
  assert.equal(name.value,"New Name");
  assert.ok(!name.matches(":disabled"));
  fixture.fail=false;
  await React.act(async()=>name.form.requestSubmit());
  assert.deepEqual(calls,[role==="Creator"?["/users/profile","full_name","profile_image"]:["/designer/update-profile","full_name","profileImage"]]);
  assert.equal(user.full_name,"New Name");
  assert.ok(!name.matches(":disabled"));
});
