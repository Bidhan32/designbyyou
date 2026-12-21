const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '../public/home.html'), 'utf8');
const script = fs.readFileSync(path.join(__dirname, '../public/home.js'), 'utf8');
for (const reduced of [false, true]) {
  const dom = new JSDOM(html, { url: 'https://dby.test/', runScripts: 'outside-only' });
  const { window } = dom;
  let pending;
  window.matchMedia = () => ({ matches: reduced, addEventListener() {} });
  window.setTimeout = callback => { pending = callback; return 1; };
  window.clearTimeout = () => { pending = null; };
  window.eval(script);
  const doc = window.document;
  const play = doc.getElementById('play-demo');
  assert.equal(play.getAttribute('aria-pressed'), 'false');
  assert.ok(doc.getElementById('studio-film').controls);
  assert.ok(doc.getElementById('film-toggle').hidden);
  assert.equal(doc.querySelectorAll('h1').length, 1);
  if (!reduced) {
    play.click();
    for (let index = 0; index < 4; index++) { const callback = pending; pending = null; callback(); }
    assert.equal(doc.querySelector('.studio').dataset.step, '3');
    assert.equal(play.getAttribute('aria-pressed'), 'false');
    assert.equal(pending, null, 'The introduction must stop automatically');
  }
  doc.querySelector('[data-colour="clay"]').click();
  assert.equal(doc.querySelector('[data-colour="clay"]').getAttribute('aria-pressed'), 'true');
  assert.equal(doc.querySelector('[data-colour="moss"]').getAttribute('aria-pressed'), 'false');
  assert.match(doc.getElementById('garment-title').textContent, /terracotta/);
  assert.equal(doc.querySelector('.studio').style.getPropertyValue('--fabric'), '#ae6b51');
  doc.querySelector('button[data-step="2"]').click();
  assert.equal(doc.querySelector('.studio').dataset.step, '2');
  play.click();
  assert.equal(play.getAttribute('aria-pressed'), 'true');
  play.click();
  assert.equal(play.getAttribute('aria-pressed'), 'false');
  assert.equal(pending, null);
  for (const image of doc.images) assert.ok(fs.existsSync(path.join(__dirname, '../public', new URL(image.src).pathname)));
  assert.equal(doc.querySelector(".tool-large a").pathname, "/try/fashion-editor");
  const dialog = doc.querySelector("#guest-login");
  dialog.showModal = () => { dialog.open = true; };
  for (const tool of ["text-to-image","sketch-to-image"]) {
    const form = doc.querySelector('form[data-trial="'+tool+'"]');
    assert.equal(form.querySelector("input[type=file]"), null);
    const prompt = "A velvet dress with a pleated skirt";
    form.querySelector("textarea").value = prompt;
    form.querySelector("button").click();
    assert.ok(dialog.open);
    assert.equal(window.sessionStorage.getItem('dby:trial'), null);
    for (const link of dialog.querySelectorAll('a')) {
      link.addEventListener('click', event => event.preventDefault());
      link.click();
      const trial = JSON.parse(window.sessionStorage.getItem('dby:trial'));
      assert.equal(trial.tool, tool);
      assert.equal(trial.prompt, prompt);
      assert.equal(link.search, "?trial="+trial.id);
      assert.ok(!link.href.includes("velvet"));
      window.sessionStorage.removeItem('dby:trial');
    }
    dialog.open = false;
  }
  dom.window.close();
}
console.log('PASS: homepage demo stages, colour controls, pause/replay, native video controls and local images.');
