// What is behind the words: a still picture of the scene first, the living stage on top as soon as it is ready, or the film.
// Everything here works without WebGL. No words, no buttons.
const wait = (ms) => new Promise(r => setTimeout(r, ms));

export class Picture {
  // o: { view, steps, cast, quiet, stillUrl: (step, 'wide' | 'tall') => url }. places are added by live.js
  constructor(o) {
    Object.assign(this, o); const $ = (q) => this.view.querySelector(q);
    this.html = document.documentElement; this.canvas = $('canvas'); this.film = $('video'); this.glow = $('.glow'); this.lids = [...this.view.querySelectorAll('.lids i')]; this.stills = [...this.view.querySelectorAll('.still')];
    this.step = null; this.shown = null; this.stage = null; this.loading = {}; this.ready = new Set(); this.flat = new Set(); this.running = []; this.turn = null; this.on = {};
  }
  get tall() { return innerWidth / innerHeight < .9; }
  shot(s) { return this.tall ? s.shot.tall || s.shot.wide : s.shot.wide; }
  isLive(name) { const p = this.steps[name]?.place; return !!this.stage && this.ready.has(p) && !this.flat.has(p); }

  // ---- still pictures: two layers, the new one fades in over the old one
  still(name) {
    const url = this.steps[name].place === 'film' ? '' : this.url_(name); if (!url || this.url === url) return Promise.resolve(); this.url = url;
    const [front, back] = this.stills; back.src = url; const show = () => { if (this.url !== url) return; back.classList.add('on'); front.classList.remove('on'); this.stills.reverse(); };
    return Promise.race([back.decode().catch(() => {}), wait(1200)]).then(show);
  }
  url_(name) { return this.stillUrl?.(name, this.tall ? 'tall' : 'wide') || ''; }

  // ---- covers. They hide the change of place: eyelids for waking, light for doors and the pillar
  play(el, frames, ms, easing = 'ease') { if (this.quiet) { const last = frames.at(-1); for (const k in last) if (k !== 'offset') el.style[k] = last[k]; return Promise.resolve(); } const a = el.animate(frames, { duration: ms, easing, fill: 'forwards' }); this.running.push(a); return a.finished.catch(() => {}).then(() => { this.running = this.running.filter(x => x !== a); }); }
  shut(kind) { return kind === 'lids' ? Promise.all(this.lids.map((l, i) => this.play(l, [{ translate: `0 ${i ? 118 : -118}%` }, { translate: '0 0' }], 300, 'cubic-bezier(.55,0,.75,.5)'))) : this.play(this.glow, [{ opacity: 0 }, { opacity: 1 }], 320, 'ease-in'); }
  open(kind) {
    if (kind !== 'lids') return this.play(this.glow, [{ opacity: 1 }, { opacity: 0 }], 700, 'ease-out');
    for (const el of [this.canvas, ...this.stills]) this.play(el, [{ filter: 'blur(14px) brightness(1.35)' }, { filter: 'blur(9px) brightness(1.2)', offset: .45 }, { filter: 'none' }], 1300, 'ease-out');
    return Promise.all(this.lids.map((l, i) => { const s = i ? 1 : -1; return this.play(l, [{ translate: '0 0' }, { translate: `0 ${s * 34}%`, offset: .30 }, { translate: `0 ${s * 6}%`, offset: .46 }, { translate: `0 ${s * 118}%` }], 1150, 'cubic-bezier(.35,0,.25,1)'); }));
  }
  // any new input ends what is still running
  skip() { for (const a of this.running) a.finish(); this.stage?.rig.finish(); }

  // ---- going somewhere
  go(name) {
    if (name === this.step) return this.turn || Promise.resolve(); this.skip(); this.step = name; this.html.dataset.step = name;
    return this.turn ||= this.travel().finally(() => { this.turn = null; });
  }
  async travel() {
    while (this.shown !== this.step) {
      const from = this.steps[this.shown], name = this.step, to = this.steps[name];
      if (from && from.place === to.place) { this.shown = name; this.arrive(name, false); continue; }
      const kind = to.by || 'glow'; if (from) { if (to.through && this.isLive(this.shown)) this.stage.move(this.pick(to.through), .5); await this.shut(kind); }
      const now = this.step; this.shown = now; await this.arrive(now, true); if (from) { const o = this.open(this.steps[now].by || 'glow'); await Promise.race([o, wait(450)]); }
    }
  }
  pick(shot) { return this.tall ? shot.tall || shot.wide : shot.wide; }
  async arrive(name, cut) {
    const s = this.steps[name], film = s.place === 'film'; this.view.classList.toggle('film', film);
    if (film) { this.stage?.stop(); this.html.classList.remove('live'); if (this.film) { this.film.currentTime = 0; if (!this.quiet) this.film.play().catch(() => {}); } this.on.arrive?.(name, false); return; }
    if (this.film && !this.film.paused) this.film.pause();
    if (this.isLive(name)) { this.wake(name, cut); this.on.arrive?.(name, true); return; }
    this.html.classList.remove('live'); this.stage?.stop(); this.on.arrive?.(name, false); await this.still(name); this.load(s.place);
  }
  wake(name, cut) { // the stage shows this step
    const s = this.steps[name], st = this.stage; if (cut || st.place !== st.places[s.place]) st.show(s.place); const cast = this.cast[s.cast || s.place] || {};
    if (cut || this.set !== cast) { this.set = cast; for (const who of Object.keys(st.dolls)) st.put(who, cast[who] || null); }
    if (cut || this.quiet) st.cut(this.shot(s)); else st.move(this.shot(s), s.seconds || .95);
    for (const [who, act] of Object.entries(s.act || {})) st.act(who, act); st.start(); this.html.classList.add('live');
  }

  // ---- the living stage arrives later, at the framing that is on screen now
  async start(make) { if (this.quiet || !make) return; try { this.stage = await make(this); } catch (e) { console.warn('live picture unavailable', e); this.stage = null; return; } this.stage.on.slow = () => this.tooSlow(); const p = this.steps[this.shown]?.place; if (p && p !== 'film') await this.load(p); this.on.live?.(); }
  load(place) {
    if (!this.stage || place === 'film' || this.flat.has(place)) return Promise.resolve(); return this.loading[place] ||= this.places[place].load(this.stage).then(() => { this.ready.add(place); const now = this.shown; if (this.steps[now]?.place === place && this.step === now) { this.wake(now, true); this.on.live?.(now); } }).catch(e => { console.warn('place unavailable', place, e); this.flat.add(place); });
  }
  tooSlow() { const p = this.steps[this.shown]?.place; if (!p) return; this.flat.add(p); this.html.classList.remove('live'); this.stage.stop(); this.still(this.shown); }
  resize() { const s = this.steps[this.shown]; if (this.stage) { this.stage.resize(innerWidth, this.view.clientHeight || innerHeight); if (s?.shot && this.isLive(this.shown)) this.stage.cut(this.shot(s)); } if (s && !this.isLive(this.shown)) this.still(this.shown); }
  pause(on) { if (!this.stage) return; if (on) this.stage.stop(); else if (this.isLive(this.shown)) this.stage.start(); }
}
