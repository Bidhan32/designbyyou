(() => {
  const studio = document.querySelector('.studio');
  if (!studio) return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const play = document.getElementById('play-demo');
  const status = document.getElementById('demo-status');
  const steps = [...document.querySelectorAll('button[data-step]')];
  const swatches = [...document.querySelectorAll('[data-colour]')];
  const labels = ['Start with a silhouette', 'Choose a colour', 'Add artwork', 'Preview the saved project'];
  const colours = {
    moss: ['#78855c', '#65734d', '#bfc7a5', 'Moss / 01', 'moss green'],
    clay: ['#ae6b51', '#965a43', '#e0b29b', 'Clay / 02', 'terracotta'],
    blue: ['#647e8b', '#506975', '#a8c3cc', 'Slate / 03', 'slate blue'],
    ink: ['#3d4443', '#2e3533', '#88958c', 'Ink / 04', 'ink black'],
  };
  let step = 0;
  let playing = false;
  let timer;
  const update = value => {
    step = value;
    studio.dataset.step = String(step);
    steps.forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.step) === step)));
    document.getElementById('annotation').textContent = labels[step];
    status.textContent = `${['Sketch', 'Colour', 'Detail', 'Save'][step]} stage. ${labels[step]}. Illustrative demonstration only.`;
  };
  const stop = () => {
    clearTimeout(timer);
    playing = false;
    play.setAttribute('aria-pressed', 'false');
    play.textContent = 'Replay demo';
  };
  const advance = () => {
    if (!playing) return;
    if (step === 3) { stop(); return; }
    update(step + 1);
    timer = setTimeout(advance, 2300);
  };
  play.addEventListener('click', () => {
    if (playing) { stop(); return; }
    playing = true;
    update(0);
    play.setAttribute('aria-pressed', 'true');
    play.textContent = 'Pause demo';
    timer = setTimeout(advance, 1800);
  });
  steps.forEach(button => button.addEventListener('click', () => { stop(); update(Number(button.dataset.step)); }));
  swatches.forEach(button => button.addEventListener('click', () => {
    const [fabric, collar, seam, name, title] = colours[button.dataset.colour];
    studio.style.setProperty('--fabric', fabric);
    studio.style.setProperty('--collar', collar);
    studio.style.setProperty('--seam', seam);
    document.getElementById('colour-name').textContent = name;
    document.getElementById('garment-title').textContent = `Illustrated ${title} jacket with contrasting seams`;
    swatches.forEach(swatch => swatch.setAttribute('aria-pressed', String(swatch === button)));
    stop(); update(Math.max(1, step));
    status.textContent = `${title} selected. Illustrative demonstration only.`;
  }));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  motion.addEventListener('change', () => { if (motion.matches) stop(); });
  const film = document.getElementById('studio-film');
  const toggle = document.getElementById('film-toggle');
  if (!film || !toggle || typeof window.IntersectionObserver !== 'function') return;
  let requested = !motion.matches && !navigator.connection?.saveData;
  let visible = false;
  function syncPlayback() {
    if (requested && visible && !document.hidden) {
      film.play().catch(() => { /* Manual playback remains available. */ });
    } else {
      film.pause();
    }
  }
  film.controls = false;
  toggle.hidden = false;
  film.addEventListener('play', () => { toggle.textContent = 'Pause film'; });
  film.addEventListener('pause', () => { toggle.textContent = 'Play film'; });
  film.addEventListener('error', () => {
    toggle.hidden = true;
    film.removeAttribute('src');
    film.load();
  }, { once: true });
  toggle.addEventListener('click', () => {
    requested = film.paused;
    syncPlayback();
  });
  document.addEventListener('visibilitychange', syncPlayback);
  motion.addEventListener('change', () => {
    if (motion.matches) requested = false;
    syncPlayback();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }).observe(film);
})();

