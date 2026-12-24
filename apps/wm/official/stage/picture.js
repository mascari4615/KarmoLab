// What is behind the words: a still picture of the scene first, the living stage on top as soon as it is ready, or the film.
// Everything here works without WebGL. No words, no buttons.
const wait = (ms) => new Promise(r => setTimeout(r, ms));

export class Picture {
  // o: { view, steps, cast, quiet, stillUrl: (step, 'wide' | 'tall') => url }. places are added by live.js
  constructor(o) {
    Object.assign(this, o); const $ = (q) => this.view.querySelector(q);
    this.html = document.documentElement; this.canvas = $('canvas'); this.film = $('video'); this.glow = $('.glow'); this.lids = [...this.view.querySelectorAll('.lids i')]; this.stills = [...this.view.querySelectorAll('.still')];
    this.wasTall = this.tall; this.step = null; this.shown = null; this.stage = null; this.loading = {}; this.ready = new Set(); this.flat = new Set(); this.running = []; this.turn = null; this.on = {};
  }
  get tall() { return innerWidth / innerHeight < .9; }
  shot(s) { return this.tall ? s.shot.tall || s.shot.wide : s.shot.wide; }
  isLive(name) { const p = this.steps[name]?.place; return !!this.stage && this.ready.has(p) && !this.flat.has(p); }

  // ---- still pictures: two layers, the new one fades in over the old one
  still(name) {
    const url = this.steps[name].place === 'film' ? '' : this.url_(name); if (!url || this.url === url) return Promise.resolve(); this.url = url;
    const [front, back] = this.stills, f = this.shot(this.steps[name]).focus || [.5, .5]; back.src = url; back.style.objectPosition = `${f[0] * 100}% ${f[1] * 100}%`; const show = () => { if (this.url !== url) return; back.classList.add('on'); front.classList.remove('on'); this.stills.reverse(); };
    // eyes and doors stay shut until it is there. If it fails twice the old picture stays, if it is only late it comes when it comes
    const there = back.decode().catch(() => wait(900).then(() => { if (this.url !== url) return; back.src = ''; back.src = url; return back.decode(); })).then(show, () => { if (this.url === url) this.url = ''; });
    return Promise.race([there, wait(6000)]);
  }
  url_(name) { return this.stillUrl?.(name, this.tall ? 'tall' : 'wide') || ''; }

  // ---- covers. They hide the change of place: eyelids for waking, light for doors and the pillar
  play(el, frames, ms, easing = 'ease') { if (this.quiet) { const last = frames.at(-1); for (const k in last) if (k !== 'offset') el.style[k] = last[k]; return Promise.resolve(); } const a = el.animate(frames, { duration: ms, easing, fill: 'forwards' }); this.running.push(a); return a.finished.catch(() => {}).then(() => { this.running = this.running.filter(x => x !== a); }); }
  shut(kind) { return kind !== 'glow' ? Promise.all(this.lids.map((l, i) => this.play(l, [{ translate: `0 ${i ? 118 : -118}%` }, { translate: '0 0' }], kind === 'blink' ? 150 : 300, 'cubic-bezier(.55,0,.75,.5)'))) : this.play(this.glow, [{ opacity: 0 }, { opacity: 1 }], 320, 'ease-in'); }
  open(kind) {
    if (kind === 'blink') return Promise.all(this.lids.map((l, i) => this.play(l, [{ translate: '0 0' }, { translate: `0 ${i ? 118 : -118}%` }], 260, 'ease-out')));
    if (kind !== 'lids') return this.play(this.glow, [{ opacity: 1 }, { opacity: 0 }], 700, 'ease-out');
    for (const el of [this.canvas, ...this.stills]) this.play(el, [{ filter: 'blur(14px) brightness(1.35)' }, { filter: 'blur(9px) brightness(1.2)', offset: .45 }, { filter: 'none' }], 1300, 'ease-out');
    return Promise.all(this.lids.map((l, i) => { const s = i ? 1 : -1; return this.play(l, [{ translate: '0 0' }, { translate: `0 ${s * 34}%`, offset: .30 }, { translate: `0 ${s * 6}%`, offset: .46 }, { translate: `0 ${s * 118}%` }], 1150, 'cubic-bezier(.35,0,.25,1)'); }));
  }
  // any new input ends what is still running
  skip() { for (const a of this.running) a.finish(); this.stage?.rig.finish(); this.stage?.hurry?.(); }
  // somebody else stands there, or somewhere else: that changes behind a blink, never in sight
  same(a, b) { return a.place === b.place && (a.live || a.cast) === (b.live || b.cast); }

