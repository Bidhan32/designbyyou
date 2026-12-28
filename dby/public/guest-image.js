// A public trial can only ask for one fixed-size render. The server owns the job.
function guestImageTrial(form, signIn) {
  const local = ["localhost","127.0.0.1"].includes(location.hostname);
  const api = (local ? location.protocol+"//"+location.hostname+":8080" : "https://api.dby.studio")
    + "/api/v1/guest/text-to-image/";
  const prompt = form.querySelector("textarea");
  const submit = form.querySelector('[type="submit"]');
  const status = form.querySelector("#trial-status");
  const actions = form.querySelector("#trial-actions");
  const login = form.querySelector("#trial-login");
  login.onclick=signIn;
  const preview = document.getElementById("trial-preview");
  const cover = form.closest("article").querySelector(".tool-image");
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
  let session, busy=false, used=false, checking=false;

  function request(path,body={}) {
    return fetch(api+path,{
      method:"POST",credentials:"include",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json","X-DBY-Request":"web"},
      body:JSON.stringify(body),signal:AbortSignal.timeout(path==="status"?90000:40000)
    });
  }
  function prepare() {
    if (!session) session=request("session").then(async r=>{
      if (!r.ok) return null;
      const {existing}=await r.json();
      if (!existing) await wait(1350);
      return {existing};
    }).catch(()=>null);
    return session;
  }
  function show(blob,disposition) {
    const id=/guest-([0-9a-f-]{36})\.webp/i.exec(disposition)?.[1];
    if (id) form.dataset.guestImage=id;
    const image = new Image();
    image.alt="Your generated clothing design";
    image.src=URL.createObjectURL(blob);
    cover.replaceChildren(image);
    cover.classList.add("trial-ready");
    preview.querySelector("div").replaceChildren(image.cloneNode());
    actions.hidden=false;
    used=true;
    checking=false;
    status.textContent=id ? "Create a creator account within 24 hours to keep this image. After verification, 10 of your 50 starter credits will be used." : "Preview available for 24 hours. Only your prompt carries over.";
  }
  async function check() {
    for(let attempt=0;attempt<40;attempt++) {
      const response=await request("status");
      if(response.status===204) return false;
      if(response.status===410) {
        used=true;
        checking=false;
        status.textContent="Your guest preview expired. Sign in to generate another design.";
        return true;
      }
      if(response.status===200 && response.headers.get("Content-Type")?.startsWith("image/webp")) {
        show(await response.blob(),response.headers.get("Content-Disposition"));
        return true;
      }
      if(response.status!==202) throw Error();
      checking=true;
      status.textContent="Creating your design. Keep this page open.";
      await wait(3000);
    }
    throw Error();
  }

  async function run(restore=false) {
    if(busy) return;
    if(used) return signIn();
    if(!restore && !checking && prompt.value.trim().length<12) {
      status.textContent="Describe your design in at least 12 characters.";
      prompt.focus();
      return;
    }
    login.hidden=true;
    busy=true;
    submit.disabled=true;
    prompt.readOnly=true;
    submit.textContent="Checking availability...";
    try {
      const info=await prepare();
      if(!info) throw Error();
      if((info.existing || checking) && await check()) return;
      if(restore || checking) {
        try { sessionStorage.removeItem("dby:guest-image"); } catch { /* optional hint */ }
        checking=false;
        status.textContent="No preview available. You can try generating again.";
        return;
      }
      submit.textContent="Generating...";
      status.textContent="Creating your design. Keep this page open.";
      checking=true;
      try { sessionStorage.setItem("dby:guest-image","pending"); } catch { /* Optional restore hint. */ }
      const r=await request("generate",{prompt:prompt.value.trim()});
      if(r.status===429) {
        checking=false;
        if(await check()) return;
        status.textContent="Guest limit reached. Sign in to continue or try again later.";
        signIn();
        return;
      }
      if(r.status!==202) {
        checking=false;
        if(r.status===403) {
          status.textContent="Allow cookies for a guest preview or sign in to continue.";
          signIn();
          return;
        }
        throw Error();
      }
      if(!await check()) {
        checking=false;
        status.textContent="Generation failed. Try a different description.";
      }
    } catch {
      login.hidden=false;
      session=null;
      status.textContent=checking ? "Still waiting for your image. Check again without starting a new generation."
        : "The guest preview is unavailable. Try again later or sign in.";
    } finally {
      if(!used && !checking) session=null;
      submit.textContent=used?"Sign in to generate again":checking?"Check preview":"Generate";
      prompt.readOnly=false;
      submit.disabled=false;
      busy=false;
    }
  }
  prompt.addEventListener("focus",prepare);
  form.querySelectorAll("[data-account]").forEach(button=>button.onclick=signIn);
  form.querySelector("#trial-expand").onclick=()=>preview.showModal();
  try {
    if (sessionStorage.getItem("dby:guest-image") && !localStorage.getItem("dby:csrf")) run(true);
  } catch { /* Trial also works without session storage. */ }
  return ()=>run();
}
