// The people window and the world window. Both are plain documents whose rows are addresses (#ring); this adds the game's manners:
// the arrows pick, the back button leaves the window, and a pressed doll answers.
const $ = query => document.querySelector(query), $$ = query => [...document.querySelectorAll(query)];
const rows = $$('.row'), picks = $$('.pick'), panel = $('.panel'), stage = $('.stage');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, thrifty = !!navigator.connection?.saveData;
const picked = () => picks.find(section => '#' + section.id === location.hash) || picks[0];
const idle = work => (window.requestIdleCallback || setTimeout)(work, { timeout: 1200 });
const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise(done => addEventListener('load', done, { once: true }));

function mark() { const { hash } = new URL('#' + picked().id, location); for (const row of rows) { const on = row.hash === hash; row.classList.toggle('on', on); if (on) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current'); } }
// Picking is a state of the window and not a page of its own, so it replaces the address.
function pick(row) { if (row.hash !== '#' + picked().id) location.replace(row.hash); }
const pictures = section => [...section.querySelectorAll('img')];
const fetchPictures = section => pictures(section).map(img => { img.loading = 'eager'; return img.decode().catch(() => {}); });
async function change(row) {
  const section = document.getElementById(row.hash.slice(1)); if (section === picked()) return; change.to = row;
  await Promise.race([Promise.all(fetchPictures(section)), new Promise(done => setTimeout(done, 500))]); if (change.to !== row) return;
  const turn = () => { pick(row); row.focus({ preventScroll: true }); };
  if (!stage && !still && document.startViewTransition) document.startViewTransition(turn); else turn();
}
let arrow = false;
addEventListener('keydown', event => { arrow = event.key === 'ArrowUp' || event.key === 'ArrowDown'; }, true);
for (const row of rows) {
  row.addEventListener('click', event => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return; event.preventDefault(); change(row); });
  row.addEventListener('focus', () => { if (arrow) { arrow = false; change(row); } });
  row.addEventListener('pointerenter', () => { const section = document.getElementById(row.hash.slice(1)); fetchPictures(section); if (dolls) sees(section).forEach(name => dolls.load(name).catch(() => {})); });
}
addEventListener('hashchange', mark); mark();
if (!thrifty) loaded.then(() => idle(() => picks.forEach(fetchPictures)));

// ---- the dolls
let dolls = null;
const sees = section => section.dataset.sees.split(' ');
if (stage) {
  const cast = JSON.parse($('#cast').textContent), talk = $('.talk'), said = {}, seconds = 4.4; let hush = 0, left = 0;
  const say = (name, line) => { talk.querySelector('b').textContent = cast[name].name; talk.querySelector('span').textContent = line.text; panel.classList.add('speaking'); panel.classList.toggle('echo', line.text === picked().querySelector('.line')?.textContent); clearTimeout(hush); hush = setTimeout(quiet, seconds * 1000); };
  const quiet = () => { clearTimeout(hush); panel.classList.remove('speaking', 'echo'); };
  const answer = name => { const lines = cast[name].says, n = said[name] = (said[name] ?? -1) + 1, line = lines[n % lines.length]; say(name, line); if (live()) dolls.react(name, line, seconds - .8); };
  const live = () => panel.classList.contains('live');
  // the still picture has no body to touch: the dolls stand at even distances
  const touched = (x, y) => {
    if (live()) return dolls.who(x, y); const names = sees(picked()), box = stage.getBoundingClientRect(), at = (x - box.left - box.width / 2) / box.height;
    return names.length === 1 ? (Math.abs(at) < .24 ? names[0] : null) : names[at < -.22 ? 2 : at > .22 ? 1 : 0];
  };

  let from = null, turned = false, turn = 0;
  stage.addEventListener('pointerdown', event => { from = event.clientX; turned = false; dolls?.look(event.clientX, event.clientY); });
  stage.addEventListener('pointermove', event => {
    if (from === null || !event.buttons) { stage.classList.toggle('over', !!touched(event.clientX, event.clientY)); return; }
    const by = event.clientX - from; if (!turned && Math.abs(by) < 8) return; if (!turned) stage.setPointerCapture(event.pointerId); turned = true; from = event.clientX; dolls?.turn(by * .011);
  });
  for (const name of ['pointerup', 'pointercancel']) stage.addEventListener(name, () => { from = null; });
  stage.addEventListener('click', event => {
    if (turned) { turned = false; return; } const names = sees(picked());
    const name = event.detail ? touched(event.clientX, event.clientY) : names[turn++ % names.length]; if (name) answer(name);
  });
  stage.addEventListener('keydown', event => { const by = { ArrowLeft: -.5, ArrowRight: .5 }[event.key]; if (by) { dolls?.turn(by); event.preventDefault(); } });
  addEventListener('pointermove', event => { if (event.pointerType !== 'touch') dolls?.look(event.clientX, event.clientY); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => dolls?.look(null));
  addEventListener('pointerup', event => { if (event.pointerType === 'touch') setTimeout(() => dolls?.look(null), 1800); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { left = Date.now(); return; } const name = sees(picked())[0], line = cast[name].back;
    if (line && Date.now() - left > 4000) { say(name, line); if (live()) dolls.react(name, line, seconds); }
  });

  const label = () => { stage.setAttribute('aria-label', sees(picked()).map(name => cast[name].name).join(', ')); };
  const arrive = async () => {
    quiet(); label(); panel.classList.remove('live'); if (!dolls) return; dolls.stop();
    if (await dolls.show(sees(picked()))) { panel.classList.add('live'); dolls.start(); }
  };
  const giveUp = () => { panel.classList.remove('live'); dolls = null; };
  addEventListener('hashchange', () => arrive().catch(giveUp)); stage.hidden = false; label();
  // three.js comes after the page is readable, and only where it can run
  const able = () => { const gl = window.WebGL2RenderingContext && document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl; };
  if (!still && !thrifty && able()) loaded.then(() => new Promise(idle)).then(() => import('./doll.js')).then(({ Dolls }) => {
    const canvas = stage.appendChild(document.createElement('canvas')); dolls = new Dolls(canvas, name => stage.dataset.models + name + '.glb.gz', { failed: giveUp });
    new ResizeObserver(() => dolls?.resize()).observe(canvas); new IntersectionObserver(([{ isIntersecting }]) => { if (live()) isIntersecting ? dolls.start() : dolls.stop(); }).observe(canvas); return arrive();
  }).catch(giveUp);
}