  // ---- going somewhere
  go(name) {
    if (name === this.step) return this.turn || Promise.resolve(); this.skip(); this.step = name; this.html.dataset.step = name;
    return this.turn ||= this.travel().finally(() => { this.turn = null; });
  }
  // what was shut is what opens, also when somebody chose another place meanwhile
  async travel() {
    while (this.shown !== this.step) {
      const from = this.steps[this.shown], name = this.step, to = this.steps[name];
      if (from && this.same(from, to)) { this.shown = name; this.arrive(name, false); continue; }
      let kind = from?.place === to.place ? 'blink' : to.by || 'glow'; if (kind === 'door') { if (from && this.opens(this.shown)) { this.holding = true; await this.leave(); this.holding = false; } kind = 'glow'; } if (from) { if (to.through && from.place === 'field' && this.isLive(this.shown)) this.stage.move(this.pick(to.through), .5); await this.shut(kind); }
      const now = this.step; this.shown = now; this.holding = true; await Promise.all([this.arrive(now, true), from && this.on.shut?.(now, kind)]); this.holding = false; if (from) { const o = this.open(kind); await Promise.race([o, wait(450)]); }
    }
  }
  // out of the house: a blink, the front door opens, and one walks up to the daylight
  opens(name) { return this.steps[name]?.place === 'house' && this.isLive(name) && !!this.stage.place.hinge && !!this.door; }
  async leave() {
    const st = this.stage, house = st.place; await this.shut('lids'); st.cut(this.pick(this.door.from)); house.door(0); this.play(this.lids[0], [{ translate: '0 0' }, { translate: '0 -118%' }], 420, 'ease-out'); this.play(this.lids[1], [{ translate: '0 0' }, { translate: '0 118%' }], 420, 'ease-out');
    const walk = this.play(this.view, [{ opacity: 1 }, { opacity: 1 }], 1750), a = this.running.at(-1); st.move(this.pick(this.door.out), 1.7); const swing = () => { if (this.stage.place !== house) return; const t = a.playState === 'finished' ? 1 : Math.min(1, (a.currentTime || 0) / 1000), k = Math.max(0, Math.min(1, (t - .12) / .8)); house.door(k * k * (3 - 2 * k)); if (a.playState !== 'finished') requestAnimationFrame(swing); }; swing(); await walk; house.door(1);
  }
  pick(shot) { return this.tall ? shot.tall || shot.wide : shot.wide; }
  // a place that is not built yet starts late, not while the eyes open: building stops everything for a moment
  // behind a cover it changes at once: nobody should see the old place dissolve when the eyes open
  async arrive(name, cut) { this.view.classList.toggle('cut', !!cut); await this.change(name, cut); requestAnimationFrame(() => requestAnimationFrame(() => this.view.classList.remove('cut'))); }
  async change(name, cut) {
    const s = this.steps[name], film = s.place === 'film'; this.view.classList.toggle('film', film);
    if (film) { this.stage?.stop(); this.html.classList.remove('live'); if (this.film) { this.film.currentTime = 0; if (!this.quiet) this.film.play().catch(() => {}); } this.on.arrive?.(name, false); return; }
    if (this.film && !this.film.paused) this.film.pause();
    if (this.isLive(name)) { this.wake(name, cut); this.on.arrive?.(name, true, cut); return; }
    this.html.classList.remove('live'); this.stage?.stop(); this.on.arrive?.(name, false); await this.still(name); setTimeout(() => this.load(s.place), 1200);
  }
  // the stage shows this step. The camera travels only inside a place it already stands in. late: it takes over from the still picture, so it starts at that framing
  wake(name, cut, late) {
    const s = this.steps[name], st = this.stage; cut ||= st.place !== st.places[s.place]; if (cut) st.show(s.place); const cast = this.cast[s.live || s.cast || s.place] || {}; // `live`: a step that only changes a face keeps the cast that is standing there
    if (cut || this.set !== cast) { this.set = cast; for (const who of Object.keys(st.dolls)) st.put(who, cast[who] || null); }
    if (cut && s.first && !late && !this.quiet) { st.cut(this.pick(s.first)); st.move(this.shot(s), s.first.seconds); } else if (cut || this.quiet) st.cut(this.shot(s)); else st.move(this.shot(s), s.seconds || .95);
    for (const [who, act] of Object.entries(s.act || {})) st.act(who, act); st.start(); this.html.classList.add('live');
  }

  // ---- the living stage arrives later, at the framing that is on screen now
  async start(make) { if (this.quiet || !make) return; try { this.stage = await make(this); } catch (e) { console.warn('live picture unavailable', e); this.stage = null; return; } this.stage.on.slow = () => this.tooSlow(); this.canvas.addEventListener('webglcontextlost', () => { for (const p in this.places) this.flat.add(p); this.tooSlow(); }); const p = this.steps[this.shown]?.place; if (p && p !== 'film') await this.load(p); this.on.live?.(); }
  load(place) {
    if (!this.stage || place === 'film' || this.flat.has(place)) return Promise.resolve(); return this.loading[place] ||= this.places[place].load(this.stage).then(() => { this.ready.add(place); const now = this.shown; if (this.steps[now]?.place === place && this.step === now) { this.wake(now, true, true); this.on.live?.(now); } }).catch(e => { console.warn('place unavailable', place, e); this.flat.add(place); });
  }
  tooSlow() { const p = this.steps[this.shown]?.place; if (!p) return; this.flat.add(p); this.html.classList.remove('live'); this.stage.stop(); this.still(this.shown); }
  // a phone that is turned has other places for the dolls
  resize() { const s = this.steps[this.shown], turned = this.wasTall !== this.tall; this.wasTall = this.tall; if (this.stage) { this.stage.resize(innerWidth, this.view.clientHeight || innerHeight); if (s?.shot && this.isLive(this.shown)) { if (turned) for (const who of Object.keys(this.stage.dolls)) this.stage.put(who, this.set?.[who] || null); this.stage.cut(this.shot(s)); } } if (s && !this.isLive(this.shown)) this.still(this.shown); }
  pause(on) { if (this.steps[this.shown]?.place === 'film') { if (on) this.film.pause(); else if (!this.quiet && !this.film.ended) this.film.play().catch(() => {}); return; } if (!this.stage) return; if (on) this.stage.stop(); else if (this.isLive(this.shown)) this.stage.start(); }
}
