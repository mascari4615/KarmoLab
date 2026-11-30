const controls = document.querySelector('.scene-controls');

if (controls) loadScenes(controls).catch(() => {});

async function loadScenes(controls) {
  const response = await fetch(controls.dataset.source);
  if (!response.ok) return;
  const scenes = await response.json();
  const opening = document.querySelector('.opening');
  const stage = document.getElementById('scene');
  const art = document.getElementById('scene-art');
  const speaker = document.getElementById('speaker');
  const line = document.getElementById('art-caption');
  const tabs = [...controls.querySelectorAll('[data-scene]')];
  const playback = document.getElementById('scene-play');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const cache = new Map();
  let current = 0;
  let generation = 0;
  let running = false;
  let timer;
  let leaf;
  let entrance;

  function source(scene) {
    const base = '/official/assets/' + scene.file;
    return { src: base + '-1440.webp', srcset: base + '-800.webp 800w, ' + base + '-1440.webp 1440w' };
  }

  // Decode a chosen illustration before turning the current page.
  function prepare(index) {
    if (!cache.has(index)) {
      const image = new Image();
      image.sizes = '100vw';
      Object.assign(image, source(scenes[index]));
      cache.set(index, image.decode().catch(() => { cache.delete(index); throw new Error('Unable to load illustration'); }));
    }
    return cache.get(index);
  }

  function clearTurn() {
    leaf?.getAnimations().forEach(animation => animation.cancel());
    leaf?.remove();
    leaf = undefined;
    entrance?.cancel();
    line.getAnimations().forEach(animation => animation.cancel());
  }

  function schedule() {
    clearTimeout(timer);
    if (running && !document.hidden) timer = setTimeout(() => select((current + 1) % scenes.length), 6500);
  }

  function setPlayback(on) {
    running = on;
    playback.setAttribute('aria-pressed', String(on));
    const name = on ? controls.dataset.pause : controls.dataset.play;
    playback.setAttribute('aria-label', name);
    playback.title = name;
    schedule();
  }

  async function select(index, manual = false) {
    const request = ++generation;
    if (manual) setPlayback(false);
    if (index === current) { schedule(); return; }
    try { await prepare(index); } catch {
      if (request === generation) setPlayback(false);
      return;
    }
    if (request !== generation) return;
    clearTurn();
    const old = art.cloneNode(false);
    old.removeAttribute('id');
    old.className = 'old-art';
    old.alt = '';
    old.style.objectPosition = getComputedStyle(art).objectPosition;
    const scene = scenes[index];
    const forward = index === (current + 1) % scenes.length;
    current = index;
    opening.dataset.changed = '';
    opening.style.setProperty('--focus-x', scene.focusX);
    opening.style.setProperty('--focus-y', scene.focusY);
    opening.style.setProperty('--character-color', scene.tint);
    Object.assign(art, source(scene));
    art.alt = scene.alt;
    speaker.firstChild.textContent = scene.name + ' ';
    speaker.href = scene.href;
    line.textContent = scene.line;
    tabs.forEach((button, n) => button.setAttribute('aria-pressed', String(n === index)));
    if (!motion.matches) {
      const sheet = document.createElement('div');
      sheet.className = 'scene-leaf';
      sheet.setAttribute('aria-hidden', 'true');
      sheet.style.transformOrigin = forward ? 'left center' : 'right center';
      sheet.append(old);
      stage.append(sheet);
      leaf = sheet;
      const angle = forward ? -1 : 1;
      const turn = sheet.animate([
        {transform:'rotateY(0deg)',opacity:1},
        {transform:'rotateY(' + (angle * 39) + 'deg)',opacity:.93,offset:.52},
        {transform:'rotateY(' + (angle * 89) + 'deg)',opacity:0}
      ],{duration:660,easing:'cubic-bezier(.35,.02,.28,1)',fill:'forwards'});
      turn.onfinish = () => { sheet.remove(); if (leaf === sheet) leaf = undefined; };
      entrance = art.animate([{transform:'scale(1.055)'},{transform:'scale(1)'}],{duration:880,easing:'cubic-bezier(.2,.7,.2,1)'});
      line.animate([{opacity:0,transform:'translateX(12px)'},{opacity:1,transform:'translateX(0)'}],{duration:380,easing:'ease-out'});
    }
    schedule();
  }

  if (!scenes.length || scenes.length !== tabs.length) return;
  controls.hidden = false;
  tabs.forEach((button, index) => {
    button.addEventListener('pointerenter', () => { prepare(index).catch(()=>{}); }, {once:true});
    button.addEventListener('focus', () => { prepare(index).catch(()=>{}); }, {once:true});
    button.addEventListener('click', () => select(index, true));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      event.preventDefault();
      let target = index;
      if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = tabs.length - 1;
      else target = (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      tabs[target].focus();
      select(target, true);
    });
  });
  playback.addEventListener('click', () => {
    if (running) { setPlayback(false); return; }
    setPlayback(true);
    select((current + 1) % scenes.length);
  });
  let start;
  stage.addEventListener('pointerdown',event => { start = {id:event.pointerId,x:event.clientX,y:event.clientY}; });
  stage.addEventListener('pointercancel',() => {start=undefined;});
  stage.addEventListener('pointerup',event => {
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX-start.x, dy=event.clientY-start.y;
    start = undefined;
    if (Math.abs(dx)>60 && Math.abs(dx)>Math.abs(dy)*1.5) select((current+(dx<0?1:-1)+tabs.length)%tabs.length,true);
  });
  motion.addEventListener('change', () => { if (motion.matches) { clearTurn(); setPlayback(false); } });
  document.addEventListener('visibilitychange',schedule);
  window.addEventListener('pagehide',()=>{++generation;setPlayback(false);clearTurn();});
}