(() => {
  const dialog = document.getElementById('guest-login');
  if (!dialog) return;
  const key = 'dby:trial';
  let selected;
  // Returning to the public homepage abandons any previous handoff.
  const discard = () => {
    try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
  };
  discard();
  window.addEventListener('pageshow', discard);
  dialog.addEventListener('close', () => { selected = null; });

  function handoff(form, owner) {
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, JSON.stringify({
      id, tool: form.dataset.trial, owner, guestImage: form.dataset.guestImage,
      prompt: form.querySelector('textarea').value, created: Date.now()
    }));
    return '?trial=' + id;
  }

  document.querySelectorAll('a[href="/register"], a[href="/login"]').forEach(link => {
    if (dialog.contains(link)) return;
    link.addEventListener('click',()=>{
      const preview = document.querySelector('form[data-guest-image]');
      if (!preview) return;
      try { link.search=handoff(preview); } catch { link.search=""; }
    });
  });

  dialog.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', event => {
      if (!selected) return;
      try {
        link.search = handoff(selected);
      } catch {
        link.search = '';
        const alert = dialog.querySelector('[role=alert]');
        if (alert.hidden) event.preventDefault();
        alert.hidden = false;
      }
    });
  });

  document.querySelectorAll('form[data-trial]').forEach(form => {
    const textTool = form.dataset.trial === "text-to-image";
    const signIn = () => {
      selected = form;
      dialog.querySelector("h3").textContent = textTool ? "Continue with a creator account" : "Sign in to generate your design";
      dialog.querySelector("p").textContent = form.dataset.guestImage
        ? "Create a creator account to keep this image in Text to Image history. You will have 40 of 50 credits left after verification. Existing accounts receive the prompt only."
        : textTool
        ? "Sign in to use creator tools and book designers. Only your prompt carries over. Generating a new image uses credits."
        : "Continue with a creator account. You can review your prompt before using credits.";
      dialog.querySelector('[role=alert]').hidden = true;
      dialog.querySelectorAll('a').forEach(link => { link.search = ''; });
      dialog.showModal();
    };
    const generate = textTool && typeof guestImageTrial === "function" ? guestImageTrial(form,signIn) : signIn;
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        const user = JSON.parse(localStorage.getItem('user'));
        if (localStorage.getItem('dby:csrf') && user?.role === 'creator' && user.id) {
          location.assign('/try/continue' + handoff(form, String(user.id)));
          return;
        }
      } catch { /* Show the login choices if the session is unavailable. */ }
      generate();
    });
  });
})();

// The public landing page runs independently of the signed-in React workspace.
(() => {
  const start=document.querySelector("#start-tour");
  const card=document.querySelector("#home-tour");
  if(!start || !card)return;
  const steps=[
    ['#tools a[href="/try/fashion-editor"]',"Open Fashion Editor to draw as a guest. Tap the question mark inside for tool guides. Sign in to save your work."],
    ["#sketch-to-image","Describe the details to preserve in a sketch. Sign in before generating."],
    ["#text-to-image","Try a description of the garment, material and colours. Guests can generate one preview here without signing in."],
    ['#journey a[href="/register"]',"Create an account to save projects. Creators can also book designers and use AI tools."],
    [".header-actions .signin","Already registered? Sign in and look for Help in your workspace."]
  ].map(([selector,text])=>[document.querySelector(selector),text]).filter(([el])=>el);
  if(!steps.length)return;
  const pointer=document.createElement("span");
  pointer.id="home-pointer";
  pointer.hidden=true;
  pointer.setAttribute("aria-hidden","true");
  document.body.append(pointer);
  const [back,exit,next]=card.querySelectorAll("button");
  let index=0;
  function position(){
    const rect=steps[index][0].getBoundingClientRect();
    const above=rect.top+rect.bottom>innerHeight;
    card.style.top=above?"8px":"auto";
    card.style.bottom=above?"auto":"8px";
    pointer.textContent=above?"↑":"↓";
    pointer.style.left=Math.max(4,Math.min(innerWidth-28,rect.left+rect.width/2-10))+"px";
    pointer.style.top=(above?rect.bottom+8:rect.top-35)+"px";
  }
  function show(i){
    steps[index][0].classList.remove("home-guide-focus");
    index=i;
    const [el,text]=steps[i];
    card.hidden=pointer.hidden=false;
    card.querySelector("strong").textContent="Step "+(i+1)+" of "+steps.length;
    card.querySelector("p").textContent=text;
    back.disabled=!i;
    next.textContent=i===steps.length-1?"Finish":"Next";
    el.classList.add("home-guide-focus");
    el.scrollIntoView({block:"center",behavior:"instant"});
    position();
  }
  function close(){
    steps[index][0].classList.remove("home-guide-focus");
    card.hidden=pointer.hidden=true;
    start.focus({preventScroll:true});
  }
  start.hidden=false;
  start.onclick=()=>{show(0);next.focus({preventScroll:true});};
  back.onclick=()=>show(index-1);
  exit.onclick=close;
  next.onclick=()=>index===steps.length-1?close():show(index+1);
  document.addEventListener("keydown",event=>{if(!card.hidden && event.key==="Escape")close();});
  for(const event of ["resize","scroll"])window.addEventListener(event,()=>{if(!card.hidden)position();},{passive:true});
})();
