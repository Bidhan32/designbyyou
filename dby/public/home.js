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
      id, tool: form.dataset.trial, owner,
      prompt: form.querySelector('textarea').value, created: Date.now()
    }));
    return '?trial=' + id;
  }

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
    form.addEventListener('submit', event => {
      event.preventDefault();
      try {
        const user = JSON.parse(localStorage.getItem('user'));
        if (localStorage.getItem('dby:csrf') && user?.role === 'creator' && user.id) {
          location.assign('/try/continue' + handoff(form, String(user.id)));
          return;
        }
      } catch { /* Show the login choices if the session is unavailable. */ }
      selected = form;
      dialog.querySelector('[role=alert]').hidden = true;
      dialog.querySelectorAll('a').forEach(link => { link.search = ''; });
      dialog.showModal();
    });
  });
})();
